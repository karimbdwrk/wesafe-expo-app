/**
 * Haut de l'écran « Mes formations » du candidat (trainingbookings) :
 * recyclages à prévoir (comme sur l'accueil) et accès au catalogue.
 * Les inscriptions suivent (CandidateBookingsList). L'Espace formateur
 * s'ouvre depuis le menu de l'avatar.
 */
import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import { Search } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection } from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import { RenewalBanner } from "@/components/TrainingsSuggestions";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { fetchPublicTrainings } from "@/utils/publicTrainings";
import { fetchRenewalAlerts } from "@/utils/candidateTrainings";

const TRAININGS_TAB = "/tabs/(tabs)/tab4";

const SectionLabel = ({ palette, children }) => (
	<Text
		accessibilityRole='header'
		style={{
			fontSize: 13,
			lineHeight: 18,
			letterSpacing: 0.4,
			fontFamily: "Inter_600SemiBold",
			color: palette.muted,
			textTransform: "uppercase",
		}}>
		{children}
	</Text>
);

export default function CandidateTrainingsHeader() {
	const router = useRouter();
	const { accessToken, user } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [alerts, setAlerts] = useState([]);
	const [trainings, setTrainings] = useState([]);

	useFocusEffect(
		useCallback(() => {
			if (!accessToken || !user?.id) return;
			let active = true;
			Promise.all([
				fetchRenewalAlerts(accessToken, user.id).catch((e) => {
					console.warn("Recyclages (Mes formations) :", e);
					return [];
				}),
				fetchPublicTrainings(accessToken).catch(() => []),
			]).then(([renewals, list]) => {
				if (!active) return;
				setAlerts(renewals);
				setTrainings(list);
			});
			return () => {
				active = false;
			};
		}, [accessToken, user?.id]),
	);

	return (
		<View style={{ gap: 12, marginBottom: 8 }}>
			{alerts.length > 0 && (
				<Animated.View entering={FadeIn.duration(200)} style={{ gap: 12 }}>
					<SectionLabel palette={palette}>Recyclage à prévoir</SectionLabel>
					{alerts.map((a) => (
						<RenewalBanner
							key={a.key}
							palette={palette}
							alert={a}
							categoryLabel={byCode[a.categoryCode]?.label}
							sessionsCount={
								trainings.filter((t) => t.category_code === a.categoryCode)
									.length
							}
							onPress={() =>
								router.push({
									pathname: "/trainings",
									params: { category: a.categoryCode },
								})
							}
						/>
					))}
				</Animated.View>
			)}

			<FormSection palette={palette}>
				<ChoiceRow
					palette={palette}
					icon={Search}
					title='Trouver une formation'
					subtitle='SSIAP, APS, SST… les sessions des centres'
					onPress={() => router.navigate(TRAININGS_TAB)}
					last
				/>
			</FormSection>
		</View>
	);
}
