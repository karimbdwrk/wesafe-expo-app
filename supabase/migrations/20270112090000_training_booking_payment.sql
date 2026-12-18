-- Suivi du règlement d'une inscription à une formation.
--   • le centre indique où en est le règlement (à régler, financement en cours,
--     refusé, partiellement réglé, payé, financé) et par quel moyen (candidat,
--     CPF, France Travail, OPCO, employeur, région…), avec une note visible du
--     candidat (n° de dossier, échéance…) ;
--   • le candidat ne peut rien modifier, il est notifié à chaque changement
--     (notification training_booking_update → email via send-training-email,
--     sans redéploiement) ;
--   • chaque changement est historisé dans training_booking_payment_events,
--     lisible par le candidat et le centre de la réservation.
-- Aucun paiement ne passe par l'app : c'est un suivi déclaratif du centre.
-- Idempotent.

begin;

-- -----------------------------------------------------------------------------
-- 1. Colonnes
-- -----------------------------------------------------------------------------
alter table public.training_bookings
	add column if not exists payment_status text not null default 'unpaid',
	add column if not exists payment_method text,
	add column if not exists payment_note text,
	add column if not exists payment_updated_at timestamptz;

alter table public.training_bookings
	drop constraint if exists training_bookings_payment_status_check,
	drop constraint if exists training_bookings_payment_method_check,
	drop constraint if exists training_bookings_payment_method_required,
	drop constraint if exists training_bookings_payment_note_length;

alter table public.training_bookings
	add constraint training_bookings_payment_status_check check (
		payment_status in (
			'unpaid', 'funding_pending', 'funding_refused',
			'partially_paid', 'paid', 'funded'
		)
	),
	add constraint training_bookings_payment_method_check check (
		payment_method is null or payment_method in (
			'self', 'cpf', 'france_travail', 'opco', 'employer', 'region', 'other'
		)
	),
	add constraint training_bookings_payment_method_required check (
		payment_status = 'unpaid' or payment_method is not null
	),
	add constraint training_bookings_payment_note_length check (
		payment_note is null or char_length(payment_note) <= 500
	);

-- -----------------------------------------------------------------------------
-- 2. Libellés (notifications)
-- -----------------------------------------------------------------------------
create or replace function public.booking_payment_status_label(p_status text)
returns text
language sql
immutable
as $$
	select case p_status
		when 'unpaid' then 'À régler'
		when 'funding_pending' then 'Financement en cours'
		when 'funding_refused' then 'Financement refusé'
		when 'partially_paid' then 'Partiellement réglé'
		when 'paid' then 'Payé'
		when 'funded' then 'Financé'
		else p_status
	end;
$$;

create or replace function public.booking_payment_method_label(p_method text)
returns text
language sql
immutable
as $$
	select case p_method
		when 'self' then 'vous-même'
		when 'cpf' then 'CPF'
		when 'france_travail' then 'France Travail'
		when 'opco' then 'OPCO'
		when 'employer' then 'votre employeur'
		when 'region' then 'Région / collectivité'
		when 'other' then 'autre financeur'
		else p_method
	end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Historique
-- -----------------------------------------------------------------------------
create table if not exists public.training_booking_payment_events (
	id uuid primary key default gen_random_uuid(),
	booking_id uuid not null references public.training_bookings (id) on delete cascade,
	payment_status text not null,
	payment_method text,
	note text,
	created_by uuid,
	created_at timestamptz not null default now()
);

create index if not exists training_booking_payment_events_booking_idx
	on public.training_booking_payment_events (booking_id, created_at);

alter table public.training_booking_payment_events enable row level security;

-- Lecture : candidat et centre de la réservation, admins (jamais la démo).
-- Écriture : trigger seul.
drop policy if exists "Règlement réservation : parties" on public.training_booking_payment_events;
create policy "Règlement réservation : parties"
	on public.training_booking_payment_events for select
	to authenticated
	using (
		auth.uid() = public.booking_center_of(booking_id)
		or auth.uid() = public.booking_candidate_of(booking_id)
		or (
			public.is_wesafe_admin()
			and not public.is_demo_id(public.booking_candidate_of(booking_id))
		)
	);

revoke insert, update, delete on public.training_booking_payment_events from anon, authenticated;
grant select on public.training_booking_payment_events to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Garde-fou : seul le centre modifie le règlement
-- -----------------------------------------------------------------------------
create or replace function public.training_bookings_payment_guard()
returns trigger
language plpgsql
as $$
begin
	if new.payment_status is not distinct from old.payment_status
		and new.payment_method is not distinct from old.payment_method
		and new.payment_note is not distinct from old.payment_note then
		new.payment_updated_at := old.payment_updated_at;
		return new;
	end if;

	new.payment_note := nullif(trim(new.payment_note), '');
	new.payment_updated_at := now();

	if public.training_is_privileged() then
		return new;
	end if;

	if auth.uid() is distinct from public.session_center_of(old.session_id) then
		raise exception 'Seul le centre de formation peut modifier le règlement.' using errcode = '42501';
	end if;
	if old.status not in ('pending', 'confirmed') or new.status not in ('pending', 'confirmed') then
		raise exception 'Le règlement ne se modifie que sur une inscription en attente ou confirmée.' using errcode = 'P0001';
	end if;
	return new;
end;
$$;

-- À l'insertion, le candidat ne choisit pas le règlement
create or replace function public.training_bookings_payment_insert()
returns trigger
language plpgsql
as $$
begin
	if not public.training_is_privileged() then
		new.payment_status := 'unpaid';
		new.payment_method := null;
		new.payment_note := null;
		new.payment_updated_at := null;
	end if;
	return new;
end;
$$;

drop trigger if exists payment_guard on public.training_bookings;
create trigger payment_guard before update on public.training_bookings
	for each row execute function public.training_bookings_payment_guard();

drop trigger if exists payment_insert on public.training_bookings;
create trigger payment_insert before insert on public.training_bookings
	for each row execute function public.training_bookings_payment_insert();

-- -----------------------------------------------------------------------------
-- 5. Historique + notification du candidat à chaque changement
-- -----------------------------------------------------------------------------
create or replace function public.training_bookings_payment_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_training public.trainings;
	v_session public.training_sessions;
	v_dates text;
	v_body text;
begin
	if new.payment_status is not distinct from old.payment_status
		and new.payment_method is not distinct from old.payment_method
		and new.payment_note is not distinct from old.payment_note then
		return new;
	end if;

	insert into public.training_booking_payment_events
		(booking_id, payment_status, payment_method, note, created_by)
	values
		(new.id, new.payment_status, new.payment_method, new.payment_note, auth.uid());

	select * into v_session from public.training_sessions where id = new.session_id;
	select * into v_training from public.trainings where id = v_session.training_id;

	v_dates := case
		when v_session.start_date = v_session.end_date
			then 'le ' || to_char(v_session.start_date, 'DD/MM/YYYY')
		else 'du ' || to_char(v_session.start_date, 'DD/MM/YYYY')
			|| ' au ' || to_char(v_session.end_date, 'DD/MM/YYYY')
	end;

	v_body := 'Formation « ' || v_training.title || ' » (' || v_dates || ') : '
		|| public.booking_payment_status_label(new.payment_status)
		|| case
			when new.payment_method is null then ''
			when new.payment_status in ('funding_pending', 'funding_refused', 'funded')
				then ' — financeur : ' || public.booking_payment_method_label(new.payment_method)
			else ' — par ' || public.booking_payment_method_label(new.payment_method)
		end
		|| '.'
		|| coalesce(' Note du centre : ' || new.payment_note, '');

	perform public.training_notify(
		new.candidate_id,
		'training_booking_update',
		'Règlement : ' || lower(public.booking_payment_status_label(new.payment_status)),
		v_body,
		'training_booking',
		new.id,
		jsonb_build_object(
			'training_id', v_training.id,
			'session_id', v_session.id,
			'status', new.status,
			'kind', 'payment',
			'payment_status', new.payment_status,
			'payment_method', new.payment_method,
			'audience', 'candidate'
		)
	);
	return new;
end;
$$;

drop trigger if exists payment_notify on public.training_bookings;
create trigger payment_notify
	after update of payment_status, payment_method, payment_note on public.training_bookings
	for each row execute function public.training_bookings_payment_notify();

commit;
