/**
 * Abonnement Stripe d'une entreprise, lu dans `company_subscriptions` (tenue par
 * le webhook du site, migration 20270208090000) et présenté comme l'ancienne
 * table `subscriptions` attendue par les écrans :
 *   status               "active" (renouvelé à l'échéance) | "canceled" (résilié
 *                        ou résiliation programmée : actif jusqu'à current_period_end)
 *   current_period_end   fin de la période payée (ou date de fin programmée)
 *   interval             "monthly" | "yearly"
 */

const LIVE = ["active", "trialing", "past_due"];

/** Requête PostgREST (getAll) de l'abonnement d'une entreprise. */
export const companySubscriptionQuery = (companyId) => [
	"company_subscriptions",
	"stripe_subscription_id, plan, status, billing_cycle, cancel_at_period_end, cancel_at, current_period_end, updated_at",
	`&company_id=eq.${companyId}`,
	1,
	1,
	"updated_at.desc",
];

export function subscriptionView(row) {
	if (!row) return null;
	const renewing = LIVE.includes(row.status) && !row.cancel_at_period_end;
	return {
		stripe_subscription_id: row.stripe_subscription_id,
		plan: row.plan,
		status: renewing ? "active" : "canceled",
		current_period_end: row.cancel_at ?? row.current_period_end,
		interval: row.billing_cycle ?? null,
	};
}

/** Abonnement encore en cours (renouvelé, ou résilié mais période payée pas terminée). */
export function isSubscriptionActive(view) {
	if (!view) return false;
	if (view.status === "active") return true;
	return Boolean(view.current_period_end) && new Date(view.current_period_end) > new Date();
}
