/**
 * Choix d'une spécialité à faire vérifier, groupée par famille de formation.
 * Rien n'est enregistré ici : la demande de vérification est créée au premier
 * document envoyé pour la catégorie (trainerdocument).
 */
import React from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GraduationCap } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection } from "@/components/FormKit";
import { ChoiceRow, DocumentStatusChip } from "@/components/DocumentKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINING_FAMILIES,
	getTrainerRequirements,
	getTrainerSpecialityState,
	toTrainerSpecialties,
} from "@/constants/trainingRequirements";
import { useTrainingCategories } from "@/utils/trainingCategories";

export default function TrainerCategoryPicker() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { accessToken, userTrainer } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { categories, byCode, loading, error } =
		useTrainingCategories(accessToken);

	const added = new Set(
		(userTrainer?.trainer_category_status || []).map(
			(s) => s.category_code,
		),
	);

	if (loading) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.background,
				}}>
				<ActivityIndicator color={palette.tint} />
			</View>
		);
	}

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 20,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 28,
			}}>
			<Text
				style={{
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
				}}>
				Choisissez une formation que vous dispensez. Nous vous
				indiquerons les justificatifs à envoyer pour la faire vérifier.
			</Text>

			{error ? (
				<FieldNote palette={palette} tone='danger'>
					Impossible de charger les formations. Vérifiez votre
					connexion puis réessayez.
				</FieldNote>
			) : null}

			{TRAINING_FAMILIES.map((family) => {
				// Catégories aux justificatifs identiques regroupées (SST et MAC SST…)
				const items = toTrainerSpecialties(
					categories.filter((c) => c.family === family.code),
					byCode,
				);
				if (!items.length) return null;
				return (
					<FormSection
						key={family.code}
						palette={palette}
						title={family.label}>
						{items.map((category, i) => {
							const isAdded = added.has(category.code);
							const count =
								getTrainerRequirements(category).length;
							return (
								<ChoiceRow
									key={category.code}
									palette={palette}
									icon={GraduationCap}
									tone={isAdded ? "muted" : "tint"}
									title={category.label}
									subtitle={
										isAdded
											? null
											: `${count} justificatif${count > 1 ? "s" : ""}`
									}
									trailing={
										isAdded ? (
											<DocumentStatusChip
												palette={palette}
												status={
													getTrainerSpecialityState(
														userTrainer,
														category,
													).status
												}
											/>
										) : undefined
									}
									onPress={() =>
										router.replace({
											pathname: "/trainercategory",
											params: { code: category.code },
										})
									}
									last={i === items.length - 1}
								/>
							);
						})}
					</FormSection>
				);
			})}
		</ScrollView>
	);
}
