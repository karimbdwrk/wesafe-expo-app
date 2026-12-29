/**
 * Offres d'abonnement des centres de formation
 * (training_centers.subscription_status, achat sur le dashboard web).
 * Prix (HT) et limites tirés de la grille (utils/billingPlans.js, copie de
 * wesafe-dashboard/src/lib/billing/plans.ts) ; limites appliquées en base
 * (plan_limits). Ce fichier ne garde que les textes d'affichage.
 * Les limites portent sur les sessions publiées simultanément, les
 * formateurs rattachés et les offres de formateur publiées sur 30 jours
 * glissants, jamais sur les réservations.
 */

import { centerPlanOf, STATIC_GRID } from "@/utils/billingPlans";

const grid = (key) => centerPlanOf(STATIC_GRID, key);
const fromGrid = (key) => ({
	priceMonthly: grid(key).monthlyHT || null,
	priceYearly: grid(key).yearlyHT || null,
	maxSessions: grid(key).maxActiveSessions,
	maxTrainers: grid(key).maxTrainers,
	maxTrainerOffers: grid(key).maxTrainerOffers30d,
	hasStats: grid(key).stats,
	hasMessaging: grid(key).messaging,
	hasAttendanceSheet: grid(key).attendanceSheet,
	popular: grid(key).popular,
});
const n = (v, label) => `${v} ${label}`;

export const CENTER_PLANS = [
	{
		key: "center_standard",
		label: "Standard",
		subtitle: "Pour démarrer sur WeSafe",
		accent: "muted",
		...fromGrid("center_standard"),
		features: [
			n(grid("center_standard").maxActiveSessions, "sessions actives"),
			n(grid("center_standard").maxTrainers, "formateurs rattachés"),
			n(grid("center_standard").maxTrainerOffers30d, "offres de formateur sur 30 jours"),
			"Réservations illimitées",
			"Badge « Centre vérifié » une fois validé",
		],
	},
	{
		key: "center_plus",
		label: "Plus",
		subtitle: "Pour les centres en croissance",
		accent: "info",
		...fromGrid("center_plus"),
		features: [
			n(grid("center_plus").maxActiveSessions, "sessions actives"),
			n(grid("center_plus").maxTrainers, "formateurs rattachés"),
			n(grid("center_plus").maxTrainerOffers30d, "offres de formateur sur 30 jours"),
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
		...fromGrid("center_premium"),
		features: [
			"Sessions et formateurs illimités",
			"Offres de formateur illimitées",
			"Mise en avant dans le catalogue",
			"Recyclages ciblés : vos sessions signalées aux candidats de votre région dont la carte expire",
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
