-- Motif du refus des documents professionnels (cartes CNAPS, diplômes,
-- certifications).
--
-- Jusqu'ici, le motif saisi par l'équipe (site : DocumentStatusDialog, motif
-- obligatoire pour refuser) ne partait que dans la notification et l'e-mail :
-- il n'était gardé nulle part. Il est maintenant enregistré sur la ligne du
-- document, pour être réaffiché au candidat (app : prodocs, site :
-- candidat/documents) et dans la fiche admin.
--
-- Écriture : par l'admin seulement (le candidat ne peut pas modifier ses
-- lignes ; trigger a0_admin_permissions = droit « Valider » sur Candidats).
-- Le motif n'a de sens que pour un document refusé : il est effacé dès que le
-- statut n'est plus « rejected » (validation, remise en vérification, MAC SST
-- ajouté par renew_my_sst…), et ignoré à l'insertion d'un nouveau document.

alter table public.user_cnaps_cards
	add column if not exists rejection_reason text;
alter table public.user_diplomas
	add column if not exists rejection_reason text;
alter table public.user_certifications
	add column if not exists rejection_reason text;

comment on column public.user_cnaps_cards.rejection_reason is
	'Motif du refus saisi par l''équipe (effacé quand le statut n''est plus rejected)';
comment on column public.user_diplomas.rejection_reason is
	'Motif du refus saisi par l''équipe (effacé quand le statut n''est plus rejected)';
comment on column public.user_certifications.rejection_reason is
	'Motif du refus saisi par l''équipe (effacé quand le statut n''est plus rejected)';

create or replace function public.pro_document_rejection_reason()
returns trigger
language plpgsql
as $$
begin
	if new.status is distinct from 'rejected' then
		new.rejection_reason := null;
	else
		new.rejection_reason := nullif(left(btrim(coalesce(new.rejection_reason, '')), 1000), '');
	end if;
	return new;
end;
$$;

drop trigger if exists pro_document_rejection_reason on public.user_cnaps_cards;
create trigger pro_document_rejection_reason
	before insert or update on public.user_cnaps_cards
	for each row execute function public.pro_document_rejection_reason();

drop trigger if exists pro_document_rejection_reason on public.user_diplomas;
create trigger pro_document_rejection_reason
	before insert or update on public.user_diplomas
	for each row execute function public.pro_document_rejection_reason();

drop trigger if exists pro_document_rejection_reason on public.user_certifications;
create trigger pro_document_rejection_reason
	before insert or update on public.user_certifications
	for each row execute function public.pro_document_rejection_reason();
