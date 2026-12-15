-- Lecture des documents pro, des expériences et de la newsletter.
--
-- Avant : tout compte connecté (candidat compris) pouvait lire les cartes
-- CNAPS (avec leur numéro), diplômes, certifications et expériences de tous
-- les candidats, ainsi que toutes les adresses de la newsletter.
--
-- Après :
--   • documents pro et expériences : mêmes personnes que pour le profil,
--     via can_read_profile() (migration 20261226090000) : le candidat, les
--     admins, une entreprise ou un centre en relation. Les policies
--     existantes « centres où le candidat a réservé » et « super admin »
--     sont conservées ;
--   • newsletter_subscribers : lecture réservée aux admins (page
--     /dashboard/newsletter du site). L'inscription anonyme ne change pas.
--
-- Le profil public (wesafeapp.fr/profile/<id>) passe par la RPC
-- public_candidate_profile(), security definer : non concerné.
-- Idempotente : peut être réexécutée.

-- ── Cartes CNAPS ────────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can read cnaps cards" on public.user_cnaps_cards;
drop policy if exists "Cartes CNAPS : lisibles par les personnes en relation" on public.user_cnaps_cards;
create policy "Cartes CNAPS : lisibles par les personnes en relation"
	on public.user_cnaps_cards for select to authenticated
	using (public.can_read_profile(user_id));

-- ── Diplômes ────────────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can read diplomas" on public.user_diplomas;
drop policy if exists "Diplômes : lisibles par les personnes en relation" on public.user_diplomas;
create policy "Diplômes : lisibles par les personnes en relation"
	on public.user_diplomas for select to authenticated
	using (public.can_read_profile(user_id));

-- ── Certifications ──────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can read certifications" on public.user_certifications;
drop policy if exists "Certifications : lisibles par les personnes en relation" on public.user_certifications;
create policy "Certifications : lisibles par les personnes en relation"
	on public.user_certifications for select to authenticated
	using (public.can_read_profile(user_id));

-- ── Expériences (CV) ────────────────────────────────────────────────────────
drop policy if exists "Users can read experiences" on public.experiences;
drop policy if exists "Expériences : lisibles par les personnes en relation" on public.experiences;
create policy "Expériences : lisibles par les personnes en relation"
	on public.experiences for select to authenticated
	using (public.can_read_profile(profile_id));

-- ── Newsletter ──────────────────────────────────────────────────────────────
drop policy if exists "Read authenticated" on public.newsletter_subscribers;
drop policy if exists "Newsletter : lisible par les admins" on public.newsletter_subscribers;
create policy "Newsletter : lisible par les admins"
	on public.newsletter_subscribers for select to authenticated
	using (public.is_wesafe_admin());
