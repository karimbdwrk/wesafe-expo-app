import React, { useState } from "react";
import { Pressable } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { AlertCircle, CheckCircle, Download, Info } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const short = (id) => (id ? String(id).slice(0, 8) : "");

const formatDate = (date) => {
	if (!date) return "";
	const d = new Date(date);
	const pad = (n) => String(n).padStart(2, "0");
	return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Code exécuté : build intégré ou mise à jour OTA (identifiant, date). */
const describeLaunch = () => {
	if (!Updates.isEnabled) return "Mises à jour désactivées";
	if (Updates.isEmergencyLaunch) return "Lancement de secours (build intégré)";
	if (Updates.isEmbeddedLaunch || !Updates.updateId) return "Build intégré";
	return `Mise à jour ${short(Updates.updateId)} du ${formatDate(Updates.createdAt)}`;
};

/**
 * Pied de page des Paramètres : version de l'app et code exécuté (build ou
 * mise à jour OTA), pour vérifier qu'une mise à jour publiée est arrivée.
 * Un appui cherche une mise à jour, la télécharge et relance l'app.
 */
export default function AppVersionInfo() {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const toast = useToast();
	const [checking, setChecking] = useState(false);

	const appVersion = Constants.expoConfig?.version;
	const details = [
		describeLaunch(),
		Updates.channel,
		Updates.runtimeVersion && `runtime ${short(Updates.runtimeVersion)}`,
	]
		.filter(Boolean)
		.join(" · ");

	const notify = (icon, color, title, description) =>
		toast.show({
			placement: "top",
			render: ({ id }) => (
				<CustomToast
					id={id}
					icon={icon}
					color={color}
					title={title}
					description={description}
				/>
			),
		});

	const checkNow = async () => {
		if (checking) return;
		if (!Updates.isEnabled) {
			notify(Info, palette.info, "Mises à jour désactivées", "Version de développement.");
			return;
		}
		setChecking(true);
		try {
			const result = await Updates.checkForUpdateAsync();
			if (!result.isAvailable) {
				notify(CheckCircle, palette.success, "L'app est à jour", details);
				return;
			}
			notify(Download, palette.tint, "Mise à jour trouvée", "Téléchargement puis redémarrage…");
			await Updates.fetchUpdateAsync();
			await Updates.reloadAsync();
		} catch (e) {
			notify(
				AlertCircle,
				palette.danger,
				"Échec de la mise à jour",
				e?.message || String(e),
			);
		} finally {
			setChecking(false);
		}
	};

	if (!appVersion) return null;

	return (
		<Pressable
			onPress={checkNow}
			accessibilityRole='button'
			accessibilityHint='Recherche une mise à jour'
			style={({ pressed }) => ({ opacity: pressed || checking ? 0.5 : 1 })}>
			<Text
				style={{
					textAlign: "center",
					fontSize: 13,
					lineHeight: 18,
					color: palette.muted,
				}}>
				WeSafe Recruitment · Version {appVersion}
			</Text>
			<Text
				selectable
				style={{
					textAlign: "center",
					fontSize: 12,
					lineHeight: 17,
					color: palette.muted,
				}}>
				{checking ? "Recherche d'une mise à jour…" : details}
			</Text>
		</Pressable>
	);
}
