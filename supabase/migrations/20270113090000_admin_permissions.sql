-- =============================================================================
-- Droits des administrateurs du dashboard, par rubrique
-- =============================================================================
-- Jusqu'ici, tout compte de public.admins passait is_wesafe_admin() et avait
-- donc les mêmes accès en base, quel que soit son rôle. Désormais :
--
--   • role = 'super_admin' : tous les droits (inchangé) ;
--   • role = 'admin'       : uniquement les droits cochés par un super admin
--     dans admins.permissions, objet JSON { rubrique: [actions] } :
--       { "candidates": ["read", "validate"], "trainers": ["read", "validate", "delete"] }
--
-- Rubriques et actions possibles (miroir de
-- wesafe-dashboard/src/lib/admin-permissions.js, garder aligné) :
--   candidates     read, validate, update, delete
--   companies      read, validate, update, delete
--   jobs           read, validate, update
--   support        read, update
--   blog           read, validate, update, delete
--   newsletter     read, delete
--   ads            read, validate, update, delete
--   finance        read
--   contracts      read
--   centers        read, validate, delete
--   trainers       read, validate, delete
--   training_stats read
-- « validate » = changer un statut de vérification (valider, refuser,
-- suspendre) ; « update » = modifier les autres champs ; « delete » =
-- supprimer (bloquer / supprimer un compte passe par une route serveur du site
-- qui vérifie elle-même ce droit).
--
-- Application en base :
--   • écritures : un trigger BEFORE (premier à s'exécuter) compare l'ancienne
--     et la nouvelle ligne et exige « validate » pour les colonnes de statut,
--     « update » pour les autres, « delete » pour une suppression. Il ne
--     s'applique qu'aux requêtes directes (pg_trigger_depth() = 1) : les
--     écritures faites par d'autres triggers ou par cascade (retrait d'un
--     formateur) suivent la décision déjà contrôlée ;
--   • lectures sensibles (policies RESTRICTIVE, combinées en ET avec
--     l'existant) : n° de sécurité sociale, justificatifs de formation et
--     K-BIS, paiements, messagerie support, newsletter.
-- Les lectures courantes (profils, entreprises, offres) restent ouvertes à
-- tout admin en base : plusieurs pages en ont besoin pour afficher des noms ;
-- le site masque les rubriques non autorisées.
--
-- Les comptes de public.wesafe_admins (hors dashboard), le serveur (service
-- role, Edge Functions) et les super admins ne sont pas concernés.
-- Les admins existants (role 'admin' = admins formation) reçoivent les droits
-- complets sur la formation : rien ne change pour eux.
--
-- Idempotente.
-- =============================================================================

-- 1. Colonne des droits --------------------------------------------------------
alter table public.admins
	add column if not exists permissions jsonb not null default '{}'::jsonb;

do $$
begin
	if not exists (
		select 1 from pg_constraint
		where conname = 'admins_permissions_object' and conrelid = 'public.admins'::regclass
	) then
		alter table public.admins
			add constraint admins_permissions_object check (jsonb_typeof(permissions) = 'object');
	end if;
end;
$$;

-- Admins formation existants : mêmes accès qu'avant
update public.admins
set permissions = '{
	"centers": ["read", "validate", "delete"],
	"trainers": ["read", "validate", "delete"],
	"training_stats": ["read"]
}'::jsonb
where role = 'admin' and permissions = '{}'::jsonb;

-- La table admins ne s'écrit que côté serveur (route /api/admin/admins du site,
-- service role) : un admin ne peut pas s'attribuer de droits.
revoke insert, update, delete on table public.admins from anon, authenticated;

-- 2. Fonctions -------------------------------------------------------------------

-- Vrai si l'appelant est un admin du dashboard à droits limités.
create or replace function public.admin_restricted()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (select 1 from public.admins where id = auth.uid() and role = 'admin')
		and not exists (select 1 from public.wesafe_admins where user_id = auth.uid());
$$;

-- Droit d'un admin sur une rubrique. Super admin (et wesafe_admins) : toujours
-- vrai ; admin limité : selon admins.permissions ; autres comptes : faux.
create or replace function public.admin_can(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select case
		when public.admin_restricted() then coalesce(
			(select permissions -> p_module ? p_action from public.admins where id = auth.uid()),
			false
		)
		else public.is_wesafe_admin()
	end;
$$;

-- Condition des policies restrictives : les comptes qui ne sont pas des admins
-- limités ne sont pas concernés.
create or replace function public.admin_allows(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select not public.admin_restricted() or public.admin_can(p_module, p_action);
$$;

revoke all on function public.admin_restricted() from public;
revoke all on function public.admin_can(text, text) from public;
revoke all on function public.admin_allows(text, text) from public;
grant execute on function public.admin_restricted() to authenticated;
grant execute on function public.admin_can(text, text) to authenticated;
grant execute on function public.admin_allows(text, text) to authenticated;

-- Libellés des messages d'erreur
create or replace function public.admin_permission_label(p_module text, p_action text)
returns text
language sql
immutable
as $$
	select format(
		'Droits insuffisants : « %s » sur « %s ». Demandez ce droit à un super admin.',
		case p_action
			when 'read' then 'Voir'
			when 'validate' then 'Valider'
			when 'update' then 'Modifier'
			when 'delete' then 'Supprimer'
			else p_action
		end,
		case p_module
			when 'candidates' then 'Candidats'
			when 'companies' then 'Entreprises'
			when 'jobs' then 'Offres d''emploi'
			when 'support' then 'Messagerie support'
			when 'blog' then 'Blog'
			when 'newsletter' then 'Newsletter'
			when 'ads' then 'Publicités'
			when 'finance' then 'Finance'
			when 'contracts' then 'Contrats'
			when 'centers' then 'Centres de formation'
			when 'trainers' then 'Formateurs'
			when 'training_stats' then 'Statistiques formation'
			else p_module
		end
	);
$$;

-- 3. Trigger générique des écritures ----------------------------------------------
-- Arguments :
--   0  rubrique
--   1  colonnes de statut (« validate »), séparées par des virgules ; « * » =
--      toute modification est une validation
--   2  colonnes envoyées avec une validation (acceptées avec « validate »)
--   3  colonne booléenne qui, vraie à l'insertion, demande aussi « validate »
--      (article publié dès sa création) ; vide sinon
create or replace function public.admin_permission_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
	v_module text := tg_argv[0];
	v_status text[] := string_to_array(nullif(tg_argv[1], ''), ',');
	v_companion text[] := string_to_array(nullif(tg_argv[2], ''), ',');
	v_publish text := nullif(tg_argv[3], '');
	v_changed text[];
	v_needs_validate boolean := false;
	v_needs_update boolean := false;
begin
	if pg_trigger_depth() > 1 or not public.admin_restricted() then
		return coalesce(new, old);
	end if;

	if tg_op = 'DELETE' then
		if not public.admin_can(v_module, 'delete') then
			raise exception '%', public.admin_permission_label(v_module, 'delete') using errcode = '42501';
		end if;
		return old;
	end if;

	if tg_op = 'INSERT' then
		v_needs_update := v_status is distinct from array['*'];
		v_needs_validate := v_status = array['*']
			or (v_publish is not null and coalesce((to_jsonb(new) ->> v_publish)::boolean, false));
	else
		select coalesce(array_agg(n.key), '{}')
		into v_changed
		from jsonb_each(to_jsonb(new)) n
		where n.value is distinct from (to_jsonb(old) -> n.key)
			and n.key <> 'updated_at';

		if cardinality(v_changed) = 0 then
			return new;
		end if;

		if v_status = array['*'] then
			v_needs_validate := true;
		else
			v_needs_validate := v_changed && coalesce(v_status, '{}');
			v_needs_update := exists (
				select 1 from unnest(v_changed) c
				where c <> all (coalesce(v_status, '{}'))
					and not (v_needs_validate and c = any (coalesce(v_companion, '{}')))
			);
		end if;
	end if;

	if v_needs_validate and not public.admin_can(v_module, 'validate') then
		raise exception '%', public.admin_permission_label(v_module, 'validate') using errcode = '42501';
	end if;
	if v_needs_update and not public.admin_can(v_module, 'update') then
		raise exception '%', public.admin_permission_label(v_module, 'update') using errcode = '42501';
	end if;
	return new;
end;
$$;

-- Pose le trigger (nom « a0_… » : exécuté avant les autres triggers BEFORE,
-- donc sur les seules colonnes envoyées par l'appelant).
create or replace function pg_temp.admin_guard(
	p_table text, p_ops text, p_module text, p_status text, p_companion text, p_publish text
)
returns void
language plpgsql
as $$
begin
	if to_regclass('public.' || p_table) is null then
		raise notice 'Table % absente : ignorée', p_table;
		return;
	end if;
	execute format('drop trigger if exists a0_admin_permissions on public.%I', p_table);
	execute format(
		'create trigger a0_admin_permissions before %s on public.%I for each row '
		'execute function public.admin_permission_guard(%L, %L, %L, %L)',
		p_ops, p_table, p_module, p_status, p_companion, p_publish
	);
end;
$$;

select pg_temp.admin_guard('profiles', 'insert or update or delete', 'candidates',
	'profile_status,reject_message,social_security_verification_status,id_verification_status,signature_status',
	'id_validity_date,nationality', '');
select pg_temp.admin_guard('profile_sensitive', 'insert or update or delete', 'candidates', '*', '', '');
select pg_temp.admin_guard('user_cnaps_cards', 'insert or update or delete', 'candidates', '*', '', '');
select pg_temp.admin_guard('user_diplomas', 'insert or update or delete', 'candidates', '*', '', '');
select pg_temp.admin_guard('user_certifications', 'insert or update or delete', 'candidates', '*', '', '');

select pg_temp.admin_guard('companies', 'insert or update or delete', 'companies',
	'company_status,reject_message,kbis_verification_status,signature_status,stamp_status',
	'siret', '');

select pg_temp.admin_guard('jobs', 'insert or update or delete', 'jobs', 'status', '', '');

select pg_temp.admin_guard('articles', 'insert or update or delete', 'blog', 'published,published_at', '', 'published');

select pg_temp.admin_guard('support_messages', 'insert or delete', 'support', '', '', '');
select pg_temp.admin_guard('newsletter_subscribers', 'insert or update or delete', 'newsletter', '', '', '');

select pg_temp.admin_guard('training_centers', 'insert or update or delete', 'centers',
	'status,rejection_reason', '', '');
select pg_temp.admin_guard('training_center_documents', 'insert or update or delete', 'centers', '*', '', '');
select pg_temp.admin_guard('trainers', 'insert or update or delete', 'trainers', '*', '', '');
select pg_temp.admin_guard('trainer_documents', 'insert or update or delete', 'trainers', '*', '', '');
select pg_temp.admin_guard('trainer_category_status', 'insert or update or delete', 'trainers', '*', '', '');

-- 4. Lectures sensibles (policies restrictives) -------------------------------------
create or replace function pg_temp.admin_read(p_table text, p_condition text)
returns void
language plpgsql
as $$
begin
	if to_regclass('public.' || p_table) is null then
		raise notice 'Table % absente : ignorée', p_table;
		return;
	end if;
	execute format('drop policy if exists "Droits admin : lecture" on public.%I', p_table);
	execute format(
		'create policy "Droits admin : lecture" on public.%I as restrictive for select to authenticated using (%s)',
		p_table, p_condition
	);
end;
$$;

select pg_temp.admin_read('profile_sensitive', $c$public.admin_allows('candidates', 'read')$c$);
select pg_temp.admin_read('newsletter_subscribers', $c$public.admin_allows('newsletter', 'read')$c$);
select pg_temp.admin_read('transactions', $c$public.admin_allows('finance', 'read')$c$);
select pg_temp.admin_read('training_center_transactions', $c$public.admin_allows('finance', 'read')$c$);
select pg_temp.admin_read('support_conversations', $c$public.admin_allows('support', 'read')$c$);
select pg_temp.admin_read('support_messages', $c$public.admin_allows('support', 'read')$c$);
select pg_temp.admin_read('training_center_documents', $c$public.admin_allows('centers', 'read')$c$);
select pg_temp.admin_read('trainer_documents', $c$public.admin_allows('trainers', 'read')$c$);

-- Fichiers : justificatifs de formation et K-BIS
drop policy if exists "Droits admin : justificatifs" on storage.objects;
create policy "Droits admin : justificatifs" on storage.objects
	as restrictive for select to authenticated
	using (
		case bucket_id
			when 'training-documents' then
				public.admin_allows('centers', 'read') or public.admin_allows('trainers', 'read')
			when 'pro-documents' then public.admin_allows('companies', 'read')
			else true
		end
	);
