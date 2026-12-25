import {
	getTrainerCategoryStatus,
	getTrainerIdentity,
	trainerSpecialtyLeader,
} from "@/constants/trainingRequirements";

/**
 * Résumé de l'Espace formateur pour un candidat : texte court et état
 * (« À compléter », « En cours de vérification »). Une spécialité groupée
 * (SST et MAC SST…) ne compte qu'une fois.
 * → { text, status: null | { label, accent } }
 */
export const trainerSummary = (isTrainer, profile, trainer) => {
	if (!isTrainer) {
		return { text: "Vous formez aussi ? Rejoignez des centres", status: null };
	}
	const statuses = (trainer?.trainer_category_status || [])
		.filter((s) => trainerSpecialtyLeader(s.category_code) === s.category_code)
		.map(getTrainerCategoryStatus);
	const verified = statuses.filter((st) => st === "verified").length;
	const text = verified
		? `${verified} spécialité${verified > 1 ? "s" : ""} vérifiée${verified > 1 ? "s" : ""}`
		: "Spécialités, documents et centres";
	const needsAction =
		!getTrainerIdentity(profile, trainer).status ||
		statuses.some((st) => st === "rejected" || st === "expired");
	if (needsAction) return { text, status: { label: "À compléter", accent: "warning" } };
	if (statuses.includes("pending")) {
		return { text, status: { label: "En cours de vérification", accent: "info" } };
	}
	return { text, status: null };
};
