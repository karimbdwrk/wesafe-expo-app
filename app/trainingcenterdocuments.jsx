/**
 * Documents légaux du centre de formation : NDA, K-BIS, URSSAF, RC PRO.
 * Liste avec statut de chaque pièce ; un toucher ouvre l'envoi / le détail.
 */
import React, { useCallback } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FileText } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection } from "@/components/FormKit";
import {
	ChoiceRow,
	DOC_STATUS,
	DocumentStatusChip,
} from "@/components/DocumentKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	CENTER_DOCUMENTS,
	countVerifiedCenterDocuments,
	getCurrentCenterDocument,
} from "@/constants/trainingRequirements";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const formatDate = (iso) =>
	iso
		? new Date(iso).toLocaleDateString("fr-FR", {
				day: "numeric",
				month: "short",
				year: "numeric",
			})
		: "";

/** Sous-titre d'une ligne selon l'état du document. */
const subtitleFor = (doc) => {
	if (!doc) return "À ajouter";
	if (doc.status === "pending") return "Envoyé, en cours de vérification";
	if (doc.status === "rejected")
		return doc.rejection_reason
			? `Refusé : ${doc.rejection_reason}`
			: "Refusé, envoyez un nouveau document";
	if (doc.status === "expired")
		return `Expiré le ${formatDate(doc.expires_at)}`;
	return doc.expires_at
		? `Valable jusqu'au ${formatDate(doc.expires_at)}`
		: "Vérifié";
};

function TrainingCenterDocuments() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { userTrainingCenter, refreshUser } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const [refreshing, setRefreshing] = React.useState(false);

	// Statuts à jour à chaque retour sur l'écran (après un envoi, une validation…)
	useFocusEffect(
		useCallback(() => {
			refreshUser();
		}, []),
	);

	const documents = userTrainingCenter?.training_center_documents || [];
	const verifiedCount = countVerifiedCenterDocuments(documents);
	const total = CENTER_DOCUMENTS.length;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 20,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 28,
			}}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={palette.tint}
					onRefresh={async () => {
						setRefreshing(true);
						await refreshUser();
						setRefreshing(false);
					}}
				/>
			}>
			{/* Progression */}
			<View style={{ gap: 10 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
					}}>
					Ces 4 pièces sont vérifiées une seule fois par notre équipe.
					Elles sont nécessaires pour que vos formations soient
					visibles.
				</Text>
				<View
					accessible
					accessibilityLabel={`${verifiedCount} documents vérifiés sur ${total}`}
					style={{ gap: 8 }}>
					<View
						style={{
							height: 6,
							borderRadius: 3,
							backgroundColor: palette.muted20,
							overflow: "hidden",
						}}>
						<View
							style={{
								width: `${(verifiedCount / total) * 100}%`,
								height: "100%",
								borderRadius: 3,
								backgroundColor:
									verifiedCount === total
										? palette.success
										: palette.tint,
							}}
						/>
					</View>
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							fontFamily: "Inter_500Medium",
							color: palette.muted,
							fontVariant: ["tabular-nums"],
						}}>
						{verifiedCount} sur {total} vérifiés
					</Text>
				</View>
			</View>

			<FormSection
				palette={palette}
				title='Documents légaux'
				footer={
					<FieldNote palette={palette}>
						Formats acceptés : PDF, JPEG ou PNG, 10 Mo maximum. Vos
						documents ne sont visibles que par l'équipe WeSafe.
					</FieldNote>
				}>
				{CENTER_DOCUMENTS.map((def, i) => {
					const doc = getCurrentCenterDocument(documents, def.code);
					const tone = doc
						? DOC_STATUS[doc.status]?.tone || "muted"
						: "tint";
					return (
						<ChoiceRow
							key={def.code}
							palette={palette}
							icon={FileText}
							tone={tone}
							title={def.label}
							subtitle={subtitleFor(doc)}
							trailing={
								<DocumentStatusChip
									palette={palette}
									status={doc?.status}
								/>
							}
							onPress={() =>
								router.push({
									pathname: "/trainingcenterdocument",
									params: { type: def.code },
								})
							}
							last={i === CENTER_DOCUMENTS.length - 1}
						/>
					);
				})}
			</FormSection>
		</ScrollView>
	);
}

// Fichier enregistré : protégé (rien à protéger avant le premier envoi)
export default withSensitiveGate(TrainingCenterDocuments, {
	enabled: (auth) =>
		(auth.userTrainingCenter?.training_center_documents || []).length > 0,
	title: "Documents protégés",
	message: "Déverrouillez pour afficher les documents du centre.",
	prompt: "Afficher vos documents",
});
