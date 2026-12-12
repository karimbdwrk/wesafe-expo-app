-- =============================================================================
-- Offres de formateur ouvertes à toutes les offres d'abonnement centre
--
-- Avant : publication réservée à Premium (center_plan_can_recruit).
-- Maintenant : quota d'offres publiées sur 30 jours glissants
--   center_standard  3
--   center_plus      10
--   center_premium   illimité
--
-- Chaque publication est journalisée (trainer_job_offer_publications) : clôturer
-- ou supprimer une offre ne rend pas de place avant 30 jours. Republier une
-- offre déjà publiée dans les 30 derniers jours ne consomme pas de place.
-- Migration idempotente.
-- =============================================================================

-- 1. Quota par offre
create or replace function public.center_plan_max_trainer_offers(p_plan text)
returns integer
language sql
immutable
as $$
	select case p_plan
		when 'center_premium' then null
		when 'center_plus' then 10
		else 3
	end;
$$;

-- Toutes les offres peuvent recruter (dans la limite du quota)
create or replace function public.center_plan_can_recruit(p_plan text)
returns boolean
language sql
immutable
as $$
	select true;
$$;

-- 2. Journal des publications (lu uniquement par les fonctions SECURITY DEFINER)
create table if not exists public.trainer_job_offer_publications (
	id uuid primary key default gen_random_uuid(),
	center_id uuid not null references public.training_centers (id) on delete cascade,
	-- Pas de clé étrangère : la publication reste comptée si l'offre est supprimée
	offer_id uuid not null,
	published_at timestamptz not null default now()
);

create index if not exists trainer_job_offer_publications_center_idx
	on public.trainer_job_offer_publications (center_id, published_at desc);

alter table public.trainer_job_offer_publications enable row level security;
revoke all on public.trainer_job_offer_publications from anon, authenticated;

-- Reprise des offres déjà publiées dans les 30 derniers jours
insert into public.trainer_job_offer_publications (center_id, offer_id, published_at)
select o.center_id, o.id, o.published_at
from public.trainer_job_offers o
where o.published_at is not null
	and o.published_at > now() - interval '30 days'
	and not exists (
		select 1 from public.trainer_job_offer_publications p where p.offer_id = o.id
	);

-- Offres distinctes publiées par un centre sur 30 jours glissants
create or replace function public.center_trainer_offers_30d(p_center uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
	select count(distinct offer_id)::integer
	from public.trainer_job_offer_publications
	where center_id = p_center and published_at > now() - interval '30 days';
$$;

revoke execute on function public.center_trainer_offers_30d(uuid) from public, anon, authenticated;

-- 3. Contrôle à la publication (remplace le contrôle Premium de la phase 7)
create or replace function public.trainer_job_offers_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_max integer;
	v_recent boolean;
begin
	if new.status <> 'published'
		or (tg_op = 'UPDATE' and old.status = 'published') then
		return new;
	end if;

	-- Offre déjà publiée dans les 30 derniers jours : pas de nouvelle place
	select exists (
		select 1 from public.trainer_job_offer_publications
		where offer_id = new.id and published_at > now() - interval '30 days'
	) into v_recent;

	if not v_recent and not public.is_wesafe_admin() then
		v_max := public.center_plan_max_trainer_offers(public.center_plan_of(new.center_id));
		if v_max is not null
			and public.center_trainer_offers_30d(new.center_id) >= v_max then
			raise exception 'Limite de votre abonnement : % offres de formateur publiées sur 30 jours glissants. Passez à une offre supérieure ou attendez qu''une place se libère.', v_max
				using errcode = 'P0001';
		end if;
	end if;

	insert into public.trainer_job_offer_publications (center_id, offer_id)
	values (new.center_id, new.id);
	return new;
end;
$$;

drop trigger if exists plan_limit on public.trainer_job_offers;
create trigger plan_limit before insert or update of status on public.trainer_job_offers
	for each row execute function public.trainer_job_offers_plan_limit();

-- 4. Utilisation de l'abonnement : ajoute le quota d'offres de formateur
-- (le type de retour change : la fonction doit être recréée)
drop function if exists public.center_subscription_usage();

create function public.center_subscription_usage()
returns table (
	plan text,
	active_sessions integer,
	max_sessions integer,
	active_trainers integer,
	max_trainers integer,
	can_recruit boolean,
	trainer_offers_30d integer,
	max_trainer_offers integer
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
		public.center_plan_can_recruit(public.center_plan_of(auth.uid())),
		public.center_trainer_offers_30d(auth.uid()),
		public.center_plan_max_trainer_offers(public.center_plan_of(auth.uid()))
	where public.account_is_training_center(auth.uid());
$$;

revoke execute on function public.center_subscription_usage() from public, anon;
grant execute on function public.center_subscription_usage() to authenticated;
