/*
 * Ce que permet chaque formule entreprise (companies.subscription_status).
 * Miroir de wesafe-dashboard/src/lib/company-plans.js : garder aligné.
 * Valeurs tirées de la grille (utils/billingPlans.js, copie de
 * wesafe-dashboard/src/lib/billing/plans.ts) ; quotas appliqués en base
 * (plan_limits, trigger job_quota).
 *
 *   Standard   : 3 offres / 30 jours, suivi des candidatures, support par email
 *   Standard+  : 10 offres, annonces prioritaires, messagerie candidats, support prioritaire,
 *                répertoire des candidats scannés
 *   Premium    : offres illimitées, 5 crédits Last Minute par mois, contrats, annonces en tête
 *   Badge « Entreprise vérifiée » : toute entreprise validée, quelle que soit la formule.
 *
 * Sans contrat (Standard et Standard+), une candidature sélectionnée se clôt par
 * « Confirmer la mission » (statut `confirmed`).
 */
import { companyPlanOf, STATIC_GRID } from "@/utils/billingPlans";

const plan = (status) => companyPlanOf(STATIC_GRID, status);

export const PAID_COMPANY_PLANS = STATIC_GRID.companyPlans
	.filter((p) => p.monthlyHT > 0)
	.map((p) => p.key);

/** Offres publiables sur 30 jours glissants (Last Minute comprises). */
export const JOB_LIMITS = Object.fromEntries(
	STATIC_GRID.companyPlans.map((p) => [p.key, p.maxJobs30d ?? Infinity]),
);
export const jobLimit = (status) => plan(status).maxJobs30d ?? Infinity;

export const hasPaidPlan = (status) => plan(status).monthlyHT > 0;
/** Messagerie avec les candidats. */
export const canMessageCandidates = (status) => plan(status).messaging;
/** Répertoire des candidats scannés (« Mes contacts »). */
export const canUseDirectory = (status) => plan(status).directory;
/** Badge « Entreprise vérifiée » : entreprise validée (company_status = active). */
export const hasVerifiedBadge = (company) => company?.company_status === "active";
/** Génération et signature de contrats. */
export const canGenerateContracts = (status) => plan(status).contracts;
/** Crédits Last Minute inclus chaque mois. */
export const monthlyLastMinuteCredits = (status) => plan(status).monthlyLastMinuteCredits;
