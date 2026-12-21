/**
 * Liens des emails : https://wesafeapp.fr/go/<cible>[/<id>]
 *
 * Téléphone avec l'app : lien universel (iOS) / App Link (Android) → écran
 * app/go/[...path].jsx, qui redirige vers l'écran correspondant au rôle.
 * Sans l'app ou sur ordinateur : le site ouvre la page équivalente
 * (wesafe-dashboard, src/app/(main)/go/[...path] — garder les deux alignés).
 *
 * Cibles : candidature/<id>, candidatures, offre/<id>, offres, publier,
 * documents, profil, abonnement, formations, formateur, notification/<id>,
 * accueil.
 */
import { getTrainingNotificationRoute } from "@/utils/trainingNotifications";

const HOME = { pathname: "/tabs/(tabs)" };

/** Route d'une notification (même logique que les notifications in-app). */
export const notificationRoute = (n) => {
	if (!n) return HOME;
	if ((n.entity_type === "application" || n.entity_type === "message") && n.entity_id)
		return {
			pathname: "/application",
			params: {
				apply_id: n.entity_id,
				...(n.entity_type === "message" ? { openMessaging: "true" } : {}),
			},
		};
	if (n.entity_type === "job" && n.entity_id)
		return { pathname: "/job", params: { id: n.entity_id } };
	// Relance d'un dossier incomplet : écran où compléter
	if (n.type === "onboarding_reminder" && n.metadata?.screen)
		return { pathname: `/${n.metadata.screen}` };
	return getTrainingNotificationRoute(n) ?? HOME;
};

/**
 * Route expo-router pour un lien /go/…
 * @param {string[]} segments  ex. ["candidature", "<uuid>"]
 * @param {string} role        "candidat" | "pro" | "center"
 */
export const goLinkRoute = (segments, role) => {
	const [target, id] = segments;
	const isPro = role === "pro";
	const isCenter = role === "center";

	switch (target) {
		case "candidature":
			return id
				? { pathname: "/application", params: { apply_id: id } }
				: { pathname: isPro ? "/applicationspro" : "/applications" };
		case "candidatures":
			if (isCenter) return HOME;
			return { pathname: isPro ? "/applicationspro" : "/applications" };
		case "offre":
			return id ? { pathname: "/job", params: { id } } : { pathname: isPro ? "/offers" : "/tabs/(tabs)/tab2" };
		case "offres":
			if (isCenter) return HOME;
			return { pathname: isPro ? "/offers" : "/tabs/(tabs)/tab2" };
		case "publier":
			return isPro ? { pathname: "/postjob" } : HOME;
		case "documents":
			if (isPro) return { pathname: "/kbisdocumentverification" };
			if (isCenter) return { pathname: "/trainingcenterdocuments" };
			return { pathname: "/prodocs" };
		case "profil":
			if (isPro) return { pathname: "/updatecompany" };
			if (isCenter) return { pathname: "/trainingcenter" };
			return { pathname: "/updateprofile" };
		case "abonnement":
			if (isPro) return { pathname: "/subscription" };
			if (isCenter) return { pathname: "/centersubscription" };
			return HOME;
		case "formations":
			return isPro ? HOME : { pathname: "/trainingbookings" };
		case "formateur":
			// Pas encore formateur : l'Espace formateur propose l'inscription
			return role === "candidat" ? { pathname: "/trainerspace" } : HOME;
		default:
			return HOME;
	}
};
