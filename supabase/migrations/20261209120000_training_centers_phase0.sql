-- =============================================================================
-- WeSafe — Phase 0 : centres de formation, formateurs, formations, réservations
-- =============================================================================
-- À exécuter UNE fois dans le SQL Editor du projet Supabase (ou via
-- `supabase db push`). Tout est dans une transaction : en cas d'erreur, rien
-- n'est appliqué.
--
-- Hypothèses sur l'existant (à vérifier avant exécution) :
--   • public.profiles(id uuid PK = auth.users.id)   → rôle candidat
--   • public.companies(id uuid PK = auth.users.id)  → rôle pro
--   • Aucun mécanisme admin en base : on crée public.wesafe_admins, alimentée
--     avec le SUPERADMIN_ID de app.json. S'il existe déjà un mécanisme admin,
--     remplacer uniquement le corps de public.is_wesafe_admin().
--
-- Conventions :
--   • Statuts en anglais, alignés sur l'existant : pending | verified | rejected
--     (+ expired pour les documents).
--   • Rôle déduit des tables : training_centers → « center » (exclusif),
--     trainers → formateur (cumulable avec candidat : trainers.id → profiles.id).
--   • La visibilité publique d'une formation est calculée EN BASE, à la volée
--     (dates d'expiration comprises) : pas besoin de tâche planifiée pour
--     dépublier une formation dont un document a expiré.
--   • Les triggers « guard » sont en SECURITY INVOKER : current_user vaut
--     anon / authenticated pour l'app, service_role / postgres côté serveur
--     (considérés comme privilégiés, comme l'admin).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Administration
-- -----------------------------------------------------------------------------

create table if not exists public.wesafe_admins (
	user_id uuid primary key references auth.users (id) on delete cascade,
	created_at timestamptz not null default now()
);
alter table public.wesafe_admins enable row level security;
-- Aucune policy : table lisible uniquement via les fonctions SECURITY DEFINER.

-- SUPERADMIN_ID (app.json > extra)
insert into public.wesafe_admins (user_id)
select 'c5f72d6f-7ab4-4e19-8b3b-12714740efad'::uuid
where exists (
	select 1 from auth.users where id = 'c5f72d6f-7ab4-4e19-8b3b-12714740efad'::uuid
)
on conflict do nothing;

create or replace function public.is_wesafe_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (select 1 from public.wesafe_admins where user_id = auth.uid());
$$;

-- Appelant privilégié : serveur (service_role, postgres…) ou admin WeSafe.
-- SECURITY INVOKER volontaire : current_user doit refléter le rôle appelant.
create or replace function public.training_is_privileged()
returns boolean
language sql
stable
set search_path = public
as $$
	select current_user not in ('anon', 'authenticated') or public.is_wesafe_admin();
$$;

create or replace function public.training_set_updated_at()
returns trigger
language plpgsql
as $$
begin
	new.updated_at := now();
	return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Référentiel des catégories de formation
-- -----------------------------------------------------------------------------
-- Codes à garder alignés avec constants/trainingRequirements.js (qui porte la
-- liste des documents requis). Libellés et familles à valider avec la liste
-- officielle.

create table public.training_categories (
	code text primary key check (code ~ '^[a-z0-9_]+$'),
	family text not null check (
		family in (
			'cnaps_surveillance',
			'cnaps_armed',
			'cnaps_specialties',
			'cnaps_other',
			'fire_safety',
			'first_aid',
			'other'
		)
	),
	label text not null,
	-- Périodicité de recyclage en mois (recyclages ciblés, phase 7) — à renseigner.
	recycling_months integer check (recycling_months > 0),
	is_active boolean not null default true,
	sort_order integer not null default 0
);

alter table public.training_categories enable row level security;

create policy "Catégories lisibles par tous"
	on public.training_categories for select
	to anon, authenticated
	using (true);

create policy "Catégories gérées par l'admin"
	on public.training_categories for all
	to authenticated
	using (public.is_wesafe_admin())
	with check (public.is_wesafe_admin());

insert into public.training_categories (code, family, label, sort_order) values
	-- CNAPS surveillance / gardiennage
	('tfp_aps', 'cnaps_surveillance', 'TFP Agent de prévention et de sécurité (APS)', 10),
	('mac_aps', 'cnaps_surveillance', 'MAC APS', 11),
	('aps_modules', 'cnaps_surveillance', 'Modules complémentaires APS', 12),
	-- CNAPS agents armés
	('armed_cat_d', 'cnaps_armed', 'Agent armé — catégorie D', 20),
	('armed_firearms', 'cnaps_armed', 'Agent armé — armes à feu', 21),
	-- CNAPS spécialités
	('dog_handler', 'cnaps_specialties', 'Agent cynophile', 30),
	('explosive_detection', 'cnaps_specialties', 'Détection d''explosifs', 31),
	('video_protection', 'cnaps_specialties', 'Vidéoprotection (OVP)', 32),
	('remote_monitoring', 'cnaps_specialties', 'Télésurveillance', 33),
	('airport_security', 'cnaps_specialties', 'Sûreté aéroportuaire', 34),
	-- CNAPS autres activités
	('close_protection', 'cnaps_other', 'Protection physique des personnes', 40),
	('private_investigation', 'cnaps_other', 'Recherches privées', 41),
	('cash_transport', 'cnaps_other', 'Transport de fonds', 42),
	('security_managers', 'cnaps_other', 'Dirigeants d''entreprise de sécurité', 43),
	('astp', 'cnaps_other', 'ASTP', 44),
	-- Sécurité incendie
	('ssiap_1', 'fire_safety', 'SSIAP 1', 50),
	('ssiap_2', 'fire_safety', 'SSIAP 2', 51),
	('ssiap_3', 'fire_safety', 'SSIAP 3', 52),
	('fire_basics', 'fire_safety', 'EPI / ESI / évacuation / extincteurs', 53),
	-- Secourisme
	('sst', 'first_aid', 'SST', 60),
	('mac_sst', 'first_aid', 'MAC SST', 61),
	('prap', 'first_aid', 'PRAP', 62),
	('psc1', 'first_aid', 'PSC1', 63),
	('pse1', 'first_aid', 'PSE1', 64),
	('pse2', 'first_aid', 'PSE2', 65),
	('sst_trainer_of_trainers', 'first_aid', 'Formateur de formateurs SST', 66),
	-- Autres
	('electrical_clearance', 'other', 'Habilitation électrique', 70),
	('work_at_height', 'other', 'Travail en hauteur', 71),
	('atex', 'other', 'ATEX', 72),
	('chemical_risk', 'other', 'Risque chimique', 73),
	('mediation', 'other', 'Médiation', 74),
	('asvp', 'other', 'ASVP', 75);

-- -----------------------------------------------------------------------------
-- 3. Tables
-- -----------------------------------------------------------------------------

-- 3.1 Centres de formation (rôle exclusif, id = auth.users.id)
create table public.training_centers (
	id uuid primary key references auth.users (id) on delete cascade,
	name text not null check (length(trim(name)) > 0),
	description text,
	siret text check (siret ~ '^[0-9]{14}$'),
	nda_number text check (nda_number ~ '^[0-9]{11}$'),
	email text,
	phone text,
	website text,
	logo_url text,
	street text,
	postcode text,
	city text,
	department_code text,
	latitude double precision,
	longitude double precision,
	status text not null default 'pending'
		check (status in ('pending', 'verified', 'rejected', 'suspended')),
	rejection_reason text,
	verified_at timestamptz,
	subscription_status text not null default 'center_standard'
		check (subscription_status in ('center_standard', 'center_plus', 'center_premium')),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- 3.2 Documents génériques du centre (NDA, K-bis, URSSAF, RC pro)
create table public.training_center_documents (
	id uuid primary key default gen_random_uuid(),
	center_id uuid not null references public.training_centers (id) on delete cascade,
	type text not null check (type in ('nda', 'kbis', 'urssaf', 'rc_pro')),
	-- Chemin dans le bucket privé training-documents : centers/<center_id>/…
	file_path text not null,
	issued_at date,
	expires_at date,
	status text not null default 'pending'
		check (status in ('pending', 'verified', 'rejected', 'expired')),
	rejection_reason text,
	reviewed_by uuid references auth.users (id) on delete set null,
	reviewed_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	-- L'attestation URSSAF doit être datée (validité 6 mois)
	constraint urssaf_issued_at_required check (type <> 'urssaf' or issued_at is not null)
);

-- Un seul document EN ATTENTE par type et par centre. Un document validé peut
-- coexister avec son remplaçant en attente (renouvellement URSSAF avant
-- échéance) ; l'historique (refusés, expirés) est conservé.
create unique index training_center_documents_pending_uidx
	on public.training_center_documents (center_id, type)
	where status = 'pending';

-- 3.3 Formateurs (rôle cumulable : un formateur est aussi candidat)
create table public.trainers (
	id uuid primary key references public.profiles (id) on delete cascade,
	bio text,
	years_experience integer check (years_experience >= 0),
	status text not null default 'active' check (status in ('active', 'suspended')),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- 3.4 Rattachement centre ↔ formateur (n-n)
create table public.center_trainers (
	center_id uuid not null references public.training_centers (id) on delete cascade,
	trainer_id uuid not null references public.trainers (id) on delete cascade,
	status text not null default 'active' check (status in ('active', 'ended')),
	source text not null default 'invitation'
		check (source in ('invitation', 'recruitment', 'admin')),
	started_at timestamptz not null default now(),
	ended_at timestamptz,
	ended_by uuid references auth.users (id) on delete set null,
	primary key (center_id, trainer_id)
);

-- 3.5 Invitations d'un centre vers un formateur (par email)
-- L'invité voit ses invitations via l'email de son compte (vérifié par OTP) et
-- répond avec la RPC respond_trainer_invitation : pas de jeton à gérer.
create table public.trainer_invitations (
	id uuid primary key default gen_random_uuid(),
	center_id uuid not null references public.training_centers (id) on delete cascade,
	email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
	message text,
	status text not null default 'pending'
		check (status in ('pending', 'accepted', 'declined', 'revoked')),
	expires_at timestamptz not null default (now() + interval '30 days'),
	responded_at timestamptz,
	created_at timestamptz not null default now()
);

create unique index trainer_invitations_pending_uidx
	on public.trainer_invitations (center_id, email)
	where status = 'pending';

-- 3.6 Documents du formateur
-- category_code NULL = document générique (pièce d'identité : doc_type 'identity').
create table public.trainer_documents (
	id uuid primary key default gen_random_uuid(),
	trainer_id uuid not null references public.trainers (id) on delete cascade,
	category_code text references public.training_categories (code),
	-- Type de document : codes définis dans constants/trainingRequirements.js
	doc_type text not null check (doc_type ~ '^[a-z0-9_]+$'),
	-- Chemin dans le bucket privé training-documents : trainers/<trainer_id>/…
	file_path text not null,
	number text,
	issued_at date,
	expires_at date,
	status text not null default 'pending'
		check (status in ('pending', 'verified', 'rejected', 'expired')),
	rejection_reason text,
	reviewed_by uuid references auth.users (id) on delete set null,
	reviewed_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- 3.7 Vérification du formateur PAR catégorie (SSIAP vérifié, APS en attente…)
create table public.trainer_category_status (
	trainer_id uuid not null references public.trainers (id) on delete cascade,
	category_code text not null references public.training_categories (code),
	status text not null default 'pending'
		check (status in ('pending', 'verified', 'rejected', 'expired')),
	-- Fixée par l'admin : la plus proche échéance des documents de la catégorie
	expires_at date,
	rejection_reason text,
	verified_at timestamptz,
	reviewed_by uuid references auth.users (id) on delete set null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	primary key (trainer_id, category_code)
);

-- 3.8 Formations (catalogue du centre)
create table public.trainings (
	id uuid primary key default gen_random_uuid(),
	center_id uuid not null references public.training_centers (id) on delete cascade,
	category_code text not null references public.training_categories (code),
	title text not null check (length(trim(title)) > 0),
	description text,
	prerequisites text,
	duration_hours numeric(6, 1) check (duration_hours > 0),
	-- Prix indicatif : le paiement se fait directement au centre
	price_cents integer check (price_cents >= 0),
	-- Financements acceptés, à titre informatif (cpf, france_travail, opco…)
	funding_options text[] not null default '{}',
	location_type text not null default 'onsite'
		check (location_type in ('onsite', 'remote', 'hybrid')),
	street text,
	postcode text,
	city text,
	department_code text,
	latitude double precision,
	longitude double precision,
	status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
	published_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- 3.9 Sessions d'une formation (dates + places)
create table public.training_sessions (
	id uuid primary key default gen_random_uuid(),
	training_id uuid not null references public.trainings (id) on delete cascade,
	start_date date not null,
	end_date date not null,
	schedule_details text,
	registration_deadline date,
	capacity integer not null check (capacity > 0),
	-- Places confirmées, tenu à jour par trigger (lisible sans voir les réservations)
	seats_taken integer not null default 0 check (seats_taken >= 0),
	status text not null default 'scheduled'
		check (status in ('scheduled', 'cancelled', 'completed')),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	constraint session_dates_order check (end_date >= start_date),
	constraint session_seats_within_capacity check (seats_taken <= capacity)
);

-- 3.10 Formateurs assignés à une formation
create table public.training_trainers (
	training_id uuid not null references public.trainings (id) on delete cascade,
	trainer_id uuid not null references public.trainers (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (training_id, trainer_id)
);

-- 3.11 Réservations (candidats uniquement, paiement au centre)
create table public.training_bookings (
	id uuid primary key default gen_random_uuid(),
	-- restrict : impossible de supprimer une session qui a des réservations
	session_id uuid not null references public.training_sessions (id) on delete restrict,
	candidate_id uuid not null references public.profiles (id) on delete cascade,
	status text not null default 'pending'
		check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
	cancelled_by text check (cancelled_by in ('candidate', 'center', 'system')),
	candidate_message text,
	center_note text,
	status_changed_at timestamptz not null default now(),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- Une seule réservation active par candidat et par session
create unique index training_bookings_active_uidx
	on public.training_bookings (session_id, candidate_id)
	where status in ('pending', 'confirmed');

-- -----------------------------------------------------------------------------
-- 4. Index
-- -----------------------------------------------------------------------------

create index on public.training_centers (status);
create index on public.training_center_documents (center_id);
create index on public.center_trainers (trainer_id);
create index on public.trainer_invitations (email) where status = 'pending';
create index on public.trainer_documents (trainer_id);
create index on public.trainer_documents (trainer_id, category_code);
create index on public.trainer_category_status (category_code, status);
create index on public.trainings (center_id);
create index on public.trainings (category_code, status);
create index on public.trainings (department_code) where status = 'published';
create index on public.training_sessions (training_id, start_date);
create index on public.training_trainers (trainer_id);
create index on public.training_bookings (session_id);
create index on public.training_bookings (candidate_id);

-- -----------------------------------------------------------------------------
-- 5. Fonctions de vérification (SECURITY DEFINER : lisent sans RLS)
-- -----------------------------------------------------------------------------

-- Le compte a-t-il déjà un rôle candidat ou entreprise ?
create or replace function public.account_has_candidate_or_company(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (select 1 from public.profiles where id = p_user)
		or exists (select 1 from public.companies where id = p_user);
$$;

create or replace function public.account_is_training_center(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (select 1 from public.training_centers where id = p_user);
$$;

-- Centre vérifié : statut validé par l'admin ET les 4 documents validés et non expirés.
create or replace function public.center_is_verified(p_center uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.training_centers c
		where c.id = p_center and c.status = 'verified'
	)
	and (
		select count(distinct d.type)
		from public.training_center_documents d
		where d.center_id = p_center
			and d.status = 'verified'
			and (d.expires_at is null or d.expires_at >= current_date)
	) = 4;
$$;

-- Formateur vérifié pour une catégorie : actif, pièce d'identité valide,
-- catégorie validée et non expirée.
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
	and exists (
		select 1 from public.trainer_documents d
		where d.trainer_id = p_trainer
			and d.doc_type = 'identity'
			and d.status = 'verified'
			and (d.expires_at is null or d.expires_at >= current_date)
	)
	and exists (
		select 1 from public.trainer_category_status s
		where s.trainer_id = p_trainer
			and s.category_code = p_category
			and s.status = 'verified'
			and (s.expires_at is null or s.expires_at >= current_date)
	);
$$;

create or replace function public.center_has_active_trainer(p_center uuid, p_trainer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.center_trainers
		where center_id = p_center and trainer_id = p_trainer and status = 'active'
	);
$$;

-- Le centre connaît ce formateur (rattaché, ou rattachement terminé).
create or replace function public.center_knows_trainer(p_center uuid, p_trainer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.center_trainers
		where center_id = p_center and trainer_id = p_trainer
	);
$$;

-- Le formateur courant est lié au centre, ou y est invité.
create or replace function public.trainer_knows_center(p_center uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.center_trainers
		where center_id = p_center and trainer_id = auth.uid()
	)
	or exists (
		select 1 from public.trainer_invitations
		where center_id = p_center
			and status = 'pending'
			and email = lower(coalesce(auth.jwt() ->> 'email', ''))
	);
$$;

-- RÈGLE DE PUBLICATION : formation publiée, centre vérifié, et chaque
-- formateur assigné (s'il y en a) est rattaché (actif) au centre ET vérifié
-- pour la catégorie de la formation. Une formation SANS formateur assigné reste
-- publiable : le centre peut gérer ses formateurs en interne, hors de l'app.
create or replace function public.training_is_publishable(p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce((
		select t.status = 'published'
			and public.center_is_verified(t.center_id)
			and not exists (
				select 1 from public.training_trainers tt
				where tt.training_id = t.id
					and not (
						public.center_has_active_trainer(t.center_id, tt.trainer_id)
						and public.trainer_is_verified_for(tt.trainer_id, t.category_code)
					)
			)
		from public.trainings t
		where t.id = p_training
	), false);
$$;

create or replace function public.training_center_of(p_training uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select center_id from public.trainings where id = p_training;
$$;

create or replace function public.session_training_of(p_session uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select training_id from public.training_sessions where id = p_session;
$$;

create or replace function public.session_center_of(p_session uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select t.center_id
	from public.training_sessions s
	join public.trainings t on t.id = s.training_id
	where s.id = p_session;
$$;

create or replace function public.is_trainer_assigned(p_training uuid, p_trainer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.training_trainers
		where training_id = p_training and trainer_id = p_trainer
	);
$$;

-- Formateur visible publiquement : assigné à au moins une formation publiable.
create or replace function public.trainer_is_public(p_trainer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.training_trainers tt
		where tt.trainer_id = p_trainer
			and public.training_is_publishable(tt.training_id)
	);
$$;

-- Qui peut voir une formation (et ses sessions / formateurs) ?
create or replace function public.can_view_training(p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select public.training_is_publishable(p_training)
		or public.training_center_of(p_training) = auth.uid()
		or public.is_trainer_assigned(p_training, auth.uid())
		or public.is_wesafe_admin();
$$;

-- Session ouverte à la réservation
create or replace function public.session_is_bookable(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce((
		select s.status = 'scheduled'
			and s.start_date > current_date
			and (s.registration_deadline is null or s.registration_deadline >= current_date)
			and s.seats_taken < s.capacity
			and public.training_is_publishable(s.training_id)
		from public.training_sessions s
		where s.id = p_session
	), false);
$$;

-- -----------------------------------------------------------------------------
-- 6. Triggers : updated_at
-- -----------------------------------------------------------------------------

create trigger set_updated_at before update on public.training_centers
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.training_center_documents
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.trainers
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.trainer_documents
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.trainer_category_status
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.trainings
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.training_sessions
	for each row execute function public.training_set_updated_at();
create trigger set_updated_at before update on public.training_bookings
	for each row execute function public.training_set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Triggers : exclusivité des rôles
-- -----------------------------------------------------------------------------

-- Un centre ne peut pas être aussi candidat ou entreprise…
create or replace function public.training_centers_exclusive_role()
returns trigger
language plpgsql
as $$
begin
	if public.account_has_candidate_or_company(new.id) then
		raise exception 'Ce compte est déjà candidat ou entreprise : il ne peut pas devenir centre de formation.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

create trigger exclusive_role before insert on public.training_centers
	for each row execute function public.training_centers_exclusive_role();

-- … et réciproquement (triggers ajoutés sur les tables existantes : ils ne
-- bloquent que la combinaison impossible « centre + candidat/entreprise »).
create or replace function public.block_role_if_training_center()
returns trigger
language plpgsql
as $$
begin
	if public.account_is_training_center(new.id) then
		raise exception 'Ce compte est un centre de formation : il ne peut pas être candidat ou entreprise.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

create trigger block_if_training_center before insert on public.profiles
	for each row execute function public.block_role_if_training_center();
create trigger block_if_training_center before insert on public.companies
	for each row execute function public.block_role_if_training_center();

-- -----------------------------------------------------------------------------
-- 8. Triggers : champs réservés à l'administration
-- -----------------------------------------------------------------------------

-- 8.1 Centre : statut, motif de refus, date de vérification, abonnement
create or replace function public.training_centers_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		if tg_op = 'UPDATE' and new.status = 'verified' and old.status is distinct from 'verified' then
			new.verified_at := coalesce(new.verified_at, now());
		end if;
		return new;
	end if;

	if tg_op = 'INSERT' then
		new.status := 'pending';
		new.rejection_reason := null;
		new.verified_at := null;
		new.subscription_status := 'center_standard';
		return new;
	end if;

	if new.id is distinct from old.id
		or new.status is distinct from old.status
		or new.rejection_reason is distinct from old.rejection_reason
		or new.verified_at is distinct from old.verified_at
		or new.subscription_status is distinct from old.subscription_status then
		raise exception 'Champ réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.training_centers
	for each row execute function public.training_centers_guard();

-- 8.2 Documents (centre et formateur) : même logique
--   • l'utilisateur dépose en « pending », ne touche jamais au statut ;
--   • un document examiné ne se modifie plus : on en dépose un nouveau ;
--   • URSSAF : échéance automatique à 6 mois après la date d'émission.
create or replace function public.training_documents_guard()
returns trigger
language plpgsql
as $$
begin
	-- IF imbriqués : PL/pgSQL n'évalue pas AND en court-circuit, et
	-- trainer_documents n'a pas de colonne « type ».
	if tg_table_name = 'training_center_documents' then
		if (to_jsonb(new) ->> 'type') = 'urssaf'
			and new.expires_at is null
			and new.issued_at is not null then
			new.expires_at := (new.issued_at + interval '6 months')::date;
		end if;
	end if;

	if public.training_is_privileged() then
		if tg_op = 'UPDATE' and new.status is distinct from old.status
			and new.status in ('verified', 'rejected') then
			new.reviewed_at := now();
			new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
		end if;
		return new;
	end if;

	if tg_op = 'INSERT' then
		new.status := 'pending';
		new.rejection_reason := null;
		new.reviewed_by := null;
		new.reviewed_at := null;
		return new;
	end if;

	if old.status <> 'pending' then
		raise exception 'Ce document a déjà été examiné : envoyez-en un nouveau.' using errcode = '42501';
	end if;
	if new.status is distinct from old.status
		or new.rejection_reason is distinct from old.rejection_reason
		or new.reviewed_by is distinct from old.reviewed_by
		or new.reviewed_at is distinct from old.reviewed_at then
		raise exception 'Champ réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
	if (tg_table_name = 'training_center_documents'
			and (to_jsonb(new) ->> 'center_id') is distinct from (to_jsonb(old) ->> 'center_id'))
		or (tg_table_name = 'trainer_documents'
			and (to_jsonb(new) ->> 'trainer_id') is distinct from (to_jsonb(old) ->> 'trainer_id')) then
		raise exception 'Le propriétaire d''un document ne peut pas changer.' using errcode = '42501';
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.training_center_documents
	for each row execute function public.training_documents_guard();
create trigger guard before insert or update on public.trainer_documents
	for each row execute function public.training_documents_guard();

-- 8.3 Formateur : statut (actif / suspendu) réservé à l'admin
create or replace function public.trainers_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.status := 'active';
		return new;
	end if;
	if new.id is distinct from old.id or new.status is distinct from old.status then
		raise exception 'Champ réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.trainers
	for each row execute function public.trainers_guard();

-- 8.4 Vérification par catégorie : le formateur demande (pending), l'admin tranche.
-- Après un refus ou une expiration, le formateur peut redemander (→ pending).
create or replace function public.trainer_category_status_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		if new.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from 'verified') then
			new.verified_at := now();
			new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
		end if;
		return new;
	end if;

	if tg_op = 'INSERT' then
		new.status := 'pending';
		new.expires_at := null;
		new.rejection_reason := null;
		new.verified_at := null;
		new.reviewed_by := null;
		return new;
	end if;

	if old.status in ('rejected', 'expired')
		and new.status = 'pending'
		and new.trainer_id = old.trainer_id
		and new.category_code = old.category_code
		and new.expires_at is not distinct from old.expires_at
		and new.verified_at is not distinct from old.verified_at
		and new.reviewed_by is not distinct from old.reviewed_by then
		new.rejection_reason := null;
		return new;
	end if;

	raise exception 'Seule l''administration WeSafe peut modifier une vérification.' using errcode = '42501';
end;
$$;

create trigger guard before insert or update on public.trainer_category_status
	for each row execute function public.trainer_category_status_guard();

-- 8.5 Invitations : le centre crée (pending) et peut révoquer ; l'invité répond par RPC.
create or replace function public.trainer_invitations_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.email := lower(trim(new.email));
		new.status := 'pending';
		new.responded_at := null;
		return new;
	end if;
	if old.status = 'pending'
		and new.status = 'revoked'
		and new.center_id = old.center_id
		and new.email = old.email then
		new.responded_at := now();
		return new;
	end if;
	raise exception 'Une invitation ne peut qu''être révoquée par le centre.' using errcode = '42501';
end;
$$;

create trigger guard before insert or update on public.trainer_invitations
	for each row execute function public.trainer_invitations_guard();

-- 8.6 Rattachement : création par RPC / serveur uniquement ; le centre ou le
-- formateur peut seulement y mettre fin.
create or replace function public.center_trainers_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		if new.status = 'ended' and old.status = 'active' then
			new.ended_at := coalesce(new.ended_at, now());
		end if;
		return new;
	end if;
	if old.status = 'active'
		and new.status = 'ended'
		and new.center_id = old.center_id
		and new.trainer_id = old.trainer_id
		and new.source = old.source
		and new.started_at = old.started_at then
		new.ended_at := now();
		new.ended_by := auth.uid();
		return new;
	end if;
	raise exception 'Un rattachement ne peut qu''être terminé.' using errcode = '42501';
end;
$$;

create trigger guard before update on public.center_trainers
	for each row execute function public.center_trainers_guard();

-- 8.7 Formations : centre immuable, date de publication
create or replace function public.trainings_guard()
returns trigger
language plpgsql
as $$
begin
	if tg_op = 'UPDATE' and new.center_id is distinct from old.center_id
		and not public.training_is_privileged() then
		raise exception 'Une formation ne peut pas changer de centre.' using errcode = '42501';
	end if;
	if new.status = 'published'
		and (tg_op = 'INSERT' or old.status is distinct from 'published') then
		new.published_at := now();
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.trainings
	for each row execute function public.trainings_guard();

-- 8.8 Sessions : seats_taken tenu par trigger, capacité ≥ places prises
create or replace function public.training_sessions_guard()
returns trigger
language plpgsql
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.seats_taken := 0;
		return new;
	end if;
	if new.training_id is distinct from old.training_id then
		raise exception 'Une session ne peut pas changer de formation.' using errcode = '42501';
	end if;
	new.seats_taken := old.seats_taken;
	if new.capacity < old.seats_taken then
		raise exception 'La capacité ne peut pas être inférieure au nombre de places déjà confirmées (%).', old.seats_taken
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.training_sessions
	for each row execute function public.training_sessions_guard();

-- Session annulée → réservations en cours annulées (le centre prévient les candidats)
create or replace function public.training_sessions_cancel_bookings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	update public.training_bookings
	set status = 'cancelled', cancelled_by = 'center'
	where session_id = new.id and status in ('pending', 'confirmed');
	return new;
end;
$$;

create trigger cancel_bookings after update of status on public.training_sessions
	for each row
	when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
	execute function public.training_sessions_cancel_bookings();

-- 8.9 Assignation : uniquement un formateur rattaché (actif) au centre
create or replace function public.training_trainers_guard()
returns trigger
language plpgsql
as $$
begin
	if not public.center_has_active_trainer(public.training_center_of(new.training_id), new.trainer_id) then
		raise exception 'Ce formateur n''est pas rattaché à votre centre.' using errcode = 'P0001';
	end if;
	return new;
end;
$$;

create trigger guard before insert or update on public.training_trainers
	for each row execute function public.training_trainers_guard();

-- 8.10 Réservations : création par le candidat, transitions contrôlées
--   candidat : pending|confirmed → cancelled ; message modifiable tant que pending
--   centre   : pending → confirmed | rejected ; confirmed → cancelled ; note interne
create or replace function public.training_bookings_guard()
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
				raise exception 'Réservation impossible pour un autre compte.' using errcode = '42501';
			end if;
			if not public.session_is_bookable(new.session_id) then
				raise exception 'Cette session n''est pas ouverte à la réservation.' using errcode = 'P0001';
			end if;
			new.status := 'pending';
			new.cancelled_by := null;
			new.center_note := null;
		end if;
		new.status_changed_at := now();
		return new;
	end if;

	-- UPDATE
	if new.session_id is distinct from old.session_id
		or new.candidate_id is distinct from old.candidate_id then
		raise exception 'Une réservation ne peut pas changer de session ni de candidat.' using errcode = '42501';
	end if;
	if new.status is distinct from old.status then
		new.status_changed_at := now();
	end if;

	if public.training_is_privileged() then
		return new;
	end if;

	v_is_candidate := auth.uid() = old.candidate_id;
	v_is_center := auth.uid() = public.session_center_of(old.session_id);

	if v_is_candidate then
		if new.center_note is distinct from old.center_note then
			raise exception 'Champ réservé au centre.' using errcode = '42501';
		end if;
		if new.candidate_message is distinct from old.candidate_message and old.status <> 'pending' then
			raise exception 'Le message ne peut plus être modifié.' using errcode = '42501';
		end if;
		if new.status is distinct from old.status then
			if not (old.status in ('pending', 'confirmed') and new.status = 'cancelled') then
				raise exception 'Transition de réservation non autorisée.' using errcode = '42501';
			end if;
			new.cancelled_by := 'candidate';
		elsif new.cancelled_by is distinct from old.cancelled_by then
			raise exception 'Champ non modifiable.' using errcode = '42501';
		end if;
		return new;
	end if;

	if v_is_center then
		if new.candidate_message is distinct from old.candidate_message then
			raise exception 'Champ réservé au candidat.' using errcode = '42501';
		end if;
		if new.status is distinct from old.status then
			if old.status = 'pending' and new.status in ('confirmed', 'rejected') then
				new.cancelled_by := null;
			elsif old.status = 'confirmed' and new.status = 'cancelled' then
				new.cancelled_by := 'center';
			else
				raise exception 'Transition de réservation non autorisée.' using errcode = '42501';
			end if;
		elsif new.cancelled_by is distinct from old.cancelled_by then
			raise exception 'Champ non modifiable.' using errcode = '42501';
		end if;
		return new;
	end if;

	raise exception 'Action non autorisée sur cette réservation.' using errcode = '42501';
end;
$$;

create trigger guard before insert or update on public.training_bookings
	for each row execute function public.training_bookings_guard();

-- Compteur de places confirmées (+ contrôle de capacité atomique)
create or replace function public.training_bookings_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_old integer := 0;
	v_new integer := 0;
	v_session uuid;
begin
	if tg_op in ('UPDATE', 'DELETE') and old.status = 'confirmed' then
		v_old := 1;
	end if;
	if tg_op in ('INSERT', 'UPDATE') and new.status = 'confirmed' then
		v_new := 1;
	end if;
	v_session := case when tg_op = 'DELETE' then old.session_id else new.session_id end;

	if v_new - v_old > 0 then
		update public.training_sessions
		set seats_taken = seats_taken + 1
		where id = v_session and seats_taken < capacity;
		if not found then
			raise exception 'Session complète : plus de place disponible.' using errcode = 'P0001';
		end if;
	elsif v_new - v_old < 0 then
		update public.training_sessions
		set seats_taken = greatest(seats_taken - 1, 0)
		where id = v_session;
	end if;

	return null;
end;
$$;

create trigger seats after insert or update of status or delete on public.training_bookings
	for each row execute function public.training_bookings_seats();

-- -----------------------------------------------------------------------------
-- 9. RPC : réponse à une invitation
-- -----------------------------------------------------------------------------
-- Appel depuis l'app : supabase.rpc("respond_trainer_invitation",
--   { p_invitation_id, p_accept }). Accepter crée la ligne trainers si besoin
-- (le compte doit déjà avoir un profil candidat) puis le rattachement actif.

create or replace function public.respond_trainer_invitation(p_invitation_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	v_inv public.trainer_invitations;
	v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
	if auth.uid() is null then
		raise exception 'Connexion requise.' using errcode = '42501';
	end if;

	select * into v_inv
	from public.trainer_invitations
	where id = p_invitation_id
	for update;

	if not found or v_inv.email <> v_email then
		raise exception 'Invitation introuvable.' using errcode = 'P0002';
	end if;
	if v_inv.status <> 'pending' or v_inv.expires_at < now() then
		raise exception 'Cette invitation n''est plus valable.' using errcode = 'P0001';
	end if;

	if p_accept then
		if not exists (select 1 from public.profiles where id = auth.uid()) then
			raise exception 'Créez d''abord votre profil candidat pour devenir formateur.' using errcode = 'P0001';
		end if;

		insert into public.trainers (id) values (auth.uid())
		on conflict (id) do nothing;

		insert into public.center_trainers (center_id, trainer_id, status, source)
		values (v_inv.center_id, auth.uid(), 'active', 'invitation')
		on conflict (center_id, trainer_id) do update
			set status = 'active',
				source = 'invitation',
				started_at = now(),
				ended_at = null,
				ended_by = null;

		update public.trainer_invitations
		set status = 'accepted', responded_at = now()
		where id = v_inv.id;
	else
		update public.trainer_invitations
		set status = 'declined', responded_at = now()
		where id = v_inv.id;
	end if;
end;
$$;

revoke execute on function public.respond_trainer_invitation(uuid, boolean) from public, anon;
grant execute on function public.respond_trainer_invitation(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Expiration des documents (affichage + relances)
-- -----------------------------------------------------------------------------
-- La visibilité publique tient déjà compte des dates ; cette fonction passe les
-- documents échus en « expired » pour l'affichage et les notifications.
-- À planifier une fois par jour (extension pg_cron) :
--   select cron.schedule('expire-training-documents', '15 3 * * *',
--     $$select public.expire_training_documents()$$);

create or replace function public.expire_training_documents()
returns void
language sql
security definer
set search_path = public
as $$
	update public.training_center_documents
	set status = 'expired'
	where status = 'verified' and expires_at < current_date;

	update public.trainer_documents
	set status = 'expired'
	where status = 'verified' and expires_at < current_date;

	update public.trainer_category_status
	set status = 'expired'
	where status = 'verified' and expires_at < current_date;
$$;

revoke execute on function public.expire_training_documents() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 11. Row Level Security
-- -----------------------------------------------------------------------------

alter table public.training_centers enable row level security;
alter table public.training_center_documents enable row level security;
alter table public.trainers enable row level security;
alter table public.center_trainers enable row level security;
alter table public.trainer_invitations enable row level security;
alter table public.trainer_documents enable row level security;
alter table public.trainer_category_status enable row level security;
alter table public.trainings enable row level security;
alter table public.training_sessions enable row level security;
alter table public.training_trainers enable row level security;
alter table public.training_bookings enable row level security;

-- 11.1 training_centers
create policy "Centres vérifiés publics ; le centre, ses formateurs et l'admin voient le reste"
	on public.training_centers for select
	to anon, authenticated
	using (
		status = 'verified'
		or id = auth.uid()
		or public.trainer_knows_center(id)
		or public.is_wesafe_admin()
	);

create policy "Création de son propre centre"
	on public.training_centers for insert
	to authenticated
	with check (id = auth.uid());

create policy "Mise à jour par le centre ou l'admin"
	on public.training_centers for update
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin())
	with check (id = auth.uid() or public.is_wesafe_admin());

create policy "Suppression par l'admin"
	on public.training_centers for delete
	to authenticated
	using (public.is_wesafe_admin());

-- 11.2 training_center_documents
create policy "Documents du centre : lecture centre et admin"
	on public.training_center_documents for select
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents du centre : dépôt par le centre"
	on public.training_center_documents for insert
	to authenticated
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents du centre : mise à jour centre (en attente) et admin"
	on public.training_center_documents for update
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin())
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents du centre : suppression des non validés"
	on public.training_center_documents for delete
	to authenticated
	using (
		(center_id = auth.uid() and status in ('pending', 'rejected'))
		or public.is_wesafe_admin()
	);

-- 11.3 trainers
create policy "Formateurs : soi, centres liés, admin, et formateurs de formations publiques"
	on public.trainers for select
	to anon, authenticated
	using (
		id = auth.uid()
		or public.center_knows_trainer(auth.uid(), id)
		or public.is_wesafe_admin()
		or public.trainer_is_public(id)
	);

create policy "Devenir formateur (avec un profil candidat)"
	on public.trainers for insert
	to authenticated
	with check (id = auth.uid());

create policy "Formateur : mise à jour par soi ou l'admin"
	on public.trainers for update
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin())
	with check (id = auth.uid() or public.is_wesafe_admin());

create policy "Formateur : suppression par soi ou l'admin"
	on public.trainers for delete
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin());

-- 11.4 center_trainers (création via RPC / serveur uniquement)
create policy "Rattachements : centre, formateur et admin"
	on public.center_trainers for select
	to authenticated
	using (center_id = auth.uid() or trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Rattachements : fin par le centre ou le formateur"
	on public.center_trainers for update
	to authenticated
	using (center_id = auth.uid() or trainer_id = auth.uid() or public.is_wesafe_admin())
	with check (center_id = auth.uid() or trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Rattachements : gestion par l'admin"
	on public.center_trainers for insert
	to authenticated
	with check (public.is_wesafe_admin());

create policy "Rattachements : suppression par l'admin"
	on public.center_trainers for delete
	to authenticated
	using (public.is_wesafe_admin());

-- 11.5 trainer_invitations
create policy "Invitations : centre, invité et admin"
	on public.trainer_invitations for select
	to authenticated
	using (
		center_id = auth.uid()
		or email = lower(coalesce(auth.jwt() ->> 'email', ''))
		or public.is_wesafe_admin()
	);

create policy "Invitations : création par le centre"
	on public.trainer_invitations for insert
	to authenticated
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Invitations : révocation par le centre"
	on public.trainer_invitations for update
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin())
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Invitations : suppression par l'admin"
	on public.trainer_invitations for delete
	to authenticated
	using (public.is_wesafe_admin());

-- 11.6 trainer_documents (jamais visibles des centres : ils voient les statuts par catégorie)
create policy "Documents formateur : soi et admin"
	on public.trainer_documents for select
	to authenticated
	using (trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents formateur : dépôt par soi"
	on public.trainer_documents for insert
	to authenticated
	with check (trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents formateur : mise à jour soi (en attente) et admin"
	on public.trainer_documents for update
	to authenticated
	using (trainer_id = auth.uid() or public.is_wesafe_admin())
	with check (trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Documents formateur : suppression des non validés"
	on public.trainer_documents for delete
	to authenticated
	using (
		(trainer_id = auth.uid() and status in ('pending', 'rejected'))
		or public.is_wesafe_admin()
	);

-- 11.7 trainer_category_status
create policy "Vérifications par catégorie : soi, centres liés, admin"
	on public.trainer_category_status for select
	to authenticated
	using (
		trainer_id = auth.uid()
		or public.center_knows_trainer(auth.uid(), trainer_id)
		or public.is_wesafe_admin()
	);

create policy "Vérifications par catégorie : demande par soi"
	on public.trainer_category_status for insert
	to authenticated
	with check (trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Vérifications par catégorie : nouvelle demande par soi, décision admin"
	on public.trainer_category_status for update
	to authenticated
	using (trainer_id = auth.uid() or public.is_wesafe_admin())
	with check (trainer_id = auth.uid() or public.is_wesafe_admin());

create policy "Vérifications par catégorie : suppression par l'admin"
	on public.trainer_category_status for delete
	to authenticated
	using (public.is_wesafe_admin());

-- 11.8 trainings
create policy "Formations : publiques si publiables ; centre, formateurs assignés, admin"
	on public.trainings for select
	to anon, authenticated
	using (public.can_view_training(id));

create policy "Formations : création par le centre"
	on public.trainings for insert
	to authenticated
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Formations : mise à jour par le centre"
	on public.trainings for update
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin())
	with check (center_id = auth.uid() or public.is_wesafe_admin());

create policy "Formations : suppression par le centre"
	on public.trainings for delete
	to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin());

-- 11.9 training_sessions
create policy "Sessions : mêmes règles que la formation"
	on public.training_sessions for select
	to anon, authenticated
	using (public.can_view_training(training_id));

create policy "Sessions : création par le centre"
	on public.training_sessions for insert
	to authenticated
	with check (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin());

create policy "Sessions : mise à jour par le centre"
	on public.training_sessions for update
	to authenticated
	using (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin())
	with check (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin());

create policy "Sessions : suppression par le centre (sans réservation)"
	on public.training_sessions for delete
	to authenticated
	using (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin());

-- 11.10 training_trainers
create policy "Assignations : mêmes règles que la formation"
	on public.training_trainers for select
	to anon, authenticated
	using (public.can_view_training(training_id) or trainer_id = auth.uid());

create policy "Assignations : ajout par le centre"
	on public.training_trainers for insert
	to authenticated
	with check (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin());

create policy "Assignations : retrait par le centre"
	on public.training_trainers for delete
	to authenticated
	using (public.training_center_of(training_id) = auth.uid() or public.is_wesafe_admin());

-- 11.11 training_bookings
create policy "Réservations : candidat, centre de la session, admin"
	on public.training_bookings for select
	to authenticated
	using (
		candidate_id = auth.uid()
		or public.session_center_of(session_id) = auth.uid()
		or public.is_wesafe_admin()
	);

create policy "Réservations : création par le candidat"
	on public.training_bookings for insert
	to authenticated
	with check (candidate_id = auth.uid() or public.is_wesafe_admin());

create policy "Réservations : mise à jour par le candidat ou le centre"
	on public.training_bookings for update
	to authenticated
	using (
		candidate_id = auth.uid()
		or public.session_center_of(session_id) = auth.uid()
		or public.is_wesafe_admin()
	)
	with check (
		candidate_id = auth.uid()
		or public.session_center_of(session_id) = auth.uid()
		or public.is_wesafe_admin()
	);

create policy "Réservations : suppression par l'admin"
	on public.training_bookings for delete
	to authenticated
	using (public.is_wesafe_admin());

-- -----------------------------------------------------------------------------
-- 12. Storage : bucket PRIVÉ pour les justificatifs
-- -----------------------------------------------------------------------------
-- Chemins : centers/<center_id>/<fichier> et trainers/<trainer_id>/<fichier>.
-- Lecture via URL signée (createSignedUrl), jamais d'URL publique.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
	'training-documents',
	'training-documents',
	false,
	10485760, -- 10 Mo
	array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp']
)
on conflict (id) do nothing;

create policy "Justificatifs formation : dépôt dans son dossier"
	on storage.objects for insert
	to authenticated
	with check (
		bucket_id = 'training-documents'
		and (storage.foldername(name))[1] in ('centers', 'trainers')
		and (storage.foldername(name))[2] = auth.uid()::text
	);

create policy "Justificatifs formation : lecture de son dossier et admin"
	on storage.objects for select
	to authenticated
	using (
		bucket_id = 'training-documents'
		and (
			(storage.foldername(name))[2] = auth.uid()::text
			or public.is_wesafe_admin()
		)
	);

create policy "Justificatifs formation : remplacement dans son dossier"
	on storage.objects for update
	to authenticated
	using (
		bucket_id = 'training-documents'
		and (storage.foldername(name))[2] = auth.uid()::text
	)
	with check (
		bucket_id = 'training-documents'
		and (storage.foldername(name))[2] = auth.uid()::text
	);

create policy "Justificatifs formation : suppression dans son dossier et admin"
	on storage.objects for delete
	to authenticated
	using (
		bucket_id = 'training-documents'
		and (
			(storage.foldername(name))[2] = auth.uid()::text
			or public.is_wesafe_admin()
		)
	);

-- -----------------------------------------------------------------------------
-- 13. Realtime (optionnel) : suivi en direct des réservations côté centre
-- -----------------------------------------------------------------------------
-- alter publication supabase_realtime add table public.training_bookings;

commit;
