-- Règles de lecture des buckets signatures, stamps et contracts (étape 1/2).
--
-- Ces buckets sont publics : un contrat signé, une signature manuscrite ou
-- un tampon s'ouvrent sans connexion avec leur lien. Le passage en privé se
-- fait en deux temps, pour ne pas casser les versions de l'app déjà
-- installées (elles affichent ces fichiers par leur lien public) :
--   1. cette migration : règles de lecture, pour que l'app (nouvelle version)
--      et le site obtiennent des liens temporaires (createSignedUrl) ;
--   2. migration 20261231090000 : buckets privés, À EXÉCUTER APRÈS la
--      publication de la version de l'app qui signe ces liens.
--
-- Qui peut lire :
--   • signatures (fichier « <id du propriétaire>-<horodatage>.png ») : le
--     propriétaire, les admins, une entreprise ou un centre qui peut lire son
--     profil (can_read_profile), et les deux parties d'un contrat ou d'une
--     candidature entre le propriétaire et le lecteur ;
--   • stamps (« stamp-<horodatage>.<ext> », retrouvé par companies.stamp_url) :
--     mêmes règles, appliquées à l'entreprise du tampon ;
--   • contracts (« contract-<id de la candidature>-<horodatage>.pdf », cf.
--     app/contract.jsx) : les deux parties de la candidature et les admins. Remplace la règle « tout compte
--     connecté » et une règle mal écrite (identifiant lu au mauvais endroit).
-- Idempotente : peut être réexécutée.

-- Le lecteur connecté est-il en relation avec `p_owner` (candidat ou entreprise) ?
create or replace function public.storage_owner_visible(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select p_owner = auth.uid()
		or public.is_wesafe_admin()
		or public.can_read_profile(p_owner)
		or exists (
			select 1 from public.contracts c
			where (c.company_id = p_owner and c.candidate_id = auth.uid())
				or (c.candidate_id = p_owner and c.company_id = auth.uid())
		)
		or exists (
			select 1 from public.applications a
			left join public.jobs j on j.id = a.job_id
			where a.candidate_id = auth.uid()
				and (a.company_id = p_owner or j.company_id = p_owner)
		);
$$;

revoke all on function public.storage_owner_visible(uuid) from public, anon;
grant execute on function public.storage_owner_visible(uuid) to authenticated;

-- ── signatures ──────────────────────────────────────────────────────────────
drop policy if exists "Signatures : lisibles par les personnes en relation" on storage.objects;
create policy "Signatures : lisibles par les personnes en relation"
	on storage.objects for select to authenticated
	using (
		bucket_id = 'signatures'
		and (
			public.is_wesafe_admin()
			or (
				name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-'
				and public.storage_owner_visible(left(name, 36)::uuid)
			)
		)
	);

-- ── stamps ──────────────────────────────────────────────────────────────────
drop policy if exists "Tampons : lisibles par les personnes en relation" on storage.objects;
create policy "Tampons : lisibles par les personnes en relation"
	on storage.objects for select to authenticated
	using (
		bucket_id = 'stamps'
		and (
			public.is_wesafe_admin()
			or exists (
				select 1 from public.companies co
				where right(co.stamp_url, length(storage.objects.name) + 1) = '/' || storage.objects.name
					and public.storage_owner_visible(co.id)
			)
		)
	);

-- ── contracts ───────────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can read contracts" on storage.objects;
drop policy if exists "Allow read contracts to related users" on storage.objects;
drop policy if exists "Contrats : lisibles par les parties" on storage.objects;
create policy "Contrats : lisibles par les parties"
	on storage.objects for select to authenticated
	using (
		bucket_id = 'contracts'
		and (
			public.is_wesafe_admin()
			or (
				name ~ '^contract-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-'
				and public.application_party(substring(storage.objects.name from 10 for 36)::uuid) is not null
			)
		)
	);
