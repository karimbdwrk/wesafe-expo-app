-- Motif du refus de tout ce que l'équipe valide, à la suite de 20270131090000
-- (documents pro) et 20270201090000 (pièce d'identité, sécurité sociale).
--
-- Déjà gardés ailleurs : statut du profil (profiles.reject_message), statut de
-- l'entreprise (companies.reject_message), centres et leurs documents,
-- justificatifs et spécialités des formateurs (rejection_reason).
--
-- Ajoutés ici :
-- - signature manuscrite du candidat : profile_sensitive.signature_rejection_reason
--   (profile_sensitive = titulaire + admins ; profiles est lisible par les
--   entreprises et centres en relation) ;
-- - K-BIS, signature et tampon d'une entreprise : nouvelle table
--   company_review_reasons (titulaire + admins ; companies est lisible par
--   tous pour les pages publiques des recruteurs).
--
-- Chaque motif est effacé dès que le statut correspondant n'est plus
-- « rejected » (validation, nouvel envoi qui repasse en attente…).

-- 1. Signature du candidat ----------------------------------------------------

alter table public.profile_sensitive
	add column if not exists signature_rejection_reason text;

comment on column public.profile_sensitive.signature_rejection_reason is
	'Motif du refus de la signature manuscrite (effacé quand profiles.signature_status n''est plus rejected)';

create or replace function public.profile_sensitive_rejection_reasons()
returns trigger
language plpgsql
as $$
begin
	new.id_rejection_reason := nullif(left(btrim(coalesce(new.id_rejection_reason, '')), 1000), '');
	new.social_security_rejection_reason :=
		nullif(left(btrim(coalesce(new.social_security_rejection_reason, '')), 1000), '');
	new.signature_rejection_reason :=
		nullif(left(btrim(coalesce(new.signature_rejection_reason, '')), 1000), '');
	return new;
end;
$$;

create or replace function public.profiles_clear_rejection_reasons()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.id_verification_status is distinct from old.id_verification_status
		and new.id_verification_status is distinct from 'rejected' then
		update public.profile_sensitive
		set id_rejection_reason = null
		where id = new.id and id_rejection_reason is not null;
	end if;

	if new.social_security_verification_status is distinct from old.social_security_verification_status
		and new.social_security_verification_status is distinct from 'rejected' then
		update public.profile_sensitive
		set social_security_rejection_reason = null
		where id = new.id and social_security_rejection_reason is not null;
	end if;

	if new.signature_status is distinct from old.signature_status
		and new.signature_status is distinct from 'rejected' then
		update public.profile_sensitive
		set signature_rejection_reason = null
		where id = new.id and signature_rejection_reason is not null;
	end if;

	return null;
end;
$$;

revoke all on function public.profiles_clear_rejection_reasons() from public;

drop trigger if exists profiles_clear_rejection_reasons on public.profiles;
create trigger profiles_clear_rejection_reasons
	after update of id_verification_status, social_security_verification_status, signature_status
	on public.profiles
	for each row execute function public.profiles_clear_rejection_reasons();

-- 2. K-BIS, signature et tampon d'une entreprise ------------------------------

create table if not exists public.company_review_reasons (
	id uuid primary key references public.companies (id) on delete cascade,
	kbis_rejection_reason text,
	signature_rejection_reason text,
	stamp_rejection_reason text,
	updated_at timestamptz not null default now()
);

comment on table public.company_review_reasons is
	'Motifs des refus de l''équipe (K-BIS, signature, tampon) : lisibles par l''entreprise et les admins, écrits par les admins';

alter table public.company_review_reasons enable row level security;
revoke all on public.company_review_reasons from anon;
grant select, insert, update on public.company_review_reasons to authenticated;

drop policy if exists "Motifs lisibles par l'entreprise et les admins" on public.company_review_reasons;
create policy "Motifs lisibles par l'entreprise et les admins"
	on public.company_review_reasons for select
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Motifs écrits par les admins" on public.company_review_reasons;
create policy "Motifs écrits par les admins"
	on public.company_review_reasons for insert
	to authenticated
	with check (public.is_wesafe_admin());

drop policy if exists "Motifs modifiés par les admins" on public.company_review_reasons;
create policy "Motifs modifiés par les admins"
	on public.company_review_reasons for update
	to authenticated
	using (public.is_wesafe_admin())
	with check (public.is_wesafe_admin());

-- Droits des admins (20270113090000) : écrire un motif = « Valider » sur Entreprises
drop trigger if exists a0_admin_permissions on public.company_review_reasons;
create trigger a0_admin_permissions
	before insert or update or delete on public.company_review_reasons
	for each row execute function public.admin_permission_guard('companies', '*', '', '');

create or replace function public.company_review_reasons_clean()
returns trigger
language plpgsql
as $$
begin
	new.kbis_rejection_reason := nullif(left(btrim(coalesce(new.kbis_rejection_reason, '')), 1000), '');
	new.signature_rejection_reason := nullif(left(btrim(coalesce(new.signature_rejection_reason, '')), 1000), '');
	new.stamp_rejection_reason := nullif(left(btrim(coalesce(new.stamp_rejection_reason, '')), 1000), '');
	new.updated_at := now();
	return new;
end;
$$;

drop trigger if exists company_review_reasons_clean on public.company_review_reasons;
create trigger company_review_reasons_clean
	before insert or update on public.company_review_reasons
	for each row execute function public.company_review_reasons_clean();

create or replace function public.companies_clear_rejection_reasons()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.kbis_verification_status is distinct from old.kbis_verification_status
		and new.kbis_verification_status is distinct from 'rejected' then
		update public.company_review_reasons
		set kbis_rejection_reason = null
		where id = new.id and kbis_rejection_reason is not null;
	end if;

	if new.signature_status is distinct from old.signature_status
		and new.signature_status is distinct from 'rejected' then
		update public.company_review_reasons
		set signature_rejection_reason = null
		where id = new.id and signature_rejection_reason is not null;
	end if;

	if new.stamp_status is distinct from old.stamp_status
		and new.stamp_status is distinct from 'rejected' then
		update public.company_review_reasons
		set stamp_rejection_reason = null
		where id = new.id and stamp_rejection_reason is not null;
	end if;

	return null;
end;
$$;

revoke all on function public.companies_clear_rejection_reasons() from public;

drop trigger if exists companies_clear_rejection_reasons on public.companies;
create trigger companies_clear_rejection_reasons
	after update of kbis_verification_status, signature_status, stamp_status on public.companies
	for each row execute function public.companies_clear_rejection_reasons();
