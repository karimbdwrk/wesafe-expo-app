-- Libellés des documents : K-BIS et RC PRO en majuscules
-- (miroir de constants/trainingRequirements.js et du dashboard).
-- Idempotent : remplace simplement la fonction créée en phase 4.
create or replace function public.training_document_label(p_type text)
returns text
language sql
immutable
as $$
	select case p_type
		when 'nda' then 'Déclaration d''activité (NDA)'
		when 'kbis' then 'Extrait K-BIS'
		when 'urssaf' then 'Attestation de vigilance URSSAF'
		when 'rc_pro' then 'Attestation d''assurance RC PRO'
		when 'identity' then 'Pièce d''identité'
		when 'cnaps_trainer_card' then 'Carte professionnelle CNAPS de formateur'
		when 'trainer_certificate' then 'Attestation de formation de formateur'
		when 'specialty_diploma' then 'Diplôme ou certificat de la spécialité'
		when 'experience_proof' then 'Justificatif d''expérience professionnelle'
		when 'ssiap_diploma' then 'Diplôme SSIAP'
		when 'weapons_instructor' then 'Monitorat armes et tir'
		when 'dog_instructor' then 'Monitorat cynophile'
		when 'sst_trainer' then 'Certificat de formateur SST'
		when 'prap_trainer' then 'Certificat de formateur PRAP'
		when 'first_aid_trainer' then 'Certificat de formateur aux premiers secours'
		when 'sst_trainer_of_trainers' then 'Certificat de formateur de formateurs SST'
		else p_type
	end;
$$;
