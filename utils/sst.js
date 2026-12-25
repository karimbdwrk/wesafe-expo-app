/**
 * SST : certificat et dernier MAC SST envoyés ensemble.
 * Miroir de wesafe-dashboard/src/lib/candidate/sst.js (garder identiques). Règles en base :
 * migration 20270127090000_sst_mac_renewal de l'app (échéance recalculée).
 *
 * Règle (INRS) : certificat valable 2 ans, prolongé de 2 ans par chaque
 * MAC SST ; un SST expiré se récupère en suivant un MAC SST.
 */

export const SST_VALIDITY_YEARS = 2;
/** MAC à prévoir quand l'échéance est à 90 jours ou moins (comme les alertes de l'app). */
export const SST_SOON_DAYS = 90;

export const isSstCertification = (type) => /^sst$/i.test(String(type ?? ""));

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

/** Certificat de plus de 2 ans : on demande le dernier MAC SST. */
export function sstNeedsMac(obtainedAt, now = new Date()) {
	if (!obtainedAt) return false;
	return addYears(obtainedAt, SST_VALIDITY_YEARS) <= startOfDay(now);
}

/** Échéance = document le plus récent (certificat ou MAC) + 2 ans. */
export function sstExpiry(obtainedAt, macDate) {
	if (!obtainedAt) return null;
	const latest = macDate && new Date(macDate) > new Date(obtainedAt) ? macDate : obtainedAt;
	return addYears(latest, SST_VALIDITY_YEARS);
}

/**
 * Conseil affiché pour un SST selon son échéance.
 * @returns {{ tone: "danger" | "warning", label: string, detail: string } | null}
 */
export function sstAdvice(expiresAt, now = new Date()) {
	if (!expiresAt) return null;
	const expiry = startOfDay(expiresAt);
	const today = startOfDay(now);
	if (expiry < today) {
		return {
			tone: "danger",
			label: "MAC SST à suivre",
			detail: "Votre SST a expiré : un MAC SST permet de le retrouver.",
		};
	}
	const soon = new Date(today);
	soon.setDate(soon.getDate() + SST_SOON_DAYS);
	if (expiry <= soon) {
		return {
			tone: "warning",
			label: "MAC SST à prévoir",
			detail: "À faire avant l'échéance pour garder votre SST valide.",
		};
	}
	return null;
}
