-- Signatures, tampons et contrats en buckets privés (étape 2/2).
--
-- À EXÉCUTER SEULEMENT APRÈS :
--   • la migration 20261230090000 (règles de lecture) ;
--   • la publication sur les stores de la version de l'app qui affiche ces
--     fichiers par lien temporaire (utils/signedStorageUrl.js), et sa
--     diffusion à la majorité des utilisateurs.
-- Avant cela, les anciennes versions de l'app généreraient des contrats PDF
-- sans signature ni tampon.
--
-- Effet : les liens publics enregistrés en base (profiles.signature_url,
-- companies.signature_url / stamp_url, contracts.pdf_url) ne s'ouvrent plus
-- sans connexion ; l'app et le site demandent un lien temporaire.
-- Retour arrière : même requête avec public = true.
-- Idempotente.

update storage.buckets
set public = false
where id in ('signatures', 'stamps', 'contracts');
