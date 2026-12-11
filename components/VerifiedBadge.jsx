/**
 * Badge « Entreprise vérifiée » / « Centre vérifié », placé juste après le nom.
 * Réservé aux entreprises abonnées Standard+ ou Premium et aux centres de
 * formation Plus ou Premium.
 */
import React from "react";
import { View } from "react-native";
import { ShieldCheck } from "lucide-react-native";

/** Plans qui donnent droit au badge vérifié. */
export const isVerifiedPlan = (plan) =>
	plan === "standard_plus" ||
	plan === "premium" ||
	plan === "center_plus" ||
	plan === "center_premium";

export default function VerifiedBadge({ palette, plan, size = 14 }) {
	if (!isVerifiedPlan(plan)) return null;
	return (
		<View
			accessible
			accessibilityRole='image'
			accessibilityLabel={
				plan.startsWith("center_")
					? "Centre vérifié"
					: "Entreprise vérifiée"
			}
			style={{ flexShrink: 0 }}>
			<ShieldCheck
				size={size}
				color={palette.success}
				strokeWidth={2.25}
			/>
		</View>
	);
}
