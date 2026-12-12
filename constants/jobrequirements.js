/**
 * Documents exigés par métier (clé = id de CATEGORY).
 *   cnaps : acronymes des cartes (CNAPS_CARDS[...].acronym), toutes requises
 *   diplomas : codes de DIPLOMAS en majuscules, un seul suffit
 *   certifications : codes de CERTIFICATIONS en majuscules, toutes requises
 *   driving_licenses : acronymes de DRIVING_LICENSES, tous requis
 * Utilisé par les suggestions d'offres, le répertoire et prodocs
 * (documents manquants, utils/jobDocuments.js).
 */
export const JOB_REQUIREMENTS = {
	aps: {
		cnaps: ["APS"],
		diplomas: ["TFP_APS", "CAP_APSH", "BAC_PRO_SECURITE"],
		certifications: ["SST"],
		driving_licenses: [],
	},

	// ads_magasin: {
	// 	cnaps: ["APS"],
	// 	diplomas: ["TFP_APS"],
	// 	certifications: ["SST"],
	// 	driving_licenses: [],
	// },

	// ads_ronde: {
	// 	cnaps: ["APS"],
	// 	diplomas: ["TFP_APS"],
	// 	certifications: ["SST"],
	// 	driving_licenses: ["B"],
	// },

	// agent_mobile: {
	// 	cnaps: ["APS"],
	// 	diplomas: ["TFP_APS"],
	// 	certifications: ["SST"],
	// 	driving_licenses: ["B"],
	// },

	// agent_evenementiel: {
	// 	cnaps: ["APS"],
	// 	diplomas: ["TFP_APS"],
	// 	certifications: ["PALPATION", "SST"],
	// 	driving_licenses: [],
	// },

	ssiap_1: {
		cnaps: [],
		diplomas: ["SSIAP_1"],
		certifications: ["SST"],
		driving_licenses: [],
	},

	ssiap_2: {
		cnaps: [],
		diplomas: ["SSIAP_2"],
		certifications: ["SST"],
		driving_licenses: [],
	},

	ssiap_3: {
		cnaps: [],
		diplomas: ["SSIAP_3"],
		certifications: [],
		driving_licenses: [],
	},

	cynophile: {
		cnaps: ["APS", "CYN"],
		diplomas: ["TFP_ASC"],
		certifications: ["SST"],
		driving_licenses: ["B"],
	},

	apr: {
		cnaps: ["APR"],
		diplomas: ["TFP_APR"],
		certifications: [],
		driving_licenses: ["B"],
	},

	operateur_videoprotection_telesurveillance: {
		cnaps: ["VIDEO"],
		diplomas: ["TFP_VIDEO"],
		certifications: [],
		driving_licenses: [],
	},

	// telesurveillance: {
	// 	cnaps: ["VIDEO"],
	// 	diplomas: ["TFP_ATS"],
	// 	certifications: [],
	// 	driving_licenses: [],
	// },

	surete_aeroportuaire: {
		cnaps: ["APS"],
		diplomas: ["TFP_APS"],
		certifications: ["FORMATION_AEROPORTUAIRE"],
		driving_licenses: [],
	},

	transport_fonds: {
		cnaps: ["TF"],
		diplomas: [],
		certifications: [],
		driving_licenses: ["C"],
	},
};
