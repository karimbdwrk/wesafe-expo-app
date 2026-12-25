-- Renouvellement d'un SST déjà au dossier (bouton « Renouveler » / « Compléter »
-- de l'app et du site) : le certificat reste le même, on lui ajoute le dernier
-- MAC SST (date + attestation) et, pour un ancien envoi sans date, la date
-- d'obtention. Le document repasse en vérification ; l'échéance est
-- recalculée par user_certifications_sst_rules. Le candidat n'a pas le droit
-- de modifier ses lignes directement : tout passe par cette fonction.
create or replace function public.renew_my_sst(
	p_certification_id uuid,
	p_issued_at date default null,
	p_mac_date date default null,
	p_mac_document_url text default null
)
returns public.user_certifications
language plpgsql
security definer
set search_path = public
as $$
declare
	v_uid uuid := auth.uid();
	v_row public.user_certifications;
	v_issued date;
begin
	select * into v_row
	from public.user_certifications
	where id = p_certification_id and user_id = v_uid and lower(type) = 'sst'
	for update;
	if not found then
		raise exception 'Certificat SST introuvable.' using errcode = 'P0001';
	end if;
	if v_row.status = 'rejected' then
		raise exception 'Ce certificat a été refusé : envoyez un nouveau certificat.' using errcode = 'P0001';
	end if;

	v_issued := coalesce(v_row.issued_at, p_issued_at);
	if v_issued is null then
		raise exception 'Indiquez la date d''obtention du certificat.' using errcode = 'P0001';
	end if;
	if (p_mac_date is null) <> (p_mac_document_url is null) then
		raise exception 'Indiquez la date du MAC SST et ajoutez son attestation.' using errcode = 'P0001';
	end if;
	if p_mac_date is null and v_row.issued_at is not null then
		raise exception 'Ajoutez votre MAC SST.' using errcode = 'P0001';
	end if;
	if p_mac_document_url is not null and position(v_uid::text in p_mac_document_url) = 0 then
		raise exception 'Attestation invalide.' using errcode = 'P0001';
	end if;
	if p_mac_date is not null and v_row.renewal_date is not null and p_mac_date <= v_row.renewal_date then
		raise exception 'Ce MAC SST n''est pas plus récent que celui déjà enregistré.' using errcode = 'P0001';
	end if;

	update public.user_certifications
	set issued_at = v_issued,
		renewal_date = coalesce(p_mac_date, renewal_date),
		renewal_document_url = coalesce(p_mac_document_url, renewal_document_url),
		status = 'pending',
		updated_at = now()
	where id = v_row.id
	returning * into v_row;

	-- Autres admins concernés (le super admin est prévenu par l'app / le site)
	if not public.is_demo_id(v_uid) then
		perform public.notify_other_admins_document(
			'candidates', 'candidate', v_uid, public.profile_display_name(v_uid),
			'user_certifications', 'Certification (MAC SST)'
		);
	end if;

	return v_row;
end;
$$;

revoke execute on function public.renew_my_sst(uuid, date, date, text) from public, anon;
grant execute on function public.renew_my_sst(uuid, date, date, text) to authenticated;
