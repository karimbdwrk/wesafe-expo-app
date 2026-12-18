/*
 * Ce que permet chaque formule entreprise (companies.subscription_status).
 * Miroir de wesafe-dashboard/src/lib/company-plans.js : garder aligné.
 * Les textes des offres (subscription.jsx, faqpro.jsx, site : tarifs, CGV, CGU)
 * décrivent exactement ces règles.
 *
 *   Standard   : 3 offres / 30 jours, suivi des candidatures, support par email
 *   Standard+  : 10 offres, annonces prioritaires, messagerie candidats, support prioritaire,
 *                badge entreprise vérifiée, répertoire des candidats scannés
 *   Premium    : offres illimitées, génération de contrats, annonces en tête
 *
 * Sans contrat (Standard et Standard+), une candidature sélectionnée se clôt par
 * « Confirmer la mission » (statut `confirmed`).
 */

export const PAID_COMPANY_PLANS = ["standard_plus", "premium"];

const planOf = (status) => status ?? "standard";

/** Offres publiables sur 30 jours glissants (Last Minute comprises). */
export const JOB_LIMITS = { standard: 3, standard_plus: 10, premium: Infinity };
export const jobLimit = (status) => JOB_LIMITS[planOf(status)] ?? 3;

export const hasPaidPlan = (status) =>
	PAID_COMPANY_PLANS.includes(planOf(status));
/** Messagerie avec les candidats. */
export const canMessageCandidates = hasPaidPlan;
/** Répertoire des candidats scannés (« Mes contacts »). */
export const canUseDirectory = hasPaidPlan;
/** Badge « Entreprise vérifiée ». */
export const hasVerifiedBadge = hasPaidPlan;
/** Génération et signature de contrats. */
export const canGenerateContracts = (status) => planOf(status) === "premium";
