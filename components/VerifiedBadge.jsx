/**
 * Badge « Entreprise vérifiée », placé juste après le nom de l'entreprise.
 * Réservé aux entreprises abonnées Standard+ ou Premium.
 */
import React from "react";
import { View } from "react-native";
import { ShieldCheck } from "lucide-react-native";

/** Plans qui donnent droit au badge vérifié. */
export const isVerifiedPlan = (plan) =>
	plan === "standard_plus" || plan === "premium";

export default function VerifiedBadge({ palette, plan, size = 14 }) {
	if (!isVerifiedPlan(plan)) return null;
	return (
		<View
			accessible
			accessibilityRole='image'
			accessibilityLabel='Entreprise vérifiée'
			style={{ flexShrink: 0 }}>
			<ShieldCheck size={size} color={palette.success} strokeWidth={2.25} />
		</View>
	);
}
