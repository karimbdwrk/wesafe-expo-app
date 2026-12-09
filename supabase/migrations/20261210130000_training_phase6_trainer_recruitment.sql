-- =============================================================================
-- WeSafe — Phase 6 : recrutement de formateurs par les centres
--
-- Flux dédié, indépendant des tables historiques jobs / applications :
--   trainer_job_offers        offres « Formateur … » publiées par un centre
--   trainer_job_applications  candidatures (tout candidat peut postuler)
-- Retenir un candidat le rattache au centre (center_trainers, source
-- « recruitment ») et crée sa fiche formateur s'il n'en a pas.
-- Ouvert à tous les centres vérifiés (restriction Premium : phase 7).
--
-- Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.trainer_job_offers (
	id uuid primary key default gen_random_uuid(),
	center_id uuid not null references public.training_centers (id) on delete cascade,
	title text not null check (length(trim(title)) > 0),
	-- Spécialités recherchées (codes de training_categories, contrôlés par trigger)
	category_codes text[] not null default '{}',
	contract_type text not null default 'freelance'
		check (contract_type in ('freelance', 'vacation', 'cdd', 'cdi')),
	-- Rémunération en texte libre (ex. « 250 € / jour »)
	pay text,
	start_date date,
	description text,
	requirements text,
	location_type text not null default 'onsite'
		check (location_type in ('onsite', 'remote', 'hybrid')),
	street text,
	postcode text,
	city text,
	department_code text,
	latitude double precision,
	longitude double precision,
	status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
	published_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table if not exists public.trainer_job_applications (
	id uuid primary key default gen_random_uuid(),
	offer_id uuid not null references public.trainer_job_offers (id) on delete cascade,
	candidate_id uuid not null references public.profiles (id) on delete cascade,
	message text,
	status text not null default 'applied'
		check (status in ('applied', 'selected', 'rejected', 'withdrawn')),
	status_changed_at timestamptz not null default now(),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- Une seule candidature active par candidat et par offre
create unique index if not exists trainer_job_applications_active_uidx
	on public.trainer_job_applications (offer_id, candidate_id)
	where status in ('applied', 'selected');

create index if not exists trainer_job_offers_center_idx on public.trainer_job_offers (center_id);
create index if not exists trainer_job_offers_published_idx
	on public.trainer_job_offers (status, published_at desc) where status = 'published';
create index if not exists trainer_job_applications_offer_idx on public.trainer_job_applications (offer_id);
create index if not exists trainer_job_applications_candidate_idx on public.trainer_job_applications (candidate_id);

drop trigger if exists set_updated_at on public.trainer_job_offers;
create trigger set_updated_at before update on public.trainer_job_offers
	for each row execute function public.training_set_updated_at();
drop trigger if exists set_updated_at on public.trainer_job_applications;
create trigger set_updated_at before update on public.trainer_job_applications
	for each row execute function public.training_set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Fonctions d'aide
-- -----------------------------------------------------------------------------
create or replace function public.trainer_offer_center_of(p_offer uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select center_id from public.trainer_job_offers where id = p_offer;
$$;

-- Offre visible publiquement : publiée par un centre vérifié
create or replace function public.trainer_offer_is_public(p_offer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce((
		select o.status = 'published' and public.center_is_verified(o.center_id)
		from public.trainer_job_offers o
		where o.id = p_offer
	), false);
$$;

-- Le candidat connecté a postulé à cette offre
create or replace function public.candidate_applied_to_offer(p_offer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.trainer_job_applications
		where offer_id = p_offer and candidate_id = auth.uid()
	);
$$;

-- -----------------------------------------------------------------------------
-- 3. Gardes
-- -----------------------------------------------------------------------------

-- 3.1 Offres : centre immuable, spécialités connues, publication si vérifié
create or replace function public.trainer_job_offers_guard()
returns trigger
language plpgsql
as $$
begin
	if exists (
		select 1 from unnest(new.category_codes) c
		where not exists (select 1 from public.training_categories t where t.code = c)
	) then
		raise exception 'Spécialité inconnue.' using errcode = 'P0001';
	end if;

	if tg_op = 'UPDATE' and new.center_id is distinct from old.center_id
		and not public.training_is_privileged() then
		raise exception 'Une offre ne peut pas changer de centre.' using errcode = '42501';
	end if;

	if new.status = 'published'
		and (tg_op = 'INSERT' or old.status is distinct from 'published') then
		if not public.training_is_privileged()
			and not public.center_is_verified(new.center_id) then
			raise exception 'Votre centre doit être vérifié pour publier une offre.' using errcode = 'P0001';
		end if;
		new.published_at := now();
	end if;
	return new;
end;
$$;

drop trigger if exists guard on public.trainer_job_offers;
create trigger guard before insert or update on public.trainer_job_offers
	for each row execute function public.trainer_job_offers_guard();

-- 3.2 Candidatures
--   candidat : création (offre publique) ; applied|selected → withdrawn ;
--              message modifiable tant que « applied »
--   centre   : applied → selected | rejected
create or replace function public.trainer_job_applications_guard()
returns trigger
language plpgsql
as $$
declare
	v_is_candidate boolean;
	v_is_center boolean;
begin
	if tg_op = 'INSERT' then
		if not public.training_is_privileged() then
			if new.candidate_id is distinct from auth.uid() then
				raise exception 'Candidature impossible pour un autre compte.' using errcode = '42501';
			end if;
			if not public.trainer_offer_is_public(new.offer_id) then
				raise exception 'Cette offre n''est plus ouverte.' using errcode = 'P0001';
			end if;
			new.status := 'applied';
		end if;
		new.status_changed_at := now();
		return new;
	end if;

	if new.offer_id is distinct from old.offer_id
		or new.candidate_id is distinct from old.candidate_id then
		raise exception 'Une candidature ne peut pas changer d''offre ni de candidat.' using errcode = '42501';
	end if;
	if new.status is distinct from old.status then
		new.status_changed_at := now();
	end if;
	if public.training_is_privileged() then
		return new;
	end if;

	v_is_candidate := auth.uid() = old.candidate_id;
	v_is_center := auth.uid() = public.trainer_offer_center_of(old.offer_id);

	if v_is_candidate then
		if new.message is distinct from old.message and old.status <> 'applied' then
			raise exception 'Le message ne peut plus être modifié.' using errcode = '42501';
		end if;
		if new.status is distinct from old.status
			and not (old.status in ('applied', 'selected') and new.status = 'withdrawn') then
			raise exception 'Transition de candidature non autorisée.' using errcode = '42501';
		end if;
		return new;
	end if;

	if v_is_center then
		if new.message is distinct from old.message then
			raise exception 'Champ réservé au candidat.' using errcode = '42501';
		end if;
		if new.status is distinct from old.status
			and not (old.status = 'applied' and new.status in ('selected', 'rejected')) then
			raise exception 'Transition de candidature non autorisée.' using errcode = '42501';
		end if;
		return new;
	end if;

	raise exception 'Action non autorisée sur cette candidature.' using errcode = '42501';
end;
$$;

drop trigger if exists guard on public.trainer_job_applications;
create trigger guard before insert or update on public.trainer_job_applications
	for each row execute function public.trainer_job_applications_guard();

-- -----------------------------------------------------------------------------
-- 4. Embauche : candidat retenu → formateur rattaché au centre
-- -----------------------------------------------------------------------------
create or replace function public.trainer_job_applications_hire()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_center uuid;
begin
	if new.status <> 'selected' or old.status = 'selected' then
		return new;
	end if;
	v_center := public.trainer_offer_center_of(new.offer_id);

	insert into public.trainers (id) values (new.candidate_id)
	on conflict (id) do nothing;

	insert into public.center_trainers (center_id, trainer_id, status, source)
	values (v_center, new.candidate_id, 'active', 'recruitment')
	on conflict (center_id, trainer_id) do update
		set status = 'active',
			source = 'recruitment',
			started_at = now(),
			ended_at = null,
			ended_by = null
		where public.center_trainers.status <> 'active';
	return new;
end;
$$;

drop trigger if exists hire on public.trainer_job_applications;
create trigger hire after update of status on public.trainer_job_applications
	for each row execute function public.trainer_job_applications_hire();

-- -----------------------------------------------------------------------------
-- 5. Notifications
-- -----------------------------------------------------------------------------
create or replace function public.trainer_job_applications_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_offer public.trainer_job_offers;
	v_center_name text;
	v_candidate text;
	v_meta jsonb;
begin
	select * into v_offer from public.trainer_job_offers where id = new.offer_id;
	select name into v_center_name from public.training_centers where id = v_offer.center_id;
	select nullif(trim(concat_ws(' ', firstname, lastname)), '') into v_candidate
	from public.profiles where id = new.candidate_id;
	v_meta := jsonb_build_object('offer_id', v_offer.id, 'status', new.status);

	if tg_op = 'INSERT' then
		perform public.training_notify(
			v_offer.center_id,
			'trainer_job_application',
			'Nouvelle candidature',
			coalesce(v_candidate, 'Un candidat') || ' a postulé à votre offre « ' || v_offer.title || ' ».',
			'trainer_job_application', new.id,
			v_meta || jsonb_build_object('audience', 'center')
		);
		return new;
	end if;

	if new.status is not distinct from old.status then
		return new;
	end if;

	if new.status = 'selected' then
		perform public.training_notify(
			new.candidate_id,
			'trainer_job_application_update',
			'Candidature retenue',
			coalesce(v_center_name, 'Le centre') || ' a retenu votre candidature « ' || v_offer.title
				|| ' ». Vous faites maintenant partie de ses formateurs.',
			'trainer_job_application', new.id,
			v_meta || jsonb_build_object('audience', 'candidate')
		);
	elsif new.status = 'rejected' then
		perform public.training_notify(
			new.candidate_id,
			'trainer_job_application_update',
			'Candidature non retenue',
			coalesce(v_center_name, 'Le centre') || ' n''a pas retenu votre candidature « '
				|| v_offer.title || ' ».',
			'trainer_job_application', new.id,
			v_meta || jsonb_build_object('audience', 'candidate')
		);
	elsif new.status = 'withdrawn' then
		perform public.training_notify(
			v_offer.center_id,
			'trainer_job_application_update',
			'Candidature retirée',
			coalesce(v_candidate, 'Un candidat') || ' a retiré sa candidature « ' || v_offer.title || ' ».',
			'trainer_job_application', new.id,
			v_meta || jsonb_build_object('audience', 'center')
		);
	end if;
	return new;
end;
$$;

drop trigger if exists notify_application on public.trainer_job_applications;
create trigger notify_application after insert or update of status on public.trainer_job_applications
	for each row execute function public.trainer_job_applications_notify();

-- -----------------------------------------------------------------------------
-- 6. Candidats d'une offre (pour le centre) : identité, contact et
--    spécialités déjà vérifiées, sans dépendre des règles de profiles.
-- -----------------------------------------------------------------------------
create or replace function public.center_offer_applicants(p_offer uuid)
returns table (
	application_id uuid,
	candidate_id uuid,
	firstname text,
	lastname text,
	phone text,
	email text,
	message text,
	status text,
	created_at timestamptz,
	verified_categories text[]
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
	if public.trainer_offer_center_of(p_offer) is distinct from auth.uid()
		and not public.is_wesafe_admin() then
		raise exception 'Offre introuvable.' using errcode = 'P0002';
	end if;

	return query
	select a.id, a.candidate_id, p.firstname, p.lastname, p.phone, u.email::text,
		a.message, a.status, a.created_at,
		coalesce(array(
			select s.category_code from public.trainer_category_status s
			where s.trainer_id = a.candidate_id
				and public.trainer_is_verified_for(a.candidate_id, s.category_code)
			order by s.category_code
		), '{}')
	from public.trainer_job_applications a
	join public.profiles p on p.id = a.candidate_id
	left join auth.users u on u.id = a.candidate_id
	where a.offer_id = p_offer
	order by (a.status = 'applied') desc, a.created_at desc;
end;
$$;

revoke execute on function public.center_offer_applicants(uuid) from public, anon;
grant execute on function public.center_offer_applicants(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.trainer_job_offers enable row level security;
alter table public.trainer_job_applications enable row level security;

drop policy if exists "Offres formateur : publiques, centre, candidats, admin" on public.trainer_job_offers;
create policy "Offres formateur : publiques, centre, candidats, admin"
	on public.trainer_job_offers for select
	to authenticated
	using (
		public.trainer_offer_is_public(id)
		or center_id = auth.uid()
		or public.candidate_applied_to_offer(id)
		or public.is_wesafe_admin()
	);

drop policy if exists "Offres formateur : création par le centre" on public.trainer_job_offers;
create policy "Offres formateur : création par le centre"
	on public.trainer_job_offers for insert
	to authenticated
	with check (center_id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Offres formateur : mise à jour par le centre" on public.trainer_job_offers;
create policy "Offres formateur : mise à jour par le centre"
	on public.trainer_job_offers for update
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin())
	with check (center_id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Offres formateur : suppression par le centre" on public.trainer_job_offers;
create policy "Offres formateur : suppression par le centre"
	on public.trainer_job_offers for delete
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Candidatures formateur : candidat, centre, admin" on public.trainer_job_applications;
create policy "Candidatures formateur : candidat, centre, admin"
	on public.trainer_job_applications for select
	to authenticated
	using (
		candidate_id = auth.uid()
		or public.trainer_offer_center_of(offer_id) = auth.uid()
		or public.is_wesafe_admin()
	);

drop policy if exists "Candidatures formateur : création par le candidat" on public.trainer_job_applications;
create policy "Candidatures formateur : création par le candidat"
	on public.trainer_job_applications for insert
	to authenticated
	with check (candidate_id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Candidatures formateur : mise à jour candidat ou centre" on public.trainer_job_applications;
create policy "Candidatures formateur : mise à jour candidat ou centre"
	on public.trainer_job_applications for update
	to authenticated
	using (
		candidate_id = auth.uid()
		or public.trainer_offer_center_of(offer_id) = auth.uid()
		or public.is_wesafe_admin()
	)
	with check (
		candidate_id = auth.uid()
		or public.trainer_offer_center_of(offer_id) = auth.uid()
		or public.is_wesafe_admin()
	);

drop policy if exists "Candidatures formateur : suppression par l'admin" on public.trainer_job_applications;
create policy "Candidatures formateur : suppression par l'admin"
	on public.trainer_job_applications for delete
	to authenticated
	using (public.is_wesafe_admin());

-- Le candidat garde l'accès au centre de l'offre à laquelle il a postulé,
-- même si ce centre n'est plus vérifié.
drop policy if exists "Centres : visibles par leurs candidats formateurs" on public.training_centers;
create policy "Centres : visibles par leurs candidats formateurs"
	on public.training_centers for select
	to authenticated
	using (
		exists (
			select 1 from public.trainer_job_offers o
			where o.center_id = training_centers.id
				and public.candidate_applied_to_offer(o.id)
		)
	);

commit;
