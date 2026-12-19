/**
 * Une spécialité du formateur (?code=<training_categories.code>) : état de la
 * vérification et documents exigés pour cette catégorie de formation. Une
 * catégorie groupée (MAC SST…) ouvre la spécialité de son groupe.
 */
import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import {
	Stack,
	useFocusEffect,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FileText, IdCard } from "lucide-react-native";

import { FieldNote, FormSection } from "@/components/FormKit";
import {
	ChoiceRow,
	DOC_STATUS,
	DocumentStatusChip,
	DocumentStatusHero,
} from "@/components/DocumentKit";
import { longDate } from "@/components/TrainingDocKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINER_DOC_TYPES,
	getCurrentTrainerDocument,
	getTrainerIdentity,
	getTrainerRequirements,
	getTrainerSpecialityState,
	toTrainerSpecialty,
} from "@/constants/trainingRequirements";
import { useTrainingCategories } from "@/utils/trainingCategories";

const heroTexts = (state) => ({
	incomplete: {
		title: "Dossier à compléter",
		description: `Envoyez ${
			state.progress.missing.length > 1
				? `les ${state.progress.missing.length} documents manquants`
				: "le document manquant"
		}. Notre équipe vérifiera votre dossier dès qu'il sera complet.`,
	},
	pending: {
		title: "En cours de vérification",
		description:
			"Votre dossier est complet. Vous serez prévenu dès qu'il sera vérifié.",
	},
	verified: {
		title: "Spécialité vérifiée",
		description: state.statusRow?.expires_at
			? `Vous pouvez être assigné aux formations de cette catégorie jusqu'au ${longDate(new Date(state.statusRow.expires_at))}.`
			: "Les centres où vous êtes rattaché peuvent vous assigner à leurs formations de cette catégorie.",
	},
	rejected: {
		title: "Vérification refusée",
		description:
			state.statusRow?.rejection_reason ||
			"Votre dossier n'a pas pu être validé. Envoyez de nouveaux documents pour une nouvelle vérification.",
	},
	expired: {
		title: "Vérification expirée",
		description:
			"Un de vos documents a expiré. Envoyez une version à jour pour être de nouveau assignable.",
	},
});

export default function TrainerCategory() {
	const { code } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { accessToken, userProfile, userTrainer, refreshUser } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);
	const [refreshing, setRefreshing] = useState(false);

	useFocusEffect(
		useCallback(() => {
			refreshUser();
		}, []),
	);

	// Spécialité groupée (SST et MAC SST…) : catégorie de tête, libellé du groupe
	const category = toTrainerSpecialty(byCode[code], byCode);
	if (!category || !userTrainer) {
		return (
			<View style={{ flex: 1, backgroundColor: palette.background }} />
		);
	}

	const documents = userTrainer.trainer_documents || [];
	const state = getTrainerSpecialityState(userTrainer, category);
	const required = getTrainerRequirements(category);
	// Pièce d'identité du profil candidat (pas de second envoi)
	const identity = getTrainerIdentity(userProfile, userTrainer);
	const identityOk = identity.status === "verified";

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 24,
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
			<Stack.Screen options={{ headerTitle: category.label }} />

			<DocumentStatusHero
				palette={palette}
				status={state.status}
				texts={heroTexts(state)}
			/>

			<FormSection
				palette={palette}
				title={`Documents exigés · ${state.progress.sent}/${state.progress.total}`}
				footer={
					<FieldNote palette={palette}>
						Vos documents ne sont visibles que par l'équipe WeSafe.
						Les centres voient uniquement le statut de vérification.
					</FieldNote>
				}>
				{required.map((docType, i) => {
					const def = TRAINER_DOC_TYPES[docType];
					const doc = getCurrentTrainerDocument(
						documents,
						docType,
						category.code,
					);
					return (
						<ChoiceRow
							key={docType}
							palette={palette}
							icon={FileText}
							tone={
								doc
									? DOC_STATUS[doc.status]?.tone || "muted"
									: "tint"
							}
							title={def?.label || docType}
							subtitle={
								doc?.status === "rejected" &&
								doc.rejection_reason
									? `Refusé : ${doc.rejection_reason}`
									: def?.description
							}
							trailing={
								<DocumentStatusChip
									palette={palette}
									status={doc?.status}
								/>
							}
							onPress={() =>
								router.push({
									pathname: "/trainerdocument",
									params: {
										type: docType,
										category: category.code,
										categoryLabel: category.label,
									},
								})
							}
							last={i === required.length - 1}
						/>
					);
				})}
			</FormSection>

			{!identityOk ? (
				<FormSection
					palette={palette}
					title='Aussi nécessaire'
					footer={
						<FieldNote palette={palette}>
							La pièce d'identité de votre profil candidat sert
							aussi pour toutes vos spécialités.
						</FieldNote>
					}>
					<ChoiceRow
						palette={palette}
						icon={IdCard}
						tone={
							identity.status
								? DOC_STATUS[identity.status]?.tone || "muted"
								: "tint"
						}
						title="Pièce d'identité"
						trailing={
							<DocumentStatusChip
								palette={palette}
								status={identity.status}
							/>
						}
						onPress={() => router.push("/iddocumentverification")}
						last
					/>
				</FormSection>
			) : null}
		</ScrollView>
	);
}
