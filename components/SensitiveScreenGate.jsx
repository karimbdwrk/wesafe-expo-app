/**
 * Écran protégé par Face ID / empreinte / code du téléphone
 * (utils/sensitiveUnlock.js) : contrats, signature, tampon, K-BIS, documents
 * pro. Usage : `export default withSensitiveGate(MonEcran, { … })`.
 *
 * - L'écran n'est monté qu'après le premier déverrouillage : rien n'est chargé
 *   (fichiers, URLs signées) avant.
 * - Reverrouillé ensuite (5 min, arrière-plan > 30 s), il reste monté sous un
 *   cache opaque : une saisie en cours n'est pas perdue.
 * - Caché dès que l'app quitte le premier plan (aperçu du sélecteur d'apps).
 * - Face ID est demandé à l'ouverture et au retour dans l'app.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { Lock, ScanFace } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	getUnlockMethodLabel,
	keepSensitiveUnlocked,
	unlockButtonLabel,
	unlockSensitive,
	useAppActive,
	useSensitiveUnlocked,
} from "@/utils/sensitiveUnlock";

const KEEP_ALIVE_MS = 60 * 1000;

function LockedCover({ palette, title, message, method, onUnlock, busy, compact }) {
	return (
		<Animated.View
			entering={FadeIn.duration(160).easing(Easing.out(Easing.cubic))}
			style={[
				StyleSheet.absoluteFill,
				{
					backgroundColor: palette.background,
					alignItems: "center",
					justifyContent: "center",
					paddingHorizontal: 32,
					gap: 14,
					zIndex: 1000,
					elevation: 1000,
				},
			]}>
			<View
				style={{
					width: 64,
					height: 64,
					borderRadius: 32,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.tint20,
				}}>
				<Lock size={28} color={palette.tint} />
			</View>
			{compact ? null : (
				<>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 20,
							lineHeight: 26,
							fontFamily: "Inter_700Bold",
							color: palette.text,
							textAlign: "center",
						}}>
						{title}
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						{message}
					</Text>
					<PressableScale
						onPress={onUnlock}
						disabled={busy}
						accessibilityRole='button'
						style={{
							marginTop: 6,
							height: 48,
							paddingHorizontal: 22,
							borderRadius: 24,
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
							backgroundColor: palette.tint,
							opacity: busy ? 0.6 : 1,
						}}>
						<ScanFace size={18} color='#FFFFFF' />
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							{unlockButtonLabel("Déverrouiller", method)}
						</Text>
					</PressableScale>
				</>
			)}
		</Animated.View>
	);
}

/**
 * @param {React.ComponentType} Screen
 * @param {object} [options]
 * @param {(auth: object) => boolean} [options.enabled] protection active (lue à
 *   l'ouverture de l'écran : envoyer un premier fichier ne verrouille pas l'écran)
 * @param {string} [options.title]
 * @param {string} [options.message]
 * @param {string} [options.prompt] texte de la fenêtre Face ID
 */
export function withSensitiveGate(Screen, options = {}) {
	const {
		enabled,
		title = "Contenu protégé",
		message = "Déverrouillez pour afficher ce contenu.",
		prompt = "Afficher vos documents",
	} = options;

	function SensitiveScreen(props) {
		const auth = useAuth();
		const { isDark } = useTheme();
		const palette = isDark ? Colors.dark : Colors.light;
		const [protectedScreen] = useState(() => (enabled ? !!enabled(auth) : true));
		const unlocked = useSensitiveUnlocked();
		const appActive = useAppActive();
		const [method, setMethod] = useState(null);
		const [busy, setBusy] = useState(false);
		const [mounted, setMounted] = useState(!protectedScreen || unlocked);
		const focused = useRef(false);
		// Valeurs à jour pour les rappels (focus, minuteries)
		const unlockedRef = useRef(unlocked);
		const activeRef = useRef(appActive);
		unlockedRef.current = unlocked;
		activeRef.current = appActive;

		useEffect(() => {
			if (unlocked) setMounted(true);
		}, [unlocked]);

		useEffect(() => {
			if (protectedScreen) getUnlockMethodLabel().then(setMethod);
		}, [protectedScreen]);

		const askUnlock = useCallback(async () => {
			setBusy(true);
			await unlockSensitive(prompt);
			setBusy(false);
		}, []);

		// Face ID à l'ouverture (et au retour sur l'écran) si verrouillé
		useFocusEffect(
			useCallback(() => {
				focused.current = true;
				if (protectedScreen && !unlockedRef.current && activeRef.current) {
					askUnlock();
				}
				return () => {
					focused.current = false;
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [protectedScreen]),
		);

		// Retour dans l'app après un reverrouillage : redemander
		const wasActive = useRef(appActive);
		useEffect(() => {
			if (
				appActive &&
				!wasActive.current &&
				protectedScreen &&
				focused.current &&
				!unlocked
			) {
				askUnlock();
			}
			wasActive.current = appActive;
		}, [appActive, unlocked, protectedScreen, askUnlock]);

		// Déverrouillage prolongé tant que l'écran reste ouvert
		useEffect(() => {
			if (!protectedScreen || !unlocked) return;
			const timer = setInterval(() => {
				if (focused.current) keepSensitiveUnlocked();
			}, KEEP_ALIVE_MS);
			return () => clearInterval(timer);
		}, [protectedScreen, unlocked]);

		if (!protectedScreen) return <Screen {...props} />;

		const covered = !unlocked || !appActive;
		return (
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				{mounted ? <Screen {...props} /> : null}
				{covered ? (
					<LockedCover
						palette={palette}
						title={title}
						message={message}
						method={method}
						onUnlock={askUnlock}
						busy={busy}
						compact={!appActive}
					/>
				) : null}
			</View>
		);
	}

	SensitiveScreen.displayName = `withSensitiveGate(${Screen.displayName || Screen.name || "Screen"})`;
	return SensitiveScreen;
}
