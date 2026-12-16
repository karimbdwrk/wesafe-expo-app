-- =============================================================================
-- Offres d'une entreprise bloquée ou supprimée : masquées et fermées
-- =============================================================================
-- Une entreprise passe en company_status 'suspended' (bloquée / suspendue par
-- l'administration, voir /api/admin/accounts du dashboard) ou 'deleted'
-- (suppression du compte). Ses offres ne doivent plus apparaître nulle part
-- (app, site, sitemap), sans toucher aux offres elles-mêmes : elles réapparaissent
-- au déblocage ou à la restauration.
--
-- 1. Politique RLS *restrictive* sur la lecture de jobs : elle s'ajoute (ET) aux
--    politiques existantes, définies côté projet Supabase hors migration, sans
--    les remplacer. Une offre reste lisible par :
--      - tout le monde si l'entreprise n'est ni suspendue ni supprimée ;
--      - l'entreprise elle-même et les admins WeSafe ;
--      - un candidat qui y a déjà postulé (historique de candidatures, contrats).
--    La clé service role (webhook Stripe, routes API du site) n'est pas concernée.
-- 2. Plus de nouvelle candidature sur une offre d'une entreprise bloquée ou
--    supprimée (en plus de la règle « offre publiée » de 20270102090000).
-- Idempotente : peut être rejouée.
-- =============================================================================

-- 1. Lecture des offres
create or replace function public.can_view_company_job(p_job uuid, p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select
		coalesce(
			(select coalesce(c.company_status, '') not in ('suspended', 'deleted')
			 from public.companies c where c.id = p_company),
			true
		)
		or p_company = auth.uid()
		or public.is_wesafe_admin()
		or exists (
			select 1 from public.applications a
			where a.job_id = p_job and a.candidate_id = auth.uid()
		);
$$;

revoke all on function public.can_view_company_job(uuid, uuid) from public;
grant execute on function public.can_view_company_job(uuid, uuid) to anon, authenticated;

drop policy if exists "Offres : masquées si l'entreprise est bloquée ou supprimée" on public.jobs;
create policy "Offres : masquées si l'entreprise est bloquée ou supprimée"
	on public.jobs
	as restrictive
	for select
	to anon, authenticated
	using (public.can_view_company_job(id, company_id));

-- 2. Candidatures : offre publiée d'une entreprise ni bloquée ni supprimée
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

	if exists (
		select 1 from public.jobs j
		join public.companies c on c.id = j.company_id
		where j.id = new.job_id and c.company_status in ('suspended', 'deleted')
	) then
		raise exception 'Cette offre n''est plus disponible.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;
