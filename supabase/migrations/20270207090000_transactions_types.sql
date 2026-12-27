-- =============================================================================
-- Journal transactions : types écrits par le site
--
-- La contrainte transactions_transaction_type_check ne connaissait que les
-- anciens types de l'app. Le site écrit aussi :
--   subscription  paiements d'abonnement (souscription, renouvellement,
--                 changement d'offre, remboursement) — webhook Stripe
--   gift          gestes commerciaux (/api/admin/gifts)
-- Ces insertions étaient refusées sans bruit (erreur seulement journalisée) :
-- aucun paiement d'abonnement n'apparaissait dans Finance.
-- Idempotente.
-- =============================================================================

begin;

alter table public.transactions drop constraint if exists transactions_transaction_type_check;
alter table public.transactions add constraint transactions_transaction_type_check check (
	transaction_type = any (array[
		-- anciens types (app)
		'subscription_standard_plus_annual',
		'subscription_standard_plus_monthly',
		'subscription_premium_annual',
		'subscription_premium_monthly',
		'sponsorhip_purchase_one_week',
		'sponsorhip_purchase_two_week',
		'sponsorhip_purchase_one_month',
		'job_post_oneshot',
		'credit_purchase',
		'credit_usage',
		'payment',
		-- site
		'subscription',
		'gift'
	])
);

commit;
