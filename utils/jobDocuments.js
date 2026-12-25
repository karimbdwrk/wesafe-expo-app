/**
 * Documents obligatoires manquants pour les métiers choisis par le candidat
 * (écran Documents pro). Référentiel : constants/jobrequirements.js.
 *   • carte CNAPS, certification, permis : chacun est requis ;
 *   • diplôme : un seul de la liste suffit.
 * Un document envoyé (en vérification) n'est plus « manquant » mais
 * « en vérification » ; un document refusé ou expiré reste manquant.
 * Certificat expiré qui se récupère par un MAC (SST) : « MAC SST à faire ».
 * SST enregistré sans date (avant que la date soit obligatoire) : compté
 * comme manquant, « date d'obtention manquante ».
 */
import { CATEGORY } from "@/constants/categories";
import { CNAPS_CARDS } from "@/constants/cnapscards";
import { DIPLOMAS } from "@/constants/diplomas";
import { CERTIFICATIONS } from "@/constants/certifications";
import { DRIVING_LICENSES } from "@/constants/drivinglicences";
import { JOB_REQUIREMENTS } from "@/constants/jobrequirements";

/** Clé de carte CNAPS (en majuscules, comme user_cnaps_cards.type) depuis son acronyme. */
const cnapsKeyFromAcronym = (acronym) => {
	const entry = Object.entries(CNAPS_CARDS).find(
		([, v]) => v.acronym === acronym,
	);
	return entry ? entry[0].toUpperCase() : acronym;
};

const docLabel = (ref, code) => {
	const item = ref[code.toLowerCase()];
	return item ? item.acronym || item.name : code;
};

/** Permis du profil (« B, C » ou tableau) en acronymes. */
const parseLicenses = (raw) =>
	(Array.isArray(raw) ? raw : String(raw || "").split(/[,;]\s*/))
		.map((l) => String(l).trim().toUpperCase())
		.filter(Boolean);

const isExpired = (d) =>
	!!d.expires_at && new Date(d.expires_at).getTime() <= Date.now();

/** Certificat renouvelé par un MAC (SST) enregistré sans date. */
const isUndatedRenewal = (d) =>
	d._category === "certification" &&
	!d.expires_at &&
	!!CERTIFICATIONS[String(d.type).toLowerCase()]?.renewal;

/** État d'un type de document parmi les documents du candidat. */
const docState = (docs, category, code) => {
	const matching = docs.filter(
		(d) =>
			d._category === category &&
			String(d.type).toUpperCase() === code &&
			(d.status === "verified" || d.status === "pending") &&
			!isExpired(d) &&
			!isUndatedRenewal(d),
	);
	if (matching.some((d) => d.status === "verified")) return "ok";
	if (matching.length) return "pending";
	return "missing";
};

/**
 * État affiché dans la fiche candidat (profil) : comme docState, mais un
 * document envoyé et périmé est « expired » et un SST sans date « undated »
 * au lieu de « missing ». Miroir de getJobDocumentChecklist du site
 * (wesafe-dashboard/src/lib/candidate/job-documents.js).
 */
const checklistState = (docs, category, code) => {
	const state = docState(docs, category, code);
	if (state !== "missing") return state;
	const sent = docs.filter(
		(d) =>
			d._category === category &&
			String(d.type).toUpperCase() === code &&
			(d.status === "verified" || d.status === "pending"),
	);
	if (sent.some(isExpired)) return "expired";
	if (sent.some(isUndatedRenewal)) return "undated";
	return "missing";
};

/** Renouvellement attendu d'un document expiré. */
const renewalNote = (category, code) => {
	if (category === "certification" && code === "SST")
		return "Expiré · MAC SST à suivre";
	if (category === "diploma" && /^SSIAP_[123]$/.test(code))
		return "Expiré · remise à niveau obligatoire";
	if (category === "cnaps") return "Expirée · carte à renouveler";
	return "Expiré · à renouveler";
};

/** Précision affichée sous un document exigé selon son état. */
const stateNote = (state, category, code) =>
	state === "expired"
		? renewalNote(category, code)
		: state === "undated"
			? "Date d'obtention manquante"
			: null;

/**
 * @param {string[]} jobIds  profiles.job_categories
 * @param {object[]} docs    documents chargés par prodocs (_category, type, status)
 * @param {string|string[]} drivingLicenses  profiles.driving_licenses
 * @returns {{ key, kind, category, code, label, detail, jobs, state }[]}
 *   uniquement les documents manquants ou en vérification
 */
export const getJobDocumentGaps = (jobIds, docs, drivingLicenses) => {
	const items = new Map();
	const licenses = parseLicenses(drivingLicenses);

	const add = (key, base, job) => {
		const existing = items.get(key);
		if (existing) {
			if (!existing.jobs.includes(job)) existing.jobs.push(job);
			return;
		}
		items.set(key, { key, ...base, jobs: [job] });
	};

	for (const jobId of jobIds || []) {
		const req = JOB_REQUIREMENTS[jobId];
		if (!req) continue;
		const job = CATEGORY.find((c) => c.id === jobId)?.acronym || jobId;

		for (const acronym of req.cnaps) {
			const code = cnapsKeyFromAcronym(acronym);
			const state = docState(docs, "cnaps", code);
			if (state === "ok") continue;
			add(
				`cnaps:${code}`,
				{
					kind: "cnaps",
					category: "cnaps",
					code,
					label: `Carte CNAPS ${acronym}`,
					detail: CNAPS_CARDS[code.toLowerCase()]?.name || null,
					state,
				},
				job,
			);
		}

		if (req.diplomas.length) {
			const states = req.diplomas.map((c) => docState(docs, "diploma", c));
			if (!states.includes("ok")) {
				const names = req.diplomas.map((c) => docLabel(DIPLOMAS, c));
				const single = req.diplomas.length === 1;
				add(
					`diploma:${[...req.diplomas].sort().join("|")}`,
					{
						kind: "diploma",
						category: "diploma",
						code: single ? req.diplomas[0] : null,
						label: single ? `Diplôme ${names[0]}` : "Un diplôme",
						detail: single
							? DIPLOMAS[req.diplomas[0].toLowerCase()]?.name || null
							: `${names.slice(0, -1).join(", ")} ou ${names[names.length - 1]}`,
						state: states.includes("pending") ? "pending" : "missing",
					},
					job,
				);
			}
		}

		for (const code of req.certifications) {
			const state = docState(docs, "certification", code);
			if (state === "ok") continue;
			// Certificat expiré récupérable par un MAC : on propose le MAC
			const renewal = CERTIFICATIONS[code.toLowerCase()]?.renewal;
			const expired =
				renewal && state === "missing"
					? docs
							.filter(
								(d) =>
									d._category === "certification" &&
									String(d.type).toUpperCase() === code &&
									d.status !== "rejected" &&
									isExpired(d),
							)
							.sort((a, b) => new Date(b.expires_at) - new Date(a.expires_at))[0]
					: null;
			// SST enregistré sans date : à renvoyer avec sa date d'obtention
			const undated =
				renewal && state === "missing"
					? docs.find(
							(d) =>
								d._category === "certification" &&
								String(d.type).toUpperCase() === code &&
								d.status !== "rejected" &&
								isUndatedRenewal(d),
						)
					: null;
			if (undated && !expired) {
				add(
					`undated:${code}`,
					{
						kind: "undated",
						category: "certification",
						code,
						label: `${docLabel(CERTIFICATIONS, code)} : date d'obtention manquante`,
						detail: "Renvoyez votre certificat avec sa date",
						state: "missing",
					},
					job,
				);
				continue;
			}
			if (expired) {
				add(
					`renewal:${code}`,
					{
						kind: "renewal",
						category: "certification",
						code,
						label: `${renewal.label} à faire`,
						detail: `${docLabel(CERTIFICATIONS, code)} expiré le ${new Date(
							expired.expires_at,
						).toLocaleDateString("fr-FR")}`,
						trainingCategory: renewal.training_category,
						state: "missing",
					},
					job,
				);
				continue;
			}
			add(
				`certification:${code}`,
				{
					kind: "certification",
					category: "certification",
					code,
					label: docLabel(CERTIFICATIONS, code),
					detail: CERTIFICATIONS[code.toLowerCase()]?.name || null,
					state,
				},
				job,
			);
		}

		for (const code of req.driving_licenses) {
			if (licenses.includes(code.toUpperCase())) continue;
			add(
				`license:${code}`,
				{
					kind: "license",
					category: null,
					code,
					label: `Permis ${code}`,
					detail: DRIVING_LICENSES[code.toLowerCase()]?.name || null,
					state: "missing",
				},
				job,
			);
		}
	}

	// Manquants d'abord, puis en vérification
	return [...items.values()].sort(
		(a, b) => (a.state === "missing" ? 0 : 1) - (b.state === "missing" ? 0 : 1),
	);
};

/** Certifications génériques, demandées par plusieurs métiers : elles ne
 *  suffisent pas à identifier un métier. */
const GENERIC_CERTIFICATIONS = new Set(["SST"]);

/**
 * Métiers non sélectionnés auxquels correspondent les documents du candidat
 * (envoyés ou vérifiés) :
 *   • métier avec carte CNAPS : toutes ses cartes (ex. APS + CYN pour le
 *     cynophile) ;
 *   • métier sans carte CNAPS (SSIAP…) : un de ses diplômes ;
 *   • et ses certifications spécifiques (ex. formation aéroportuaire).
 * @returns {object[]} entrées de CATEGORY
 */
export const getSuggestedJobs = (jobIds, docs) => {
	const selected = new Set(jobIds || []);
	const has = (category, code) => docState(docs, category, code) !== "missing";
	return Object.entries(JOB_REQUIREMENTS)
		.filter(([jobId, req]) => {
			if (selected.has(jobId)) return false;
			const certsOk = req.certifications
				.filter((c) => !GENERIC_CERTIFICATIONS.has(c))
				.every((c) => has("certification", c));
			if (!certsOk) return false;
			if (req.cnaps.length)
				return req.cnaps.every((a) => has("cnaps", cnapsKeyFromAcronym(a)));
			return req.diplomas.some((d) => has("diploma", d));
		})
		.map(([jobId]) => CATEGORY.find((c) => c.id === jobId))
		.filter(Boolean);
};

/**
 * Fiche candidat vue par une entreprise ou un centre : pour chaque métier du
 * candidat, les documents attendus avec leur état (« ok » vérifié, « declared » permis déclaré,
 * « pending » en vérification, « expired » envoyé mais périmé, « undated » SST
 * sans date, « missing » manquant ou refusé) et une précision (note).
 * Diplômes : une seule ligne, validée par n'importe lequel de la liste.
 * @returns {{ id, label, name, items: { key, label, state, note }[] }[]}
 */
export const getJobDocumentChecklist = (jobIds, docs, drivingLicenses) => {
	const licenses = parseLicenses(drivingLicenses);
	return (jobIds || []).map((jobId) => {
		const cat = CATEGORY.find((c) => c.id === jobId);
		const req = JOB_REQUIREMENTS[jobId];
		const items = [];
		if (req) {
			for (const acronym of req.cnaps) {
				const code = cnapsKeyFromAcronym(acronym);
				const state = checklistState(docs, "cnaps", code);
				items.push({
					key: `cnaps:${code}`,
					label: `Carte CNAPS ${acronym}`,
					state,
					note: stateNote(state, "cnaps", code),
				});
			}
			if (req.diplomas.length) {
				const states = req.diplomas.map((c) =>
					checklistState(docs, "diploma", c),
				);
				const names = req.diplomas.map((c) => docLabel(DIPLOMAS, c));
				// Diplôme validé ou en vérification : on affiche celui du candidat ;
				// sinon un diplôme expiré
				const heldIndex =
					["ok", "pending", "expired"]
						.map((st) => states.indexOf(st))
						.find((i) => i >= 0) ?? -1;
				items.push({
					key: "diploma",
					label:
						heldIndex >= 0
							? `Diplôme ${names[heldIndex]}`
							: names.length === 1
								? `Diplôme ${names[0]}`
								: `Diplôme : ${names.slice(0, -1).join(", ")} ou ${names[names.length - 1]}`,
					state: heldIndex >= 0 ? states[heldIndex] : "missing",
					note:
						heldIndex >= 0
							? stateNote(states[heldIndex], "diploma", req.diplomas[heldIndex])
							: null,
				});
			}
			for (const code of req.certifications) {
				const state = checklistState(docs, "certification", code);
				items.push({
					key: `certification:${code}`,
					label: docLabel(CERTIFICATIONS, code),
					state,
					note: stateNote(state, "certification", code),
				});
			}
			for (const code of req.driving_licenses) {
				items.push({
					key: `license:${code}`,
					label: `Permis ${code}`,
					// Permis déclaré par le candidat, sans justificatif vérifié
					state: licenses.includes(code.toUpperCase()) ? "declared" : "missing",
				});
			}
		}
		return {
			id: jobId,
			label: cat?.acronym || jobId,
			name: cat?.name || null,
			items,
		};
	});
};
