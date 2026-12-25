-- Diplômes SSIAP 1, 2 et 3 : date d'obtention, dernière attestation de
-- recyclage / remise à niveau, échéance calculée et heures en poste.
--
-- Règle (arrêté du 2 mai 2005) : un SSIAP doit être recyclé tous les 3 ans.
-- Recyclage si l'agent a travaillé au moins 1 607 h en poste SSIAP sur les
-- 36 derniers mois, sinon remise à niveau ; échéance dépassée → remise à
-- niveau obligatoire.
--
-- À l'envoi d'un SSIAP (app : prodocs.jsx, site : candidat/documents) :
-- - date d'obtention du diplôme obligatoire, jamais dans le futur ;
-- - diplôme de plus de 3 ans : dernière attestation (type, date, fichier),
--   facultative si l'agent n'en a pas ;
-- - échéance = document le plus récent (diplôme ou attestation) + 3 ans,
--   calculée ici (expires_at, lu par les alertes de recyclage
--   20261225090000_recycling_alerts) ;
-- - échéance dans 6 mois ou moins : réponse à « au moins 1 607 h sur les
--   36 derniers mois ? » (yes / no / unknown) ; échéance dépassée : pas de
--   question.
-- Les anciennes versions de l'app n'envoient qu'une fin de validité
-- (expires_at) sans date d'obtention : elle est gardée telle quelle.

alter table public.user_diplomas
	add column if not exists renewal_type text,
	add column if not exists renewal_date date,
	add column if not exists renewal_document_url text,
	add column if not exists ssiap_hours text;

alter table public.user_diplomas
	drop constraint if exists user_diplomas_renewal_type_check,
	add constraint user_diplomas_renewal_type_check
		check (renewal_type is null or renewal_type in ('recyclage', 'remise_a_niveau')),
	drop constraint if exists user_diplomas_ssiap_hours_check,
	add constraint user_diplomas_ssiap_hours_check
		check (ssiap_hours is null or ssiap_hours in ('yes', 'no', 'unknown')),
	drop constraint if exists user_diplomas_renewal_complete_check,
	add constraint user_diplomas_renewal_complete_check
		check (
			(renewal_type is null and renewal_date is null and renewal_document_url is null)
			or (renewal_type is not null and renewal_date is not null and renewal_document_url is not null)
		);

comment on column public.user_diplomas.renewal_type is
	'SSIAP : type de la dernière attestation (recyclage | remise_a_niveau)';
comment on column public.user_diplomas.renewal_date is 'SSIAP : date de la dernière attestation';
comment on column public.user_diplomas.renewal_document_url is 'SSIAP : fichier de la dernière attestation (pro-documents)';
comment on column public.user_diplomas.ssiap_hours is
	'SSIAP : au moins 1 607 h en poste sur les 36 derniers mois ? (yes | no | unknown), demandé à 6 mois de l''échéance';

create or replace function public.is_ssiap_diploma(p_type text)
returns boolean
language sql
immutable
as $$
	select lower(coalesce(p_type, '')) in ('ssiap_1', 'ssiap_2', 'ssiap_3');
$$;

create or replace function public.user_diplomas_ssiap_rules()
returns trigger
language plpgsql
as $$
begin
	if not public.is_ssiap_diploma(new.type) then
		new.renewal_type := null;
		new.renewal_date := null;
		new.renewal_document_url := null;
		new.ssiap_hours := null;
		return new;
	end if;

	-- Ancien envoi (fin de validité seule) : rien à recalculer
	if new.obtained_at is null then
		return new;
	end if;

	-- Contrôles de saisie seulement quand les dates changent (une décision de
	-- l'équipe ne doit pas échouer sur un ancien document)
	if tg_op = 'INSERT'
		or new.obtained_at is distinct from old.obtained_at
		or new.renewal_date is distinct from old.renewal_date then
		if new.obtained_at > current_date then
			raise exception 'La date d''obtention du diplôme ne peut pas être dans le futur.' using errcode = 'P0001';
		end if;
		if new.renewal_date is not null and new.renewal_date > current_date then
			raise exception 'La date de l''attestation ne peut pas être dans le futur.' using errcode = 'P0001';
		end if;
		if new.renewal_date is not null and new.renewal_date < new.obtained_at then
			raise exception 'L''attestation ne peut pas être antérieure au diplôme.' using errcode = 'P0001';
		end if;
	end if;

	new.expires_at := (greatest(new.obtained_at, coalesce(new.renewal_date, new.obtained_at)) + interval '3 years')::date;

	-- Question des heures : seulement à 6 mois ou moins d'une échéance non dépassée
	if new.expires_at < current_date or new.expires_at > (current_date + interval '6 months')::date then
		new.ssiap_hours := null;
	end if;

	return new;
end;
$$;

drop trigger if exists user_diplomas_ssiap_rules on public.user_diplomas;
create trigger user_diplomas_ssiap_rules
	before insert or update on public.user_diplomas
	for each row execute function public.user_diplomas_ssiap_rules();
