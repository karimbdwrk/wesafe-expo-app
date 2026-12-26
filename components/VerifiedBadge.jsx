/**
 * Badge « Entreprise vérifiée » / « Centre vérifié », placé juste après le nom.
 * Accordé à toute entreprise validée (company_status = active) et à tout centre
 * validé (status = verified), quelle que soit la formule (grille tarifaire, site :
 * hasVerifiedBadge de src/lib/company-plans.js et src/lib/training/public.js).
 */
import React from "react";
import { View } from "react-native";
import { ShieldCheck } from "lucide-react-native";

/** Entreprise validée par l'équipe. */
export const isVerifiedCompany = (company) => company?.company_status === "active";

/** Centre de formation validé par l'équipe. */
export const isVerifiedCenter = (center) => center?.status === "verified";

/** `verified` : résultat de isVerifiedCompany / isVerifiedCenter ; `kind` : company | center. */
export default function VerifiedBadge({ palette, verified, kind = "company", size = 14 }) {
	if (!verified) return null;
	return (
		<View
			accessible
			accessibilityRole='image'
			accessibilityLabel={kind === "center" ? "Centre vérifié" : "Entreprise vérifiée"}
			style={{ flexShrink: 0 }}>
			<ShieldCheck size={size} color={palette.success} strokeWidth={2.25} />
		</View>
	);
}
