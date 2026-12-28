-- =============================================================================
-- Remise en ligne d'une offre archivée = nouvelle publication
-- =============================================================================
-- 1. Dates tenues par la base (non modifiables par un client) :
--      • jobs.archived_at : dernier archivage ;
--      • jobs.last_published_at : dernière mise en ligne.
-- 2. Quota d'offres (migration 20270204090000) : une publication faite avant le
--    dernier archivage ne compte plus pour « republier sans consommer » ; remettre
--    en ligne une offre archivée prend donc une nouvelle place sur 30 jours (y
--    compris en passant par un brouillon). Le compteur compte les publications,
--    plus les offres distinctes (même résultat jusqu'ici : une republication
--    gratuite n'ajoute pas de ligne).
-- 3. Last Minute (migration 20270115090000) : archiver remet last_minute_charged
--    à false, la remise en ligne consomme un nouveau crédit (refus P0001 sans
--    crédit ; paiement à l'unité possible, le webhook republie l'offre). Une
--    Last Minute dont la date de début est passée ne peut pas être (re)publiée.
--    Visibilité : 7 jours après la dernière mise en ligne (et non plus après la
--    création).
-- Serveur et admins : inchangé (pas de quota ni de débit).
-- Données : offres déjà archivées → archived_at = dernière modification ;
-- Last Minute archivées → last_minute_charged = false. Rien n'est supprimé.
-- Idempotente.
-- =============================================================================

begin;

alter table public.jobs
	add column if not exists archived_at timestamptz,
	add column if not exists last_published_at timestamptz;

-- -----------------------------------------------------------------------------
-- 1. Dates d'archivage et de mise en ligne
-- -----------------------------------------------------------------------------
create or replace function public.jobs_publication_dates()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	-- Client : dates non modifiables
	if not public.training_is_privileged() then
		if tg_op = 'INSERT' then
			new.archived_at := null;
			new.last_published_at := null;
		else
			new.archived_at := old.archived_at;
			new.last_published_at := old.last_published_at;
		end if;
	end if;

	if new.status = 'archived' and (tg_op = 'INSERT' or old.status is distinct from 'archived') then
		new.archived_at := now();
	end if;
	if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
		new.last_published_at := now();
	end if;
	return new;
end;
$$;

drop trigger if exists job_publication_dates on public.jobs;
create trigger job_publication_dates before insert or update on public.jobs
	for each row execute function public.jobs_publication_dates();

-- Offres déjà archivées : date de leur dernière modification
update public.jobs
set archived_at = coalesce(updated_at, created_at, now())
where status = 'archived' and archived_at is null;

-- -----------------------------------------------------------------------------
-- 2. Quota : publications comptées, remise en ligne = nouvelle place
-- -----------------------------------------------------------------------------
create or replace function public.company_job_usage(p_company uuid)
returns table (plan text, max_jobs integer, used integer, next_free_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
	with pub as (
		select published_at
		from public.job_publications
		where company_id = p_company and published_at > now() - interval '30 days'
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

	-- Republication d'une offre déjà comptée sur la période, sans archivage depuis :
	-- pas de nouvelle place (archived_at lu sur la ligne avant la mise à jour)
	if exists (
		select 1 from public.job_publications p
		where p.job_id = p_job
			and p.published_at > now() - interval '30 days'
			and p.published_at > coalesce(
				(select j.archived_at from public.jobs j where j.id = p_job), '-infinity'::timestamptz)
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

-- -----------------------------------------------------------------------------
-- 3. Last Minute : nouveau crédit à chaque remise en ligne
-- -----------------------------------------------------------------------------
create or replace function public.jobs_last_minute_credit()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	-- Archivée : la prochaine mise en ligne consommera un nouveau crédit
	if new.status = 'archived' then
		new.last_minute_charged := false;
		return new;
	end if;

	-- Serveur ou admin : Last Minute payé autrement (Stripe à l'unité, offert)
	if public.training_is_privileged() then
		if coalesce(new."isLastMinute", false) then
			new.last_minute_charged := true;
		end if;
		return new;
	end if;

	-- Champ non modifiable par l'entreprise
	if tg_op = 'INSERT' then
		new.last_minute_charged := false;
	else
		new.last_minute_charged := old.last_minute_charged;
	end if;

	-- Débit à la mise en ligne en Last Minute (pas pour un brouillon)
	if coalesce(new."isLastMinute", false)
		and new.status = 'published'
		and not new.last_minute_charged then
		if new.start_date is not null and new.start_date < (now() at time zone 'Europe/Paris')::date then
			raise exception 'La date de début de cette offre Last Minute est passée : modifiez-la avant de la mettre en ligne.'
				using errcode = 'P0001';
		end if;
		perform public.job_charge_last_minute_credit(new.company_id, new.id, new.title);
		new.last_minute_charged := true;
	end if;
	return new;
end;
$$;

-- Last Minute déjà archivées : remise en ligne payante, comme les suivantes
update public.jobs
set last_minute_charged = false
where status = 'archived' and "isLastMinute" and last_minute_charged;

-- Visibilité d'une Last Minute : 7 jours après la dernière mise en ligne
create or replace function public.is_listed(j public.jobs)
returns boolean
language sql
stable
set search_path = public
as $$
	select not coalesce(j."isLastMinute", false)
		or (
			coalesce(j.last_published_at, j.created_at) >= now() - interval '7 days'
			and (
				j.start_date is null
				or j.start_date >= (now() at time zone 'Europe/Paris')::date
			)
		);
$$;

grant execute on function public.is_listed(public.jobs) to anon, authenticated;

commit;
