-- Motif du refus de la pièce d'identité et du justificatif de sécurité sociale.
--
-- Même principe que 20270131090000 pour les documents pro : le motif saisi par
-- l'équipe (site : IdVerificationModal / SocialSecurityModal, motif obligatoire
-- pour refuser) est gardé pour être réaffiché au candidat (app :
-- iddocumentverification / socialsecuritydocumentverification, site :
-- candidat/documents) et dans la fiche admin.
--
-- Rangé dans profile_sensitive et non dans profiles : profiles est lisible par
-- les entreprises et les centres en relation avec le candidat ; profile_sensitive
-- ne l'est que par le titulaire et les admins (20270101090000).
--
-- Le motif est effacé dès que le statut correspondant de profiles n'est plus
-- « rejected » (validation, nouvel envoi du candidat qui repasse en attente…).

alter table public.profile_sensitive
	add column if not exists id_rejection_reason text,
	add column if not exists social_security_rejection_reason text;

comment on column public.profile_sensitive.id_rejection_reason is
	'Motif du refus de la pièce d''identité (effacé quand profiles.id_verification_status n''est plus rejected)';
comment on column public.profile_sensitive.social_security_rejection_reason is
	'Motif du refus du justificatif de sécurité sociale (effacé quand profiles.social_security_verification_status n''est plus rejected)';

-- Texte nettoyé (espaces, 1 000 caractères au plus, vide = null)
create or replace function public.profile_sensitive_rejection_reasons()
returns trigger
language plpgsql
as $$
begin
	new.id_rejection_reason := nullif(left(btrim(coalesce(new.id_rejection_reason, '')), 1000), '');
	new.social_security_rejection_reason :=
		nullif(left(btrim(coalesce(new.social_security_rejection_reason, '')), 1000), '');
	return new;
end;
$$;

drop trigger if exists profile_sensitive_rejection_reasons on public.profile_sensitive;
create trigger profile_sensitive_rejection_reasons
	before insert or update on public.profile_sensitive
	for each row execute function public.profile_sensitive_rejection_reasons();

-- Statut qui n'est plus « refusé » : motif effacé
create or replace function public.profiles_clear_rejection_reasons()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.id_verification_status is distinct from old.id_verification_status
		and new.id_verification_status is distinct from 'rejected' then
		update public.profile_sensitive
		set id_rejection_reason = null
		where id = new.id and id_rejection_reason is not null;
	end if;

	if new.social_security_verification_status is distinct from old.social_security_verification_status
		and new.social_security_verification_status is distinct from 'rejected' then
		update public.profile_sensitive
		set social_security_rejection_reason = null
		where id = new.id and social_security_rejection_reason is not null;
	end if;

	return null;
end;
$$;

revoke all on function public.profiles_clear_rejection_reasons() from public;

drop trigger if exists profiles_clear_rejection_reasons on public.profiles;
create trigger profiles_clear_rejection_reasons
	after update of id_verification_status, social_security_verification_status on public.profiles
	for each row execute function public.profiles_clear_rejection_reasons();
