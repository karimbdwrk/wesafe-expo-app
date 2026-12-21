-- Complément d'adresse (bâtiment, étage, porte…) des centres de formation et des entreprises.
-- Facultatif, saisi à part de la rue : la rue reste propre pour le géocodage, les cartes et le JSON-LD.
-- Aucune policy à changer : les RLS de ces tables portent sur les lignes, pas sur les colonnes.

alter table public.training_centers
	add column if not exists address_complement text
	check (address_complement is null or char_length(address_complement) <= 120);

alter table public.companies
	add column if not exists address_complement text
	check (address_complement is null or char_length(address_complement) <= 120);

comment on column public.training_centers.address_complement is 'Complément d''adresse (bâtiment, étage, porte…), facultatif.';
comment on column public.companies.address_complement is 'Complément d''adresse (bâtiment, étage, porte…), facultatif.';
