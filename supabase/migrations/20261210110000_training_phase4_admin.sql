-- =============================================================================
-- WeSafe — Phase 4 : vérification admin des centres et des formateurs
--
-- 1. File de validation pour le back-office (admin_training_review_queue)
-- 2. Décisions admin par RPC (documents, spécialités, statut du centre)
-- 3. Notifications automatiques à l'intéressé à chaque décision ou expiration
--    (triggers : fonctionnent aussi pour une modification faite à la main)
-- 4. Invitation formateur : notification si l'email a déjà un compte
-- 5. Expiration quotidienne + rappels avant échéance (pg_cron)
--
-- Les emails sont envoyés par l'Edge Function send-training-email, déclenchée
-- par des Database Webhooks (voir supabase/functions/send-training-email).
-- Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Garde commune
-- -----------------------------------------------------------------------------
create or replace function public.training_require_admin()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
	if not public.is_wesafe_admin() then
		raise exception 'Réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
end;
$$;

revoke execute on function public.training_require_admin() from public, anon;
grant execute on function public.training_require_admin() to authenticated;

-- Libellés des documents (miroir de constants/trainingRequirements.js)
create or replace function public.training_document_label(p_type text)
returns text
language sql
immutable
as $$
	select case p_type
		when 'nda' then 'Déclaration d''activité (NDA)'
		when 'kbis' then 'Extrait K-bis'
		when 'urssaf' then 'Attestation de vigilance URSSAF'
		when 'rc_pro' then 'Attestation d''assurance RC pro'
		when 'identity' then 'Pièce d''identité'
		when 'cnaps_trainer_card' then 'Carte professionnelle CNAPS de formateur'
		when 'trainer_certificate' then 'Attestation de formation de formateur'
		when 'specialty_diploma' then 'Diplôme ou certificat de la spécialité'
		when 'experience_proof' then 'Justificatif d''expérience professionnelle'
		when 'ssiap_diploma' then 'Diplôme SSIAP'
		when 'weapons_instructor' then 'Monitorat armes et tir'
		when 'dog_instructor' then 'Monitorat cynophile'
		when 'sst_trainer' then 'Certificat de formateur SST'
		when 'prap_trainer' then 'Certificat de formateur PRAP'
		when 'first_aid_trainer' then 'Certificat de formateur aux premiers secours'
		when 'sst_trainer_of_trainers' then 'Certificat de formateur de formateurs SST'
		else p_type
	end;
$$;

-- Insertion d'une notification (table historique notifications)
create or replace function public.training_notify(
	p_recipient uuid,
	p_type text,
	p_title text,
	p_body text,
	p_entity_type text,
	p_entity_id uuid,
	p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	insert into public.notifications
		(recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata)
	values
		(p_recipient, auth.uid(), p_type, p_title, p_body, p_entity_type, p_entity_id, p_metadata);
end;
$$;

revoke execute on function public.training_notify(uuid, text, text, text, text, uuid, jsonb)
	from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. File de validation
-- -----------------------------------------------------------------------------
-- kind :
--   center_document   document de centre en attente
--   trainer_document  document de formateur en attente
--   trainer_category  spécialité en attente (documents_pending = pièces encore à examiner)
--   center            centre en attente dont les 4 documents sont validés
create or replace function public.admin_training_review_queue()
returns table (
	kind text,
	item_id uuid,
	owner_id uuid,
	owner_name text,
	label text,
	category_code text,
	doc_type text,
	file_path text,
	issued_at date,
	expires_at date,
	number text,
	documents_pending integer,
	submitted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
	perform public.training_require_admin();

	return query
	-- Documents des centres
	select 'center_document'::text, d.id, d.center_id, c.name,
		public.training_document_label(d.type), null::text, d.type, d.file_path,
		d.issued_at, d.expires_at, null::text, null::integer, d.created_at
	from public.training_center_documents d
	join public.training_centers c on c.id = d.center_id
	where d.status = 'pending'

	union all
	-- Documents des formateurs
	select 'trainer_document', d.id, d.trainer_id,
		nullif(trim(concat_ws(' ', p.firstname, p.lastname)), ''),
		public.training_document_label(d.doc_type), d.category_code, d.doc_type, d.file_path,
		d.issued_at, d.expires_at, d.number, null, d.created_at
	from public.trainer_documents d
	join public.profiles p on p.id = d.trainer_id
	where d.status = 'pending'

	union all
	-- Spécialités en attente
	select 'trainer_category', null::uuid, s.trainer_id,
		nullif(trim(concat_ws(' ', p.firstname, p.lastname)), ''),
		cat.label, s.category_code, null, null, null, null, null,
		(select count(*)::integer from public.trainer_documents d
			where d.trainer_id = s.trainer_id
				and (d.category_code = s.category_code or d.doc_type = 'identity')
				and d.status = 'pending'),
		s.updated_at
	from public.trainer_category_status s
	join public.profiles p on p.id = s.trainer_id
	join public.training_categories cat on cat.code = s.category_code
	where s.status = 'pending'

	union all
	-- Centres prêts à être validés
	select 'center', c.id, c.id, c.name, 'Centre de formation', null, null, null,
		null, null, null, 0, c.created_at
	from public.training_centers c
	where c.status = 'pending'
		and (
			select count(distinct d.type) from public.training_center_documents d
			where d.center_id = c.id
				and d.status = 'verified'
				and (d.expires_at is null or d.expires_at >= current_date)
		) = 4

	order by 13;
end;
$$;

revoke execute on function public.admin_training_review_queue() from public, anon;
grant execute on function public.admin_training_review_queue() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Décisions admin
-- -----------------------------------------------------------------------------

-- 2.1 Document d'un centre
create or replace function public.admin_review_center_document(
	p_document uuid,
	p_approve boolean,
	p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	perform public.training_require_admin();
	if not p_approve and coalesce(trim(p_reason), '') = '' then
		raise exception 'Indiquez le motif du refus.' using errcode = 'P0001';
	end if;

	update public.training_center_documents
	set status = case when p_approve then 'verified' else 'rejected' end,
		rejection_reason = case when p_approve then null else trim(p_reason) end,
		reviewed_by = auth.uid()
	where id = p_document and status = 'pending';

	if not found then
		raise exception 'Document introuvable ou déjà examiné.' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.admin_review_center_document(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_center_document(uuid, boolean, text) to authenticated;

-- 2.2 Document d'un formateur
create or replace function public.admin_review_trainer_document(
	p_document uuid,
	p_approve boolean,
	p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	perform public.training_require_admin();
	if not p_approve and coalesce(trim(p_reason), '') = '' then
		raise exception 'Indiquez le motif du refus.' using errcode = 'P0001';
	end if;

	update public.trainer_documents
	set status = case when p_approve then 'verified' else 'rejected' end,
		rejection_reason = case when p_approve then null else trim(p_reason) end,
		reviewed_by = auth.uid()
	where id = p_document and status = 'pending';

	if not found then
		raise exception 'Document introuvable ou déjà examiné.' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.admin_review_trainer_document(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_trainer_document(uuid, boolean, text) to authenticated;

-- 2.3 Spécialité d'un formateur. À la validation, l'échéance est la plus proche
--     échéance parmi les documents validés (dernière version de chaque pièce)
--     de la catégorie et de l'identité.
create or replace function public.admin_review_trainer_category(
	p_trainer uuid,
	p_category text,
	p_approve boolean,
	p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	v_expires date;
begin
	perform public.training_require_admin();
	if not p_approve and coalesce(trim(p_reason), '') = '' then
		raise exception 'Indiquez le motif du refus.' using errcode = 'P0001';
	end if;

	if p_approve then
		if not exists (
			select 1 from public.trainer_documents
			where trainer_id = p_trainer and doc_type = 'identity'
				and status = 'verified'
				and (expires_at is null or expires_at >= current_date)
		) then
			raise exception 'Validez d''abord la pièce d''identité du formateur.' using errcode = 'P0001';
		end if;

		-- Version validée la plus récente de chaque pièce, puis la plus proche échéance
		select min(latest) into v_expires
		from (
			select max(expires_at) as latest
			from public.trainer_documents
			where trainer_id = p_trainer
				and status = 'verified'
				and expires_at >= current_date
				and (category_code = p_category or doc_type = 'identity')
			group by doc_type
		) per_document;
	end if;

	update public.trainer_category_status
	set status = case when p_approve then 'verified' else 'rejected' end,
		rejection_reason = case when p_approve then null else trim(p_reason) end,
		expires_at = case when p_approve then v_expires else expires_at end,
		reviewed_by = auth.uid()
	where trainer_id = p_trainer and category_code = p_category;

	if not found then
		raise exception 'Spécialité introuvable.' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.admin_review_trainer_category(uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_review_trainer_category(uuid, text, boolean, text) to authenticated;

-- 2.4 Statut global d'un centre
create or replace function public.admin_set_center_status(
	p_center uuid,
	p_status text,
	p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	perform public.training_require_admin();
	if p_status not in ('pending', 'verified', 'rejected', 'suspended') then
		raise exception 'Statut inconnu : %', p_status using errcode = 'P0001';
	end if;
	if p_status in ('rejected', 'suspended') and coalesce(trim(p_reason), '') = '' then
		raise exception 'Indiquez le motif.' using errcode = 'P0001';
	end if;
	if p_status = 'verified' and (
		select count(distinct d.type) from public.training_center_documents d
		where d.center_id = p_center and d.status = 'verified'
			and (d.expires_at is null or d.expires_at >= current_date)
	) < 4 then
		raise exception 'Les 4 documents légaux doivent être validés.' using errcode = 'P0001';
	end if;

	update public.training_centers
	set status = p_status,
		rejection_reason = case when p_status in ('rejected', 'suspended') then trim(p_reason) else null end
	where id = p_center;

	if not found then
		raise exception 'Centre introuvable.' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.admin_set_center_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_center_status(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Notifications automatiques
-- -----------------------------------------------------------------------------

-- 3.1 Documents (centre et formateur)
create or replace function public.training_documents_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_owner uuid;
	v_doc_type text;
	v_entity text;
	v_label text;
	v_title text;
	v_body text;
begin
	if new.status is not distinct from old.status
		or new.status not in ('verified', 'rejected', 'expired') then
		return new;
	end if;

	if tg_table_name = 'training_center_documents' then
		v_owner := (to_jsonb(new) ->> 'center_id')::uuid;
		v_doc_type := to_jsonb(new) ->> 'type';
		v_entity := 'training_center_document';
	else
		v_owner := (to_jsonb(new) ->> 'trainer_id')::uuid;
		v_doc_type := to_jsonb(new) ->> 'doc_type';
		v_entity := 'trainer_document';
	end if;
	v_label := public.training_document_label(v_doc_type);

	if new.status = 'verified' then
		v_title := 'Document validé';
		v_body := v_label || ' a été validé par notre équipe.';
	elsif new.status = 'rejected' then
		v_title := 'Document refusé';
		v_body := v_label || ' a été refusé'
			|| coalesce(' : ' || new.rejection_reason, '.')
			|| ' Envoyez une nouvelle version.';
	else
		v_title := 'Document expiré';
		v_body := v_label || ' a expiré. Envoyez une version à jour.';
	end if;

	perform public.training_notify(
		v_owner, 'training_document_review', v_title, v_body, v_entity, new.id,
		jsonb_build_object(
			'doc_type', v_doc_type,
			'category_code', to_jsonb(new) ->> 'category_code',
			'status', new.status
		)
	);
	return new;
end;
$$;

drop trigger if exists notify_review on public.training_center_documents;
create trigger notify_review after update of status on public.training_center_documents
	for each row execute function public.training_documents_notify();

drop trigger if exists notify_review on public.trainer_documents;
create trigger notify_review after update of status on public.trainer_documents
	for each row execute function public.training_documents_notify();

-- 3.2 Spécialités des formateurs
create or replace function public.trainer_category_status_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_label text;
begin
	if new.status is not distinct from old.status
		or new.status not in ('verified', 'rejected', 'expired') then
		return new;
	end if;
	select label into v_label from public.training_categories where code = new.category_code;

	perform public.training_notify(
		new.trainer_id,
		'trainer_category_review',
		case new.status
			when 'verified' then 'Spécialité vérifiée'
			when 'rejected' then 'Spécialité refusée'
			else 'Spécialité expirée'
		end,
		case new.status
			when 'verified' then 'Vous pouvez être assigné aux formations « ' || v_label || ' » de vos centres.'
			when 'rejected' then 'Votre dossier « ' || v_label || ' » a été refusé'
				|| coalesce(' : ' || new.rejection_reason, '.')
			else 'Votre vérification « ' || v_label || ' » a expiré. Renouvelez vos documents.'
		end,
		'trainer_category',
		new.trainer_id,
		jsonb_build_object('category_code', new.category_code, 'status', new.status)
	);
	return new;
end;
$$;

drop trigger if exists notify_review on public.trainer_category_status;
create trigger notify_review after update of status on public.trainer_category_status
	for each row execute function public.trainer_category_status_notify();

-- 3.3 Statut du centre
create or replace function public.training_centers_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.status is not distinct from old.status
		or new.status not in ('verified', 'rejected', 'suspended') then
		return new;
	end if;

	perform public.training_notify(
		new.id,
		'training_center_review',
		case new.status
			when 'verified' then 'Centre vérifié'
			when 'rejected' then 'Dossier refusé'
			else 'Compte suspendu'
		end,
		case new.status
			when 'verified' then 'Votre centre est vérifié : vous pouvez publier vos formations.'
			when 'rejected' then 'Votre centre n''a pas été validé'
				|| coalesce(' : ' || new.rejection_reason, '.')
			else 'Vos formations ne sont plus visibles'
				|| coalesce(' : ' || new.rejection_reason, '.')
		end,
		'training_center',
		new.id,
		jsonb_build_object('status', new.status)
	);
	return new;
end;
$$;

drop trigger if exists notify_review on public.training_centers;
create trigger notify_review after update of status on public.training_centers
	for each row execute function public.training_centers_notify();

-- -----------------------------------------------------------------------------
-- 4. Invitation formateur : notification si l'email a déjà un compte
--    (l'email lui-même part du webhook trainer_invitations → Edge Function)
-- -----------------------------------------------------------------------------
create or replace function public.trainer_invitations_notify()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
	v_user uuid;
	v_center text;
begin
	select id into v_user from auth.users where lower(email) = new.email limit 1;
	if v_user is null then
		return new;
	end if;
	select name into v_center from public.training_centers where id = new.center_id;

	perform public.training_notify(
		v_user,
		'trainer_invitation',
		'Invitation d''un centre de formation',
		coalesce(v_center, 'Un centre') || ' vous invite à rejoindre son équipe de formateurs.',
		'trainer_invitation',
		new.id,
		jsonb_build_object('center_id', new.center_id)
	);
	return new;
end;
$$;

drop trigger if exists notify_invitee on public.trainer_invitations;
create trigger notify_invitee after insert on public.trainer_invitations
	for each row execute function public.trainer_invitations_notify();

-- -----------------------------------------------------------------------------
-- 5. Expiration et rappels (tâches quotidiennes)
-- -----------------------------------------------------------------------------

-- Rappels 30 et 7 jours avant l'échéance d'un document validé
create or replace function public.remind_expiring_training_documents()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	r record;
begin
	for r in
		select d.id, d.center_id as owner, d.type as doc_type, null::text as category_code,
			d.expires_at, 'training_center_document' as entity
		from public.training_center_documents d
		where d.status = 'verified' and d.expires_at - current_date in (30, 7)
		union all
		select d.id, d.trainer_id, d.doc_type, d.category_code,
			d.expires_at, 'trainer_document'
		from public.trainer_documents d
		where d.status = 'verified' and d.expires_at - current_date in (30, 7)
	loop
		perform public.training_notify(
			r.owner,
			'training_document_expiring',
			'Document bientôt expiré',
			public.training_document_label(r.doc_type) || ' expire le '
				|| to_char(r.expires_at, 'DD/MM/YYYY') || '. Pensez à le renouveler.',
			r.entity,
			r.id,
			jsonb_build_object('doc_type', r.doc_type, 'category_code', r.category_code)
		);
	end loop;
end;
$$;

revoke execute on function public.remind_expiring_training_documents() from public, anon, authenticated;

-- Planification (pg_cron) : expiration à 3 h 15, rappels à 9 h (heure UTC)
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
	'expire-training-documents',
	'15 3 * * *',
	$$select public.expire_training_documents()$$
);

select cron.schedule(
	'remind-expiring-training-documents',
	'0 9 * * *',
	$$select public.remind_expiring_training_documents()$$
);

commit;
