-- =============================================================================
-- Données de démo : offres de formateur du centre « Institut Horizon Sécurité »
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase APRÈS demo_screenshots.sql
-- (il faut le centre de démo et les candidats de démo).
-- Réexécutable : supprime d'abord ce qu'il a créé.
--
-- Contenu :
--   - 7 offres : 5 publiées, 1 brouillon, 1 clôturée ;
--   - 9 candidatures : en attente, retenues (le candidat devient formateur
--     rattaché au centre, via le trigger hire) et refusées ;
--   - les notifications générées par les triggers, recalées dans le temps.
--
-- Ids : offres de300000-0000-4000-8011-…, candidatures de300000-0000-4000-8012-…
-- Le nettoyage complet reste demo_screenshots_cleanup.sql (cascade depuis le
-- centre et les profils de démo).
-- =============================================================================

begin;

-- 0. Nettoyage des données de ce script ---------------------------------------
delete from public.notifications
where entity_id::text like 'de300000-0000-4000-8012-%';
delete from public.trainer_job_offer_publications
where center_id = 'de300000-0000-4000-8000-000000000003';
delete from public.trainer_job_offers
where id::text like 'de300000-0000-4000-8011-%';
delete from public.center_trainers
where center_id = 'de300000-0000-4000-8000-000000000003' and source = 'recruitment';
delete from public.trainers t
where t.id::text like 'de300000-%'
	and not exists (select 1 from public.center_trainers ct where ct.trainer_id = t.id);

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

commit;
