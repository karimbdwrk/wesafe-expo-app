-- =============================================================================
-- Offres : jobs.status devient la seule source de vérité (draft | published |
-- archived) et les candidatures ne sont acceptées que sur une offre publiée
-- =============================================================================
-- 1. Reprise : une offre marquée is_archived passe en status = 'archived'.
-- 2. Synchronisation temporaire de is_archived pour les versions de l'app
--    antérieures à 2.1.1, qui lisent et écrivent encore cette colonne :
--    - une ancienne app qui archive (is_archived = true) passe status à 'archived' ;
--    - is_archived reflète toujours status = 'archived'.
--    Quand plus personne n'utilise une version < 2.1.1, supprimer la colonne :
--      drop trigger if exists jobs_sync_is_archived on public.jobs;
--      drop function if exists public.jobs_sync_is_archived();
--      alter table public.jobs drop column if exists is_archived;
-- 3. Blocage en base des candidatures sur une offre non publiée (brouillon ou
--    archivée). Les candidatures existantes ne sont pas touchées.
-- Idempotente : peut être rejouée.
-- =============================================================================

-- 1. Reprise des archivages existants
update public.jobs
set status = 'archived'
where is_archived and status is distinct from 'archived';

update public.jobs
set is_archived = (status = 'archived')
where is_archived is distinct from (status = 'archived');

-- 2. Synchronisation is_archived <-> status (compatibilité anciennes versions)
create or replace function public.jobs_sync_is_archived()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	-- Ancienne app : archivage via is_archived sans toucher au statut
	if tg_op = 'UPDATE'
		and new.is_archived is distinct from old.is_archived
		and new.status is not distinct from old.status then
		if new.is_archived then
			new.status := 'archived';
		elsif old.status = 'archived' then
			new.status := 'published';
		end if;
	elsif tg_op = 'INSERT' and coalesce(new.is_archived, false) then
		new.status := 'archived';
	end if;

	new.is_archived := (new.status = 'archived');
	return new;
end;
$$;

drop trigger if exists jobs_sync_is_archived on public.jobs;
create trigger jobs_sync_is_archived
	before insert or update on public.jobs
	for each row execute function public.jobs_sync_is_archived();

-- 3. Candidatures uniquement sur une offre publiée
create or replace function public.applications_block_closed_jobs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if not exists (
		select 1 from public.jobs
		where id = new.job_id and status = 'published'
	) then
		raise exception 'Cette offre n''est plus disponible : elle a été archivée ou retirée.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists applications_block_closed_jobs on public.applications;
create trigger applications_block_closed_jobs
	before insert on public.applications
	for each row execute function public.applications_block_closed_jobs();
