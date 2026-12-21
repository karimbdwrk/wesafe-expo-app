-- =============================================================================
-- Relances des dossiers d'inscription incomplets
-- =============================================================================
-- Candidats, entreprises et centres de formation EN ATTENTE de validation à
-- qui il manque des informations ou des documents (ou dont un document a été
-- refusé) reçoivent une relance avec la liste de ce qui manque :
--   • 2, 7 puis 21 jours après l'inscription (au plus une relance par étape,
--     jamais deux relances à moins de 3 jours d'écart, rien après 60 jours) ;
--   • ou à la demande d'un admin (bouton « Relancer » du back-office, site).
-- La relance est une notification (table notifications, type
-- « onboarding_reminder ») : le push part par le webhook existant
-- (send-push-notification) et l'email par send-training-email, chacun selon
-- les préférences du compte (push_notifications / email_notifications).
--
-- Exclus : comptes validés, refusés, bloqués ou supprimés, dossiers complets
-- (en cours d'examen par l'équipe), comptes de démo.
--
-- Listes alignées sur l'app et le site :
--   candidat   → utils/profileCompletion.js (getProfileChecklist, fetchHasProDoc)
--   entreprise → createcompany.jsx / kbisdocumentverification.jsx
--   centre     → constants/trainingRequirements.js (4 documents légaux),
--                wesafe-dashboard/src/lib/training/center.js (document « courant »)
--
-- Fonctions réservées au serveur (service role) et au cron. Idempotente.
-- La tâche planifiée est dans 20270119090100_onboarding_reminders_schedule.sql,
-- à exécuter après avoir vérifié la liste : select * from public.onboarding_reminders_due();
-- =============================================================================

-- 1. Journal des relances ------------------------------------------------------
create table if not exists public.onboarding_reminder_log (
	id bigint generated always as identity primary key,
	account_type text not null check (account_type in ('candidate', 'company', 'center')),
	account_id uuid not null,
	step smallint not null check (step between 0 and 3), -- 0 = relance manuelle
	items jsonb not null default '[]'::jsonb,
	sent_by uuid,                                         -- admin (relance manuelle)
	notification_id uuid,
	sent_at timestamptz not null default now()
);

create index if not exists onboarding_reminder_log_account_idx
	on public.onboarding_reminder_log (account_id, sent_at desc);

alter table public.onboarding_reminder_log enable row level security;
revoke all on public.onboarding_reminder_log from anon, authenticated;

-- 2. Ce qui manque à un dossier ---------------------------------------------------
-- → [{ key, label, state: missing | rejected | expired, reason }]
create or replace function public.onboarding_missing_items(p_type text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
	v_items jsonb := '[]'::jsonb;
	p record;
	c record;
	d record;
	v_doc record;
	v_has_pro boolean;
	v_pro_rejected boolean;
begin
	if p_type = 'candidate' then
		select * into p from public.profiles where id = p_id;
		if not found then return v_items; end if;

		if coalesce(p.avatar_url, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'avatar', 'label', 'Photo de profil', 'state', 'missing');
		end if;
		if coalesce(p.firstname, '') = '' or coalesce(p.lastname, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'name', 'label', 'Prénom et nom', 'state', 'missing');
		end if;
		if coalesce(p.phone, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'phone', 'label', 'Numéro de téléphone', 'state', 'missing');
		end if;
		if p.birthday is null then
			v_items := v_items || jsonb_build_object('key', 'birthday', 'label', 'Date de naissance', 'state', 'missing');
		end if;
		if coalesce(p.city, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'city', 'label', 'Ville', 'state', 'missing');
		end if;
		if coalesce(p.signature_url, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'signature', 'label', 'Signature', 'state', 'missing');
		end if;
		if p.id_verification_status = 'rejected' then
			v_items := v_items || jsonb_build_object('key', 'id_doc', 'label', 'Pièce d''identité', 'state', 'rejected');
		elsif coalesce(p.id_verification_status, '') not in ('pending', 'verified') then
			v_items := v_items || jsonb_build_object('key', 'id_doc', 'label', 'Pièce d''identité', 'state', 'missing');
		end if;
		if p.social_security_verification_status = 'rejected' then
			v_items := v_items || jsonb_build_object('key', 'social_security', 'label', 'N° de sécurité sociale', 'state', 'rejected');
		elsif coalesce(p.social_security_verification_status, '') not in ('pending', 'verified') then
			v_items := v_items || jsonb_build_object('key', 'social_security', 'label', 'N° de sécurité sociale', 'state', 'missing');
		end if;
		-- Débutant : pas de document pro à fournir
		if not coalesce(p.is_beginner, false) then
			select
				exists (select 1 from public.user_cnaps_cards where user_id = p_id and status in ('pending', 'verified'))
				or exists (select 1 from public.user_diplomas where user_id = p_id and status in ('pending', 'verified'))
				or exists (select 1 from public.user_certifications where user_id = p_id and status in ('pending', 'verified')),
				exists (select 1 from public.user_cnaps_cards where user_id = p_id and status = 'rejected')
				or exists (select 1 from public.user_diplomas where user_id = p_id and status = 'rejected')
				or exists (select 1 from public.user_certifications where user_id = p_id and status = 'rejected')
			into v_has_pro, v_pro_rejected;
			if not v_has_pro then
				v_items := v_items || jsonb_build_object(
					'key', 'pro_doc', 'label', 'Diplôme ou carte CNAPS',
					'state', case when v_pro_rejected then 'rejected' else 'missing' end
				);
			end if;
		end if;

	elsif p_type = 'company' then
		select * into c from public.companies where id = p_id;
		if not found then return v_items; end if;

		if coalesce(c.siret, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'siret', 'label', 'Numéro SIRET', 'state', 'missing');
		end if;
		if c.kbis_verification_status = 'rejected' then
			v_items := v_items || jsonb_build_object(
				'key', 'kbis', 'label', 'Extrait K-BIS', 'state', 'rejected', 'reason', nullif(btrim(c.reject_message), '')
			);
		elsif coalesce(c.kbis_url, '') = '' or coalesce(c.kbis_verification_status, '') not in ('pending', 'verified') then
			v_items := v_items || jsonb_build_object('key', 'kbis', 'label', 'Extrait K-BIS', 'state', 'missing');
		end if;
		if coalesce(c.legal_representative_firstname, '') = '' or coalesce(c.legal_representative_lastname, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'legal_representative', 'label', 'Représentant légal', 'state', 'missing');
		end if;
		if coalesce(c.street, '') = '' or coalesce(c.postcode, '') = '' or coalesce(c.city, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'address', 'label', 'Adresse du siège', 'state', 'missing');
		end if;
		if coalesce(c.phone, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'phone', 'label', 'Téléphone', 'state', 'missing');
		end if;

	elsif p_type = 'center' then
		select * into c from public.training_centers where id = p_id;
		if not found then return v_items; end if;

		if coalesce(c.siret, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'siret', 'label', 'Numéro SIRET', 'state', 'missing');
		end if;
		if coalesce(c.nda_number, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'nda_number', 'label', 'Numéro de déclaration d''activité', 'state', 'missing');
		end if;
		if coalesce(c.street, '') = '' or coalesce(c.city, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'address', 'label', 'Adresse du centre', 'state', 'missing');
		end if;
		if coalesce(c.phone, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'phone', 'label', 'Téléphone', 'state', 'missing');
		end if;

		-- Documents légaux : le document « courant » de chaque type (le plus récent
		-- en attente, sinon le plus récent validé, sinon le dernier envoi)
		for d in
			select * from (values
				('nda', 'Déclaration d''activité (NDA)', 1),
				('kbis', 'Extrait K-BIS', 2),
				('urssaf', 'Attestation de vigilance URSSAF', 3),
				('rc_pro', 'Attestation d''assurance RC PRO', 4)
			) as t (code, label, ord)
			order by ord
		loop
			select * into v_doc
			from public.training_center_documents
			where center_id = p_id and type = d.code
			order by
				case status when 'pending' then 0 when 'verified' then 1 else 2 end,
				created_at desc
			limit 1;

			if not found then
				v_items := v_items || jsonb_build_object('key', d.code, 'label', d.label, 'state', 'missing');
			elsif v_doc.status = 'rejected' then
				v_items := v_items || jsonb_build_object(
					'key', d.code, 'label', d.label, 'state', 'rejected', 'reason', nullif(btrim(v_doc.rejection_reason), '')
				);
			elsif v_doc.status = 'verified' and v_doc.expires_at is not null and v_doc.expires_at < current_date then
				v_items := v_items || jsonb_build_object('key', d.code, 'label', d.label, 'state', 'expired');
			elsif v_doc.status not in ('pending', 'verified') then
				v_items := v_items || jsonb_build_object('key', d.code, 'label', d.label, 'state', 'missing');
			end if;
		end loop;
	end if;

	return v_items;
end;
$$;

revoke execute on function public.onboarding_missing_items(text, uuid) from public, anon, authenticated;

-- 3. Comptes en attente (hors démo) ------------------------------------------------
create or replace function public.onboarding_pending_accounts()
returns table (account_type text, account_id uuid, name text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
	select 'candidate', p.id, btrim(concat_ws(' ', p.firstname, p.lastname)), p.created_at
		from public.profiles p
		where p.profile_status = 'pending' and not public.is_demo_id(p.id)
	union all
	select 'company', c.id, c.name, c.created_at
		from public.companies c
		where c.company_status = 'pending' and not public.is_demo_id(c.id)
	union all
	select 'center', t.id, t.name, t.created_at
		from public.training_centers t
		where t.status = 'pending' and not public.is_demo_id(t.id);
$$;

revoke execute on function public.onboarding_pending_accounts() from public, anon, authenticated;

-- 4. Relances dues aujourd'hui (aperçu, sans rien envoyer) -------------------------
-- Étapes : 1 = J+2, 2 = J+7, 3 = J+21. On envoie l'étape la plus avancée qui est
-- due et pas encore envoyée (un compte inscrit il y a 10 jours reçoit l'étape 2
-- seule, pas les étapes 1 et 2 d'un coup).
create or replace function public.onboarding_reminders_due()
returns table (account_type text, account_id uuid, name text, created_at timestamptz, step smallint, items jsonb)
language sql
stable
security definer
set search_path = public
as $$
	with accounts as (
		select a.*,
			case
				when a.created_at <= now() - interval '21 days' then 3
				when a.created_at <= now() - interval '7 days' then 2
				when a.created_at <= now() - interval '2 days' then 1
				else 0
			end::smallint as due_step
		from public.onboarding_pending_accounts() a
		where a.created_at > now() - interval '60 days'
	)
	select a.account_type, a.account_id, a.name, a.created_at, a.due_step,
		public.onboarding_missing_items(a.account_type, a.account_id)
	from accounts a
	where a.due_step > 0
		-- étape pas encore envoyée (ni une étape plus avancée)
		and not exists (
			select 1 from public.onboarding_reminder_log l
			where l.account_id = a.account_id and l.step >= a.due_step
		)
		-- pas de relance (même manuelle) depuis moins de 3 jours
		and not exists (
			select 1 from public.onboarding_reminder_log l
			where l.account_id = a.account_id and l.sent_at > now() - interval '3 days'
		)
		and jsonb_array_length(public.onboarding_missing_items(a.account_type, a.account_id)) > 0
	order by a.created_at;
$$;

revoke execute on function public.onboarding_reminders_due() from public, anon, authenticated;

-- 5. Envoi d'une relance ------------------------------------------------------------
-- Notification (push + email via les webhooks existants) + journal.
-- metadata : audience, step, items, screen (écran de l'app), go (cible /go/… des emails).
create or replace function public.onboarding_send_reminder(
	p_type text,
	p_id uuid,
	p_step smallint,
	p_items jsonb,
	p_sent_by uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_notification_id uuid;
	v_count integer := jsonb_array_length(p_items);
	v_keys text[] := array(select jsonb_array_elements(p_items) ->> 'key');
	v_labels text;
	v_title text;
	v_screen text;
	v_go text;
begin
	if v_count = 0 then
		return null;
	end if;

	select string_agg(
		(i ->> 'label') || case i ->> 'state'
			when 'rejected' then ' (refusé, à renvoyer)'
			when 'expired' then ' (expiré, à renouveler)'
			else '' end,
		', ')
	into v_labels
	from jsonb_array_elements(p_items) i;

	v_title := case p_step
		when 1 then 'Votre dossier WeSafe est presque prêt'
		when 2 then 'Il manque encore des éléments à votre dossier'
		when 3 then 'Dernier rappel : complétez votre dossier'
		else 'Il manque des éléments à votre dossier'
	end;

	-- Écran de l'app à ouvrir et page des emails (/go/…)
	if p_type = 'candidate' then
		v_screen := 'account';
		v_go := 'profil';
	elsif p_type = 'company' then
		v_screen := case when 'kbis' = any (v_keys) then 'kbisdocumentverification' else 'updatecompany' end;
		v_go := case when 'kbis' = any (v_keys) then 'documents' else 'profil' end;
	else
		v_screen := case
			when v_keys && array['nda', 'kbis', 'urssaf', 'rc_pro'] then 'trainingcenterdocuments'
			else 'trainingcenter'
		end;
		v_go := case when v_keys && array['nda', 'kbis', 'urssaf', 'rc_pro'] then 'documents' else 'profil' end;
	end if;

	insert into public.notifications
		(recipient_id, type, title, body, entity_type, entity_id, metadata)
	values (
		p_id,
		'onboarding_reminder',
		v_title,
		'Pour que l''équipe WeSafe valide votre compte, il reste à compléter : ' || v_labels || '.',
		'onboarding',
		null,
		jsonb_build_object(
			'audience', p_type,
			'step', p_step,
			'items', p_items,
			'screen', v_screen,
			'go', v_go
		)
	)
	returning id into v_notification_id;

	insert into public.onboarding_reminder_log (account_type, account_id, step, items, sent_by, notification_id)
	values (p_type, p_id, p_step, p_items, p_sent_by, v_notification_id);

	return v_notification_id;
end;
$$;

revoke execute on function public.onboarding_send_reminder(text, uuid, smallint, jsonb, uuid) from public, anon, authenticated;

-- 6. Envoi quotidien (cron) -----------------------------------------------------------
create or replace function public.send_onboarding_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	r record;
	v_sent integer := 0;
begin
	for r in select * from public.onboarding_reminders_due() loop
		perform public.onboarding_send_reminder(r.account_type, r.account_id, r.step, r.items, null);
		v_sent := v_sent + 1;
	end loop;
	return v_sent;
end;
$$;

revoke execute on function public.send_onboarding_reminders() from public, anon, authenticated;

-- 7. Relance manuelle (bouton du back-office, appelée en service role par le site) -----
-- Refusée si le compte n'est pas en attente, si c'est un compte de démo ou si
-- le dossier est complet. → id de la notification.
create or replace function public.admin_send_onboarding_reminder(p_type text, p_id uuid, p_admin uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_items jsonb;
begin
	if public.is_demo_id(p_id) then
		raise exception 'Compte de démonstration : pas de relance.' using errcode = 'P0001';
	end if;
	if not exists (
		select 1 from public.onboarding_pending_accounts() a
		where a.account_type = p_type and a.account_id = p_id
	) then
		raise exception 'Seuls les comptes en attente de validation peuvent être relancés.' using errcode = 'P0001';
	end if;
	v_items := public.onboarding_missing_items(p_type, p_id);
	if jsonb_array_length(v_items) = 0 then
		raise exception 'Le dossier est complet : rien à relancer.' using errcode = 'P0001';
	end if;
	return public.onboarding_send_reminder(p_type, p_id, 0::smallint, v_items, p_admin);
end;
$$;

revoke execute on function public.admin_send_onboarding_reminder(text, uuid, uuid) from public, anon, authenticated;
