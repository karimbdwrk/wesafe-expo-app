-- Habilitation électrique H0B0 : c'est une FORMATION, pas une habilitation.
--
-- L'habilitation est délivrée par l'employeur (titre d'habilitation, norme
-- NF C18-510) ; le candidat ne peut justifier que de sa formation. Recyclage
-- conseillé tous les 3 ans (recommandation, pas une date de fin légale).
--
-- À l'envoi d'un H0B0 (app : prodocs.jsx, site : candidat/documents) :
-- - attestation ou avis après formation (document_url) + date de fin de
--   formation (issued_at) obligatoire, jamais dans le futur ;
-- - titre d'habilitation d'un employeur : facultatif (employer_title_url) ;
-- - recyclage conseillé = date de formation + 3 ans, calculé ici dans
--   expires_at (lu par les alertes de recyclage 20261225090000_recycling_alerts).
-- Les anciennes versions n'envoient qu'une fin de validité sans issued_at :
-- elle est gardée telle quelle. Les écrans n'affichent jamais « Expiré » ni
-- « Agent habilité » pour un H0B0 : « Recyclage conseillé le … ».

alter table public.user_certifications
	add column if not exists employer_title_url text;

comment on column public.user_certifications.employer_title_url is
	'H0B0 : titre d''habilitation délivré par un employeur (facultatif, pro-documents)';

create or replace function public.user_certifications_hobo_rules()
returns trigger
language plpgsql
as $$
begin
	if lower(coalesce(new.type, '')) <> 'ho_bo' then
		new.employer_title_url := null;
		return new;
	end if;

	-- Ancien envoi (fin de validité seule) : rien à recalculer
	if new.issued_at is null then
		return new;
	end if;

	if (tg_op = 'INSERT' or new.issued_at is distinct from old.issued_at)
		and new.issued_at > current_date then
		raise exception 'La date de fin de formation ne peut pas être dans le futur.' using errcode = 'P0001';
	end if;

	new.expires_at := (new.issued_at + interval '3 years')::date;
	return new;
end;
$$;

drop trigger if exists user_certifications_hobo_rules on public.user_certifications;
create trigger user_certifications_hobo_rules
	before insert or update on public.user_certifications
	for each row execute function public.user_certifications_hobo_rules();
