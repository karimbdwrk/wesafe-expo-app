/**
 * Erreur de limite d'abonnement centre (trigger « Limite de votre
 * abonnement : … ») : toast avec un raccourci vers l'écran Abonnement.
 * Renvoie true si l'erreur a été prise en charge.
 */
import { router } from "expo-router";
import { toast } from "sonner-native";

import { planLimitMessage } from "@/constants/centerPlans";

export const handlePlanLimitError = (error, { withAction = true } = {}) => {
	const message = planLimitMessage(error);
	if (!message) return false;
	toast.error("Limite de votre abonnement atteinte", {
		description: message.replace(/^Limite de votre abonnement : /, ""),
		action: withAction
			? {
					label: "Voir les offres",
					onClick: () => router.push("/centersubscription"),
				}
			: undefined,
	});
	return true;
};
