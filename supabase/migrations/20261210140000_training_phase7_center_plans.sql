-- =============================================================================
-- WeSafe — Phase 7 : abonnements des centres de formation
--
-- training_centers.subscription_status est mis à jour uniquement côté serveur
-- (webhook Stripe du dashboard web) : la garde du centre l'interdit à l'app.
--
--   center_standard  gratuit   3 sessions actives, 3 formateurs rattachés
--   center_plus      39 €/mois 15 sessions, 15 formateurs, rappels J-7 / J-1
--   center_premium   79 €/mois illimité + recrutement de formateurs
--                              + mise en avant dans le catalogue
--
-- Session active = session programmée, pas encore terminée, d'une formation
-- publiée. Les limites ne portent jamais sur les réservations.
-- Après un passage à une offre inférieure, rien n'est retiré : seules les
-- nouvelles publications / rattachements sont bloqués au-delà de la limite.
--
-- Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Limites par offre (null = illimité)
-- -----------------------------------------------------------------------------
create or replace function public.center_plan_max_sessions(p_plan text)
returns integer
language sql
immutable
as $$
	select case p_plan
		when 'center_premium' then null
		when 'center_plus' then 15
		else 3
	end;
$$;

create or replace function public.center_plan_max_trainers(p_plan text)
returns integer
language sql
immutable
as $$
	select case p_plan
		when 'center_premium' then null
		when 'center_plus' then 15
		else 3
	end;
$$;

create or replace function public.center_plan_can_recruit(p_plan text)
returns boolean
language sql
immutable
as $$
	select p_plan = 'center_premium';
$$;

create or replace function public.center_plan_of(p_center uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(
		(select subscription_status from public.training_centers where id = p_center),
		'center_standard'
	);
$$;

-- -----------------------------------------------------------------------------
-- 2. Compteurs
-- -----------------------------------------------------------------------------
create or replace function public.center_active_sessions(p_center uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
	select count(*)::integer
	from public.training_sessions s
	join public.trainings t on t.id = s.training_id
	where t.center_id = p_center
		and t.status = 'published'
		and s.status = 'scheduled'
		and s.end_date >= current_date;
$$;

create or replace function public.center_active_trainers(p_center uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
	select count(*)::integer
	from public.center_trainers
	where center_id = p_center and status = 'active';
$$;

-- Utilisation de l'abonnement du centre connecté (écran Abonnement)
create or replace function public.center_subscription_usage()
returns table (
	plan text,
	active_sessions integer,
	max_sessions integer,
	active_trainers integer,
	max_trainers integer,
	can_recruit boolean
)
language sql
stable
security definer
set search_path = public
as $$
	select
		public.center_plan_of(auth.uid()),
		public.center_active_sessions(auth.uid()),
		public.center_plan_max_sessions(public.center_plan_of(auth.uid())),
		public.center_active_trainers(auth.uid()),
		public.center_plan_max_trainers(public.center_plan_of(auth.uid())),
		public.center_plan_can_recruit(public.center_plan_of(auth.uid()))
	where public.account_is_training_center(auth.uid());
$$;

revoke execute on function public.center_subscription_usage() from public, anon;
grant execute on function public.center_subscription_usage() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Contrôle des limites (triggers)
-- Les messages commencent par « Limite de votre abonnement » : l'app les
-- reconnaît pour proposer l'écran Abonnement. Seul un admin WeSafe y échappe
-- (pas training_is_privileged : les RPC SECURITY DEFINER passeraient outre).
-- -----------------------------------------------------------------------------

-- 3.1 Nouvelle session sur une formation publiée
create or replace function public.training_sessions_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_center uuid;
	v_max integer;
begin
	if public.is_wesafe_admin() or new.status <> 'scheduled' or new.end_date < current_date then
		return new;
	end if;
	if tg_op = 'UPDATE' and old.status = 'scheduled' and old.end_date >= current_date then
		return new; -- déjà comptée
	end if;

	select t.center_id into v_center
	from public.trainings t
	where t.id = new.training_id and t.status = 'published';
	if v_center is null then
		return new; -- brouillon : ne compte pas
	end if;

	v_max := public.center_plan_max_sessions(public.center_plan_of(v_center));
	if v_max is not null and public.center_active_sessions(v_center) >= v_max then
		raise exception 'Limite de votre abonnement : % sessions actives au maximum. Passez à une offre supérieure pour en ajouter.', v_max
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_limit on public.training_sessions;
create trigger plan_limit before insert or update of status, end_date on public.training_sessions
	for each row execute function public.training_sessions_plan_limit();

-- 3.2 Publication d'une formation : ses sessions à venir entrent dans le compte
create or replace function public.trainings_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_max integer;
	v_added integer;
begin
	if public.is_wesafe_admin() or new.status <> 'published'
		or (tg_op = 'UPDATE' and old.status = 'published') then
		return new;
	end if;

	v_max := public.center_plan_max_sessions(public.center_plan_of(new.center_id));
	if v_max is null then
		return new;
	end if;

	select count(*)::integer into v_added
	from public.training_sessions
	where training_id = new.id and status = 'scheduled' and end_date >= current_date;

	if public.center_active_sessions(new.center_id) + v_added > v_max then
		raise exception 'Limite de votre abonnement : % sessions actives au maximum. Passez à une offre supérieure pour publier cette formation.', v_max
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_limit on public.trainings;
create trigger plan_limit before insert or update of status on public.trainings
	for each row execute function public.trainings_plan_limit();

-- 3.3 Rattachement d'un formateur (invitation acceptée, recrutement, admin)
create or replace function public.center_trainers_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_max integer;
begin
	if public.is_wesafe_admin() or new.status <> 'active'
		or (tg_op = 'UPDATE' and old.status = 'active') then
		return new;
	end if;
	v_max := public.center_plan_max_trainers(public.center_plan_of(new.center_id));
	if v_max is not null and public.center_active_trainers(new.center_id) >= v_max then
		raise exception 'Limite de votre abonnement : % formateurs rattachés au maximum. Le centre doit passer à une offre supérieure.', v_max
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_limit on public.center_trainers;
create trigger plan_limit before insert or update of status on public.center_trainers
	for each row execute function public.center_trainers_plan_limit();

-- 3.4 Invitation : refusée d'emblée si la limite de formateurs est atteinte
create or replace function public.trainer_invitations_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_max integer;
begin
	if public.is_wesafe_admin() then
		return new;
	end if;
	v_max := public.center_plan_max_trainers(public.center_plan_of(new.center_id));
	if v_max is not null and public.center_active_trainers(new.center_id) >= v_max then
		raise exception 'Limite de votre abonnement : % formateurs rattachés au maximum. Passez à une offre supérieure pour inviter un formateur.', v_max
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_limit on public.trainer_invitations;
create trigger plan_limit before insert on public.trainer_invitations
	for each row execute function public.trainer_invitations_plan_limit();

-- 3.5 Recrutement de formateurs : publication réservée à Premium
create or replace function public.trainer_job_offers_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if public.is_wesafe_admin() or new.status <> 'published'
		or (tg_op = 'UPDATE' and old.status = 'published') then
		return new;
	end if;
	if not public.center_plan_can_recruit(public.center_plan_of(new.center_id)) then
		raise exception 'Limite de votre abonnement : le recrutement de formateurs est réservé à l''offre Premium.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_limit on public.trainer_job_offers;
create trigger plan_limit before insert or update of status on public.trainer_job_offers
	for each row execute function public.trainer_job_offers_plan_limit();

-- -----------------------------------------------------------------------------
-- 4. Rappels J-7 / J-1 aux inscrits confirmés (centres Plus et Premium)
-- -----------------------------------------------------------------------------
create or replace function public.remind_training_sessions()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	r record;
begin
	for r in
		select b.id as booking_id, b.candidate_id, t.id as training_id, t.title,
			s.start_date, s.schedule_details, s.start_date - current_date as days_left,
			c.name as center_name
		from public.training_bookings b
		join public.training_sessions s on s.id = b.session_id
		join public.trainings t on t.id = s.training_id
		join public.training_centers c on c.id = t.center_id
		where b.status = 'confirmed'
			and s.status = 'scheduled'
			and s.start_date - current_date in (7, 1)
			and c.subscription_status in ('center_plus', 'center_premium')
	loop
		perform public.training_notify(
			r.candidate_id,
			'training_session_reminder',
			case when r.days_left = 1 then 'Votre formation commence demain'
				else 'Votre formation commence dans 7 jours' end,
			'« ' || r.title || ' » chez ' || coalesce(r.center_name, 'votre centre')
				|| ', le ' || to_char(r.start_date, 'DD/MM/YYYY')
				|| coalesce(' (' || r.schedule_details || ')', '') || '.',
			'training_booking',
			r.booking_id,
			jsonb_build_object('audience', 'candidate', 'training_id', r.training_id)
		);
	end loop;
end;
$$;

revoke execute on function public.remind_training_sessions() from public, anon, authenticated;

select cron.schedule(
	'remind-training-sessions',
	'0 8 * * *',
	$$select public.remind_training_sessions()$$
);

commit;
