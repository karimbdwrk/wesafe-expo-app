import React from "react";
import { View } from "react-native";
import { Zap } from "lucide-react-native";

import JobsList from "../components/JobsList";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

/** Introduction au-dessus de la liste : ce que sont les offres Last Minute. */
const LastMinuteIntro = () => {
	const { isDark } = useTheme();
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
					Ces offres démarrent très bientôt : postulez sans attendre.
				</Text>
			</View>
		</View>
	);
};

const LastMinuteScreen = () => {
	return (
		<JobsList
			pageNbr={1}
			itemsPerPage={5}
			isLastMinute={true}
			header={<LastMinuteIntro />}
		/>
	);
};

export default LastMinuteScreen;
