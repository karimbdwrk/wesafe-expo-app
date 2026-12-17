-- =============================================================================
-- Depuis la migration 20270104090000_demo_sandbox, la démo se pilote depuis le
-- site (super admin > Démo) : activer, désactiver, réinitialiser (demo_reset()).
-- Ce fichier reste la référence du jeu de données (copié dans demo_seed()).
-- Données de démo pour les captures d'écran App Store / Play Store
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase (rôle postgres).
-- Rejouable : le script supprime d'abord les données de démo existantes.
-- Pour tout retirer après les captures : demo_screenshots_cleanup.sql
--
-- Comptes de connexion (mot de passe identique) : remplacer
-- __MOT_DE_PASSE_DEMO__ (plus bas, section des comptes) avant d'exécuter.
--   Candidat           demo.candidat@wesafeapp.fr     (Nicolas Dupont, Paris 11e)
--   Entreprise         demo.entreprise@wesafeapp.fr   (Vigilis Sécurité, Premium)
--   Centre formation   demo.centre@wesafeapp.fr       (Institut Horizon Sécurité, Premium)
--
-- Toutes les lignes de démo ont un id qui commence par de300000-.
-- Attention : la base est celle de production, les offres et formations de
-- démo sont visibles par les vrais utilisateurs tant qu'elles existent.
-- =============================================================================

begin;

-- 0. Nettoyage des données de démo précédentes ---------------------------------
-- Candidatures à supprimer : celles des comptes de démo et celles de vrais
-- candidats sur les offres de démo
create temp table demo_apps on commit drop as
select id from public.applications
where id::text like 'de300000-%' or job_id::text like 'de300000-%'
	or candidate_id::text like 'de300000-%' or company_id::text like 'de300000-%';

delete from public.contracts
where apply_id in (select id from demo_apps)
	or job_id::text like 'de300000-%' or company_id::text like 'de300000-%' or candidate_id::text like 'de300000-%';
delete from public.messages where apply_id in (select id from demo_apps);
delete from public.application_status_events where application_id in (select id from demo_apps);
delete from public.notifications where recipient_id::text like 'de300000-%' or entity_id::text like 'de300000-%';
delete from public.applications where id in (select id from demo_apps);
delete from public.wishlists where profile_id::text like 'de300000-%' or job_id::text like 'de300000-%';
delete from public.profilelist where company_id::text like 'de300000-%' or candidate_id::text like 'de300000-%';
delete from public.procards where profile_id::text like 'de300000-%';
delete from public.transactions where company_id::text like 'de300000-%';
delete from public.training_bookings where candidate_id::text like 'de300000-%' or session_id::text like 'de300000-%';
delete from public.trainings where center_id::text like 'de300000-%';
delete from public.training_center_transactions where center_id::text like 'de300000-%';
delete from public.training_centers where id::text like 'de300000-%';
delete from public.jobs where company_id::text like 'de300000-%';
delete from public.companies where id::text like 'de300000-%';
delete from public.profiles where id::text like 'de300000-%';
delete from auth.identities where user_id::text like 'de300000-%';
delete from auth.users where id::text like 'de300000-%';

-- 1. Comptes auth -------------------------------------------------------------
-- 0001 candidat, 0002 entreprise, 0003 centre, 0004-0005 autres entreprises,
-- 0011-0018 candidats qui postulent chez Vigilis
with u(id, email) as (
	values
		('de300000-0000-4000-8000-000000000001'::uuid, 'demo.candidat@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000002', 'demo.entreprise@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000003', 'demo.centre@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000004', 'demo.gardeurbaine@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000005', 'demo.alphaevents@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000011', 'demo.c11@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000012', 'demo.c12@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000013', 'demo.c13@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000014', 'demo.c14@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000015', 'demo.c15@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000016', 'demo.c16@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000017', 'demo.c17@wesafeapp.fr'),
		('de300000-0000-4000-8000-000000000018', 'demo.c18@wesafeapp.fr')
),
ins as (
	insert into auth.users (
		instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
		raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
		confirmation_token, recovery_token, email_change_token_new, email_change,
		email_change_token_current, phone_change, phone_change_token, reauthentication_token,
		is_sso_user, is_anonymous
	)
	select
		'00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
		extensions.crypt('__MOT_DE_PASSE_DEMO__', extensions.gen_salt('bf')), now(),
		'{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
		now() - interval '60 days', now(),
		'', '', '', '', '', '', '', '',
		false, false
	from u
	returning id, email
)
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
	jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
	now(), now(), now()
from ins;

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

commit;
