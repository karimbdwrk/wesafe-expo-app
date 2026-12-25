-- SST : certificat et dernier MAC SST envoyés ensemble, échéance calculée.
--
-- Règle (INRS) : le certificat SST est valable 2 ans ; le MAC SST (maintien
-- et actualisation des compétences) le prolonge de 2 ans. Un SST expiré se
-- récupère en suivant un MAC SST.
--
-- À l'envoi d'un SST (app : prodocs.jsx, site : candidat/documents) :
-- - date d'obtention du certificat (issued_at) obligatoire, jamais dans le futur ;
-- - certificat de plus de 2 ans : dernier MAC SST (date + attestation),
--   facultatif si l'agent n'en a pas ;
-- - échéance = document le plus récent (certificat ou MAC) + 2 ans, calculée
--   ici (expires_at, lu par les alertes de recyclage 20261225090000_recycling_alerts).
-- Les anciennes versions n'envoient qu'une échéance (date d'obtention ou du
-- dernier MAC + 2 ans) sans issued_at : elle est gardée telle quelle.

alter table public.user_certifications
	add column if not exists renewal_date date,
	add column if not exists renewal_document_url text;

alter table public.user_certifications
	drop constraint if exists user_certifications_renewal_complete_check,
	add constraint user_certifications_renewal_complete_check
		check (
			(renewal_date is null and renewal_document_url is null)
			or (renewal_date is not null and renewal_document_url is not null)
		);

comment on column public.user_certifications.renewal_date is 'SST : date du dernier MAC SST';
comment on column public.user_certifications.renewal_document_url is 'SST : attestation du dernier MAC SST (pro-documents)';

create or replace function public.user_certifications_sst_rules()
returns trigger
language plpgsql
as $$
begin
	if lower(coalesce(new.type, '')) <> 'sst' then
		new.renewal_date := null;
		new.renewal_document_url := null;
		return new;
	end if;

	-- Ancien envoi (échéance seule) : rien à recalculer
	if new.issued_at is null then
		return new;
	end if;

	-- Contrôles de saisie seulement quand les dates changent (une décision de
	-- l'équipe ne doit pas échouer sur un ancien document)
	if tg_op = 'INSERT'
		or new.issued_at is distinct from old.issued_at
		or new.renewal_date is distinct from old.renewal_date then
		if new.issued_at > current_date then
			raise exception 'La date d''obtention du SST ne peut pas être dans le futur.' using errcode = 'P0001';
		end if;
		if new.renewal_date is not null and new.renewal_date > current_date then
			raise exception 'La date du MAC SST ne peut pas être dans le futur.' using errcode = 'P0001';
		end if;
		if new.renewal_date is not null and new.renewal_date < new.issued_at then
			raise exception 'Le MAC SST ne peut pas être antérieur au certificat.' using errcode = 'P0001';
		end if;
	end if;

	new.expires_at := (greatest(new.issued_at, coalesce(new.renewal_date, new.issued_at)) + interval '2 years')::date;
	return new;
end;
$$;

drop trigger if exists user_certifications_sst_rules on public.user_certifications;
create trigger user_certifications_sst_rules
	before insert or update on public.user_certifications
	for each row execute function public.user_certifications_sst_rules();
