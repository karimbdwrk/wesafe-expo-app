/**
 * Diplômes SSIAP 1, 2 et 3 : recyclage tous les 3 ans (arrêté du 2 mai 2005).
 * Recyclage si au moins 1 607 h en poste SSIAP sur les 36 derniers mois,
 * sinon remise à niveau ; échéance dépassée → remise à niveau obligatoire.
 * Miroir de wesafe-dashboard/src/lib/candidate/ssiap.js ; règles et échéance appliquées en base
 * (migration 20270126090000_ssiap_renewal de l'app).
 */

export const SSIAP_VALIDITY_YEARS = 3;
/** Délai avant l'échéance à partir duquel on demande les heures en poste. */
export const SSIAP_HOURS_WINDOW_MONTHS = 6;
export const SSIAP_HOURS_QUESTION = "Avez-vous travaillé au moins 1 607 h en poste SSIAP sur les 36 derniers mois ?";

export const SSIAP_RENEWAL_TYPES = [
	{ key: "recyclage", label: "Recyclage" },
	{ key: "remise_a_niveau", label: "Remise à niveau" },
];

export const SSIAP_HOURS_OPTIONS = [
	{ key: "yes", label: "Oui" },
	{ key: "no", label: "Non" },
	{ key: "unknown", label: "Je ne sais pas" },
];

export const isSsiapDiploma = (type) => /^ssiap_[123]$/i.test(String(type ?? ""));

export const renewalTypeLabel = (key) => SSIAP_RENEWAL_TYPES.find((t) => t.key === key)?.label ?? null;

const startOfDay = (d) => {
	const x = new Date(d);
	x.setHours(0, 0, 0, 0);
	return x;
};

const addYears = (date, years) => {
	const d = startOfDay(date);
	d.setFullYear(d.getFullYear() + years);
	return d;
};

const addMonths = (date, months) => {
	const d = startOfDay(date);
	d.setMonth(d.getMonth() + months);
	return d;
};

/** Diplôme de plus de 3 ans : on demande la dernière attestation. */
export function needsRenewalProof(obtainedAt, now = new Date()) {
	if (!obtainedAt) return false;
	return addYears(obtainedAt, SSIAP_VALIDITY_YEARS) <= startOfDay(now);
}

/** Échéance = document le plus récent (diplôme ou attestation) + 3 ans. */
export function ssiapExpiry(obtainedAt, renewalDate) {
	if (!obtainedAt) return null;
	const latest = renewalDate && new Date(renewalDate) > new Date(obtainedAt) ? renewalDate : obtainedAt;
	return addYears(latest, SSIAP_VALIDITY_YEARS);
}

/** "expired" (échéance dépassée), "soon" (6 mois ou moins), "ok", ou null sans échéance. */
export function ssiapPhase(expiresAt, now = new Date()) {
	if (!expiresAt) return null;
	const expiry = startOfDay(expiresAt);
	const today = startOfDay(now);
	if (expiry < today) return "expired";
	if (expiry <= addMonths(today, SSIAP_HOURS_WINDOW_MONTHS)) return "soon";
	return "ok";
}

/**
 * Conseil affiché pour un SSIAP selon l'échéance et la réponse sur les heures.
 * @returns {{ tone: "danger" | "warning" | "info", label: string, detail: string } | null}
 */
export function ssiapAdvice(expiresAt, hours, now = new Date()) {
	const phase = ssiapPhase(expiresAt, now);
	if (phase === "expired") {
		return {
			tone: "danger",
			label: "Remise à niveau obligatoire",
			detail: "L'échéance est dépassée : seule une remise à niveau permet de retrouver le SSIAP.",
		};
	}
	if (phase !== "soon") return null;
	if (hours === "yes") {
		return {
			tone: "warning",
			label: "Recyclage à prévoir",
			detail: "Au moins 1 607 h en poste sur 36 mois : un recyclage suffit avant l'échéance.",
		};
	}
	if (hours === "no") {
		return {
			tone: "warning",
			label: "Remise à niveau à prévoir",
			detail: "Moins de 1 607 h en poste sur 36 mois : une remise à niveau est nécessaire avant l'échéance.",
		};
	}
	return {
		tone: "info",
		label: "Vérifiez vos heures avec votre employeur",
		detail: "Au moins 1 607 h en poste sur 36 mois : recyclage ; sinon remise à niveau.",
	};
}
