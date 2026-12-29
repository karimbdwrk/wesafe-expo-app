-- =============================================================================
-- Recyclages ciblés (offre centre Premium), version 2
-- =============================================================================
-- Reprend send_recycling_alerts (20261225090000, puis 20270104090000 pour la démo) :
-- 1. Échéance prévenue plus tôt, selon le document : carte CNAPS 6 mois avant
--    (renouvellement à demander 3 mois avant, MAC APS à suivre d'ici là),
--    SSIAP, SST et habilitation électrique 3 mois avant.
-- 2. Sessions de toute la région du candidat (et plus seulement de son
--    département), ou à distance ; celles du département passent en premier.
-- 3. Notification qui met en avant le centre Premium : une seule formation
--    concernée → son nom, la date de la session, et le clic ouvre la formation
--    (metadata.training_id) ; plusieurs → nombre de sessions et catalogue de la
--    catégorie (centres Premium en tête). Les anciennes versions de l'app
--    ignorent training_id et ouvrent le catalogue, comme avant.
-- 4. Journal enrichi (formations et centres mis en avant) et compteur anonyme
--    pour le centre : RPC center_recycling_alert_stats() (aucun candidat
--    identifiable, uniquement des nombres).
-- Le consentement reste profiles.recycling_alerts (proposé coché à l'inscription
-- par l'app et le site, modifiable dans les réglages) ; la valeur par défaut de
-- la colonne ne change pas, les comptes existants ne sont pas touchés.
-- Idempotente.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Région d'un département (codes INSEE, comme src/constants/departements.js du site)
-- -----------------------------------------------------------------------------
create or replace function public.department_region(p_department text)
returns text
language sql
immutable
set search_path = public
as $$
	select r from (values
		('01','84'), ('02','32'), ('03','84'), ('04','93'), ('05','93'), ('06','93'), ('07','84'), ('08','44'),
		('09','76'), ('10','44'), ('11','76'), ('12','76'), ('13','93'), ('14','28'), ('15','84'), ('16','75'),
		('17','75'), ('18','24'), ('19','75'), ('21','27'), ('22','53'), ('23','75'), ('24','75'), ('25','27'),
		('26','84'), ('27','28'), ('28','24'), ('29','53'), ('2A','94'), ('2B','94'), ('30','76'), ('31','76'),
		('32','76'), ('33','75'), ('34','76'), ('35','53'), ('36','24'), ('37','24'), ('38','84'), ('39','27'),
		('40','75'), ('41','24'), ('42','84'), ('43','84'), ('44','52'), ('45','24'), ('46','76'), ('47','75'),
		('48','76'), ('49','52'), ('50','28'), ('51','44'), ('52','44'), ('53','52'), ('54','44'), ('55','44'),
		('56','53'), ('57','44'), ('58','27'), ('59','32'), ('60','32'), ('61','28'), ('62','32'), ('63','84'),
		('64','75'), ('65','76'), ('66','76'), ('67','44'), ('68','44'), ('69','84'), ('70','27'), ('71','27'),
		('72','52'), ('73','84'), ('74','84'), ('75','11'), ('76','28'), ('77','11'), ('78','11'), ('79','75'),
		('80','32'), ('81','76'), ('82','76'), ('83','93'), ('84','93'), ('85','52'), ('86','75'), ('87','75'),
		('88','44'), ('89','27'), ('90','27'), ('91','11'), ('92','11'), ('93','11'), ('94','11'), ('95','11'),
		('971','01'), ('972','02'), ('973','03'), ('974','04'), ('976','06')
	) as m (d, r)
	where m.d = upper(trim(p_department));
$$;

grant execute on function public.department_region(text) to anon, authenticated;

-- Département d'un code postal (même règle que la version précédente)
create or replace function public.postcode_department(p_postcode text)
returns text
language sql
immutable
set search_path = public
as $$
	select case
		when p_postcode is null or p_postcode !~ '^\d{5}$' then null
		when left(p_postcode, 2) in ('97', '98') then left(p_postcode, 3)
		when left(p_postcode, 2) = '20' then case when p_postcode < '20200' then '2A' else '2B' end
		else left(p_postcode, 2)
	end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Journal : formations et centres mis en avant
-- -----------------------------------------------------------------------------
alter table public.recycling_alert_log
	add column if not exists training_ids uuid[] not null default '{}',
	add column if not exists center_ids uuid[] not null default '{}';

create index if not exists recycling_alert_log_centers_idx
	on public.recycling_alert_log using gin (center_ids);

-- -----------------------------------------------------------------------------
-- 3. Envoi quotidien
-- -----------------------------------------------------------------------------
create or replace function public.send_recycling_alerts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	r record;
	v_next record;
	v_sent integer := 0;
	v_body text;
	v_where text;
begin
	for r in
		with mapping (source, doc_type, category_code, label, days_before) as (
			values
				('user_cnaps_cards', 'surveillance_humaine', 'mac_aps', 'carte CNAPS surveillance humaine', 180),
				('user_cnaps_cards', 'cynophile', 'dog_handler', 'carte CNAPS cynophile', 180),
				('user_cnaps_cards', 'videoprotection', 'video_protection', 'carte CNAPS vidéoprotection', 180),
				('user_cnaps_cards', 'protection_rapprochee', 'close_protection', 'carte CNAPS protection rapprochée', 180),
				('user_cnaps_cards', 'transport_fonds', 'cash_transport', 'carte CNAPS transport de fonds', 180),
				('user_cnaps_cards', 'recherches_privees', 'private_investigation', 'carte CNAPS recherches privées', 180),
				('user_diplomas', 'ssiap_1', 'ssiap_1', 'SSIAP 1', 90),
				('user_diplomas', 'ssiap_2', 'ssiap_2', 'SSIAP 2', 90),
				('user_diplomas', 'ssiap_3', 'ssiap_3', 'SSIAP 3', 90),
				('user_certifications', 'sst', 'mac_sst', 'certificat SST', 90),
				('user_certifications', 'ho_bo', 'electrical_clearance', 'habilitation électrique', 90)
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
				m.category_code, m.label, x.department_code,
				coalesce(nullif(p.region_code, ''), public.department_region(x.department_code)) as region_code
			from latest l
			join mapping m on m.source = l.source and m.doc_type = l.doc_type
			join public.profiles p on p.id = l.user_id
			cross join lateral (
				select coalesce(nullif(p.department_code, ''), public.postcode_department(p.postcode)) as department_code
			) x
			where p.recycling_alerts
				and coalesce(p.profile_status, '') <> 'deleted'
				and l.expires_at between current_date and current_date + m.days_before
				and not exists (
					select 1 from public.recycling_alert_log a
					where a.candidate_id = l.user_id
						and a.doc_key = l.source || ':' || l.doc_type
						and a.expires_at = l.expires_at
				)
		)
		select c.*, s.sessions_count, s.training_ids, s.center_ids
		from candidates c
		cross join lateral (
			select
				count(*)::integer as sessions_count,
				coalesce(array_agg(distinct m.training_id), '{}') as training_ids,
				coalesce(array_agg(distinct m.center_id), '{}') as center_ids
			from (
				select t.id as training_id, tc.id as center_id
				from public.training_sessions ss
				join public.trainings t on t.id = ss.training_id
				join public.training_centers tc on tc.id = t.center_id
				where t.category_code = c.category_code
					and t.status = 'published'
					and public.is_publishable(t)
					and tc.subscription_status = 'center_premium'
					-- Bac à sable de démo : un vrai candidat ne compte pas les sessions de démo, et inversement
					and public.is_demo_id(tc.id) = public.is_demo_id(c.user_id)
					and ss.status = 'scheduled'
					and ss.start_date > current_date
					and ss.seats_taken < ss.capacity
					and (ss.registration_deadline is null or ss.registration_deadline >= current_date)
					and (
						t.location_type = 'remote'
						or t.department_code = c.department_code
						or (c.region_code is not null and public.department_region(t.department_code) = c.region_code)
					)
			) m
		) s
	loop
		continue when r.sessions_count = 0;

		if cardinality(r.training_ids) = 1 then
			-- Une seule formation : le centre et sa prochaine session
			select tc.name as center_name, ss.start_date, t.location_type, t.department_code
			into v_next
			from public.training_sessions ss
			join public.trainings t on t.id = ss.training_id
			join public.training_centers tc on tc.id = t.center_id
			where t.id = r.training_ids[1]
				and ss.status = 'scheduled'
				and ss.start_date > current_date
				and ss.seats_taken < ss.capacity
				and (ss.registration_deadline is null or ss.registration_deadline >= current_date)
			order by ss.start_date
			limit 1;

			v_where := case
				when v_next.location_type = 'remote' then ' (à distance)'
				when v_next.department_code = r.department_code then ' dans votre département'
				else ' dans votre région'
			end;
			v_body := 'Votre ' || r.label || ' expire le ' || to_char(r.expires_at, 'DD/MM/YYYY') || ' : '
				|| coalesce(v_next.center_name, 'un centre partenaire')
				|| ' propose une session de recyclage le ' || to_char(v_next.start_date, 'DD/MM/YYYY')
				|| v_where || '.';
		else
			v_body := 'Votre ' || r.label || ' expire le ' || to_char(r.expires_at, 'DD/MM/YYYY') || ' : '
				|| r.sessions_count || ' sessions de recyclage sont ouvertes dans votre région.';
		end if;

		perform public.training_notify(
			r.user_id,
			'training_recycling',
			'Recyclage à prévoir',
			v_body,
			'training_recycling',
			null,
			jsonb_build_object(
				'audience', 'candidate',
				'category_code', r.category_code,
				'expires_at', r.expires_at,
				'training_ids', to_jsonb(r.training_ids)
			) || case
				when cardinality(r.training_ids) = 1 then jsonb_build_object('training_id', r.training_ids[1])
				else '{}'::jsonb
			end
		);

		insert into public.recycling_alert_log
			(candidate_id, doc_key, expires_at, category_code, sessions_count, training_ids, center_ids)
		values
			(r.user_id, r.doc_key, r.expires_at, r.category_code, r.sessions_count, r.training_ids, r.center_ids)
		on conflict do nothing;

		v_sent := v_sent + 1;
	end loop;

	return v_sent;
end;
$$;

revoke execute on function public.send_recycling_alerts() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Compteur anonyme pour le centre connecté
-- -----------------------------------------------------------------------------
create or replace function public.center_recycling_alert_stats()
returns table (last_30_days integer, total integer, last_sent_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
	select
		(count(*) filter (where sent_at > now() - interval '30 days'))::integer,
		count(*)::integer,
		max(sent_at)
	from public.recycling_alert_log
	where auth.uid() is not null and auth.uid() = any (center_ids);
$$;

revoke execute on function public.center_recycling_alert_stats() from public, anon;
grant execute on function public.center_recycling_alert_stats() to authenticated;

commit;
