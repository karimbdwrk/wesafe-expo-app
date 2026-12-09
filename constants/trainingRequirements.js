/**
 * Référentiel « formation » : documents exigés des centres de formation (et,
 * en phase 2, des formateurs selon la catégorie de formation).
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
 * - needsExpiresAt : date de fin de validité à saisir (attestation RC pro).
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
		label: "Extrait K-bis",
		shortLabel: "K-bis",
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
		label: "Attestation d'assurance RC pro",
		shortLabel: "RC pro",
		description:
			"Attestation de responsabilité civile professionnelle en cours de validité.",
		needsIssuedAt: false,
		needsExpiresAt: true,
	},
];

export const getCenterDocument = (code) =>
	CENTER_DOCUMENTS.find((d) => d.code === code) || null;

/**
 * Document « courant » d'un type pour un centre : le plus récent non refusé
 * (en attente ou validé), sinon le plus récent tout court (refusé / expiré).
 * Un document validé dont la date est passée est présenté comme expiré.
 */
export const getCurrentCenterDocument = (documents = [], code) => {
	const ofType = documents
		.filter((d) => d.type === code)
		.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
	if (!ofType.length) return null;
	const pending = ofType.find((d) => d.status === "pending");
	const verified = ofType.find((d) => d.status === "verified");
	const doc = pending || verified || ofType[0];
	const today = new Date().toISOString().slice(0, 10);
	if (doc.status === "verified" && doc.expires_at && doc.expires_at < today) {
		return { ...doc, status: "expired" };
	}
	return doc;
};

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
};

// TODO(phase 2) : TRAINING_REQUIREMENTS — catégorie de formation → documents
// exigés du formateur, à remplir avec la liste officielle.
