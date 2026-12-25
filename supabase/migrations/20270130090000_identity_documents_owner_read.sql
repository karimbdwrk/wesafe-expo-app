-- Pièce d'identité et sécurité sociale : le titulaire peut relire ses fichiers.
--
-- Les buckets identity-documents et social-security-documents sont privés et
-- n'étaient lisibles que par les admins : l'app ne pouvait pas réafficher le
-- document envoyé. Les fichiers sont rangés sous « <id du compte>/… »
-- (iddocumentverification.jsx, socialsecuritydocumentverification.jsx) : même
-- règle que pro-documents (20261220090000). L'app n'affiche le document
-- qu'après Face ID / empreinte / code du téléphone, par une URL signée courte.
-- Aucun droit d'écriture, de modification ni de suppression n'est ajouté.

drop policy if exists "Identité / sécu : lecture de ses fichiers" on storage.objects;
create policy "Identité / sécu : lecture de ses fichiers"
	on storage.objects
	for select
	to authenticated
	using (
		bucket_id in ('identity-documents', 'social-security-documents')
		and (storage.foldername(name))[1] = (auth.uid())::text
	);
