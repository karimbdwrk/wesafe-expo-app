/**
 * Offres d'abonnement des centres de formation
 * (training_centers.subscription_status, achat sur le dashboard web).
 * Les limites sont appliquées en base (migration phase 7) : ces valeurs ne
 * servent qu'à l'affichage et doivent rester alignées sur la migration.
 * Les limites portent sur les sessions publiées simultanément, les
 * formateurs rattachés et les offres de formateur publiées sur 30 jours
 * glissants, jamais sur les réservations.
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
		maxTrainerOffers: 3,
		hasStats: false,
		hasMessaging: false,
		hasAttendanceSheet: false,
		features: [
			"3 sessions actives",
			"3 formateurs rattachés",
			"3 offres de formateur sur 30 jours",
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
		maxTrainerOffers: 10,
		hasStats: true,
		hasMessaging: true,
		hasAttendanceSheet: true,
		features: [
			"15 sessions actives",
			"15 formateurs rattachés",
			"10 offres de formateur sur 30 jours",
			"Badge « Centre vérifié »",
			"Rappels J-7 et J-1 aux inscrits",
			"Statistiques d'activité",
			"Messagerie avec les inscrits",
			"Liste d'émargement PDF",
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
		maxTrainerOffers: null,
		hasStats: true,
		hasMessaging: true,
		hasAttendanceSheet: true,
		features: [
			"Sessions et formateurs illimités",
			"Offres de formateur illimitées",
			"Mise en avant dans le catalogue",
			"Recyclages ciblés : vos sessions signalées aux candidats proches",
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

/** Durée de la fenêtre glissante du quota d'offres de formateur (jours). */
export const TRAINER_OFFERS_WINDOW_DAYS = 30;

/** Offres de formateur publiables sur 30 jours glissants (null = illimité). */
export const centerMaxTrainerOffers = (key) =>
	getCenterPlan(key).maxTrainerOffers;

/** Le centre voit-il les statistiques d'activité (Plus et Premium) ? */
export const centerHasStats = (key) => getCenterPlan(key).hasStats;
/** Messagerie avec les inscrits et support par messagerie (Plus, Premium). */
export const centerHasMessaging = (key) => getCenterPlan(key).hasMessaging;

/** Liste d'émargement PDF d'une session (Plus, Premium). */
export const centerHasAttendanceSheet = (key) =>
	getCenterPlan(key).hasAttendanceSheet;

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
