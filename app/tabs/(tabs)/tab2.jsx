import React from "react";
import { View } from "react-native";

import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

import JobsList from "@/components/JobsList";

// Onglet « Toutes les offres » : la recherche, les filtres et la pagination
// sont entièrement gérés par JobsList.
export default function Tab2() {
	const { isDark } = useTheme();

	return (
		<View
			style={{
				flex: 1,
				backgroundColor: isDark
					? Colors.dark.background
					: Colors.light.background,
			}}>
			<JobsList pageNbr={1} itemsPerPage={10} isLastMinute={false} />
		</View>
	);
}
