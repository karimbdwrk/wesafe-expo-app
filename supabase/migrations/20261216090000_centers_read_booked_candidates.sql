-- Un centre de formation peut consulter le profil des candidats qui ont
-- réservé une de ses sessions (comme une entreprise pour ses candidatures) :
-- profil, cartes CNAPS, diplômes, certifications et expériences.
-- Politiques de lecture uniquement, ajoutées à l'existant (permissives : elles
-- n'enlèvent aucun accès). Idempotent.

-- Le candidat a-t-il une réservation chez le centre connecté ?
-- security definer : évite que la RLS de training_bookings / training_sessions
-- / trainings ne s'applique (et ne boucle) dans les politiques ci-dessous.
create or replace function public.center_has_booking_from(p_candidate uuid)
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
		join public.trainings t on t.id = s.training_id
		where b.candidate_id = p_candidate
			and t.center_id = auth.uid()
	);
$$;

revoke all on function public.center_has_booking_from(uuid) from public, anon;
grant execute on function public.center_has_booking_from(uuid) to authenticated;

drop policy if exists "Profils : visibles par les centres où le candidat a réservé" on public.profiles;
create policy "Profils : visibles par les centres où le candidat a réservé"
	on public.profiles for select
	to authenticated
	using (public.center_has_booking_from(id));

drop policy if exists "Cartes CNAPS : visibles par les centres où le candidat a réservé" on public.user_cnaps_cards;
create policy "Cartes CNAPS : visibles par les centres où le candidat a réservé"
	on public.user_cnaps_cards for select
	to authenticated
	using (public.center_has_booking_from(user_id));

drop policy if exists "Diplômes : visibles par les centres où le candidat a réservé" on public.user_diplomas;
create policy "Diplômes : visibles par les centres où le candidat a réservé"
	on public.user_diplomas for select
	to authenticated
	using (public.center_has_booking_from(user_id));

drop policy if exists "Certifications : visibles par les centres où le candidat a réservé" on public.user_certifications;
create policy "Certifications : visibles par les centres où le candidat a réservé"
	on public.user_certifications for select
	to authenticated
	using (public.center_has_booking_from(user_id));

drop policy if exists "Expériences : visibles par les centres où le candidat a réservé" on public.experiences;
create policy "Expériences : visibles par les centres où le candidat a réservé"
	on public.experiences for select
	to authenticated
	using (public.center_has_booking_from(profile_id));
