/**
 * Offres d'abonnement des centres de formation
 * (training_centers.subscription_status, achat sur le dashboard web).
 * Les limites sont appliquées en base (migration phase 7) : ces valeurs ne
 * servent qu'à l'affichage et doivent rester alignées sur la migration.
 * Les limites portent sur les sessions publiées simultanément et les
 * formateurs rattachés, jamais sur les réservations.
 */

export const CENTER_PLANS = [
	{
		key: "center_standard",
		label: "Standard",
		subtitle: "Pour démarrer sur WeSafe",
		accent: "muted",
		priceMonthly: null,
		priceYearly: null,
		maxSessions: 3,
		maxTrainers: 3,
		canRecruit: false,
		hasStats: false,
		hasMessaging: false,
		features: [
			"3 sessions actives",
			"3 formateurs rattachés",
			"Réservations illimitées",
		],
	},
	{
		key: "center_plus",
		label: "Plus",
		subtitle: "Pour les centres en croissance",
		accent: "info",
		priceMonthly: 39,
		priceYearly: 390,
		maxSessions: 15,
		maxTrainers: 15,
		canRecruit: false,
		hasStats: true,
		hasMessaging: true,
		features: [
			"15 sessions actives",
			"15 formateurs rattachés",
			"Badge « Centre vérifié »",
			"Rappels J-7 et J-1 aux inscrits",
			"Statistiques d'activité",
			"Messagerie avec les inscrits",
			"Support WeSafe par messagerie",
		],
	},
	{
		key: "center_premium",
		label: "Premium",
		subtitle: "Pour les centres qui veulent tout",
		accent: "tint",
		priceMonthly: 79,
		priceYearly: 790,
		maxSessions: null,
		maxTrainers: null,
		canRecruit: true,
		hasStats: true,
		hasMessaging: true,
		features: [
			"Sessions et formateurs illimités",
			"Recrutement de formateurs",
			"Mise en avant dans le catalogue",
			"Tous les avantages Plus",
		],
	},
];

export const CENTER_PLAN_RANK = {
	center_standard: 0,
	center_plus: 1,
	center_premium: 2,
};

/** Offre d'un centre (Standard par défaut). */
export const getCenterPlan = (key) =>
	CENTER_PLANS.find((p) => p.key === key) || CENTER_PLANS[0];

/** Le centre peut-il publier des offres de formateur ? */
export const centerCanRecruit = (key) => getCenterPlan(key).canRecruit;

/** Le centre voit-il les statistiques d'activité (Plus et Premium) ? */
export const centerHasStats = (key) => getCenterPlan(key).hasStats;
/** Messagerie avec les inscrits et support par messagerie (Plus, Premium). */
export const centerHasMessaging = (key) => getCenterPlan(key).hasMessaging;

/** Le centre est-il mis en avant dans le catalogue ? */
export const isHighlightedCenter = (key) => key === "center_premium";

/** Remise de l'abonnement annuel par rapport à 12 mensualités. */
export const yearlyDiscount = (plan) =>
	plan.priceMonthly
		? Math.round((1 - plan.priceYearly / (plan.priceMonthly * 12)) * 100)
		: 0;

/**
 * Erreur levée par un trigger de limite (message « Limite de votre
 * abonnement : … »). Renvoie le message à afficher, ou null.
 */
export const planLimitMessage = (error) => {
	const message = error?.message || "";
	return message.startsWith("Limite de votre abonnement") ? message : null;
};

/** Chemin du dashboard web pour choisir une offre centre. */
export const CENTER_PLANS_WEB_PATH = "/abonnements?account=center";
export const BILLING_WEB_PATH = "/dashboard/abonnement-centre";
