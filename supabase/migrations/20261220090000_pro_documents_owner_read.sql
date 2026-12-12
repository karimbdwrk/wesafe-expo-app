-- Bucket privé pro-documents (cartes CNAPS, diplômes, certifications) :
-- le candidat peut relire ses propres fichiers, rangés dans le dossier
-- <son id>/…, pour les afficher dans l'app par URL signée (prodocs).
-- Politique de lecture uniquement, ajoutée à l'existant (permissive : elle
-- n'enlève aucun accès). Idempotent.

drop policy if exists "pro-documents : lecture de ses propres fichiers" on storage.objects;
create policy "pro-documents : lecture de ses propres fichiers"
	on storage.objects for select
	to authenticated
	using (
		bucket_id = 'pro-documents'
		and (storage.foldername(name))[1] = auth.uid()::text
	);
