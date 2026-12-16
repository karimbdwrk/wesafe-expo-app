import React from "react";
import { View } from "react-native";
import { Zap } from "lucide-react-native";

import JobsList from "@/components/JobsList";
import { useAuth } from "@/context/AuthContext";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

/** Introduction au-dessus de la liste : ce que sont les offres Last Minute. */
const LastMinuteIntro = () => {
	const { isDark } = useTheme();
	const { role } = useAuth();
	const palette = isDark ? Colors.dark : Colors.light;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				padding: 16,
				marginTop: 8,
				marginBottom: 16,
				borderRadius: 12,
				backgroundColor: palette.warning20,
			}}>
			<View
				style={{
					width: 36,
					height: 36,
					borderRadius: 18,
					backgroundColor: palette.warning,
					alignItems: "center",
					justifyContent: "center",
				}}>
				<Zap size={18} color='#FFFFFF' fill='#FFFFFF' />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					accessibilityRole='header'
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					Missions à pourvoir en urgence
				</Text>
				<Text
					style={{
						fontSize: 14,
						lineHeight: 19,
						color: palette.muted,
					}}>
					{role === "pro"
						? "Ces offres démarrent très bientôt : les missions urgentes publiées sur WeSafe."
						: "Ces offres démarrent très bientôt : postulez sans attendre."}
				</Text>
			</View>
		</View>
	);
};

/**
 * Liste des offres Last Minute, affichée dans l'onglet « Last Minute » et
 * dans l'écran empilé /lastminute. `inTab` : la barre d'onglets gère déjà
 * la zone sûre du bas, la pagination n'a pas besoin de marge en plus.
 */
const LastMinuteList = ({ inTab = false }) => {
	return (
		<JobsList
			pageNbr={1}
			itemsPerPage={5}
			isLastMinute={true}
			bottomInset={!inTab}
			header={<LastMinuteIntro />}
		/>
	);
};

export default LastMinuteList;
