-- Notification à l'équipe WeSafe quand un document de fiche passe « à vérifier ».
--
-- Jusqu'ici seuls les écrans d'envoi des documents pro (prodocs.jsx), des
-- formateurs et des centres inséraient eux-mêmes une notification
-- `document_created` au super admin. Le K-BIS, la signature et le tampon d'une
-- entreprise, la pièce d'identité, l'attestation de sécurité sociale et la
-- signature d'un candidat passaient en `pending` sans que personne ne soit
-- prévenu.
--
-- Trigger en base (toutes les versions de l'app et le site) : à chaque passage
-- d'un de ces statuts à `pending` (ou nouveau fichier envoyé alors qu'il
-- l'était déjà), une notification `document_created` est envoyée à chaque
-- super admin et aux admins qui ont le droit « Valider » sur la rubrique
-- (`companies` / `candidates`, migration 20270113090000_admin_permissions).
-- Rien pour les comptes de démo, ni quand c'est un admin qui remet le statut
-- en attente depuis le back-office.
-- Les écrans qui notifiaient déjà (documents pro, formation) ne sont pas
-- concernés : pas de doublon.

create or replace function public.notify_admins_document(
	p_module text,
	p_account_type text,
	p_account_id uuid,
	p_owner text,
	p_document text,
	p_label text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	insert into public.notifications
		(recipient_id, actor_id, type, title, body, entity_type, entity_id, is_read, metadata)
	select
		a.id,
		p_account_id,
		'document_created',
		'Nouveau document à vérifier',
		coalesce(nullif(btrim(p_owner), ''), 'Un compte') || ' — ' || p_label,
		p_account_type || '_document',
		p_account_id,
		false,
		jsonb_build_object(
			'account_type', p_account_type,
			'account_id', p_account_id,
			'document', p_document,
			-- Compatibilité avec les notifications des documents pro (prodocs.jsx)
			'user_id', p_account_id
		)
	from public.admins a
	where a.role = 'super_admin'
		or coalesce(a.permissions -> p_module ? 'validate', false);
end;
$$;

revoke execute on function public.notify_admins_document(text, text, uuid, text, text, text)
	from public, anon, authenticated;

-- Statut passé à « pending » (ou nouveau fichier alors qu'il l'était déjà)
create or replace function public.document_became_pending(
	p_old_status text,
	p_new_status text,
	p_old_url text,
	p_new_url text
)
returns boolean
language sql
immutable
as $$
	select p_new_status = 'pending'
		and (p_old_status is distinct from 'pending' or p_old_url is distinct from p_new_url);
$$;

create or replace function public.companies_notify_admin_documents()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if public.is_demo_id(new.id) or public.is_wesafe_admin() then
		return new;
	end if;

	if public.document_became_pending(old.kbis_verification_status, new.kbis_verification_status, old.kbis_url, new.kbis_url) then
		perform public.notify_admins_document('companies', 'company', new.id, new.name, 'kbis', 'Extrait K-BIS');
	end if;
	if public.document_became_pending(old.signature_status, new.signature_status, old.signature_url, new.signature_url) then
		perform public.notify_admins_document('companies', 'company', new.id, new.name, 'signature', 'Signature');
	end if;
	if public.document_became_pending(old.stamp_status, new.stamp_status, old.stamp_url, new.stamp_url) then
		perform public.notify_admins_document('companies', 'company', new.id, new.name, 'stamp', 'Tampon');
	end if;
	return new;
end;
$$;

drop trigger if exists companies_notify_admin_documents on public.companies;
create trigger companies_notify_admin_documents
	after update of kbis_verification_status, kbis_url, signature_status, signature_url, stamp_status, stamp_url
	on public.companies
	for each row
	execute function public.companies_notify_admin_documents();

create or replace function public.profiles_notify_admin_documents()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_name text := btrim(concat_ws(' ', new.firstname, new.lastname));
begin
	if public.is_demo_id(new.id) or public.is_wesafe_admin() then
		return new;
	end if;

	if public.document_became_pending(old.id_verification_status, new.id_verification_status, null, null) then
		perform public.notify_admins_document('candidates', 'candidate', new.id, v_name, 'identity', 'Pièce d''identité');
	end if;
	if public.document_became_pending(
		old.social_security_verification_status, new.social_security_verification_status, null, null
	) then
		perform public.notify_admins_document(
			'candidates', 'candidate', new.id, v_name, 'social_security', 'Attestation de sécurité sociale'
		);
	end if;
	if public.document_became_pending(old.signature_status, new.signature_status, old.signature_url, new.signature_url) then
		perform public.notify_admins_document('candidates', 'candidate', new.id, v_name, 'signature', 'Signature');
	end if;
	return new;
end;
$$;

drop trigger if exists profiles_notify_admin_documents on public.profiles;
create trigger profiles_notify_admin_documents
	after update of id_verification_status, social_security_verification_status, signature_status, signature_url
	on public.profiles
	for each row
	execute function public.profiles_notify_admin_documents();
