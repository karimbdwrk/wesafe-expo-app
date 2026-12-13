-- =============================================================================
-- Documents formateur : supprimer les doublons avec le profil candidat
--
-- 1. Pièce d'identité : celle du profil candidat (profiles.id_verification_status,
--    vérifiée par l'admin WeSafe) suffit. L'ancienne pièce d'identité propre au
--    formateur (trainer_documents.doc_type = 'identity') reste acceptée.
-- 2. Documents communs à toutes les spécialités (carte CNAPS de formateur,
--    attestation de formation de formateur) : envoyés une seule fois, avec
--    category_code NULL. Les envois existants sont rendus génériques, et un
--    trigger force category_code NULL (y compris depuis les anciennes versions
--    de l'app).
-- Migration idempotente.
-- =============================================================================

-- 1. Identité du formateur vérifiée (profil candidat ou ancien document formateur)
create or replace function public.trainer_identity_verified(p_trainer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.trainer_documents d
		where d.trainer_id = p_trainer
			and d.doc_type = 'identity'
			and d.status = 'verified'
			and (d.expires_at is null or d.expires_at >= current_date)
	)
	or exists (
		select 1 from public.profiles p
		where p.id = p_trainer
			and p.id_verification_status = 'verified'
			-- id_validity_date : date ISO (AAAA-MM-JJ) saisie dans l'app
			and (
				p.id_validity_date is null
				or left(p.id_validity_date::text, 10) !~ '^\d{4}-\d{2}-\d{2}$'
				or left(p.id_validity_date::text, 10)::date >= current_date
			)
	);
$$;

revoke execute on function public.trainer_identity_verified(uuid) from public, anon;
grant execute on function public.trainer_identity_verified(uuid) to authenticated;

-- 2. Formateur vérifié pour une catégorie
create or replace function public.trainer_is_verified_for(p_trainer uuid, p_category text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.trainers t
		where t.id = p_trainer and t.status = 'active'
	)
	and public.trainer_identity_verified(p_trainer)
	and exists (
		select 1 from public.trainer_category_status s
		where s.trainer_id = p_trainer
			and s.category_code = p_category
			and s.status = 'verified'
			and (s.expires_at is null or s.expires_at >= current_date)
	);
$$;

-- 3. Validation d'une spécialité par l'admin : identité du profil acceptée,
--    documents communs (category_code NULL) pris en compte pour l'échéance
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
		if not public.trainer_identity_verified(p_trainer) then
			raise exception 'Validez d''abord la pièce d''identité du formateur (documents du profil candidat).' using errcode = 'P0001';
		end if;

		-- Version validée la plus récente de chaque pièce, puis la plus proche échéance
		select min(latest) into v_expires
		from (
			select max(expires_at) as latest
			from public.trainer_documents
			where trainer_id = p_trainer
				and status = 'verified'
				and expires_at >= current_date
				and (category_code = p_category or category_code is null)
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

-- 4. Documents communs : toujours génériques
create or replace function public.trainer_documents_shared_generic()
returns trigger
language plpgsql
as $$
begin
	-- Liste alignée sur TRAINER_DOC_TYPES (shared) de constants/trainingRequirements.js
	if new.doc_type in ('identity', 'cnaps_trainer_card', 'trainer_certificate') then
		new.category_code := null;
	end if;
	return new;
end;
$$;

drop trigger if exists shared_generic on public.trainer_documents;
create trigger shared_generic before insert on public.trainer_documents
	for each row execute function public.trainer_documents_shared_generic();

update public.trainer_documents
set category_code = null
where doc_type in ('cnaps_trainer_card', 'trainer_certificate')
	and category_code is not null;

-- 5. File de validation : les pièces communes en attente bloquent aussi la
--    validation des spécialités (comme la pièce d'identité)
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
				and (d.category_code = s.category_code or d.category_code is null)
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
