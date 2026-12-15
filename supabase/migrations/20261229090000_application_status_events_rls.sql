-- Protection de l'historique des candidatures (application_status_events).
--
-- Avant : RLS désactivée. Avec la clé anon (publique, dans l'app), n'importe
-- qui pouvait lire l'historique de toutes les candidatures et en écrire.
--
-- Après :
--   • lecture : le candidat, l'entreprise de la candidature (company_id ou
--     entreprise de l'offre) et les admins. Couvre aussi le temps réel de
--     l'app (application.jsx, messaging.jsx), qui applique ces règles ;
--   • écriture (ajout seulement) : la même personne, avec updated_by qui
--     correspond à son rôle (candidate / company) ; les admins sans
--     restriction. Ni modification ni suppression (historique).
-- Les écritures côté serveur (service role, fonctions security definer) ne
-- sont pas concernées.
-- Idempotente : peut être réexécutée.

-- Partie d'une candidature : 'candidate', 'company' ou NULL
create or replace function public.application_party(p_application uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select case
		when a.candidate_id = auth.uid() then 'candidate'
		when a.company_id = auth.uid() or j.company_id = auth.uid() then 'company'
	end
	from public.applications a
	left join public.jobs j on j.id = a.job_id
	where a.id = p_application;
$$;

revoke all on function public.application_party(uuid) from public, anon;
grant execute on function public.application_party(uuid) to authenticated;

alter table public.application_status_events enable row level security;

drop policy if exists "Historique : lisible par les parties de la candidature" on public.application_status_events;
create policy "Historique : lisible par les parties de la candidature"
	on public.application_status_events for select to authenticated
	using (
		public.application_party(application_id) is not null
		or public.is_wesafe_admin()
	);

drop policy if exists "Historique : ajout par les parties de la candidature" on public.application_status_events;
create policy "Historique : ajout par les parties de la candidature"
	on public.application_status_events for insert to authenticated
	with check (
		public.application_party(application_id) = updated_by
		or public.is_wesafe_admin()
	);
