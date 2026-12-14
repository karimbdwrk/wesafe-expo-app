-- Fin de la lecture publique de profiles, notifications, wishlists et procards.
--
-- Avant : une policy « lecture pour tous » (qual true, rôle public) rendait ces
-- tables lisibles SANS connexion avec la clé anon : numéro de sécurité sociale,
-- date de naissance, adresse, téléphone, email, liens de signature de tous les
-- candidats, et le contenu des notifications de tout le monde.
--
-- Après : un profil n'est lisible que par
--   - le candidat lui-même et les admins WeSafe ;
--   - une entreprise en relation : candidature reçue, contrat, contact enregistré
--     (profilelist) ou QR code scanné depuis moins de 24 h (profile_view_grants,
--     écrit par l'Edge Function verify-qr-token) ;
--   - un centre de formation : inscrit à une session (policy existante
--     center_has_booking_from), formateur rattaché ou invité, candidat à une
--     offre de formateur du centre.
-- Le profil public d'un candidat (is_public) passe par la RPC
-- public_candidate_profile(), sans coordonnées : inchangé.
--
-- Idempotente.

-- -----------------------------------------------------------------------------
-- 1. Droits de lecture temporaires après un scan de QR code
-- -----------------------------------------------------------------------------
create table if not exists public.profile_view_grants (
	viewer_id uuid not null references auth.users (id) on delete cascade,
	candidate_id uuid not null references public.profiles (id) on delete cascade,
	expires_at timestamptz not null,
	created_at timestamptz not null default now(),
	primary key (viewer_id, candidate_id)
);

alter table public.profile_view_grants enable row level security;
revoke all on public.profile_view_grants from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Qui peut lire un profil (security definer : évite la récursion des RLS)
-- -----------------------------------------------------------------------------
create or replace function public.can_read_profile(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select auth.uid() is not null and (
		p_id = auth.uid()
		or public.is_wesafe_admin()
		-- Entreprise : candidature reçue (colonne company_id ou offre de l'entreprise)
		or exists (
			select 1 from public.applications a
			left join public.jobs j on j.id = a.job_id
			where a.candidate_id = p_id
				and (a.company_id = auth.uid() or j.company_id = auth.uid())
		)
		or exists (
			select 1 from public.contracts c
			where c.candidate_id = p_id and c.company_id = auth.uid()
		)
		or exists (
			select 1 from public.profilelist pl
			where pl.candidate_id = p_id and pl.company_id = auth.uid()
		)
		or exists (
			select 1 from public.profile_view_grants g
			where g.candidate_id = p_id and g.viewer_id = auth.uid() and g.expires_at > now()
		)
		-- Centre de formation : formateur rattaché (quel que soit le statut)
		or exists (
			select 1 from public.center_trainers ct
			where ct.trainer_id = p_id and ct.center_id = auth.uid()
		)
		-- Centre : formateur invité (invitation par email)
		or exists (
			select 1 from public.trainer_invitations ti
			join public.profiles p on p.id = p_id
			where ti.center_id = auth.uid() and lower(ti.email) = lower(p.email)
		)
		-- Centre : candidat à une de ses offres de formateur
		or exists (
			select 1 from public.trainer_job_applications tja
			join public.trainer_job_offers o on o.id = tja.offer_id
			where tja.candidate_id = p_id and o.center_id = auth.uid()
		)
	);
$$;

revoke execute on function public.can_read_profile(uuid) from public, anon;
grant execute on function public.can_read_profile(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. profiles
-- -----------------------------------------------------------------------------
drop policy if exists "Allow read access to all" on public.profiles;

drop policy if exists "Profils : lisibles par les personnes en relation" on public.profiles;
create policy "Profils : lisibles par les personnes en relation"
	on public.profiles for select
	to authenticated
	using (public.can_read_profile(id));

-- -----------------------------------------------------------------------------
-- 4. notifications : chacun lit les siennes (policies existantes conservées :
--    destinataire, auteur, super admin)
-- -----------------------------------------------------------------------------
drop policy if exists "Enable read access for all users" on public.notifications;

-- -----------------------------------------------------------------------------
-- 5. wishlists : le candidat (policy existante) et l'entreprise de l'offre
-- -----------------------------------------------------------------------------
drop policy if exists "Enable read access for all users" on public.wishlists;

drop policy if exists "Favoris : lisibles par l'entreprise de l'offre" on public.wishlists;
create policy "Favoris : lisibles par l'entreprise de l'offre"
	on public.wishlists for select
	to authenticated
	using (exists (
		select 1 from public.jobs j
		where j.id = wishlists.job_id and j.company_id = auth.uid()
	));

-- -----------------------------------------------------------------------------
-- 6. procards (ancienne table, plus utilisée par l'app) : propriétaire et admins
-- -----------------------------------------------------------------------------
drop policy if exists "Enable read access for all users" on public.procards;

drop policy if exists "Cartes pro : lisibles par le propriétaire" on public.procards;
create policy "Cartes pro : lisibles par le propriétaire"
	on public.procards for select
	to authenticated
	using (profile_id = auth.uid() or public.is_wesafe_admin());
