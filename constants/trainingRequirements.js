/**
 * Référentiel « formation » : documents exigés des centres de formation et
 * des formateurs selon la catégorie de formation.
 * Les codes doivent rester alignés avec la base (training_center_documents.type,
 * training_categories.code — voir supabase/migrations/).
 * Ne pas fusionner avec CATEGORY (qualifications métier des offres).
 */

/** Bucket Storage privé des justificatifs (lecture par URL signée). */
export const TRAINING_DOCUMENTS_BUCKET = "training-documents";

/**
 * Documents génériques du centre, vérifiés une seule fois (pas par formation).
 * - needsIssuedAt : date d'émission obligatoire (URSSAF : validité 6 mois,
 *   l'échéance est calculée en base).
 * - needsExpiresAt : date de fin de validité à saisir (attestation RC PRO).
 */
export const CENTER_DOCUMENTS = [
	{
		code: "nda",
		label: "Déclaration d'activité (NDA)",
		shortLabel: "NDA",
		description:
			"Récépissé de déclaration d'activité de prestataire de formation délivré par la DREETS.",
		needsIssuedAt: false,
		needsExpiresAt: false,
	},
	{
		code: "kbis",
		label: "Extrait K-BIS",
		shortLabel: "K-BIS",
		description: "Extrait d'immatriculation au RCS de moins de 3 mois.",
		needsIssuedAt: true,
		needsExpiresAt: false,
	},
	{
		code: "urssaf",
		label: "Attestation de vigilance URSSAF",
		shortLabel: "URSSAF",
		description:
			"Attestation de moins de 6 mois. Elle sera à renouveler à son échéance.",
		needsIssuedAt: true,
		needsExpiresAt: false,
	},
	{
		code: "rc_pro",
		label: "Attestation d'assurance RC PRO",
		shortLabel: "RC PRO",
		description:
			"Attestation de responsabilité civile professionnelle en cours de validité.",
		needsIssuedAt: false,
		needsExpiresAt: true,
	},
];

export const getCenterDocument = (code) =>
	CENTER_DOCUMENTS.find((d) => d.code === code) || null;

/**
 * Document « courant » parmi plusieurs envois du même justificatif : le plus
 * récent non refusé (en attente ou validé), sinon le plus récent tout court
 * (refusé / expiré). Un document validé dont la date est passée est présenté
 * comme expiré.
 */
const pickCurrentDocument = (ofSameKind) => {
	const sorted = [...ofSameKind].sort(
		(a, b) => new Date(b.created_at) - new Date(a.created_at),
	);
	if (!sorted.length) return null;
	const pending = sorted.find((d) => d.status === "pending");
	const verified = sorted.find((d) => d.status === "verified");
	const doc = pending || verified || sorted[0];
	const today = new Date().toISOString().slice(0, 10);
	if (doc.status === "verified" && doc.expires_at && doc.expires_at < today) {
		return { ...doc, status: "expired" };
	}
	return doc;
};

/** Document courant d'un type pour un centre. */
export const getCurrentCenterDocument = (documents = [], code) =>
	pickCurrentDocument(documents.filter((d) => d.type === code));

/** Progression : nombre de documents validés (non expirés) sur 4. */
export const countVerifiedCenterDocuments = (documents = []) =>
	CENTER_DOCUMENTS.filter(
		(d) =>
			getCurrentCenterDocument(documents, d.code)?.status === "verified",
	).length;

/** Présentation du statut global du centre (training_centers.status). */
export const CENTER_STATUS = {
	pending: { tone: "warning", label: "En attente de validation" },
	verified: { tone: "success", label: "Centre vérifié" },
	rejected: { tone: "danger", label: "Dossier refusé" },
	suspended: { tone: "muted", label: "Compte suspendu" },
	deleted: { tone: "muted", label: "Compte supprimé" },
};

// ─── Formateurs ─────────────────────────────────────────────────────────────

/** Familles de catégories (training_categories.family), dans l'ordre d'affichage. */
export const TRAINING_FAMILIES = [
	{ code: "cnaps_surveillance", label: "Surveillance et gardiennage" },
	{ code: "cnaps_armed", label: "Agents armés" },
	{ code: "cnaps_specialties", label: "Spécialités CNAPS" },
	{ code: "cnaps_other", label: "Autres activités CNAPS" },
	{ code: "fire_safety", label: "Sécurité incendie" },
	{ code: "first_aid", label: "Secourisme" },
	{ code: "other", label: "Autres formations" },
];

/**
 * Types de documents formateur (trainer_documents.doc_type).
 * - identity : ancienne pièce d'identité du formateur. On utilise désormais
 *   celle du profil candidat (profiles.id_verification_status), voir
 *   getTrainerIdentity ; la base accepte l'une ou l'autre.
 * - shared : document commun à toutes les spécialités, envoyé une seule fois
 *   (category_code NULL, migration 20261222090000).
 * - les autres sont envoyés pour une catégorie donnée.
 * needsNumber : numéro à saisir (carte pro…) ; numberDigits : nombre de
 * chiffres attendus (carte CNAPS : les 7 derniers chiffres, comme prodocs).
 */
export const TRAINER_DOC_TYPES = {
	identity: {
		label: "Pièce d'identité",
		shortLabel: "Identité",
		description:
			"Carte d'identité ou passeport en cours de validité. Vérifiée une seule fois pour toutes vos spécialités.",
		needsExpiresAt: true,
	},
	cnaps_trainer_card: {
		label: "Carte professionnelle CNAPS de formateur",
		shortLabel: "Carte CNAPS formateur",
		description:
			"Carte portant la mention « formation aux activités privées de sécurité ». Valable pour toutes vos spécialités.",
		shared: true,
		needsNumber: true,
		numberDigits: 7,
		needsExpiresAt: true,
	},
	trainer_certificate: {
		label: "Attestation de formation de formateur",
		shortLabel: "Formation de formateur",
		description:
			"Titre ou attestation de formation à la pédagogie pour adultes. Valable pour toutes vos spécialités.",
		shared: true,
		needsIssuedAt: true,
	},
	specialty_diploma: {
		label: "Diplôme ou certificat de la spécialité",
		shortLabel: "Diplôme de la spécialité",
		description:
			"Diplôme, titre RNCP ou certificat correspondant à la formation dispensée.",
		needsIssuedAt: true,
	},
	experience_proof: {
		label: "Justificatif d'expérience professionnelle",
		shortLabel: "Expérience",
		description:
			"Attestations d'employeurs ou contrats prouvant votre expérience dans le domaine.",
	},
	ssiap_diploma: {
		label: "Diplôme SSIAP",
		shortLabel: "Diplôme SSIAP",
		description:
			"Diplôme SSIAP du niveau requis, accompagné de son dernier recyclage.",
		needsIssuedAt: true,
	},
	weapons_instructor: {
		label: "Monitorat armes et tir",
		shortLabel: "Monitorat armes",
		description:
			"Qualification de moniteur pour le maniement des armes et le tir.",
		needsExpiresAt: true,
	},
	dog_instructor: {
		label: "Monitorat cynophile",
		shortLabel: "Monitorat cynophile",
		description:
			"Certificat de moniteur cynophile (dont mordant le cas échéant).",
		needsIssuedAt: true,
	},
	sst_trainer: {
		label: "Certificat de formateur SST",
		shortLabel: "Formateur SST",
		description: "Certificat de formateur SST (INRS) en cours de validité.",
		needsExpiresAt: true,
	},
	prap_trainer: {
		label: "Certificat de formateur PRAP",
		shortLabel: "Formateur PRAP",
		description:
			"Certificat de formateur PRAP (INRS) en cours de validité.",
		needsExpiresAt: true,
	},
	first_aid_trainer: {
		label: "Certificat de formateur aux premiers secours",
		shortLabel: "Formateur premiers secours",
		description:
			"Certificat de compétences de formateur (FPSC / FPS) et sa formation continue.",
		needsExpiresAt: true,
	},
	sst_trainer_of_trainers: {
		label: "Certificat de formateur de formateurs SST",
		shortLabel: "Formateur de formateurs SST",
		description:
			"Certificat de formateur de formateurs SST (INRS) en cours de validité.",
		needsExpiresAt: true,
	},
};

/**
 * Documents exigés du formateur par catégorie de formation.
 * ⚠️ Valeurs par défaut à valider avec la liste officielle : on définit
 * un socle par famille, puis des exceptions par code de catégorie.
 */
const REQUIREMENTS_BY_FAMILY = {
	cnaps_surveillance: [
		"cnaps_trainer_card",
		"trainer_certificate",
		"experience_proof",
	],
	cnaps_armed: [
		"cnaps_trainer_card",
		"weapons_instructor",
		"experience_proof",
	],
	cnaps_specialties: [
		"cnaps_trainer_card",
		"specialty_diploma",
		"experience_proof",
	],
	cnaps_other: [
		"cnaps_trainer_card",
		"specialty_diploma",
		"experience_proof",
	],
	fire_safety: ["ssiap_diploma", "trainer_certificate", "experience_proof"],
	first_aid: ["first_aid_trainer"],
	other: ["specialty_diploma", "trainer_certificate"],
};

const REQUIREMENTS_BY_CATEGORY = {
	dog_handler: ["cnaps_trainer_card", "dog_instructor", "experience_proof"],
	sst: ["sst_trainer"],
	mac_sst: ["sst_trainer"],
	prap: ["prap_trainer"],
	sst_trainer_of_trainers: ["sst_trainer_of_trainers"],
};

/** Codes des documents exigés pour une catégorie ({ code, family }). */
export const getTrainerRequirements = (category) =>
	category
		? REQUIREMENTS_BY_CATEGORY[category.code] ||
			REQUIREMENTS_BY_FAMILY[category.family] ||
			[]
		: [];

/**
 * Spécialités groupées : catégories qui exigent exactement les mêmes
 * justificatifs du formateur. Le formateur les choisit en une fois et envoie
 * ses pièces une fois (rangées sous `leader`) ; la base recopie la décision de
 * l'admin sur chaque catégorie. Miroir de la table trainer_specialty_groups
 * (migration 20270113090000) : garder alignés.
 * PSC1 reste à part : un formateur PSC1 (FPSC) n'enseigne pas le PSE.
 */
export const TRAINER_SPECIALTY_GROUPS = [
	{ leader: "sst", label: "SST et MAC SST", members: ["sst", "mac_sst"] },
	{
		leader: "tfp_aps",
		label: "APS : TFP, MAC et modules complémentaires",
		members: ["tfp_aps", "mac_aps", "aps_modules"],
	},
	{ leader: "pse1", label: "PSE1 et PSE2", members: ["pse1", "pse2"] },
];

const specialtyGroupOf = (code) =>
	TRAINER_SPECIALTY_GROUPS.find((g) => g.members.includes(code)) || null;

/** Catégorie de tête de la spécialité (la catégorie elle-même si non groupée). */
export const trainerSpecialtyLeader = (code) =>
	specialtyGroupOf(code)?.leader || code;

/**
 * Spécialité du formateur pour une catégorie : la catégorie de tête avec le
 * libellé du groupe ({ code, family, label, sort_order, members }).
 * `byCode` : catégories par code (useTrainingCategories).
 */
export const toTrainerSpecialty = (category, byCode = {}) => {
	if (!category) return null;
	const group = specialtyGroupOf(category.code);
	if (!group) return { ...category, members: [category.code] };
	const leader = byCode[group.leader] || category;
	return {
		...leader,
		code: group.leader,
		label: group.label,
		members: group.members,
	};
};

/**
 * Spécialités distinctes d'une liste de catégories (une par groupe), triées.
 */
export const toTrainerSpecialties = (categories = [], byCode = {}) => {
	const seen = new Set();
	return categories
		.map((c) => toTrainerSpecialty(c, byCode))
		.filter((s) => s && !seen.has(s.code) && seen.add(s.code))
		.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
};

/** Document envoyé une seule fois pour toutes les spécialités ? */
export const isSharedTrainerDoc = (docType) =>
	docType === "identity" || !!TRAINER_DOC_TYPES[docType]?.shared;

/**
 * Document courant d'un formateur (category_code null = générique).
 * Un document commun (générique) compte pour toutes les catégories.
 */
export const getCurrentTrainerDocument = (
	documents = [],
	docType,
	categoryCode = null,
) =>
	pickCurrentDocument(
		documents.filter(
			(d) =>
				d.doc_type === docType &&
				((d.category_code || null) === (categoryCode || null) ||
					(isSharedTrainerDoc(docType) && !d.category_code)),
		),
	);

/**
 * Pièce d'identité du formateur : celle du profil candidat (écran Documents),
 * ou l'ancienne pièce envoyée dans l'Espace formateur si elle est validée.
 * Renvoie { status, source } — status null si rien n'a été envoyé.
 */
export const getTrainerIdentity = (profile, trainer) => {
	const legacy = getCurrentTrainerDocument(
		trainer?.trainer_documents || [],
		"identity",
	);
	if (legacy?.status === "verified")
		return { status: "verified", source: "trainer" };
	const status = profile?.id_verification_status || null;
	return { status: status || legacy?.status || null, source: "profile" };
};

/**
 * Avancement d'une spécialité : documents envoyés (en attente ou validés)
 * sur le nombre exigé, et liste des manquants.
 */
export const getTrainerCategoryProgress = (documents = [], category) => {
	const required = getTrainerRequirements(category);
	const missing = required.filter((t) => {
		const doc = getCurrentTrainerDocument(documents, t, category?.code);
		return !doc || doc.status === "rejected" || doc.status === "expired";
	});
	return {
		total: required.length,
		sent: required.length - missing.length,
		missing,
	};
};

/** Statut affiché d'une vérification par catégorie (expirée si échue). */
export const getTrainerCategoryStatus = (statusRow) => {
	if (!statusRow) return null;
	const today = new Date().toISOString().slice(0, 10);
	if (
		statusRow.status === "verified" &&
		statusRow.expires_at &&
		statusRow.expires_at < today
	)
		return "expired";
	return statusRow.status;
};

/**
 * État affiché d'une spécialité du formateur : verified | rejected | expired |
 * incomplete (pièces manquantes) | pending (dossier complet, en vérification).
 */
export const getTrainerSpecialityState = (trainer, category) => {
	const statusRow = (trainer?.trainer_category_status || []).find(
		(s) => s.category_code === category?.code,
	);
	const progress = getTrainerCategoryProgress(
		trainer?.trainer_documents || [],
		category,
	);
	const status = getTrainerCategoryStatus(statusRow);
	if (status === "verified" || status === "rejected" || status === "expired")
		return { status, progress, statusRow };
	return {
		status: progress.missing.length ? "incomplete" : "pending",
		progress,
		statusRow,
	};
};
