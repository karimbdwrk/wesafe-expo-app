-- =============================================================================
-- Quotas des formules dans une table unique (plan_limits) + quota d'offres des
-- entreprises appliqué en base.
--
-- Source : grille du site wesafe-dashboard/src/lib/billing/plans.ts. Les
-- valeurs ci-dessous doivent y être identiques (contrôle : `npm run check:plans`
-- dans wesafe-dashboard). null = illimité.
--
-- 1. plan_limits : lisible par tous, écrite uniquement par le service role.
-- 2. Les limites des centres (sessions actives, formateurs rattachés, offres
--    de formateur sur 30 jours) lisent la table : mêmes fonctions, mêmes valeurs.
-- 3. Entreprises : jusqu'ici, le quota d'offres (3 / 10 / illimité sur 30 jours
--    glissants) n'était contrôlé que par le site. Il est maintenant appliqué
--    par un trigger sur jobs, comme pour les offres de formateur :
--      • chaque publication est journalisée (job_publications) ; archiver ou
--        supprimer une offre ne rend pas de place avant 30 jours ;
--      • republier une offre déjà publiée dans les 30 derniers jours ne
--        consomme pas de place ; un brouillon n'en consomme pas ;
--      • serveur et admins non limités ; refus P0001 « Limite de votre abonnement : … ».
--    Compteur pour l'affichage : RPC company_job_quota().
-- Idempotente.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Table des quotas
-- -----------------------------------------------------------------------------
create table if not exists public.plan_limits (
	plan_key text primary key,
	account_type text not null check (account_type in ('company', 'center')),
	max_jobs_30d integer check (max_jobs_30d >= 0),
	max_active_sessions integer check (max_active_sessions >= 0),
	max_trainers integer check (max_trainers >= 0),
	max_trainer_offers_30d integer check (max_trainer_offers_30d >= 0),
	-- Crédits Last Minute remis à ce nombre chaque mois d'abonnement (registre : migration suivante)
	monthly_last_minute_credits integer not null default 0 check (monthly_last_minute_credits >= 0),
	updated_at timestamptz not null default now()
);

alter table public.plan_limits enable row level security;

drop policy if exists plan_limits_read on public.plan_limits;
create policy plan_limits_read on public.plan_limits for select to anon, authenticated using (true);

revoke insert, update, delete, truncate on public.plan_limits from anon, authenticated;
grant select on public.plan_limits to anon, authenticated;

insert into public.plan_limits
	(plan_key, account_type, max_jobs_30d, max_active_sessions, max_trainers, max_trainer_offers_30d, monthly_last_minute_credits)
values
	('standard',        'company', 3,    null, null, null, 0),
	('standard_plus',   'company', 10,   null, null, null, 0),
	('premium',         'company', null, null, null, null, 5),
	('center_standard', 'center',  null, 3,    3,    3,    0),
	('center_plus',     'center',  null, 15,   15,   10,   0),
	('center_premium',  'center',  null, null, null, null, 0)
on conflict (plan_key) do update set
	account_type = excluded.account_type,
	max_jobs_30d = excluded.max_jobs_30d,
	max_active_sessions = excluded.max_active_sessions,
	max_trainers = excluded.max_trainers,
	max_trainer_offers_30d = excluded.max_trainer_offers_30d,
	monthly_last_minute_credits = excluded.monthly_last_minute_credits,
	updated_at = now();

-- -----------------------------------------------------------------------------
-- 2. Limites des centres lues dans la table (formule inconnue = Standard)
-- -----------------------------------------------------------------------------
create or replace function public.center_plan_max_sessions(p_plan text)
returns integer
language sql
stable
set search_path = public
as $$
	select case
		when exists (select 1 from public.plan_limits where plan_key = coalesce(p_plan, '') and account_type = 'center')
			then (select max_active_sessions from public.plan_limits where plan_key = p_plan)
		else (select max_active_sessions from public.plan_limits where plan_key = 'center_standard')
	end;
$$;

create or replace function public.center_plan_max_trainers(p_plan text)
returns integer
language sql
stable
set search_path = public
as $$
	select case
		when exists (select 1 from public.plan_limits where plan_key = coalesce(p_plan, '') and account_type = 'center')
			then (select max_trainers from public.plan_limits where plan_key = p_plan)
		else (select max_trainers from public.plan_limits where plan_key = 'center_standard')
	end;
$$;

create or replace function public.center_plan_max_trainer_offers(p_plan text)
returns integer
language sql
stable
set search_path = public
as $$
	select case
		when exists (select 1 from public.plan_limits where plan_key = coalesce(p_plan, '') and account_type = 'center')
			then (select max_trainer_offers_30d from public.plan_limits where plan_key = p_plan)
		else (select max_trainer_offers_30d from public.plan_limits where plan_key = 'center_standard')
	end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Quota d'offres des entreprises
-- -----------------------------------------------------------------------------
-- Offres publiables sur 30 jours (null = illimité ; formule inconnue = Standard)
create or replace function public.company_plan_max_jobs(p_plan text)
returns integer
language sql
stable
set search_path = public
as $$
	select case
		when exists (select 1 from public.plan_limits where plan_key = coalesce(p_plan, '') and account_type = 'company')
			then (select max_jobs_30d from public.plan_limits where plan_key = p_plan)
		else (select max_jobs_30d from public.plan_limits where plan_key = 'standard')
	end;
$$;

-- Journal des publications (lu uniquement par les fonctions SECURITY DEFINER).
-- Pas de clé étrangère vers jobs : la publication reste comptée si l'offre est
-- supprimée. Supprimée avec l'entreprise (comptes de démo réinitialisés).
create table if not exists public.job_publications (
	id uuid primary key default gen_random_uuid(),
	company_id uuid not null references public.companies (id) on delete cascade,
	job_id uuid not null,
	published_at timestamptz not null default now()
);

create index if not exists job_publications_company_idx
	on public.job_publications (company_id, published_at desc);
create index if not exists job_publications_job_idx
	on public.job_publications (job_id, published_at desc);

alter table public.job_publications enable row level security;
revoke all on public.job_publications from anon, authenticated;

-- Reprise : offres publiées créées dans les 30 derniers jours (règle suivie
-- jusqu'ici par le site : date de création de l'offre)
insert into public.job_publications (company_id, job_id, published_at)
select j.company_id, j.id, j.created_at
from public.jobs j
where j.status = 'published'
	and j.company_id is not null
	and j.created_at > now() - interval '30 days'
	and exists (select 1 from public.companies c where c.id = j.company_id)
	and not exists (select 1 from public.job_publications p where p.job_id = j.id);

-- Compteur d'une entreprise : places prises sur 30 jours, date de la prochaine place libre
create or replace function public.company_job_usage(p_company uuid)
returns table (plan text, max_jobs integer, used integer, next_free_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
	with pub as (
		select job_id, max(published_at) as published_at
		from public.job_publications
		where company_id = p_company and published_at > now() - interval '30 days'
		group by job_id
	),
	c as (
		select coalesce(subscription_status, 'standard') as plan from public.companies where id = p_company
	)
	select
		c.plan,
		public.company_plan_max_jobs(c.plan),
		(select count(*)::integer from pub),
		(select min(published_at) + interval '30 days' from pub)
	from c;
$$;

revoke execute on function public.company_job_usage(uuid) from public, anon, authenticated;

-- Pour l'entreprise connectée (site et app)
create or replace function public.company_job_quota()
returns table (plan text, max_jobs integer, used integer, next_free_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
	select * from public.company_job_usage(auth.uid());
$$;

revoke execute on function public.company_job_quota() from public, anon;
grant execute on function public.company_job_quota() to authenticated;

-- Contrôle et journal d'une publication (appelée uniquement par le trigger des offres)
create or replace function public.job_check_publication_quota(p_company uuid, p_job uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	v_usage record;
begin
	if pg_trigger_depth() = 0 then
		raise exception 'Appel réservé aux offres.' using errcode = '42501';
	end if;

	-- Une seule publication à la fois par entreprise (pas de dépassement en parallèle)
	perform pg_advisory_xact_lock(hashtextextended('job_quota:' || p_company::text, 0));

	-- Republication d'une offre déjà comptée sur la période : pas de nouvelle place
	if exists (
		select 1 from public.job_publications
		where job_id = p_job and published_at > now() - interval '30 days'
	) then
		return;
	end if;

	select * into v_usage from public.company_job_usage(p_company);
	if v_usage.max_jobs is not null and v_usage.used >= v_usage.max_jobs then
		raise exception 'Limite de votre abonnement : % offre% publiée% sur 30 jours glissants. Une place se libère le %, ou passez à une formule supérieure.',
			v_usage.max_jobs,
			case when v_usage.max_jobs > 1 then 's' else '' end,
			case when v_usage.max_jobs > 1 then 's' else '' end,
			to_char(v_usage.next_free_at at time zone 'Europe/Paris', 'DD/MM/YYYY')
			using errcode = 'P0001';
	end if;

	insert into public.job_publications (company_id, job_id) values (p_company, p_job);
end;
$$;

revoke execute on function public.job_check_publication_quota(uuid, uuid) from public, anon;
grant execute on function public.job_check_publication_quota(uuid, uuid) to authenticated;

-- Trigger (droits de l'appelant : training_is_privileged() doit voir le vrai rôle)
create or replace function public.jobs_publication_quota()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if new.status is distinct from 'published' or new.company_id is null then
		return new;
	end if;
	if tg_op = 'UPDATE' and old.status = 'published' then
		return new;
	end if;
	-- Serveur ou admin : pas de limite ni de journal
	if public.training_is_privileged() then
		return new;
	end if;
	perform public.job_check_publication_quota(new.company_id, new.id);
	return new;
end;
$$;

-- Nom choisi pour passer avant le débit du crédit Last Minute (ordre alphabétique)
drop trigger if exists job_quota on public.jobs;
create trigger job_quota before insert or update of status on public.jobs
	for each row execute function public.jobs_publication_quota();

commit;
