/**
 * Section « Formations » de l'accueil candidat : les prochaines sessions
 * ouvertes (3 au plus), avec accès au catalogue. Masquée s'il n'y a rien.
 */
import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import { GraduationCap } from "lucide-react-native";

import { SectionHeader } from "@/components/HomeSection";
import TrainingCard from "@/components/TrainingCard";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { fetchPublicTrainings } from "@/utils/publicTrainings";

export default function TrainingsSuggestions() {
	const router = useRouter();
	const { accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);
	const [trainings, setTrainings] = useState([]);

	useFocusEffect(
		useCallback(() => {
			if (!accessToken) return;
			let active = true;
			fetchPublicTrainings(accessToken, { limit: 3 })
				.then((list) => active && setTrainings(list))
				.catch((e) => console.warn("Formations de l'accueil :", e));
			return () => {
				active = false;
			};
		}, [accessToken]),
	);

	if (!trainings.length) return null;

	return (
		<Animated.View
			entering={FadeIn.duration(200)}
			style={{ gap: 12, width: "100%" }}>
			<SectionHeader
				title='Formations'
				icon={GraduationCap}
				subtitle='Prochaines sessions des centres partenaires'
				onAction={() => router.push("/trainings")}
			/>
			<View style={{ gap: 12 }}>
				{trainings.map((t) => (
					<TrainingCard
						key={t.id}
						palette={palette}
						training={t}
						categoryLabel={byCode[t.category_code]?.label || ""}
						onPress={() =>
							router.push({
								pathname: "/training",
								params: { id: t.id },
							})
						}
					/>
				))}
			</View>
		</Animated.View>
	);
}
