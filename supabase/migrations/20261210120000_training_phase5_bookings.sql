-- =============================================================================
-- WeSafe — Phase 5 : catalogue public et réservations des candidats
--
-- 1. Colonnes calculées pour filtrer le catalogue public (PostgREST) :
--    trainings.is_publishable, training_sessions.is_bookable
-- 2. Un candidat inscrit garde l'accès à la formation qu'il a réservée, même
--    si elle est dépubliée ou archivée ensuite (suivi de « Mes réservations »).
-- 3. Notifications des réservations (demande, confirmation, refus, annulation)
--
-- Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Colonnes calculées (utilisables dans select et dans les filtres :
--    .eq("is_publishable", true))
-- -----------------------------------------------------------------------------
create or replace function public.is_publishable(t public.trainings)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select public.training_is_publishable(t.id);
$$;

create or replace function public.is_bookable(s public.training_sessions)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select public.session_is_bookable(s.id);
$$;

-- -----------------------------------------------------------------------------
-- 2. Visibilité : candidat inscrit (quel que soit le statut de la réservation)
-- -----------------------------------------------------------------------------
create or replace function public.candidate_booked_training(p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1
		from public.training_bookings b
		join public.training_sessions s on s.id = b.session_id
		where s.training_id = p_training
			and b.candidate_id = auth.uid()
	);
$$;

create or replace function public.can_view_training(p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select public.training_is_publishable(p_training)
		or public.training_center_of(p_training) = auth.uid()
		or public.is_trainer_assigned(p_training, auth.uid())
		or public.candidate_booked_training(p_training)
		or public.is_wesafe_admin();
$$;

-- Nom et ville du centre d'une formation réservée (même si le centre n'est
-- plus vérifié) : le candidat doit savoir à qui s'adresser.
drop policy if exists "Centres : visibles par leurs candidats inscrits" on public.training_centers;
create policy "Centres : visibles par leurs candidats inscrits"
	on public.training_centers for select
	to authenticated
	using (
		exists (
			select 1
			from public.trainings t
			where t.center_id = training_centers.id
				and public.candidate_booked_training(t.id)
		)
	);

-- -----------------------------------------------------------------------------
-- 3. Notifications des réservations
-- -----------------------------------------------------------------------------
create or replace function public.training_bookings_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_training public.trainings;
	v_session public.training_sessions;
	v_candidate text;
	v_dates text;
	v_meta jsonb;
begin
	select * into v_session from public.training_sessions where id = new.session_id;
	select * into v_training from public.trainings where id = v_session.training_id;
	select nullif(trim(concat_ws(' ', firstname, lastname)), '') into v_candidate
	from public.profiles where id = new.candidate_id;

	v_dates := case
		when v_session.start_date = v_session.end_date
			then 'le ' || to_char(v_session.start_date, 'DD/MM/YYYY')
		else 'du ' || to_char(v_session.start_date, 'DD/MM/YYYY')
			|| ' au ' || to_char(v_session.end_date, 'DD/MM/YYYY')
	end;
	v_meta := jsonb_build_object(
		'training_id', v_training.id,
		'session_id', v_session.id,
		'status', new.status
	);

	if tg_op = 'INSERT' then
		perform public.training_notify(
			v_training.center_id,
			'training_booking_created',
			'Nouvelle demande d''inscription',
			coalesce(v_candidate, 'Un candidat') || ' souhaite s''inscrire à « '
				|| v_training.title || ' », session ' || v_dates || '.',
			'training_booking',
			new.id,
			v_meta || jsonb_build_object('audience', 'center')
		);
		return new;
	end if;

	if new.status is not distinct from old.status then
		return new;
	end if;

	if new.status = 'confirmed' then
		perform public.training_notify(
			new.candidate_id,
			'training_booking_update',
			'Inscription confirmée',
			'Votre inscription à « ' || v_training.title || ' » (' || v_dates
				|| ') est confirmée. Le règlement se fait directement auprès du centre.',
			'training_booking', new.id,
			v_meta || jsonb_build_object('audience', 'candidate')
		);
	elsif new.status = 'rejected' then
		perform public.training_notify(
			new.candidate_id,
			'training_booking_update',
			'Inscription non retenue',
			'Le centre n''a pas pu retenir votre demande pour « ' || v_training.title
				|| ' » (' || v_dates || ').',
			'training_booking', new.id,
			v_meta || jsonb_build_object('audience', 'candidate')
		);
	elsif new.status = 'cancelled' and new.cancelled_by = 'candidate' then
		perform public.training_notify(
			v_training.center_id,
			'training_booking_update',
			'Inscription annulée',
			coalesce(v_candidate, 'Un candidat') || ' a annulé son inscription à « '
				|| v_training.title || ' » (' || v_dates || ').',
			'training_booking', new.id,
			v_meta || jsonb_build_object('audience', 'center')
		);
	elsif new.status = 'cancelled' then
		-- Annulation par le centre ou session annulée
		perform public.training_notify(
			new.candidate_id,
			'training_booking_update',
			'Inscription annulée',
			'Votre inscription à « ' || v_training.title || ' » (' || v_dates
				|| ') a été annulée par le centre.',
			'training_booking', new.id,
			v_meta || jsonb_build_object('audience', 'candidate')
		);
	end if;
	return new;
end;
$$;

drop trigger if exists notify_booking on public.training_bookings;
create trigger notify_booking after insert or update of status on public.training_bookings
	for each row execute function public.training_bookings_notify();

commit;
