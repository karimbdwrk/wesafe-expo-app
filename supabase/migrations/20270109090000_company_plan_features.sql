-- =============================================================================
-- Formules entreprises : fonctionnalités appliquées en base
-- =============================================================================
-- Les règles des formules (utils/companyPlan.js, miroir de
-- wesafe-dashboard/src/lib/company-plans.js) n'étaient contrôlées que par
-- l'interface. Cette migration les applique aussi en base :
--
--   • companies.subscription_status : écrit uniquement côté serveur (webhook
--     Stripe du site, service role) ou par un admin WeSafe ; une entreprise qui
--     s'inscrit démarre en « standard » ;
--   • contracts : création réservée aux entreprises Premium ;
--   • profilelist (répertoire « Mes contacts ») : ajout dès Standard+ ;
--   • messages (messagerie entreprise ↔ candidat) : envoi dès Standard+, pour
--     les deux interlocuteurs (la formule est celle de l'entreprise).
--
-- Seules les nouvelles écritures sont bloquées : après un passage à une formule
-- inférieure, rien n'est supprimé (contrats et brouillons existants se
-- modifient et se signent toujours, les contacts restent, retirables).
-- Le serveur (service_role, postgres : réinitialisation de la démo, Edge
-- Functions) et les admins WeSafe ne sont pas concernés
-- (training_is_privileged(), migration 20261209120000).
-- =============================================================================

-- 1. Formule d'une entreprise (SECURITY DEFINER : lisible quelle que soit la RLS)
create or replace function public.company_plan(p_company uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(
		(select subscription_status from public.companies where id = p_company),
		'standard'
	);
$$;

revoke all on function public.company_plan(uuid) from public;
grant execute on function public.company_plan(uuid) to authenticated;

-- 2. La formule ne se modifie pas depuis l'app ou le navigateur --------------
create or replace function public.companies_plan_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.subscription_status := 'standard';
	elsif new.subscription_status is distinct from old.subscription_status then
		raise exception 'Champ réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_guard on public.companies;
create trigger plan_guard before insert or update on public.companies
	for each row execute function public.companies_plan_guard();

-- 3. Contrats : Premium ------------------------------------------------------
create or replace function public.contracts_plan_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if public.company_plan(new.company_id) <> 'premium' then
		raise exception 'Formule insuffisante : la génération de contrats est incluse dans Premium.'
			using errcode = '42501';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_guard on public.contracts;
create trigger plan_guard before insert on public.contracts
	for each row execute function public.contracts_plan_guard();

-- 4. Répertoire : Standard+ et Premium -------------------------------------------
create or replace function public.profilelist_plan_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if public.company_plan(new.company_id) not in ('standard_plus', 'premium') then
		raise exception 'Formule insuffisante : le répertoire des candidats est inclus dès Standard+.'
			using errcode = '42501';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_guard on public.profilelist;
create trigger plan_guard before insert on public.profilelist
	for each row execute function public.profilelist_plan_guard();

-- 5. Messagerie entreprise ↔ candidat : Standard+ et Premium ----------------------
-- La candidature est lue en SECURITY DEFINER : la RLS d'applications ne doit pas
-- fausser le contrôle.
create or replace function public.application_company_plan(p_apply uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select public.company_plan((select company_id from public.applications where id = p_apply));
$$;

revoke all on function public.application_company_plan(uuid) from public;
grant execute on function public.application_company_plan(uuid) to authenticated;

create or replace function public.messages_plan_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if public.application_company_plan(new.apply_id) not in ('standard_plus', 'premium') then
		raise exception 'Formule insuffisante : la messagerie avec les candidats est incluse dès Standard+.'
			using errcode = '42501';
	end if;
	return new;
end;
$$;

drop trigger if exists plan_guard on public.messages;
create trigger plan_guard before insert on public.messages
	for each row execute function public.messages_plan_guard();
