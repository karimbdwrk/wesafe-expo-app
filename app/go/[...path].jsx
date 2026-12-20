/**
 * Lien d'un email ouvert dans l'app : https://wesafeapp.fr/go/<cible>[/<id>]
 * (lien universel iOS / App Link Android). Redirige vers l'écran du rôle
 * connecté (utils/goLinks.js). Non connecté : _layout garde le lien et le
 * rouvre après la connexion.
 */
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { goLinkRoute, notificationRoute } from "@/utils/goLinks";

export default function GoLinkScreen() {
	const { path } = useLocalSearchParams();
	const router = useRouter();
	const { user, role, loading } = useAuth();
	const { getById } = useDataContext();
	const { isDark } = useTheme();
	const done = useRef(false);

	useEffect(() => {
		if (loading || !user || !role || role === "unknown" || done.current) return;
		done.current = true;
		const segments = (Array.isArray(path) ? path : [path]).filter(Boolean);

		(async () => {
			let target;
			if (segments[0] === "notification" && segments[1]) {
				try {
					const n = await getById(
						"notifications",
						segments[1],
						"type,entity_type,entity_id,metadata",
					);
					target = notificationRoute(n);
				} catch {
					target = notificationRoute(null);
				}
			} else {
				target = goLinkRoute(segments, role);
			}

			// Ouvert depuis l'extérieur : l'accueil reste dessous pour le retour
			if (router.canGoBack()) router.replace(target);
			else {
				router.replace("/tabs/(tabs)");
				if (target.pathname !== "/tabs/(tabs)") setTimeout(() => router.push(target), 300);
			}
		})();
	}, [loading, user, role, path]);

	return (
		<View
			style={{
				flex: 1,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: isDark ? Colors.dark.background : Colors.light.background,
			}}>
			<Stack.Screen options={{ headerShown: false }} />
			<ActivityIndicator color={isDark ? Colors.dark.tint : Colors.light.tint} />
		</View>
	);
}
