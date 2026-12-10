/**
 * Complétude du profil candidat : liste des éléments attendus avant la
 * vérification par l'équipe WeSafe. Partagée par l'écran Compte (liste
 * « Complétez votre profil ») et l'accueil (bandeau de statut).
 * Un candidat qui débute dans la sécurité (profiles.is_beginner) n'a pas de
 * document pro à fournir : seule son identité est vérifiée.
 */
import { createSupabaseClient } from "@/lib/supabase";

/** [{ id, label, done, route }] ; route null = action sur l'écran Compte. */
export const getProfileChecklist = (profile, hasProDoc) => [
	{
		id: "avatar",
		label: "Photo de profil",
		done: !!profile?.avatar_url,
		route: null,
	},
	{
		id: "name",
		label: "Prénom et nom",
		done: !!(profile?.firstname && profile?.lastname),
		route: "/updateprofile",
	},
	{
		id: "phone",
		label: "Numéro de téléphone",
		done: !!profile?.phone,
		route: "/updateprofile",
	},
	{
		id: "birthday",
		label: "Date de naissance",
		done: !!profile?.birthday,
		route: "/updateprofile",
	},
	{
		id: "city",
		label: "Ville / Localisation",
		done: !!profile?.city,
		route: "/updateprofile",
	},
	{
		id: "signature",
		label: "Signature",
		done: !!profile?.signature_url,
		route: "/signature",
	},
	{
		id: "id_doc",
		label: "Pièce d'identité",
		done: ["pending", "verified"].includes(profile?.id_verification_status),
		route: "/iddocumentverification",
	},
	{
		id: "social_security",
		label: "N° de sécurité sociale",
		done: ["pending", "verified"].includes(
			profile?.social_security_verification_status,
		),
		route: "/socialsecuritydocumentverification",
	},
	...(profile?.is_beginner
		? []
		: [
				{
					id: "pro_doc",
					label: "Diplôme ou carte CNAPS",
					done: !!hasProDoc,
					route: "/prodocs",
				},
			]),
];

/** Le candidat peut-il postuler aux offres d'emploi ? (débutant : non) */
export const canApplyToJobs = (profile) => !profile?.is_beginner;

/** Catégories de formation pour entrer dans le métier (training_categories.code). */
export const BEGINNER_TRAINING_CATEGORIES = [
	{ code: "tfp_aps", label: "Agent de sécurité (APS)" },
	{ code: "ssiap_1", label: "Agent incendie (SSIAP 1)" },
	{ code: "sst", label: "Secourisme (SST)" },
];

/** Au moins un document pro (carte CNAPS, diplôme, certification) envoyé ou vérifié. */
export const fetchHasProDoc = async (accessToken, userId) => {
	if (!accessToken || !userId) return false;
	const supabase = createSupabaseClient(accessToken);
	const counts = await Promise.all(
		["user_cnaps_cards", "user_diplomas", "user_certifications"].map(
			(table) =>
				supabase
					.from(table)
					.select("id", { count: "exact", head: true })
					.eq("user_id", userId)
					.in("status", ["pending", "verified"]),
		),
	);
	return counts.some((r) => (r.count ?? 0) > 0);
};
