/**
 * Personnalisation des formations côté candidat :
 * - proximité : sessions du département du candidat d'abord, puis de sa région ;
 * - recyclages : cartes / diplômes / certificats du candidat qui expirent
 *   bientôt (ou viennent d'expirer) → catégorie de formation à proposer.
 * Tout est calculé dans l'app : aucun centre ne voit les candidats concernés.
 */
import { createSupabaseClient } from "@/lib/supabase";
import { departements } from "@/constants/departements";
import { CNAPS_CARDS } from "@/constants/cnapscards";
import { DIPLOMAS } from "@/constants/diplomas";
import { CERTIFICATIONS } from "@/constants/certifications";

/** Fenêtre d'alerte avant l'échéance, et après (document déjà expiré). */
const ALERT_BEFORE_DAYS = 90;
const ALERT_AFTER_DAYS = 180;

/** Document du candidat → catégorie de formation (training_categories.code). */
const RENEWALS = {
	user_cnaps_cards: {
		labels: CNAPS_CARDS,
		noun: "carte",
		map: {
			surveillance_humaine: "mac_aps",
			cynophile: "dog_handler",
			videoprotection: "video_protection",
			protection_rapprochee: "close_protection",
			transport_fonds: "cash_transport",
			recherches_privees: "private_investigation",
		},
	},
	user_diplomas: {
		labels: DIPLOMAS,
		noun: "diplôme",
		map: { ssiap_1: "ssiap_1", ssiap_2: "ssiap_2", ssiap_3: "ssiap_3" },
	},
	user_certifications: {
		labels: CERTIFICATIONS,
		noun: "certificat",
		map: { sst: "mac_sst", ho_bo: "electrical_clearance" },
	},
};

/** Code département à partir d'un code postal (Corse et outre-mer compris). */
export const departmentFromPostcode = (postcode) => {
	const pc = String(postcode || "").trim();
	if (!/^\d{5}$/.test(pc)) return null;
	if (pc.startsWith("97") || pc.startsWith("98")) return pc.slice(0, 3);
	if (pc.startsWith("20")) return Number(pc) < 20200 ? "2A" : "2B";
	return pc.slice(0, 2);
};

const regionOfDepartment = (code) =>
	departements.find((d) => d.code === code)?.codeRegion ?? null;

export const departmentName = (code) =>
	departements.find((d) => d.code === code)?.nom ?? null;

/** Département et région du candidat (profil, sinon code postal). */
export const getCandidateArea = (profile) => {
	const department =
		profile?.department_code || departmentFromPostcode(profile?.postcode);
	const region =
		profile?.region_code || (department && regionOfDepartment(department));
	return { department: department || null, region: region || null };
};

/**
 * 0 = dans le département du candidat (ou à distance), 1 = dans sa région,
 * 2 = ailleurs. Sans localisation connue : tout à 2 (ordre d'origine).
 */
export const proximityTier = (training, area) => {
	if (training.location_type === "remote") return 0;
	const dep = departmentFromPostcode(training.postcode);
	if (!dep || !area.department) return 2;
	if (dep === area.department) return 0;
	if (area.region && regionOfDepartment(dep) === area.region) return 1;
	return 2;
};

/**
 * Trie par proximité. Le tri est stable : à proximité égale, l'ordre du
 * catalogue (centres Premium puis prochaine session) est conservé.
 */
export const sortByProximity = (trainings, area) =>
	trainings
		.map((t) => ({ ...t, proximity: proximityTier(t, area) }))
		.sort((a, b) => a.proximity - b.proximity);

/**
 * Recyclages à prévoir : pour chaque type de document, l'échéance la plus
 * lointaine (un renouvellement déjà enregistré efface l'alerte). Renvoie
 * [{ key, categoryCode, label, noun, expiresAt, expired }] par échéance.
 */
export const fetchRenewalAlerts = async (accessToken, userId) => {
	if (!accessToken || !userId) return [];
	const supabase = createSupabaseClient(accessToken);
	const tables = Object.keys(RENEWALS);
	const results = await Promise.all(
		tables.map((table) =>
			supabase
				.from(table)
				.select("type, expires_at, status")
				.eq("user_id", userId)
				.neq("status", "rejected"),
		),
	);

	const now = Date.now();
	const day = 24 * 60 * 60 * 1000;
	const alerts = [];
	results.forEach(({ data, error }, i) => {
		if (error) {
			console.warn(`Recyclages (${tables[i]}) :`, error.message);
			return;
		}
		const conf = RENEWALS[tables[i]];
		// Échéance la plus lointaine par type ; null = sans date d'expiration
		const latest = {};
		for (const doc of data || []) {
			// Documents pro enregistre les types en majuscules (« SST »)
			const type = String(doc.type || "").toLowerCase();
			if (!conf.map[type]) continue;
			const exp = doc.expires_at ? new Date(doc.expires_at).getTime() : null;
			// SST sans date (ancien ajout) : ignoré, il ne doit pas masquer l'échéance d'un SST daté
			if (exp === null && conf.labels[type]?.renewal) continue;
			if (!(type in latest)) latest[type] = exp;
			else if (latest[type] !== null)
				latest[type] = exp === null ? null : Math.max(latest[type], exp);
		}
		for (const [type, exp] of Object.entries(latest)) {
			if (exp === null) continue;
			if (exp > now + ALERT_BEFORE_DAYS * day) continue;
			// Certificat récupérable par un MAC (SST) : proposé sans limite
			const noLimit = !!conf.labels[type]?.renewal;
			if (!noLimit && exp < now - ALERT_AFTER_DAYS * day) continue;
			alerts.push({
				key: `${tables[i]}:${type}`,
				categoryCode: conf.map[type],
				label: conf.labels[type]?.acronym || type,
				noun: conf.noun,
				expiresAt: new Date(exp),
				expired: exp < now,
			});
		}
	});
	return alerts.sort((a, b) => a.expiresAt - b.expiresAt);
};
