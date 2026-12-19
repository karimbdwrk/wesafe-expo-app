-- Spécialités de formateur groupées : des catégories de formation qui exigent
-- exactement les mêmes justificatifs du formateur (SST et MAC SST, par
-- exemple) forment une seule spécialité.
--   • le formateur la choisit une fois et envoie ses pièces une fois
--     (trainer_documents.category_code = catégorie de tête du groupe, forcé
--     par trigger, y compris depuis les anciennes versions de l'app) ;
--   • une ligne trainer_category_status existe pour chaque catégorie du groupe
--     (l'assignation aux formations reste contrôlée par catégorie,
--     trainer_is_verified_for inchangé) et les décisions de l'admin sur l'une
--     sont recopiées sur les autres ;
--   • la file de validation et les notifications ne montrent que la catégorie
--     de tête, avec le libellé du groupe.
-- Liste alignée sur TRAINER_SPECIALTY_GROUPS (constants/trainingRequirements.js).
-- Idempotent.

begin;

-- -----------------------------------------------------------------------------
-- 1. Référentiel
-- -----------------------------------------------------------------------------
create table if not exists public.trainer_specialty_groups (
	category_code text primary key references public.training_categories (code),
	leader_code text not null references public.training_categories (code),
	label text not null
);

alter table public.trainer_specialty_groups enable row level security;

drop policy if exists "Spécialités groupées : lecture" on public.trainer_specialty_groups;
create policy "Spécialités groupées : lecture"
	on public.trainer_specialty_groups for select
	using (true);

grant select on public.trainer_specialty_groups to anon, authenticated;
revoke insert, update, delete on public.trainer_specialty_groups from anon, authenticated;

insert into public.trainer_specialty_groups (category_code, leader_code, label)
select v.category_code, v.leader_code, v.label
from (values
	('sst', 'sst', 'SST et MAC SST'),
	('mac_sst', 'sst', 'SST et MAC SST'),
	('tfp_aps', 'tfp_aps', 'APS : TFP, MAC et modules complémentaires'),
	('mac_aps', 'tfp_aps', 'APS : TFP, MAC et modules complémentaires'),
	('aps_modules', 'tfp_aps', 'APS : TFP, MAC et modules complémentaires'),
	('pse1', 'pse1', 'PSE1 et PSE2'),
	('pse2', 'pse1', 'PSE1 et PSE2')
) as v (category_code, leader_code, label)
where exists (select 1 from public.training_categories c where c.code = v.category_code)
	and exists (select 1 from public.training_categories c where c.code = v.leader_code)
on conflict (category_code) do update
	set leader_code = excluded.leader_code, label = excluded.label;

-- Catégorie de tête (la catégorie elle-même si elle n'est pas groupée)
create or replace function public.trainer_specialty_leader(p_category text)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(
		(select leader_code from public.trainer_specialty_groups where category_code = p_category),
		p_category
	);
$$;

-- Catégories de la même spécialité (dont elle-même)
create or replace function public.trainer_specialty_members(p_category text)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(
		(select array_agg(g.category_code order by g.category_code)
		from public.trainer_specialty_groups g
		where g.leader_code = public.trainer_specialty_leader(p_category)),
		array[p_category]
	);
$$;

-- Libellé de la spécialité (libellé du groupe, sinon celui de la catégorie)
create or replace function public.trainer_specialty_label(p_category text)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(
		(select label from public.trainer_specialty_groups where category_code = p_category),
		(select label from public.training_categories where code = p_category),
		p_category
	);
$$;

grant execute on function public.trainer_specialty_leader(text) to anon, authenticated;
grant execute on function public.trainer_specialty_members(text) to anon, authenticated;
grant execute on function public.trainer_specialty_label(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Documents : rangés sous la catégorie de tête
-- -----------------------------------------------------------------------------
create or replace function public.trainer_documents_specialty_leader()
returns trigger
language plpgsql
as $$
begin
	if new.category_code is not null then
		new.category_code := public.trainer_specialty_leader(new.category_code);
	end if;
	return new;
end;
$$;

-- Nom postérieur à « shared_generic » : les pièces communes restent sans catégorie
drop trigger if exists specialty_leader on public.trainer_documents;
create trigger specialty_leader before insert or update of category_code on public.trainer_documents
	for each row execute function public.trainer_documents_specialty_leader();

-- -----------------------------------------------------------------------------
-- 3. Vérifications : une ligne par catégorie du groupe, décisions recopiées
-- -----------------------------------------------------------------------------
create or replace function public.trainer_category_status_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	-- Les recopies déclenchent ce trigger à leur tour : on s'arrête là
	if pg_trigger_depth() > 1 then
		return new;
	end if;

	if tg_op = 'INSERT' then
		insert into public.trainer_category_status
			(trainer_id, category_code, status, expires_at, rejection_reason, verified_at, reviewed_by)
		select new.trainer_id, m.code, new.status, new.expires_at, new.rejection_reason,
			new.verified_at, new.reviewed_by
		from unnest(public.trainer_specialty_members(new.category_code)) as m (code)
		where m.code <> new.category_code
		on conflict (trainer_id, category_code) do nothing;
		return new;
	end if;

	update public.trainer_category_status s
	set status = new.status,
		expires_at = new.expires_at,
		rejection_reason = new.rejection_reason,
		verified_at = new.verified_at,
		reviewed_by = new.reviewed_by
	where s.trainer_id = new.trainer_id
		and s.category_code = any (public.trainer_specialty_members(new.category_code))
		and s.category_code <> new.category_code
		and (s.status, s.expires_at, s.rejection_reason, s.verified_at, s.reviewed_by)
			is distinct from
			(new.status, new.expires_at, new.rejection_reason, new.verified_at, new.reviewed_by);
	return new;
end;
$$;

drop trigger if exists specialty_sync on public.trainer_category_status;
create trigger specialty_sync
	after insert or update of status, expires_at, rejection_reason, verified_at
	on public.trainer_category_status
	for each row execute function public.trainer_category_status_sync();

-- Validation d'une spécialité : pièces de la catégorie de tête prises en compte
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
	v_leader text := public.trainer_specialty_leader(p_category);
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
				and (category_code in (p_category, v_leader) or category_code is null)
			group by doc_type
		) per_document;
	end if;

	-- La ligne de tête porte la décision, recopiée sur le groupe par trigger
	update public.trainer_category_status
	set status = case when p_approve then 'verified' else 'rejected' end,
		rejection_reason = case when p_approve then null else trim(p_reason) end,
		expires_at = case when p_approve then v_expires else expires_at end,
		reviewed_by = auth.uid()
	where trainer_id = p_trainer and category_code = v_leader;

	if not found then
		update public.trainer_category_status
		set status = case when p_approve then 'verified' else 'rejected' end,
			rejection_reason = case when p_approve then null else trim(p_reason) end,
			expires_at = case when p_approve then v_expires else expires_at end,
			reviewed_by = auth.uid()
		where trainer_id = p_trainer and category_code = p_category;
	end if;

	if not found then
		raise exception 'Spécialité introuvable.' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.admin_review_trainer_category(uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_review_trainer_category(uuid, text, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Notifications : une seule par spécialité (catégorie de tête)
-- -----------------------------------------------------------------------------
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
	-- Catégorie secondaire d'un groupe : la tête notifie déjà
	if public.trainer_specialty_leader(new.category_code) <> new.category_code then
		return new;
	end if;
	v_label := public.trainer_specialty_label(new.category_code);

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

-- -----------------------------------------------------------------------------
-- 5. File de validation : une ligne par spécialité, libellé du groupe
-- -----------------------------------------------------------------------------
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
language sql
stable
security definer
set search_path = public
as $$
	-- admin_training_review_queue_all() vérifie que l'appelant est admin (auth.uid())
	select q.kind, q.item_id, q.owner_id, q.owner_name,
		case when q.kind = 'trainer_category'
			then public.trainer_specialty_label(q.category_code)
			else q.label
		end,
		q.category_code, q.doc_type, q.file_path, q.issued_at, q.expires_at, q.number,
		q.documents_pending, q.submitted_at
	from public.admin_training_review_queue_all() q
	where not public.is_demo_id(q.owner_id)
		and not (
			q.kind = 'trainer_category'
			and public.trainer_specialty_leader(q.category_code) <> q.category_code
			and exists (
				select 1 from public.trainer_category_status s
				where s.trainer_id = q.owner_id
					and s.category_code = public.trainer_specialty_leader(q.category_code)
			)
		);
$$;

revoke execute on function public.admin_training_review_queue() from public, anon;
grant execute on function public.admin_training_review_queue() to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Données existantes
-- -----------------------------------------------------------------------------
-- Pièces rangées sous la catégorie de tête (le trigger s'en charge)
update public.trainer_documents
set category_code = category_code
where category_code in (
	select category_code from public.trainer_specialty_groups
	where category_code <> leader_code
);

-- Lignes manquantes du groupe, recopiées depuis la plus avancée
-- (validée, puis en attente, puis la plus récente)
insert into public.trainer_category_status
	(trainer_id, category_code, status, expires_at, rejection_reason, verified_at, reviewed_by)
select distinct on (src.trainer_id, m.code)
	src.trainer_id, m.code, src.status, src.expires_at, src.rejection_reason,
	src.verified_at, src.reviewed_by
from public.trainer_category_status src
cross join lateral unnest(public.trainer_specialty_members(src.category_code)) as m (code)
where m.code <> src.category_code
	and not exists (
		select 1 from public.trainer_category_status x
		where x.trainer_id = src.trainer_id and x.category_code = m.code
	)
order by src.trainer_id, m.code,
	case src.status when 'verified' then 0 when 'pending' then 1 else 2 end,
	src.updated_at desc
on conflict (trainer_id, category_code) do nothing;

commit;
