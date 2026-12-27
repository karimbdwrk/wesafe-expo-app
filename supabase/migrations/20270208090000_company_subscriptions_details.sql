-- =============================================================================
-- company_subscriptions : périodicité et résiliation programmée
--
-- Table tenue par le webhook Stripe du site (syncCompanySubscription). Elle
-- remplace pour l'app l'ancienne table `subscriptions`, remplie par l'ancienne
-- Edge Function stripe-webhook (vouée à disparaître) : écran Abonnement
-- (renouvellement / fin, résiliation), checkSubscription, cancel-subscription
-- et e-mail de confirmation.
--   billing_cycle         monthly | yearly (d'après le prix Stripe)
--   cancel_at_period_end  résiliation programmée (accès payé jusqu'à cancel_at
--                         ou current_period_end)
--   cancel_at             date de fin programmée, si Stripe en donne une
-- À appliquer AVANT de déployer le site qui écrit ces colonnes.
-- Idempotente.
-- =============================================================================

begin;

alter table public.company_subscriptions
	add column if not exists billing_cycle text,
	add column if not exists cancel_at_period_end boolean not null default false,
	add column if not exists cancel_at timestamptz;

alter table public.company_subscriptions drop constraint if exists company_subscriptions_billing_cycle_check;
alter table public.company_subscriptions add constraint company_subscriptions_billing_cycle_check
	check (billing_cycle is null or billing_cycle in ('monthly', 'yearly'));

commit;
