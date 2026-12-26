/**
 * Grille tarifaire WeSafe dans l'app : lue sur le site (GET /api/billing/plans,
 * source unique wesafe-dashboard/src/lib/billing/plans.ts), avec la copie de
 * secours constants/billingPlans.json (régénérée par `npm run sync:plans` côté
 * site) tant que le site n'a pas répondu ou s'il est injoignable.
 *
 * Prix HORS TAXES ; le TTC se calcule (TVA de la grille). Aucun prix écrit à la
 * main ailleurs dans l'app.
 */
import { useEffect, useState } from "react";
import Constants from "expo-constants";

import FALLBACK from "@/constants/billingPlans.json";

const { WEBSITE_URL = "https://wesafeapp.fr" } = Constants.expoConfig?.extra ?? {};

let cached = null;
let pending = null;

const isGrid = (g) =>
	!!g &&
	Array.isArray(g.companyPlans) &&
	Array.isArray(g.centerPlans) &&
	typeof g.vatRate === "number" &&
	!!g.lastMinute;

/** Grille à jour (une seule lecture réseau par lancement de l'app ; copie de secours en cas d'échec). */
export function loadBillingGrid() {
	if (cached) return Promise.resolve(cached);
	if (!pending) {
		pending = fetch(`${WEBSITE_URL}/api/billing/plans`)
			.then((res) => (res.ok ? res.json() : null))
			.then((grid) => {
				if (isGrid(grid)) cached = grid;
				return cached ?? FALLBACK;
			})
			.catch(() => FALLBACK)
			.finally(() => {
				pending = null;
			});
	}
	return pending;
}

/** Grille pour un écran : copie de secours tout de suite, puis celle du site. */
export function useBillingGrid() {
	const [grid, setGrid] = useState(cached ?? FALLBACK);
	useEffect(() => {
		let alive = true;
		loadBillingGrid().then((g) => alive && setGrid(g));
		return () => {
			alive = false;
		};
	}, []);
	return grid;
}

/** Grille embarquée (règles synchrones : quotas, droits). */
export const STATIC_GRID = FALLBACK;

/** 39 → « 39 € », 11.99 → « 11,99 € ». */
export const euros = (n) => {
	const v = Number(n) || 0;
	const s = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(".", ",");
	return `${s.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f")}\u00a0€`;
};

/** Montant TTC d'un prix HT. */
export const ttc = (ht, grid = STATIC_GRID) =>
	Math.round(ht * (1 + (grid?.vatRate ?? 0.2)) * 100) / 100;

/** « 39 € HT » */
export const htLabel = (n) => `${euros(n)} HT`;

/** « 46,80 € TTC » depuis un prix HT */
export const ttcLabel = (n, grid) => `${euros(ttc(n, grid))} TTC`;

/** Mois offerts par l'annuel (12 − annuel / mensuel). */
export const yearlyFreeMonths = (plan) =>
	plan?.monthlyHT ? Math.round(12 - plan.yearlyHT / plan.monthlyHT) : 0;

export const companyPlanOf = (grid, key) =>
	grid.companyPlans.find((p) => p.key === (key ?? "standard")) ??
	grid.companyPlans[0];

export const centerPlanOf = (grid, key) =>
	grid.centerPlans.find((p) => p.key === (key ?? "center_standard")) ??
	grid.centerPlans[0];
