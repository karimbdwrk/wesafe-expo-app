-- Documents à vérifier : prévenir aussi les autres admins concernés.
--
-- Les documents pro des candidats (prodocs.jsx), les documents légaux des
-- centres (trainingcenterdocument.jsx) et les justificatifs des formateurs
-- (trainerdocument.jsx) — et leurs équivalents sur le site — insèrent
-- eux-mêmes une notification `document_created`, mais uniquement pour le
-- super admin dont l'id est écrit en dur (SUPERADMIN_ID de app.json). Un admin
-- à qui l'on a donné « Valider » sur la rubrique n'était pas prévenu.
--
-- Trigger à l'ajout d'un document en attente : notification aux autres super
-- admins et aux admins qui ont « Valider » sur la rubrique (`candidates`,
-- `centers`, `trainers`), en excluant le super admin déjà prévenu par
-- l'app / le site (toutes versions) pour éviter les doublons.
-- Même contenu que 20270124090000_admin_document_notifications
-- (metadata.account_type / account_id lus par le tiroir de notifications du
-- site). Rien pour les comptes de démo.

-- Super admin déjà notifié par les écrans d'envoi (SUPERADMIN_ID de app.json)
create or replace function public.client_notified_admin_id()
returns uuid
language sql
immutable
as $$
	select 'c5f72d6f-7ab4-4e19-8b3b-12714740efad'::uuid;
$$;

create or replace function public.notify_other_admins_document(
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
			'user_id', p_account_id
		)
	from public.admins a
	where a.id <> public.client_notified_admin_id()
		and (a.role = 'super_admin' or coalesce(a.permissions -> p_module ? 'validate', false));
end;
$$;

revoke execute on function public.notify_other_admins_document(text, text, uuid, text, text, text)
	from public, anon, authenticated;

-- Nom affiché d'un candidat / formateur (même id que le profil)
create or replace function public.profile_display_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select btrim(concat_ws(' ', firstname, lastname)) from public.profiles where id = p_id;
$$;

revoke execute on function public.profile_display_name(uuid) from public, anon, authenticated;

-- 1. Documents pro des candidats (cartes CNAPS, diplômes, certifications)
create or replace function public.pro_documents_notify_admins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.status is distinct from 'pending' or public.is_demo_id(new.user_id) then
		return new;
	end if;
	perform public.notify_other_admins_document(
		'candidates',
		'candidate',
		new.user_id,
		public.profile_display_name(new.user_id),
		tg_table_name,
		case tg_table_name
			when 'user_cnaps_cards' then 'Carte professionnelle CNAPS'
			when 'user_diplomas' then 'Diplôme'
			else 'Certification'
		end
	);
	return new;
end;
$$;

drop trigger if exists pro_documents_notify_admins on public.user_cnaps_cards;
create trigger pro_documents_notify_admins
	after insert on public.user_cnaps_cards
	for each row execute function public.pro_documents_notify_admins();

drop trigger if exists pro_documents_notify_admins on public.user_diplomas;
create trigger pro_documents_notify_admins
	after insert on public.user_diplomas
	for each row execute function public.pro_documents_notify_admins();

drop trigger if exists pro_documents_notify_admins on public.user_certifications;
create trigger pro_documents_notify_admins
	after insert on public.user_certifications
	for each row execute function public.pro_documents_notify_admins();

-- 2. Documents légaux des centres
create or replace function public.center_documents_notify_admins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.status is distinct from 'pending' or public.is_demo_id(new.center_id) then
		return new;
	end if;
	perform public.notify_other_admins_document(
		'centers',
		'center',
		new.center_id,
		(select name from public.training_centers where id = new.center_id),
		new.type,
		public.training_document_label(new.type)
	);
	return new;
end;
$$;

drop trigger if exists center_documents_notify_admins on public.training_center_documents;
create trigger center_documents_notify_admins
	after insert on public.training_center_documents
	for each row execute function public.center_documents_notify_admins();

-- 3. Justificatifs des formateurs
create or replace function public.trainer_documents_notify_admins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.status is distinct from 'pending' or public.is_demo_id(new.trainer_id) then
		return new;
	end if;
	perform public.notify_other_admins_document(
		'trainers',
		'trainer',
		new.trainer_id,
		public.profile_display_name(new.trainer_id),
		new.doc_type,
		public.training_document_label(new.doc_type)
	);
	return new;
end;
$$;

drop trigger if exists trainer_documents_notify_admins on public.trainer_documents;
create trigger trainer_documents_notify_admins
	after insert on public.trainer_documents
	for each row execute function public.trainer_documents_notify_admins();
