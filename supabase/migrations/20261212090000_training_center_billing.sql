-- =============================================================================
-- WeSafe — Facturation Stripe des centres de formation (dashboard web, W2)
-- =============================================================================
-- Les centres achètent leur abonnement (center_plus / center_premium) sur le
-- dashboard web (wesafe-dashboard, routes /api/stripe/center-*). Le webhook
-- Stripe met à jour training_centers.subscription_status (service role : le
-- trigger training_centers_guard le laisse passer).
--
-- Le lien centre ↔ client Stripe vit dans une table à part, et non dans
-- training_centers : un centre peut modifier sa propre ligne training_centers,
-- il pourrait donc y écrire le stripe_customer_id d'un autre client et ouvrir
-- son portail de facturation. Ici, seul le service role écrit.
--
-- public.transactions n'est pas réutilisée : company_id y est obligatoire et
-- référence companies (pages finance de l'admin).
--
-- Idempotent : peut être réexécuté sans effet de bord.
-- =============================================================================

-- 1. Client et abonnement Stripe de chaque centre
create table if not exists public.training_center_billing (
	center_id uuid primary key references public.training_centers (id) on delete cascade,
	stripe_customer_id text unique,
	-- Abonnement en cours (null si aucun) : un événement d'un ancien abonnement
	-- ne doit pas écraser l'offre courante.
	stripe_subscription_id text unique,
	stripe_price_id text,
	billing_cycle text check (billing_cycle in ('monthly', 'yearly')),
	subscription_state text,
	current_period_end timestamptz,
	cancel_at_period_end boolean not null default false,
	updated_at timestamptz not null default now()
);

alter table public.training_center_billing enable row level security;

drop policy if exists "Centre : lecture de sa facturation" on public.training_center_billing;
create policy "Centre : lecture de sa facturation" on public.training_center_billing
	for select to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin());

-- Aucune policy d'écriture : seul le service role (webhook, routes API) écrit.
revoke insert, update, delete on public.training_center_billing from anon, authenticated;

-- 2. Paiements d'abonnement des centres
create table if not exists public.training_center_transactions (
	id uuid primary key default gen_random_uuid(),
	center_id uuid references public.training_centers (id) on delete set null,
	amount numeric(10, 2) not null,
	currency text not null default 'EUR',
	plan text check (plan in ('center_plus', 'center_premium')),
	billing_cycle text check (billing_cycle in ('monthly', 'yearly')),
	description text,
	stripe_customer_id text,
	-- Identifiant de l'objet Stripe à l'origine du paiement (session Checkout) :
	-- un webhook rejoué ne crée pas de doublon.
	stripe_object_id text unique,
	created_at timestamptz not null default now()
);

create index if not exists training_center_transactions_center_idx
	on public.training_center_transactions (center_id, created_at desc);

alter table public.training_center_transactions enable row level security;

drop policy if exists "Centre : lecture de ses paiements" on public.training_center_transactions;
create policy "Centre : lecture de ses paiements" on public.training_center_transactions
	for select to authenticated
	using (center_id = auth.uid() or public.is_wesafe_admin());

revoke insert, update, delete on public.training_center_transactions from anon, authenticated;
