/**
 * Habilitation électrique H0B0 : le candidat justifie d'une FORMATION ; le
 * titre d'habilitation est délivré par l'employeur. Recyclage conseillé tous
 * les 3 ans (recommandation, jamais une date de fin). Ne jamais écrire
 * « Agent habilité ».
 * Miroir de wesafe-dashboard/src/lib/candidate/hobo.js (garder identiques). Règles en base :
 * migration 20270129090000_hobo_training de l'app (recyclage recalculé).
 */

export const HOBO_RECYCLE_YEARS = 3;
export const HOBO_TITLE = "Formation H0B0";
export const HOBO_EMPLOYER_NOTE = "Titre d'habilitation à délivrer par l'employeur";

export const isHoboCertification = (type) => /^ho_bo$/i.test(String(type ?? ""));

const startOfDay = (d) => {
	const x = new Date(d);
	x.setHours(0, 0, 0, 0);
	return x;
};

/** Date au format JJ/MM/AAAA (sans Intl : même rendu dans l'app, sous Hermes). */
export const dmy = (d) => {
	if (!d) return null;
	const x = startOfDay(d);
	return `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}/${x.getFullYear()}`;
};

/** Recyclage conseillé = date de la dernière formation + 3 ans. */
export function hoboRecycleDate(trainingDate) {
	if (!trainingDate) return null;
	const d = startOfDay(trainingDate);
	d.setFullYear(d.getFullYear() + HOBO_RECYCLE_YEARS);
	return d;
}

/**
 * Lignes affichées pour un H0B0 (profil, liste, fiche) : date de formation et
 * recyclage conseillé. Ancien envoi sans date de formation : la date saisie
 * à l'époque sert de recyclage conseillé.
 * @returns {{ title, training: string | null, recycle: string | null, recycleDue: boolean }}
 */
export function hoboInfo(doc) {
	const recycleDate = doc?.issued_at
		? hoboRecycleDate(doc.issued_at)
		: doc?.expires_at
			? startOfDay(doc.expires_at)
			: null;
	return {
		title: HOBO_TITLE,
		training: doc?.issued_at ? `Formation le ${dmy(doc.issued_at)}` : null,
		recycle: recycleDate ? `Recyclage conseillé le ${dmy(recycleDate)}` : null,
		recycleDue: !!recycleDate && recycleDate <= startOfDay(new Date()),
	};
}
