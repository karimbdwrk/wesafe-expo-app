-- =============================================================================
-- Bac à sable de démonstration
-- =============================================================================
-- Les données de démo (supabase/seeds/demo_screenshots.sql) vivent dans la base
-- de production : tous leurs comptes et lignes ont un id qui commence par
-- « de300000- ». Cette migration en fait un bac à sable étanche :
--
--   1. Isolation (RLS restrictives, s'ajoutent aux politiques existantes) :
--      un vrai utilisateur ne voit aucune donnée de démo, un compte de démo ne
--      voit aucune vraie donnée. Les admins WeSafe voient tout. Les liens entre
--      les deux mondes (candidature, réservation, répertoire, invitation…) sont
--      refusés à l'écriture.
--   2. Interrupteur : demo_settings.enabled. Démo désactivée = données de démo
--      masquées pour tous (sauf admins) et comptes de démo bannis.
--   3. Réinitialisation : demo_reset() remet le jeu de démo d'origine (appelée
--      par le super admin depuis le site, et chaque nuit par pg_cron si la démo
--      est activée). Les comptes Auth sont conservés (mot de passe commun remis
--      à l'identique, emails d'origine rétablis).
--   4. Pas d'effet de bord : notifications par email coupées pour les comptes
--      de démo, invitations de formateurs limitées aux adresses de démo,
--      alertes de recyclage sans les sessions de démo. Les paiements Stripe
--      sont refusés côté site (routes API).
--
-- Fonctions d'administration (service role uniquement, appelées par le site) :
--   demo_status(), demo_set_enabled(bool), demo_set_password(text), demo_reset().
-- =============================================================================

-- 1. Réglages ----------------------------------------------------------------
create table if not exists public.demo_settings (
	id boolean primary key default true check (id),
	enabled boolean not null default true,
	-- Hash bcrypt du mot de passe commun des comptes de démo (remis à chaque réinitialisation)
	password_hash text,
	password_updated_at timestamptz,
	last_reset_at timestamptz,
	updated_at timestamptz not null default now()
);

insert into public.demo_settings (id) values (true) on conflict (id) do nothing;

alter table public.demo_settings enable row level security;
revoke all on public.demo_settings from anon, authenticated;

-- 2. Helpers -----------------------------------------------------------------
create or replace function public.is_demo_id(p_id uuid)
returns boolean
language sql
immutable
set search_path = public
as $$
	select coalesce(p_id::text like 'de300000-%', false);
$$;

create or replace function public.is_demo_viewer()
returns boolean
language sql
stable
set search_path = public
as $$
	select public.is_demo_id(auth.uid());
$$;

create or replace function public.demo_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce((select enabled from public.demo_settings where id), false);
$$;

-- Centre propriétaire d'une session / d'une offre de formateur (pour les politiques)
create or replace function public.demo_session_center(p_session_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select t.center_id from public.training_sessions s
	join public.trainings t on t.id = s.training_id
	where s.id = p_session_id;
$$;

create or replace function public.demo_training_center(p_training_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select center_id from public.trainings where id = p_training_id;
$$;

create or replace function public.demo_job_company(p_job_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select company_id from public.jobs where id = p_job_id;
$$;

create or replace function public.demo_offer_center(p_offer_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select center_id from public.trainer_job_offers where id = p_offer_id;
$$;

grant execute on function public.is_demo_id(uuid) to anon, authenticated;
grant execute on function public.is_demo_viewer() to anon, authenticated;
grant execute on function public.demo_enabled() to anon, authenticated;
grant execute on function public.demo_session_center(uuid) to anon, authenticated;
grant execute on function public.demo_training_center(uuid) to anon, authenticated;
grant execute on function public.demo_offer_center(uuid) to anon, authenticated;
grant execute on function public.demo_job_company(uuid) to anon, authenticated;

-- 3. Isolation en lecture ----------------------------------------------------
-- Une ligne est visible si l'appelant est admin, ou si elle est du même monde
-- que lui (démo / réel) — et, pour une ligne de démo, si la démo est activée.
-- Les sous-requêtes (select …) ne sont évaluées qu'une fois par requête.
do $$
declare
	r record;
	v_expr text;
begin
	for r in
		select * from (values
			('profiles', 'id'),
			('companies', 'id'),
			('jobs', 'company_id'),
			('applications', 'candidate_id'),
			('applications', 'company_id'),
			('contracts', 'company_id'),
			('contracts', 'candidate_id'),
			('profilelist', 'company_id'),
			('wishlists', 'profile_id'),
			('procards', 'profile_id'),
			('experiences', 'profile_id'),
			('user_cnaps_cards', 'user_id'),
			('user_diplomas', 'user_id'),
			('user_certifications', 'user_id'),
			('training_centers', 'id'),
			('trainings', 'center_id'),
			('training_sessions', 'public.demo_training_center(training_id)'),
			('training_bookings', 'candidate_id'),
			('trainers', 'id'),
			('center_trainers', 'center_id'),
			('trainer_job_offers', 'center_id'),
			('trainer_job_applications', 'candidate_id')
		) as t(tbl, owner_expr)
	loop
		continue when to_regclass('public.' || r.tbl) is null;
		-- Colonne simple : vérifier qu'elle existe (expression : on fait confiance)
		continue when r.owner_expr !~ '\(' and not exists (
			select 1 from information_schema.columns
			where table_schema = 'public' and table_name = r.tbl and column_name = r.owner_expr
		);

		v_expr := format(
			'(select public.is_wesafe_admin()) or (public.is_demo_id(%1$s) = (select public.is_demo_viewer()) and (not public.is_demo_id(%1$s) or (select public.demo_enabled())))',
			r.owner_expr
		);
		execute format(
			'drop policy if exists %I on public.%I',
			'demo_sandbox_read_' || regexp_replace(r.owner_expr, '\W.*$', ''), r.tbl
		);
		execute format(
			'create policy %I on public.%I as restrictive for select to anon, authenticated using (%s)',
			'demo_sandbox_read_' || regexp_replace(r.owner_expr, '\W.*$', ''), r.tbl, v_expr
		);
	end loop;
end;
$$;

-- 4. Isolation en écriture : pas de lien entre démo et réel --------------------
do $$
declare
	r record;
begin
	for r in
		select * from (values
			('applications', 'public.is_demo_id(candidate_id) = public.is_demo_id(company_id)'),
			('contracts', 'public.is_demo_id(candidate_id) = public.is_demo_id(company_id)'),
			('profilelist', 'public.is_demo_id(candidate_id) = public.is_demo_id(company_id)'),
			('wishlists', 'public.is_demo_id(profile_id) = public.is_demo_id(public.demo_job_company(job_id))'),
			('training_bookings', 'public.is_demo_id(candidate_id) = public.is_demo_id(public.demo_session_center(session_id))'),
			('center_trainers', 'public.is_demo_id(center_id) = public.is_demo_id(trainer_id)'),
			('trainer_job_applications', 'public.is_demo_id(candidate_id) = public.is_demo_id(public.demo_offer_center(offer_id))'),
			-- Un centre de démo n'invite que des adresses de démo (l'invitation part par email)
			('trainer_invitations', 'public.is_demo_id(center_id) = (email like ''demo.%@wesafeapp.fr'')')
		) as t(tbl, check_expr)
	loop
		continue when to_regclass('public.' || r.tbl) is null;
		execute format('drop policy if exists demo_sandbox_write on public.%I', r.tbl);
		execute format(
			'create policy demo_sandbox_write on public.%I as restrictive for insert to authenticated with check ((select public.is_wesafe_admin()) or (%s))',
			r.tbl, r.check_expr
		);
	end loop;
end;
$$;

-- 5. Pas d'email de notification pour les comptes de démo ----------------------
-- Les Edge Functions respectent email_notifications (emailsDisabled / emailOptedOut).
create or replace function public.demo_force_email_off()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.is_demo_id(new.id) then
		new.email_notifications := false;
	end if;
	return new;
end;
$$;

do $$
declare
	t text;
begin
	foreach t in array array['profiles', 'companies', 'training_centers'] loop
		continue when not exists (
			select 1 from information_schema.columns
			where table_schema = 'public' and table_name = t and column_name = 'email_notifications'
		);
		execute format('drop trigger if exists demo_force_email_off on public.%I', t);
		execute format(
			'create trigger demo_force_email_off before insert or update on public.%I for each row execute function public.demo_force_email_off()',
			t
		);
		execute format('update public.%I set email_notifications = false where public.is_demo_id(id)', t);
	end loop;
end;
$$;

-- 6. Alertes de recyclage : sessions du même monde que le candidat ------------
create or replace function public.send_recycling_alerts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	r record;
	v_sent integer := 0;
begin
	for r in
		with mapping (source, doc_type, category_code, label) as (
			values
				('user_cnaps_cards', 'surveillance_humaine', 'mac_aps', 'carte CNAPS surveillance humaine'),
				('user_cnaps_cards', 'cynophile', 'dog_handler', 'carte CNAPS cynophile'),
				('user_cnaps_cards', 'videoprotection', 'video_protection', 'carte CNAPS vidéoprotection'),
				('user_cnaps_cards', 'protection_rapprochee', 'close_protection', 'carte CNAPS protection rapprochée'),
				('user_cnaps_cards', 'transport_fonds', 'cash_transport', 'carte CNAPS transport de fonds'),
				('user_cnaps_cards', 'recherches_privees', 'private_investigation', 'carte CNAPS recherches privées'),
				('user_diplomas', 'ssiap_1', 'ssiap_1', 'SSIAP 1'),
				('user_diplomas', 'ssiap_2', 'ssiap_2', 'SSIAP 2'),
				('user_diplomas', 'ssiap_3', 'ssiap_3', 'SSIAP 3'),
				('user_certifications', 'sst', 'mac_sst', 'certificat SST'),
				('user_certifications', 'ho_bo', 'electrical_clearance', 'habilitation électrique')
		),
		docs as (
			select 'user_cnaps_cards' as source, user_id, lower(type) as doc_type, expires_at
				from public.user_cnaps_cards where status is distinct from 'rejected'
			union all
			select 'user_diplomas', user_id, lower(type), expires_at
				from public.user_diplomas where status is distinct from 'rejected'
			union all
			select 'user_certifications', user_id, lower(type), expires_at
				from public.user_certifications where status is distinct from 'rejected'
		),
		-- Échéance la plus lointaine par document : un renouvellement déjà
		-- enregistré efface l'alerte
		latest as (
			select d.user_id, d.source, d.doc_type, max(d.expires_at) as expires_at
			from docs d
			where d.expires_at is not null
			group by d.user_id, d.source, d.doc_type
		),
		candidates as (
			select l.user_id, l.source || ':' || l.doc_type as doc_key, l.expires_at,
				m.category_code, m.label,
				coalesce(
					nullif(p.department_code, ''),
					case
						when p.postcode !~ '^\d{5}$' then null
						when left(p.postcode, 2) in ('97', '98') then left(p.postcode, 3)
						when left(p.postcode, 2) = '20' then case when p.postcode < '20200' then '2A' else '2B' end
						else left(p.postcode, 2)
					end
				) as department_code
			from latest l
			join mapping m on m.source = l.source and m.doc_type = l.doc_type
			join public.profiles p on p.id = l.user_id
			where p.recycling_alerts
				and coalesce(p.profile_status, '') <> 'deleted'
				and l.expires_at between current_date and current_date + 60
				and not exists (
					select 1 from public.recycling_alert_log a
					where a.candidate_id = l.user_id
						and a.doc_key = l.source || ':' || l.doc_type
						and a.expires_at = l.expires_at
				)
		)
		select c.*, (
			select count(*)
			from public.training_sessions s
			join public.trainings t on t.id = s.training_id
			join public.training_centers tc on tc.id = t.center_id
			where t.category_code = c.category_code
				and t.status = 'published'
				and public.is_publishable(t)
				and tc.subscription_status = 'center_premium'
				-- Bac à sable de démo : un vrai candidat ne compte pas les sessions de démo, et inversement
				and public.is_demo_id(tc.id) = public.is_demo_id(c.user_id)
				and s.status = 'scheduled'
				and s.start_date > current_date
				and s.seats_taken < s.capacity
				and (s.registration_deadline is null or s.registration_deadline >= current_date)
				and (t.location_type = 'remote' or t.department_code = c.department_code)
		) as sessions_count
		from candidates c
	loop
		continue when r.sessions_count = 0;

		perform public.training_notify(
			r.user_id,
			'training_recycling',
			'Recyclage à prévoir',
			'Votre ' || r.label || ' expire le ' || to_char(r.expires_at, 'DD/MM/YYYY') || ' : '
				|| r.sessions_count
				|| case when r.sessions_count > 1 then ' sessions de recyclage sont ouvertes'
					else ' session de recyclage est ouverte' end
				|| ' près de chez vous.',
			'training_recycling',
			null,
			jsonb_build_object(
				'audience', 'candidate',
				'category_code', r.category_code,
				'expires_at', r.expires_at
			)
		);

		insert into public.recycling_alert_log (candidate_id, doc_key, expires_at, category_code, sessions_count)
		values (r.user_id, r.doc_key, r.expires_at, r.category_code, r.sessions_count)
		on conflict do nothing;

		v_sent := v_sent + 1;
	end loop;

	return v_sent;
end;
$$;


revoke execute on function public.send_recycling_alerts() from public, anon, authenticated;

-- Jeu de démo d'origine (copie de supabase/seeds/demo_screenshots.sql, sections 2 à 9,
-- et demo_trainer_offers.sql) : à garder aligné avec ces fichiers.
create or replace function public.demo_seed()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $fn$
begin
	-- 2. Profils candidats --------------------------------------------------------
	insert into public.profiles (
		id, firstname, lastname, email, gender, birthday, phone,
		street, postcode, city, department, department_code, region, region_code, latitude, longitude,
		former_soldier, driving_licenses, languages, height, weight, nationality,
		id_type, id_verification_status, social_security_verification_status,
		profile_status, phone_status, is_available, is_beginner, is_public,
		job_categories, email_notifications, push_notifications, recycling_alerts, created_at
	) values
		('de300000-0000-4000-8000-000000000001', 'Nicolas', 'Dupont', 'demo.candidat@wesafeapp.fr', 'male', '1994-03-12', '0612345678',
			'18 rue Oberkampf', '75011', 'Paris', 'Paris', '75', 'Île-de-France', '11', 48.8650, 2.3780,
			false, 'B', 'Français, Anglais', 182, 80, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["aps","ssiap_1","agent_evenementiel"]', true, true, true, now() - interval '60 days'),
		('de300000-0000-4000-8000-000000000011', 'Sarah', 'Martin', 'demo.c11@wesafeapp.fr', 'female', '1996-07-02', '0611111111',
			null, '93200', 'Saint-Denis', 'Seine-Saint-Denis', '93', 'Île-de-France', '11', 48.9362, 2.3574,
			false, 'B', 'Français, Anglais', 168, 60, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["aps","ssiap_1"]', true, true, false, now() - interval '50 days'),
		('de300000-0000-4000-8000-000000000012', 'Karim', 'Haddad', 'demo.c12@wesafeapp.fr', 'male', '1989-11-20', '0622222222',
			null, '92100', 'Boulogne-Billancourt', 'Hauts-de-Seine', '92', 'Île-de-France', '11', 48.8397, 2.2399,
			true, 'B', 'Français, Arabe', 185, 88, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["aps","apr"]', true, true, false, now() - interval '48 days'),
		('de300000-0000-4000-8000-000000000013', 'Julie', 'Lefèvre', 'demo.c13@wesafeapp.fr', 'female', '1998-01-15', '0633333333',
			null, '75019', 'Paris', 'Paris', '75', 'Île-de-France', '11', 48.8871, 2.3847,
			false, 'B', 'Français, Espagnol', 165, 58, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["ssiap_1","ssiap_2"]', true, true, false, now() - interval '45 days'),
		('de300000-0000-4000-8000-000000000014', 'Moussa', 'Diallo', 'demo.c14@wesafeapp.fr', 'male', '1992-05-30', '0644444444',
			null, '94200', 'Ivry-sur-Seine', 'Val-de-Marne', '94', 'Île-de-France', '11', 48.8131, 2.3850,
			false, 'B', 'Français, Anglais', 190, 92, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["aps","cynophile"]', true, true, false, now() - interval '40 days'),
		('de300000-0000-4000-8000-000000000015', 'Thomas', 'Girard', 'demo.c15@wesafeapp.fr', 'male', '1987-09-08', '0655555555',
			null, '95000', 'Cergy', 'Val-d''Oise', '95', 'Île-de-France', '11', 49.0364, 2.0761,
			true, 'B, C', 'Français', 178, 82, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["aps","ads_ronde"]', true, true, false, now() - interval '35 days'),
		('de300000-0000-4000-8000-000000000016', 'Inès', 'Bouaziz', 'demo.c16@wesafeapp.fr', 'female', '1999-12-03', '0666666666',
			null, '93100', 'Montreuil', 'Seine-Saint-Denis', '93', 'Île-de-France', '11', 48.8638, 2.4485,
			false, 'B', 'Français, Arabe, Anglais', 170, 62, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["agent_evenementiel","aps"]', true, true, false, now() - interval '30 days'),
		('de300000-0000-4000-8000-000000000017', 'Lucas', 'Moreau', 'demo.c17@wesafeapp.fr', 'male', '1995-04-22', '0677777777',
			null, '92800', 'Puteaux', 'Hauts-de-Seine', '92', 'Île-de-France', '11', 48.8846, 2.2387,
			false, 'B', 'Français, Anglais', 180, 75, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["operateur_videoprotection","telesurveillance"]', true, true, false, now() - interval '25 days'),
		('de300000-0000-4000-8000-000000000018', 'Aïcha', 'Traoré', 'demo.c18@wesafeapp.fr', 'female', '1993-08-17', '0688888888',
			null, '77420', 'Champs-sur-Marne', 'Seine-et-Marne', '77', 'Île-de-France', '11', 48.8529, 2.6026,
			false, 'B', 'Français, Anglais', 172, 64, 'Française',
			'national_id', 'verified', 'verified', 'verified', 'verified', true, false, false,
			'["ssiap_1","aps"]', true, true, false, now() - interval '20 days');

	-- Documents pro vérifiés (cartes CNAPS, diplômes, certifications)
	insert into public.user_cnaps_cards (id, user_id, number, type, issued_at, expires_at, status)
	select ('de300000-0000-4000-8001-0000000000' || right(p.id::text, 2))::uuid, p.id,
		'CAR-075-2031-' || lpad((row_number() over ())::text, 2, '0') || '-' || (20230000000 + (random() * 999999)::int)::text,
		'SURVEILLANCE_HUMAINE', current_date - interval '2 years', current_date + interval '3 years', 'verified'
	from public.profiles p where p.id::text like 'de300000-%';

	-- La carte du candidat principal expire dans 2 mois : bandeau « recyclage à prévoir »
	update public.user_cnaps_cards set expires_at = current_date + interval '70 days'
	where user_id = 'de300000-0000-4000-8000-000000000001';

	insert into public.user_diplomas (id, user_id, type, obtained_at, status) values
		('de300000-0000-4000-8002-000000000001', 'de300000-0000-4000-8000-000000000001', 'TFP_APS', '2019-06-14', 'verified'),
		('de300000-0000-4000-8002-000000000002', 'de300000-0000-4000-8000-000000000001', 'SSIAP_1', '2021-02-05', 'verified'),
		('de300000-0000-4000-8002-000000000011', 'de300000-0000-4000-8000-000000000011', 'TFP_APS', '2020-09-01', 'verified'),
		('de300000-0000-4000-8002-000000000012', 'de300000-0000-4000-8000-000000000011', 'SSIAP_1', '2022-03-10', 'verified'),
		('de300000-0000-4000-8002-000000000013', 'de300000-0000-4000-8000-000000000012', 'TFP_APS', '2015-05-20', 'verified'),
		('de300000-0000-4000-8002-000000000014', 'de300000-0000-4000-8000-000000000013', 'SSIAP_1', '2021-11-18', 'verified'),
		('de300000-0000-4000-8002-000000000015', 'de300000-0000-4000-8000-000000000014', 'TFP_APS', '2018-04-11', 'verified'),
		('de300000-0000-4000-8002-000000000016', 'de300000-0000-4000-8000-000000000015', 'TFP_APS', '2014-10-02', 'verified'),
		('de300000-0000-4000-8002-000000000017', 'de300000-0000-4000-8000-000000000016', 'TFP_APS', '2022-06-30', 'verified'),
		('de300000-0000-4000-8002-000000000018', 'de300000-0000-4000-8000-000000000018', 'SSIAP_1', '2020-01-24', 'verified');

	insert into public.user_certifications (id, user_id, type, issued_at, expires_at, status) values
		('de300000-0000-4000-8003-000000000001', 'de300000-0000-4000-8000-000000000001', 'SST', current_date - interval '18 months', current_date + interval '6 months', 'verified'),
		('de300000-0000-4000-8003-000000000011', 'de300000-0000-4000-8000-000000000011', 'SST', current_date - interval '1 year', current_date + interval '1 year', 'verified'),
		('de300000-0000-4000-8003-000000000013', 'de300000-0000-4000-8000-000000000013', 'SST', current_date - interval '6 months', current_date + interval '18 months', 'verified'),
		('de300000-0000-4000-8003-000000000018', 'de300000-0000-4000-8000-000000000018', 'SST', current_date - interval '8 months', current_date + interval '16 months', 'verified');

	-- CV du candidat principal
	insert into public.experiences (id, profile_id, title, company, category, location, start_date, end_date, description) values
		('de300000-0000-4000-8004-000000000001', 'de300000-0000-4000-8000-000000000001', 'Agent de sécurité incendie SSIAP 1', 'Groupe Hôtelier Lumière', 'ssiap_1', 'Paris 8e',
			current_date - interval '2 years', null, 'Rondes de prévention, contrôle des installations de sécurité incendie, accueil et orientation des secours.'),
		('de300000-0000-4000-8004-000000000002', 'de300000-0000-4000-8000-000000000001', 'Agent de prévention et de sécurité', 'Centre commercial Les Arcades', 'aps', 'Noisy-le-Grand',
			current_date - interval '5 years', current_date - interval '2 years', 'Surveillance des accès, prévention des vols, gestion des alarmes et rédaction des mains courantes.'),
		('de300000-0000-4000-8004-000000000003', 'de300000-0000-4000-8000-000000000001', 'Agent de sécurité événementiel', 'Stade et salles de concert', 'agent_evenementiel', 'Saint-Denis',
			current_date - interval '6 years', current_date - interval '5 years', 'Palpations, filtrage des entrées et gestion des flux lors de concerts et matchs.');

	-- 3. Entreprises --------------------------------------------------------------
	insert into public.companies (
		id, name, email, phone, description, siret, legal_form, street, postcode, city,
		legal_representative_firstname, legal_representative_lastname,
		company_status, subscription_status, "isConfirmed", kbis_verification_status,
		last_minute_credits, email_notifications, push_notifications, created_at
	) values
		('de300000-0000-4000-8000-000000000002', 'Vigilis Sécurité', 'demo.entreprise@wesafeapp.fr', '0140000000',
			'Entreprise de sécurité privée basée à Paris : surveillance de sites, sécurité incendie et événementiel en Île-de-France.',
			'91234567800012', 'SAS', '42 avenue de la République', '75011', 'Paris', 'Nadia', 'Rousseau',
			'active', 'premium', true, 'verified', 8, true, true, now() - interval '60 days'),
		('de300000-0000-4000-8000-000000000004', 'Garde Urbaine IDF', 'demo.gardeurbaine@wesafeapp.fr', '0140000001',
			'Gardiennage et rondes de sites tertiaires et industriels.',
			'91234567800013', 'SARL', '5 rue des Entrepreneurs', '93200', 'Saint-Denis', 'Paul', 'Lambert',
			'active', 'standard_plus', true, 'verified', 2, true, true, now() - interval '60 days'),
		('de300000-0000-4000-8000-000000000005', 'Alpha Événements Sécurité', 'demo.alphaevents@wesafeapp.fr', '0140000002',
			'Sécurité de concerts, salons et événements sportifs.',
			'91234567800014', 'SAS', '12 quai de la Seine', '92100', 'Boulogne-Billancourt', 'Clara', 'Fontaine',
			'active', 'standard', true, 'verified', 3, true, true, now() - interval '60 days');

	-- 4. Offres -------------------------------------------------------------------
	insert into public.jobs (
		id, company_id, title, category, description, contract_type, work_time, work_schedule, work_hours_type,
		weekly_hours, salary_type, salary_hourly, salary_monthly_fixed, salary_monthly_min, salary_monthly_max,
		postcode, city, department, department_code, region, region_code, latitude, longitude,
		start_date, end_date, start_date_asap, date_mode, start_time, end_time,
		missions, diplomas_required, driving_licenses, languages,
		packed_lunch, accommodations, "isLastMinute", is_archived, status, created_at
	) values
		-- Vigilis (entreprise démo)
		('de300000-0000-4000-8005-000000000101', 'de300000-0000-4000-8000-000000000002',
			'Agent de sécurité incendie SSIAP 1 – Hôtel 5*', 'ssiap_1',
			'Au sein d''un palace parisien, vous assurez la sécurité incendie et l''assistance aux personnes. Rondes, contrôle du PC sécurité, accueil des secours.',
			'cdi', 'fulltime', 'variable', 'weekly', 35, 'monthly_range', null, null, 2100, 2350,
			'75008', 'Paris', 'Paris', '75', 'Île-de-France', '11', 48.8722, 2.3080,
			current_date + 14, null, false, 'dates', null, null,
			to_json('["Rondes de prévention incendie","Surveillance du PC sécurité","Accueil et guidage des secours"]'::text),
			to_json('["SSIAP 1"]'::text), null, to_json('["FR","EN"]'::text),
			true, false, false, false, 'published', now() - interval '2 days'),
		('de300000-0000-4000-8005-000000000102', 'de300000-0000-4000-8000-000000000002',
			'Agent de prévention et de sécurité – Siège social', 'aps',
			'Contrôle des accès d''un siège social à La Défense, accueil des visiteurs, rondes et gestion des alarmes.',
			'cdi', 'fulltime', 'daily', 'weekly', 35, 'hourly', 13.50, null, null, null,
			'92800', 'Puteaux', 'Hauts-de-Seine', '92', 'Île-de-France', '11', 48.8920, 2.2380,
			null, null, true, 'dates', '07:00', '19:00',
			to_json('["Contrôle des accès","Accueil des visiteurs","Rondes et main courante"]'::text),
			to_json('["TFP APS"]'::text), null, to_json('["FR","EN"]'::text),
			true, false, false, false, 'published', now() - interval '4 days'),
		('de300000-0000-4000-8005-000000000103', 'de300000-0000-4000-8000-000000000002',
			'Agent cynophile – Site logistique de nuit', 'cynophile',
			'Surveillance nocturne d''une plateforme logistique avec votre chien. Rondes extérieures et levée de doute.',
			'cdd', 'fulltime', 'nightly', 'weekly', 42, 'hourly', 15.00, null, null, null,
			'94150', 'Rungis', 'Val-de-Marne', '94', 'Île-de-France', '11', 48.7470, 2.3490,
			current_date + 7, current_date + 97, false, 'dates', '20:00', '06:00',
			to_json('["Rondes cynophiles","Levée de doute","Rédaction des rapports"]'::text),
			null, to_json('["B"]'::text), to_json('["FR"]'::text),
			true, false, false, false, 'published', now() - interval '6 days'),
		('de300000-0000-4000-8005-000000000104', 'de300000-0000-4000-8000-000000000002',
			'Last Minute – Agent événementiel concert ce week-end', 'agent_evenementiel',
			'Renfort pour un concert à l''Accor Arena : filtrage, palpations et gestion des flux.',
			'cdd', 'parttime', 'nightly', 'daily', null, 'hourly', 16.00, null, null, null,
			'75012', 'Paris', 'Paris', '75', 'Île-de-France', '11', 48.8386, 2.3785,
			current_date + 3, current_date + 4, false, 'dates', '17:00', '01:00',
			to_json('["Filtrage et palpations","Gestion des flux","Sécurité en salle"]'::text),
			to_json('["TFP APS"]'::text), null, to_json('["FR"]'::text),
			true, false, true, false, 'published', now() - interval '5 hours'),
		-- Garde Urbaine IDF
		('de300000-0000-4000-8005-000000000105', 'de300000-0000-4000-8000-000000000004',
			'Agent de sécurité mobile – Rondes de nuit', 'agent_mobile',
			'Rondes en véhicule sur un secteur de sites tertiaires, interventions sur alarme.',
			'cdi', 'fulltime', 'nightly', 'weekly', 35, 'monthly_fixed', null, 2250, null, null,
			'93200', 'Saint-Denis', 'Seine-Saint-Denis', '93', 'Île-de-France', '11', 48.9362, 2.3574,
			null, null, true, 'dates', '21:00', '07:00',
			to_json('["Rondes véhiculées","Interventions sur alarme","Fermeture de sites"]'::text),
			to_json('["TFP APS"]'::text), to_json('["B"]'::text), to_json('["FR"]'::text),
			false, false, false, false, 'published', now() - interval '1 day'),
		('de300000-0000-4000-8005-000000000106', 'de300000-0000-4000-8000-000000000004',
			'Opérateur vidéoprotection – Centre de supervision', 'operateur_videoprotection',
			'Exploitation d''un mur d''images, détection d''incidents et coordination avec les équipes terrain.',
			'cdi', 'fulltime', 'variable', 'weekly', 35, 'monthly_range', null, null, 2000, 2200,
			'93200', 'Saint-Denis', 'Seine-Saint-Denis', '93', 'Île-de-France', '11', 48.9300, 2.3600,
			current_date + 21, null, false, 'dates', null, null,
			to_json('["Surveillance vidéo","Gestion des incidents","Coordination radio"]'::text),
			null, null, to_json('["FR","EN"]'::text),
			false, false, false, false, 'published', now() - interval '3 days'),
		-- Alpha Événements Sécurité
		('de300000-0000-4000-8005-000000000107', 'de300000-0000-4000-8000-000000000005',
			'Last Minute – Agent SSIAP 1 salon professionnel', 'ssiap_1',
			'Sécurité incendie d''un salon professionnel à Paris Expo pendant 2 jours.',
			'cdd', 'fulltime', 'daily', 'daily', null, 'hourly', 15.50, null, null, null,
			'75015', 'Paris', 'Paris', '75', 'Île-de-France', '11', 48.8320, 2.2880,
			current_date + 2, current_date + 3, false, 'dates', '08:00', '20:00',
			to_json('["Rondes incendie","Évacuation du public","Contrôle des issues de secours"]'::text),
			to_json('["SSIAP 1"]'::text), null, to_json('["FR","EN"]'::text),
			true, false, true, false, 'published', now() - interval '20 hours'),
		('de300000-0000-4000-8005-000000000108', 'de300000-0000-4000-8000-000000000005',
			'Agent de sécurité événementiel – Saison sportive', 'agent_evenementiel',
			'Matchs et événements au Stade de France : contrôle des accès et palpations.',
			'cdd', 'parttime', 'variable', 'weekly', 20, 'hourly', 14.00, null, null, null,
			'93200', 'Saint-Denis', 'Seine-Saint-Denis', '93', 'Île-de-France', '11', 48.9245, 2.3602,
			current_date + 10, current_date + 180, false, 'dates', null, null,
			to_json('["Contrôle des billets et accès","Palpations","Gestion des flux"]'::text),
			to_json('["TFP APS"]'::text), null, to_json('["FR"]'::text),
			false, false, false, false, 'published', now() - interval '8 days');

	-- 5. Candidatures -------------------------------------------------------------
	-- 0201-0203 : candidatures du candidat principal ; 0211-0221 : candidats chez Vigilis
	insert into public.applications (id, job_id, candidate_id, company_id, current_status, candidate_notification, company_notification, created_at, updated_at) values
		('de300000-0000-4000-8006-000000000201', 'de300000-0000-4000-8005-000000000101', 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000002', 'selected', true, false, now() - interval '36 hours', now() - interval '20 hours'),
		('de300000-0000-4000-8006-000000000202', 'de300000-0000-4000-8005-000000000105', 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000004', 'applied', false, true, now() - interval '20 hours', now() - interval '20 hours'),
		('de300000-0000-4000-8006-000000000203', 'de300000-0000-4000-8005-000000000107', 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000005', 'applied', false, true, now() - interval '4 hours', now() - interval '4 hours'),
		('de300000-0000-4000-8006-000000000211', 'de300000-0000-4000-8005-000000000101', 'de300000-0000-4000-8000-000000000011', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '30 hours', now() - interval '30 hours'),
		('de300000-0000-4000-8006-000000000212', 'de300000-0000-4000-8005-000000000101', 'de300000-0000-4000-8000-000000000013', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '10 hours', now() - interval '10 hours'),
		('de300000-0000-4000-8006-000000000213', 'de300000-0000-4000-8005-000000000101', 'de300000-0000-4000-8000-000000000018', 'de300000-0000-4000-8000-000000000002', 'rejected', true, false, now() - interval '40 hours', now() - interval '24 hours'),
		('de300000-0000-4000-8006-000000000214', 'de300000-0000-4000-8005-000000000102', 'de300000-0000-4000-8000-000000000012', 'de300000-0000-4000-8000-000000000002', 'selected', true, false, now() - interval '3 days', now() - interval '2 days'),
		('de300000-0000-4000-8006-000000000215', 'de300000-0000-4000-8005-000000000102', 'de300000-0000-4000-8000-000000000015', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '2 days', now() - interval '2 days'),
		('de300000-0000-4000-8006-000000000216', 'de300000-0000-4000-8005-000000000102', 'de300000-0000-4000-8000-000000000016', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '1 day', now() - interval '1 day'),
		('de300000-0000-4000-8006-000000000217', 'de300000-0000-4000-8005-000000000103', 'de300000-0000-4000-8000-000000000014', 'de300000-0000-4000-8000-000000000002', 'selected', true, false, now() - interval '5 days', now() - interval '4 days'),
		('de300000-0000-4000-8006-000000000218', 'de300000-0000-4000-8005-000000000104', 'de300000-0000-4000-8000-000000000016', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '3 hours', now() - interval '3 hours'),
		('de300000-0000-4000-8006-000000000219', 'de300000-0000-4000-8005-000000000104', 'de300000-0000-4000-8000-000000000017', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '2 hours', now() - interval '2 hours'),
		('de300000-0000-4000-8006-000000000220', 'de300000-0000-4000-8005-000000000104', 'de300000-0000-4000-8000-000000000012', 'de300000-0000-4000-8000-000000000002', 'applied', false, true, now() - interval '1 hour', now() - interval '1 hour'),
		('de300000-0000-4000-8006-000000000221', 'de300000-0000-4000-8005-000000000103', 'de300000-0000-4000-8000-000000000015', 'de300000-0000-4000-8000-000000000002', 'rejected', true, false, now() - interval '5 days', now() - interval '4 days');

	-- Historique des statuts
	insert into public.application_status_events (id, application_id, status, updated_by, created_at)
	select gen_random_uuid(), a.id, 'applied', 'candidate', a.created_at
	from public.applications a where a.id::text like 'de300000-%'
	union all
	select gen_random_uuid(), a.id, a.current_status, 'company', a.updated_at
	from public.applications a where a.id::text like 'de300000-%' and a.current_status <> 'applied';

	-- 6. Messagerie (candidat principal ↔ Vigilis) --------------------------------
	insert into public.messages (id, apply_id, sender_id, content, is_read, created_at) values
		(gen_random_uuid(), 'de300000-0000-4000-8006-000000000201', 'de300000-0000-4000-8000-000000000002',
			'Bonjour Nicolas, votre profil nous intéresse pour le poste SSIAP 1 à l''hôtel. Êtes-vous disponible pour un entretien jeudi à 10 h ?', true, now() - interval '20 hours'),
		(gen_random_uuid(), 'de300000-0000-4000-8006-000000000201', 'de300000-0000-4000-8000-000000000001',
			'Bonjour, merci pour votre retour ! Oui, jeudi 10 h me convient parfaitement.', true, now() - interval '19 hours'),
		(gen_random_uuid(), 'de300000-0000-4000-8006-000000000201', 'de300000-0000-4000-8000-000000000002',
			'Parfait. Rendez-vous au 42 avenue de la République, 2e étage. Pensez à apporter votre carte professionnelle.', true, now() - interval '18 hours'),
		(gen_random_uuid(), 'de300000-0000-4000-8006-000000000201', 'de300000-0000-4000-8000-000000000001',
			'C''est noté, à jeudi !', false, now() - interval '17 hours');

	-- 7. Favoris et répertoire ----------------------------------------------------
	insert into public.wishlists (wish_id, profile_id, job_id, created_at) values
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8005-000000000102', now() - interval '2 days'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8005-000000000104', now() - interval '3 hours'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8005-000000000108', now() - interval '1 day');

	insert into public.profilelist (id, company_id, candidate_id, created_at) values
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000011', now() - interval '10 days'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000012', now() - interval '8 days'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000013', now() - interval '6 days'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000014', now() - interval '4 days'),
		(gen_random_uuid(), 'de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000018', now() - interval '2 days');

	-- 8. Centre de formation ------------------------------------------------------
	insert into public.training_centers (
		id, name, description, siret, nda_number, email, phone, website, street, postcode, city, department_code,
		latitude, longitude, status, verified_at, subscription_status, push_notifications, email_notifications, created_at
	) values (
		'de300000-0000-4000-8000-000000000003', 'Institut Horizon Sécurité',
		'Centre de formation aux métiers de la sécurité privée et de la sécurité incendie : TFP APS, SSIAP, SST et recyclages.',
		'91234567800015', '11756543210', 'demo.centre@wesafeapp.fr', '0140000003', 'https://wesafeapp.fr',
		'7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900,
		'verified', now() - interval '50 days', 'center_premium', true, true, now() - interval '60 days'
	);

	insert into public.training_center_documents (id, center_id, type, file_path, issued_at, expires_at, status, reviewed_at) values
		('de300000-0000-4000-8007-000000000001', 'de300000-0000-4000-8000-000000000003', 'nda', 'demo/nda.pdf', current_date - 400, null, 'verified', now() - interval '50 days'),
		('de300000-0000-4000-8007-000000000002', 'de300000-0000-4000-8000-000000000003', 'kbis', 'demo/kbis.pdf', current_date - 60, null, 'verified', now() - interval '50 days'),
		('de300000-0000-4000-8007-000000000003', 'de300000-0000-4000-8000-000000000003', 'urssaf', 'demo/urssaf.pdf', current_date - 30, current_date + 150, 'verified', now() - interval '50 days'),
		('de300000-0000-4000-8007-000000000004', 'de300000-0000-4000-8000-000000000003', 'rc_pro', 'demo/rc_pro.pdf', current_date - 90, current_date + 275, 'verified', now() - interval '50 days');

	insert into public.trainings (
		id, center_id, category_code, title, description, prerequisites, duration_hours, price_cents,
		funding_options, location_type, street, postcode, city, department_code, latitude, longitude, status
	) values
		('de300000-0000-4000-8008-000000000301', 'de300000-0000-4000-8000-000000000003', 'ssiap_1',
			'SSIAP 1 – Agent de service de sécurité incendie',
			'Formation initiale de 70 h pour devenir agent de sécurité incendie en ERP et IGH. Examen inclus.',
			'Être titulaire du SST ou PSC1 de moins de 2 ans, savoir lire et écrire le français.', 70, 95000,
			array['cpf','france_travail'], 'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published'),
		('de300000-0000-4000-8008-000000000302', 'de300000-0000-4000-8000-000000000003', 'mac_aps',
			'MAC APS – Recyclage carte professionnelle',
			'Maintien et actualisation des compétences de 31 h pour renouveler votre carte professionnelle CNAPS.',
			'Être titulaire d''une carte professionnelle CNAPS en cours de validité.', 31, 45000,
			array['cpf','opco'], 'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published'),
		('de300000-0000-4000-8008-000000000303', 'de300000-0000-4000-8000-000000000003', 'sst',
			'SST – Sauveteur secouriste du travail',
			'Formation de 14 h pour intervenir face à un accident du travail et participer à la prévention.',
			'Aucun prérequis.', 14, 25000,
			array['cpf','opco'], 'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published'),
		('de300000-0000-4000-8008-000000000304', 'de300000-0000-4000-8000-000000000003', 'tfp_aps',
			'TFP APS – Agent de prévention et de sécurité',
			'Titre à finalité professionnelle de 175 h pour démarrer dans la sécurité privée.',
			'Autorisation préalable du CNAPS, niveau de français B1.', 175, 180000,
			array['cpf','france_travail'], 'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published');

	insert into public.training_sessions (id, training_id, start_date, end_date, schedule_details, registration_deadline, capacity, seats_taken, status) values
		('de300000-0000-4000-8009-000000000401', 'de300000-0000-4000-8008-000000000301', current_date + 12, current_date + 23, 'Du lundi au vendredi, 9 h – 17 h', current_date + 7, 12, 7, 'scheduled'),
		('de300000-0000-4000-8009-000000000402', 'de300000-0000-4000-8008-000000000301', current_date + 40, current_date + 51, 'Du lundi au vendredi, 9 h – 17 h', current_date + 35, 12, 2, 'scheduled'),
		('de300000-0000-4000-8009-000000000403', 'de300000-0000-4000-8008-000000000302', current_date + 9, current_date + 13, '9 h – 17 h', current_date + 5, 10, 6, 'scheduled'),
		('de300000-0000-4000-8009-000000000404', 'de300000-0000-4000-8008-000000000303', current_date + 6, current_date + 7, '9 h – 17 h', current_date + 4, 10, 8, 'scheduled'),
		('de300000-0000-4000-8009-000000000405', 'de300000-0000-4000-8008-000000000304', current_date + 25, current_date + 60, 'Du lundi au vendredi, 9 h – 17 h', current_date + 18, 14, 9, 'scheduled');

	-- Le candidat principal a réservé son recyclage MAC APS (confirmé)
	insert into public.training_bookings (id, session_id, candidate_id, status, candidate_message, created_at) values
		('de300000-0000-4000-8010-000000000501', 'de300000-0000-4000-8009-000000000403', 'de300000-0000-4000-8000-000000000001', 'confirmed',
			'Bonjour, ma carte expire bientôt, je souhaite faire mon recyclage.', now() - interval '2 days'),
		('de300000-0000-4000-8010-000000000502', 'de300000-0000-4000-8009-000000000401', 'de300000-0000-4000-8000-000000000011', 'pending',
			null, now() - interval '6 hours'),
		('de300000-0000-4000-8010-000000000503', 'de300000-0000-4000-8009-000000000404', 'de300000-0000-4000-8000-000000000016', 'pending',
			null, now() - interval '3 hours');

	-- 9. Notifications ------------------------------------------------------------
	-- Les triggers des réservations ont déjà notifié le centre.
	insert into public.notifications (recipient_id, actor_id, type, title, body, entity_type, entity_id, is_read, created_at) values
		-- Candidat
		('de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000002', 'application_selected', 'Candidature retenue 🎉',
			'Vigilis Sécurité a retenu votre candidature pour « Agent de sécurité incendie SSIAP 1 – Hôtel 5* ».', 'application', 'de300000-0000-4000-8006-000000000201', false, now() - interval '20 hours'),
		('de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000002', 'message', 'Nouveau message',
			'Vigilis Sécurité : Parfait. Rendez-vous au 42 avenue de la République…', 'message', 'de300000-0000-4000-8006-000000000201', false, now() - interval '18 hours'),
		('de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000003', 'training_booking_update', 'Inscription confirmée',
			'Votre inscription à « MAC APS – Recyclage carte professionnelle » est confirmée. Le règlement se fait directement auprès du centre.', 'training_booking', 'de300000-0000-4000-8010-000000000501', false, now() - interval '1 day'),
		('de300000-0000-4000-8000-000000000001', null, 'application_submitted', 'Candidature envoyée',
			'Votre candidature pour « Last Minute – Agent SSIAP 1 salon professionnel » a bien été envoyée.', 'application', 'de300000-0000-4000-8006-000000000203', true, now() - interval '4 hours'),
		-- Entreprise
		('de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000012', 'application_submitted', 'Nouvelle candidature',
			'Karim Haddad a postulé à « Last Minute – Agent événementiel concert ce week-end ».', 'application', 'de300000-0000-4000-8006-000000000220', false, now() - interval '1 hour'),
		('de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000017', 'application_submitted', 'Nouvelle candidature',
			'Lucas Moreau a postulé à « Last Minute – Agent événementiel concert ce week-end ».', 'application', 'de300000-0000-4000-8006-000000000219', false, now() - interval '2 hours'),
		('de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000013', 'application_submitted', 'Nouvelle candidature',
			'Julie Lefèvre a postulé à « Agent de sécurité incendie SSIAP 1 – Hôtel 5* ».', 'application', 'de300000-0000-4000-8006-000000000212', true, now() - interval '10 hours'),
		('de300000-0000-4000-8000-000000000002', 'de300000-0000-4000-8000-000000000001', 'message', 'Nouveau message',
			'Nicolas Dupont : C''est noté, à jeudi !', 'message', 'de300000-0000-4000-8006-000000000201', false, now() - interval '17 hours');

	-- Offres de formateur du centre de démo ------------------------------------
	-- 1. Offres ------------------------------------------------------------------
	insert into public.trainer_job_offers (
		id, center_id, title, category_codes, contract_type, pay, start_date, description, requirements,
		location_type, street, postcode, city, department_code, latitude, longitude, status, published_at
	) values
		(
			'de300000-0000-4000-8011-000000000601', 'de300000-0000-4000-8000-000000000003',
			'Formateur SSIAP 1 et 2', array['ssiap_1', 'ssiap_2'], 'cdi', '2 600 € brut/mois',
			current_date + 21,
			E'Nous renforçons notre pôle sécurité incendie et recherchons un formateur SSIAP en CDI.\n\nMissions :\n- animer les formations initiales SSIAP 1 et SSIAP 2 ainsi que les recyclages et remises à niveau ;\n- préparer et encadrer les exercices pratiques (feu réel, visites applicatives, gestion du PC sécurité) ;\n- organiser les examens avec les jurys et suivre la progression des stagiaires ;\n- participer à l''amélioration des supports pédagogiques.\n\nGroupes de 12 stagiaires maximum, plateau technique sur place.',
			E'- SSIAP 3 ou SSIAP 2 avec au moins 3 ans d''expérience en ERP ou IGH\n- Expérience de formateur appréciée\n- Bon relationnel, pédagogie et ponctualité',
			'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published', null
		),
		(
			'de300000-0000-4000-8011-000000000602', 'de300000-0000-4000-8000-000000000003',
			'Formateur SST / MAC SST', array['sst', 'mac_sst'], 'freelance', '280 €/jour',
			current_date + 10,
			E'Missions régulières de formateur SST pour nos sessions en inter et en intra-entreprise (2 à 6 jours par mois).\n\nVous animez les formations initiales SST (14 h) et les MAC SST (7 h), évaluez les stagiaires selon le référentiel INRS et saisissez les résultats sur Forprev.',
			E'- Certificat de formateur SST à jour\n- Statut indépendant (SIRET)\n- Véhicule apprécié pour les sessions en entreprise',
			'onsite', '12 avenue du Général de Gaulle', '94000', 'Créteil', '94', 48.7904, 2.4556, 'published', null
		),
		(
			'de300000-0000-4000-8011-000000000603', 'de300000-0000-4000-8000-000000000003',
			'Formateur TFP APS', array['tfp_aps', 'mac_aps'], 'cdd', '2 450 € brut/mois',
			current_date + 30,
			E'CDD de 6 mois, renouvelable, pour animer nos sessions TFP APS (175 h) et MAC APS.\n\nModules : cadre juridique, gestion des conflits, prévention des risques, palpation et inspection visuelle, sécurité incendie et secourisme en lien avec nos formateurs spécialisés.',
			E'- Carte professionnelle CNAPS de formateur (mention formation)\n- 5 ans d''expérience terrain en sécurité privée\n- Maîtrise des outils bureautiques',
			'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'published', null
		),
		(
			'de300000-0000-4000-8011-000000000604', 'de300000-0000-4000-8000-000000000003',
			'Formateur cynophile', array['dog_handler'], 'vacation', '35 €/h',
			current_date + 45,
			E'Vacations pour notre formation d''agent cynophile de sécurité, sur notre terrain d''entraînement de Seine-et-Marne.\n\nVous encadrez les binômes maître-chien : obéissance, défense, ronde, législation et bien-être animal.',
			E'- Expérience confirmée de maître-chien en sécurité privée\n- Monitorat canin ou titre de moniteur en mordant\n- Disponible certains samedis',
			'onsite', '3 chemin des Prés', '77100', 'Meaux', '77', 48.9601, 2.8788, 'published', null
		),
		(
			'de300000-0000-4000-8011-000000000605', 'de300000-0000-4000-8000-000000000003',
			'Formateur PSE1 / PSE2', array['pse1', 'pse2'], 'freelance', '250 €/jour',
			current_date + 14,
			E'Formateur en premiers secours en équipe pour nos sessions PSE1 et PSE2.\n\nThéorie en classe virtuelle, pratique en présentiel à Versailles (mises en situation, matériel complet fourni).',
			E'- Certificat de compétences de formateur en prévention et secours civiques (PAE FPS)\n- Formation continue à jour\n- Expérience en association agréée de sécurité civile appréciée',
			'hybrid', '25 rue de la Paroisse', '78000', 'Versailles', '78', 48.8049, 2.1300, 'published', null
		),
		(
			'de300000-0000-4000-8011-000000000606', 'de300000-0000-4000-8000-000000000003',
			'Formateur habilitation électrique', array['electrical_clearance'], 'freelance', '300 €/jour',
			current_date + 60,
			E'Formations habilitation électrique B0, H0, BS et BE manœuvre pour les agents de sécurité et les services techniques de nos clients.',
			E'- Expérience d''électricien ou de chargé de travaux\n- Expérience de formateur',
			'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'draft', null
		),
		(
			'de300000-0000-4000-8011-000000000607', 'de300000-0000-4000-8000-000000000003',
			'Formateur MAC APS', array['mac_aps'], 'vacation', '32 €/h',
			current_date - 20,
			E'Vacations pour nos sessions de maintien et actualisation des compétences des agents de prévention et de sécurité (31 h).',
			E'- Carte professionnelle CNAPS de formateur\n- Expérience terrain en sécurité privée',
			'onsite', '7 rue de la Formation', '75012', 'Paris', '75', 48.8440, 2.3900, 'closed', now() - interval '40 days'
		);

	-- Dates de publication et de création variées (le trigger guard met now())
	update public.trainer_job_offers o
	set published_at = case when o.status = 'draft' then null else now() - v.pub end,
		created_at = now() - v.pub - interval '1 day'
	from (values
		('de300000-0000-4000-8011-000000000601'::uuid, interval '2 days'),
		('de300000-0000-4000-8011-000000000602'::uuid, interval '5 days'),
		('de300000-0000-4000-8011-000000000603'::uuid, interval '9 days'),
		('de300000-0000-4000-8011-000000000604'::uuid, interval '1 day'),
		('de300000-0000-4000-8011-000000000605'::uuid, interval '14 days'),
		('de300000-0000-4000-8011-000000000606'::uuid, interval '3 days'),
		('de300000-0000-4000-8011-000000000607'::uuid, interval '40 days')
	) as v(id, pub)
	where o.id = v.id;

	update public.trainer_job_offer_publications p
	set published_at = o.published_at
	from public.trainer_job_offers o
	where p.offer_id = o.id and o.id::text like 'de300000-0000-4000-8011-%';

	-- 2. Candidatures (insérées « applied », puis traitées pour déclencher le
	--    rattachement automatique et les notifications) --------------------------
	insert into public.trainer_job_applications (id, offer_id, candidate_id, message, status) values
		('de300000-0000-4000-8012-000000000701', 'de300000-0000-4000-8011-000000000601', 'de300000-0000-4000-8000-000000000012',
			'Bonjour, SSIAP 2 depuis 2017 en IGH à La Défense, j''encadre déjà les nouveaux agents de mon équipe. Je serais ravi d''échanger sur le poste.', 'applied'),
		('de300000-0000-4000-8012-000000000702', 'de300000-0000-4000-8011-000000000601', 'de300000-0000-4000-8000-000000000015',
			'Chef d''équipe SSIAP 2 en ERP, formateur occasionnel sur les exercices d''évacuation. Disponible dès janvier.', 'applied'),
		('de300000-0000-4000-8012-000000000703', 'de300000-0000-4000-8011-000000000601', 'de300000-0000-4000-8000-000000000001',
			'Bonjour, agent SSIAP 1 en hôtellerie de luxe depuis 4 ans, je prépare le SSIAP 2 et souhaite évoluer vers la formation.', 'applied'),
		('de300000-0000-4000-8012-000000000704', 'de300000-0000-4000-8011-000000000602', 'de300000-0000-4000-8000-000000000011',
			'Formatrice SST certifiée INRS, en indépendante depuis 2 ans. Disponible 4 jours par mois en semaine.', 'applied'),
		('de300000-0000-4000-8012-000000000705', 'de300000-0000-4000-8011-000000000602', 'de300000-0000-4000-8000-000000000013',
			'Certificat de formatrice SST obtenu en 2023, j''anime déjà des MAC SST pour un autre organisme. Véhiculée.', 'applied'),
		('de300000-0000-4000-8012-000000000706', 'de300000-0000-4000-8011-000000000603', 'de300000-0000-4000-8000-000000000015',
			'12 ans d''expérience en sécurité privée dont 3 comme formateur TFP APS. Carte CNAPS de formateur à jour.', 'applied'),
		('de300000-0000-4000-8012-000000000707', 'de300000-0000-4000-8011-000000000603', 'de300000-0000-4000-8000-000000000014',
			'Agent APS depuis 2018, je souhaite transmettre mon expérience terrain. Formation de formateur en cours.', 'applied'),
		('de300000-0000-4000-8012-000000000708', 'de300000-0000-4000-8011-000000000605', 'de300000-0000-4000-8000-000000000018',
			'Formatrice PSC et PSE bénévole en association de sécurité civile, je cherche des missions rémunérées.', 'applied'),
		('de300000-0000-4000-8012-000000000709', 'de300000-0000-4000-8011-000000000607', 'de300000-0000-4000-8000-000000000016',
			'Disponible pour vos vacations MAC APS en soirée et le week-end.', 'applied');

	-- Décisions du centre (déclenchent hire + notification au candidat)
	update public.trainer_job_applications set status = 'selected'
	where id in ('de300000-0000-4000-8012-000000000705', 'de300000-0000-4000-8012-000000000709');
	update public.trainer_job_applications set status = 'rejected'
	where id = 'de300000-0000-4000-8012-000000000707';

	-- Dates réalistes : candidature quelques heures/jours après la publication
	update public.trainer_job_applications a
	set created_at = now() - v.created,
		status_changed_at = now() - v.changed
	from (values
		('de300000-0000-4000-8012-000000000701'::uuid, interval '36 hours', interval '36 hours'),
		('de300000-0000-4000-8012-000000000702'::uuid, interval '20 hours', interval '20 hours'),
		('de300000-0000-4000-8012-000000000703'::uuid, interval '3 hours', interval '3 hours'),
		('de300000-0000-4000-8012-000000000704'::uuid, interval '4 days', interval '4 days'),
		('de300000-0000-4000-8012-000000000705'::uuid, interval '4 days', interval '2 days'),
		('de300000-0000-4000-8012-000000000706'::uuid, interval '8 days', interval '8 days'),
		('de300000-0000-4000-8012-000000000707'::uuid, interval '7 days', interval '5 days'),
		('de300000-0000-4000-8012-000000000708'::uuid, interval '10 days', interval '10 days'),
		('de300000-0000-4000-8012-000000000709'::uuid, interval '35 days', interval '30 days')
	) as v(id, created, changed)
	where a.id = v.id;

	update public.center_trainers ct
	set started_at = a.status_changed_at
	from public.trainer_job_applications a
	where a.status = 'selected' and a.candidate_id = ct.trainer_id
		and ct.center_id = 'de300000-0000-4000-8000-000000000003'
		and a.id::text like 'de300000-0000-4000-8012-%';

	-- Notifications recalées sur les dates des candidatures
	update public.notifications n
	set created_at = case when n.type = 'trainer_job_application' then a.created_at else a.status_changed_at end
	from public.trainer_job_applications a
	where n.entity_id = a.id and a.id::text like 'de300000-0000-4000-8012-%';
end;
$fn$;

-- 7. Administration (service role uniquement) ---------------------------------

-- Comptes de démo : 0001-0003 servent à se connecter (mot de passe commun),
-- les autres sont des figurants (mot de passe aléatoire, jamais communiqué).
create or replace function public.demo_accounts()
returns table (id uuid, email text, kind text, login boolean)
language sql
immutable
set search_path = public
as $$
	select * from (values
		('de300000-0000-4000-8000-000000000001'::uuid, 'demo.candidat@wesafeapp.fr', 'candidate', true),
		('de300000-0000-4000-8000-000000000002'::uuid, 'demo.entreprise@wesafeapp.fr', 'company', true),
		('de300000-0000-4000-8000-000000000003'::uuid, 'demo.centre@wesafeapp.fr', 'center', true),
		('de300000-0000-4000-8000-000000000004'::uuid, 'demo.gardeurbaine@wesafeapp.fr', 'company', false),
		('de300000-0000-4000-8000-000000000005'::uuid, 'demo.alphaevents@wesafeapp.fr', 'company', false),
		('de300000-0000-4000-8000-000000000011'::uuid, 'demo.c11@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000012'::uuid, 'demo.c12@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000013'::uuid, 'demo.c13@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000014'::uuid, 'demo.c14@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000015'::uuid, 'demo.c15@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000016'::uuid, 'demo.c16@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000017'::uuid, 'demo.c17@wesafeapp.fr', 'candidate', false),
		('de300000-0000-4000-8000-000000000018'::uuid, 'demo.c18@wesafeapp.fr', 'candidate', false)
	) as a(id, email, kind, login);
$$;

-- Bannissement des comptes de démo selon l'interrupteur
create or replace function public.demo_apply_ban()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	update auth.users
	set banned_until = case when public.demo_enabled() then null else 'infinity'::timestamptz end,
		updated_at = now()
	where public.is_demo_id(id);
end;
$$;

-- Supprime toutes les données de démo (comptes Auth conservés)
create or replace function public.demo_clear_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	-- Candidatures liées à la démo (y compris celles de vrais candidats créées
	-- avant l'isolation)
	create temp table if not exists demo_apps (id uuid) on commit drop;
	truncate demo_apps;
	insert into demo_apps
	select a.id from public.applications a
	where public.is_demo_id(a.id) or public.is_demo_id(a.job_id)
		or public.is_demo_id(a.candidate_id) or public.is_demo_id(a.company_id)
		or exists (select 1 from public.jobs j where j.id = a.job_id and public.is_demo_id(j.company_id));

	delete from public.contracts
	where apply_id in (select id from demo_apps)
		or public.is_demo_id(company_id) or public.is_demo_id(candidate_id)
		or exists (select 1 from public.jobs j where j.id = contracts.job_id and public.is_demo_id(j.company_id));
	delete from public.messages where apply_id in (select id from demo_apps);
	delete from public.application_status_events where application_id in (select id from demo_apps);
	delete from public.notifications
	where recipient_id::text like 'de300000-%' or entity_id::text like 'de300000-%'
		or entity_id::text in (select id::text from demo_apps);
	delete from public.applications where id in (select id from demo_apps);
	delete from public.wishlists
	where public.is_demo_id(profile_id)
		or job_id in (select j.id from public.jobs j where public.is_demo_id(j.company_id));
	delete from public.profilelist where public.is_demo_id(company_id) or public.is_demo_id(candidate_id);
	delete from public.procards where public.is_demo_id(profile_id);
	delete from public.transactions where public.is_demo_id(company_id);
	delete from public.training_bookings
	where public.is_demo_id(candidate_id) or public.is_demo_id(public.demo_session_center(session_id));
	if to_regclass('public.trainer_job_offer_publications') is not null then
		execute 'delete from public.trainer_job_offer_publications where public.is_demo_id(center_id)';
	end if;
	delete from public.trainings where public.is_demo_id(center_id);
	delete from public.training_center_transactions where public.is_demo_id(center_id);
	delete from public.training_centers where public.is_demo_id(id);
	delete from public.jobs where public.is_demo_id(company_id);
	delete from public.companies where public.is_demo_id(id);
	delete from public.profiles where public.is_demo_id(id);
end;
$$;

-- Comptes Auth : recréés s'ils manquent, emails d'origine et mot de passe commun rétablis
create or replace function public.demo_restore_accounts()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
	v_hash text := (select password_hash from public.demo_settings where id);
begin
	insert into auth.users (
		instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
		raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
		confirmation_token, recovery_token, email_change_token_new, email_change,
		email_change_token_current, phone_change, phone_change_token, reauthentication_token,
		is_sso_user, is_anonymous
	)
	select
		'00000000-0000-0000-0000-000000000000', a.id, 'authenticated', 'authenticated', a.email,
		case when a.login and v_hash is not null then v_hash
			else extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')) end,
		now(),
		'{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
		now() - interval '60 days', now(),
		'', '', '', '', '', '', '', '',
		false, false
	from public.demo_accounts() a
	where not exists (select 1 from auth.users u where u.id = a.id);

	insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
	select gen_random_uuid(), a.id, a.id::text, 'email',
		jsonb_build_object('sub', a.id::text, 'email', a.email, 'email_verified', true),
		now(), now(), now()
	from public.demo_accounts() a
	where not exists (select 1 from auth.identities i where i.user_id = a.id and i.provider = 'email');

	-- Un prospect a pu changer l'email ou le mot de passe d'un compte partagé
	update auth.users u
	set email = a.email,
		email_change = '',
		email_change_token_new = '',
		email_change_token_current = '',
		encrypted_password = case when a.login and v_hash is not null then v_hash else u.encrypted_password end,
		email_confirmed_at = coalesce(u.email_confirmed_at, now()),
		updated_at = now()
	from public.demo_accounts() a
	where u.id = a.id;

	update auth.identities i
	set identity_data = jsonb_build_object('sub', a.id::text, 'email', a.email, 'email_verified', true),
		updated_at = now()
	from public.demo_accounts() a
	where i.user_id = a.id and i.provider = 'email';
end;
$$;

-- Réinitialisation complète : données d'origine, comptes rétablis
create or replace function public.demo_reset()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
	perform public.demo_clear_data();
	perform public.demo_restore_accounts();
	perform public.demo_seed();
	perform public.demo_apply_ban();
	update public.demo_settings set last_reset_at = now(), updated_at = now() where id;
end;
$$;

create or replace function public.demo_set_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	update public.demo_settings set enabled = p_enabled, updated_at = now() where id;
	perform public.demo_apply_ban();
end;
$$;

-- Mot de passe commun des 3 comptes de connexion (candidat, entreprise, centre)
create or replace function public.demo_set_password(p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
	v_hash text;
begin
	if p_password is null or length(p_password) < 8 then
		raise exception 'Le mot de passe doit contenir au moins 8 caractères.' using errcode = 'P0001';
	end if;
	v_hash := extensions.crypt(p_password, extensions.gen_salt('bf'));
	update public.demo_settings
	set password_hash = v_hash, password_updated_at = now(), updated_at = now()
	where id;
	update auth.users u
	set encrypted_password = v_hash, updated_at = now()
	from public.demo_accounts() a
	where u.id = a.id and a.login;
end;
$$;

create or replace function public.demo_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
	select jsonb_build_object(
		'enabled', s.enabled,
		'password_set', s.password_hash is not null,
		'password_updated_at', s.password_updated_at,
		'last_reset_at', s.last_reset_at,
		'accounts', (
			select coalesce(jsonb_agg(jsonb_build_object(
				'id', a.id, 'email', a.email, 'kind', a.kind,
				'exists', u.id is not null,
				'last_sign_in_at', u.last_sign_in_at
			) order by a.id), '[]'::jsonb)
			from public.demo_accounts() a
			left join auth.users u on u.id = a.id
			where a.login
		),
		'counts', jsonb_build_object(
			'jobs', (select count(*) from public.jobs where public.is_demo_id(company_id)),
			'applications', (select count(*) from public.applications where public.is_demo_id(company_id)),
			'trainings', (select count(*) from public.trainings where public.is_demo_id(center_id)),
			'bookings', (select count(*) from public.training_bookings where public.is_demo_id(candidate_id)),
			'profiles', (select count(*) from public.profiles where public.is_demo_id(id))
		)
	)
	from public.demo_settings s
	where s.id;
$$;

-- Réinitialisation de nuit : uniquement si la démo est activée
create or replace function public.demo_nightly_reset()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	if public.demo_enabled() then
		perform public.demo_reset();
	end if;
end;
$$;

do $$
declare
	f text;
begin
	foreach f in array array[
		'demo_accounts()', 'demo_apply_ban()', 'demo_clear_data()', 'demo_restore_accounts()',
		'demo_seed()', 'demo_reset()', 'demo_set_enabled(boolean)', 'demo_set_password(text)',
		'demo_status()', 'demo_nightly_reset()'
	] loop
		execute format('revoke execute on function public.%s from public, anon, authenticated', f);
		execute format('grant execute on function public.%s to service_role', f);
	end loop;
end;
$$;

-- Chaque nuit à 4 h (heure de Paris en hiver)
select cron.unschedule(jobid) from cron.job where jobname = 'demo-nightly-reset';
select cron.schedule('demo-nightly-reset', '0 3 * * *', $$select public.demo_nightly_reset()$$);

-- 8. État initial : comptes existants bannis ou non selon l'interrupteur -------
select public.demo_apply_ban();
