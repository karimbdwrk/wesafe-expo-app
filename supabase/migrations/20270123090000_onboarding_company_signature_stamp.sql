-- Relances des dossiers incomplets : signature et tampon des entreprises.
--
-- onboarding_missing_items() ne vérifiait pour une entreprise que les
-- informations et le K-BIS : un compte sans signature ni tampon apparaissait
-- « Dossier complet » dans le back-office et n'était jamais relancé pour eux,
-- alors que l'app les demande dans « Complétez votre profil » (dashboard.jsx)
-- et qu'ils sont apposés sur les contrats.
--
-- - Signature / tampon absents → « missing » ; refusés → « rejected ».
-- - La relance ouvre l'accueil entreprise de l'app (liste « Complétez votre
--   profil ») quand seuls signature ou tampon manquent, et la page
--   « Mes documents » du site (go = documents).
--
-- Fonctions recopiées de 20270119090000_onboarding_reminders.sql, seuls les
-- passages commentés changent.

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
		-- Signature et tampon : apposés sur les contrats (dashboard.jsx de l'app, « Complétez votre profil »)
		if c.signature_status = 'rejected' then
			v_items := v_items || jsonb_build_object('key', 'signature', 'label', 'Signature', 'state', 'rejected');
		elsif coalesce(c.signature_url, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'signature', 'label', 'Signature', 'state', 'missing');
		end if;
		if c.stamp_status = 'rejected' then
			v_items := v_items || jsonb_build_object('key', 'stamp', 'label', 'Tampon de l''entreprise', 'state', 'rejected');
		elsif coalesce(c.stamp_url, '') = '' then
			v_items := v_items || jsonb_build_object('key', 'stamp', 'label', 'Tampon de l''entreprise', 'state', 'missing');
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
		v_screen := case
			when 'kbis' = any (v_keys) then 'kbisdocumentverification'
			when v_keys && array['signature', 'stamp'] then 'dashboard'
			else 'updatecompany'
		end;
		v_go := case when v_keys && array['kbis', 'signature', 'stamp'] then 'documents' else 'profil' end;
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
