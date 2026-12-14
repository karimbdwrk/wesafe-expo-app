-- Recyclages ciblés (offre centre Premium)
-- Un candidat qui l'accepte (profiles.recycling_alerts, Paramètres) est prévenu
-- quand une carte CNAPS, un SSIAP ou un SST expire dans les 2 mois ET qu'au moins
-- une session de recyclage d'un centre Premium est ouverte près de chez lui
-- (même département, ou à distance). Un seul envoi par document et par échéance.
-- RGPD : tout est calculé en base, aucun centre ne voit les candidats concernés.
-- Correspondance document → catégorie alignée sur utils/candidateTrainings.js.
-- Idempotente.

-- 1. Consentement du candidat (désactivé par défaut)
alter table public.profiles
	add column if not exists recycling_alerts boolean not null default false;

-- 2. Journal des alertes envoyées (lu et écrit par la fonction uniquement)
create table if not exists public.recycling_alert_log (
	candidate_id uuid not null references public.profiles (id) on delete cascade,
	doc_key text not null,
	expires_at date not null,
	category_code text not null,
	sessions_count integer not null default 0,
	sent_at timestamptz not null default now(),
	primary key (candidate_id, doc_key, expires_at)
);

alter table public.recycling_alert_log enable row level security;
revoke all on public.recycling_alert_log from anon, authenticated;

-- 3. Envoi quotidien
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

-- 4. Tâche planifiée : tous les jours à 8 h 30 (UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'recycling-alerts';

select cron.schedule(
	'recycling-alerts',
	'30 8 * * *',
	$$select public.send_recycling_alerts()$$
);
