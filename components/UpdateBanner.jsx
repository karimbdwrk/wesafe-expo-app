import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import Animated, { Easing, FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Updates from "expo-updates";
import { RefreshCw, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import SwipeUpToDismiss from "@/components/SwipeUpToDismiss";
import PressableScale from "@/components/PressableScale";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

// Au retour dans l'app, nouvelle recherche au plus toutes les 30 minutes
const CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Bandeau « Nouvelle version disponible » : affiché quand une mise à jour OTA
 * est téléchargée (au lancement, ou au retour dans l'app), l'utilisateur
 * choisit quand redémarrer. Sans action, elle s'applique au prochain lancement.
 */
export default function UpdateBanner() {
	const { isUpdatePending, isRestarting } = Updates.useUpdates();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const [dismissed, setDismissed] = useState(false);
	const lastCheck = useRef(Date.now());

	// Le lancement cherche déjà (checkOnLaunch) ; ici, les sessions qui durent
	useEffect(() => {
		if (!Updates.isEnabled) return;
		const sub = AppState.addEventListener("change", async (state) => {
			if (state !== "active" || Date.now() - lastCheck.current < CHECK_INTERVAL_MS) return;
			lastCheck.current = Date.now();
			try {
				const { isAvailable } = await Updates.checkForUpdateAsync();
				if (isAvailable) {
					await Updates.fetchUpdateAsync();
					setDismissed(false);
				}
			} catch (e) {
				// Hors ligne, serveur injoignable : on réessaiera plus tard
			}
		});
		return () => sub.remove();
	}, []);

	if (!Updates.isEnabled || !isUpdatePending || dismissed || isRestarting) return null;

	return (
		<Animated.View
			// Entrée sobre, sans rebond (ease-out)
			entering={FadeInUp.duration(280).easing(Easing.out(Easing.cubic))}
			exiting={FadeOutUp.duration(180).easing(Easing.in(Easing.cubic))}
			pointerEvents='box-none'
			style={{
				position: "absolute",
				top: insets.top + 8,
				left: 12,
				right: 12,
				zIndex: 1000,
			}}>
			<SwipeUpToDismiss onDismiss={() => setDismissed(true)}>
				<View
					accessibilityRole='alert'
					accessibilityHint='Balayez vers le haut pour la masquer'
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						paddingVertical: 10,
						paddingLeft: 12,
						paddingRight: 8,
						borderRadius: 16,
						backgroundColor: palette.cardBackground,
						borderWidth: 1,
						borderColor: palette.border,
						shadowColor: "#000000",
						shadowOffset: { width: 0, height: 8 },
						shadowOpacity: isDark ? 0.4 : 0.12,
						shadowRadius: 24,
						elevation: 8,
					}}>
					<View
						style={{
							width: 36,
							height: 36,
							borderRadius: 10,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.tint20,
						}}>
						<RefreshCw size={18} color={palette.tint} />
					</View>
					<View style={{ flex: 1 }}>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 20,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							Nouvelle version disponible
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
							Redémarrez pour l'appliquer.
						</Text>
					</View>
					<PressableScale
						onPress={() => Updates.reloadAsync().catch(() => {})}
						accessibilityRole='button'
						accessibilityLabel="Redémarrer l'app"
						style={{
							height: 36,
							paddingHorizontal: 14,
							borderRadius: 10,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.tint,
						}}>
						<Text
							style={{
								fontSize: 14,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							Redémarrer
						</Text>
					</PressableScale>
					<Pressable
						onPress={() => setDismissed(true)}
						accessibilityRole='button'
						accessibilityLabel='Plus tard'
						hitSlop={8}
						style={({ pressed }) => ({
							width: 32,
							height: 32,
							borderRadius: 16,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: pressed ? palette.muted20 : "transparent",
						})}>
						<X size={18} color={palette.muted} />
					</Pressable>
				</View>
			</SwipeUpToDismiss>
		</Animated.View>
	);
}
