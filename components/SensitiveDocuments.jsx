/**
 * Aperçu protégé des documents sensibles envoyés (pièce d'identité, sécurité
 * sociale) : masqués tant que Face ID / l'empreinte / le code du téléphone n'a
 * pas été validé (utils/sensitiveUnlock.js), puis affichés par une URL signée
 * courte, gardés en mémoire seulement (jamais sur le disque) et effacés au
 * reverrouillage.
 */
import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Modal,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EyeOff, ImageOff, Lock, ScanFace, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection } from "@/components/FormKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { getSignedStorageUrl } from "@/utils/signedStorageUrl";
import {
	getUnlockMethodLabel,
	lockSensitive,
	unlockSensitive,
	unlockButtonLabel,
	useAppActive,
	useSensitiveUnlocked,
} from "@/utils/sensitiveUnlock";

const SIGNED_URL_SECONDS = 120;
const fadeIn = FadeIn.duration(200).easing(Easing.out(Easing.cubic));

/**
 * @param {object} props
 * @param {object} props.palette
 * @param {{ key: string, label: string, url: string }[]} props.items fichiers à afficher
 * @param {string} [props.title]
 */
export default function SensitiveDocuments({
	palette,
	items,
	title = "Vos documents",
}) {
	const { accessToken } = useAuth();
	const insets = useSafeAreaInsets();
	const unlocked = useSensitiveUnlocked();
	// Caché aussi hors premier plan (aperçu du sélecteur d'apps)
	const appActive = useAppActive();
	const visible = unlocked && appActive;
	const [method, setMethod] = useState(null);
	const [urls, setUrls] = useState({}); // key → URL signée | null (échec)
	const [unlocking, setUnlocking] = useState(false);
	const [viewer, setViewer] = useState(null); // item affiché en grand

	const files = (items || []).filter((i) => i.url);

	useEffect(() => {
		getUnlockMethodLabel().then(setMethod);
	}, []);

	// URLs signées seulement une fois déverrouillé ; tout est effacé au reverrouillage
	useEffect(() => {
		if (!unlocked) {
			setUrls({});
			setViewer(null);
			Image.clearMemoryCache();
			return;
		}
		let cancelled = false;
		Promise.all(
			files.map((f) =>
				getSignedStorageUrl(accessToken, f.url, SIGNED_URL_SECONDS).catch(
					() => null,
				),
			),
		).then((signed) => {
			if (cancelled) return;
			setUrls(Object.fromEntries(files.map((f, i) => [f.key, signed[i]])));
		});
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [unlocked, accessToken, files.map((f) => f.url).join("|")]);

	if (!files.length) return null;

	const onUnlock = async () => {
		setUnlocking(true);
		await unlockSensitive("Afficher vos documents");
		setUnlocking(false);
	};

	const buttonLabel = unlocked
		? "Masquer les documents"
		: unlockButtonLabel("Afficher", method);

	return (
		<>
			<FormSection
				palette={palette}
				title={title}
				footer={
					unlocked
						? "Masqués à nouveau dans 5 minutes ou dès que vous quittez l'app."
						: method
							? `Protégés : ${method} est demandé pour les afficher.`
							: "Visibles par vous seul et par l'équipe WeSafe qui les vérifie."
				}>
				<View
					style={{
						flexDirection: "row",
						flexWrap: "wrap",
						gap: 12,
						padding: 12,
					}}>
					{files.map((f) => {
						const url = urls[f.key];
						return (
							<View
								key={f.key}
								style={{
									flexGrow: 1,
									flexBasis: files.length > 1 ? "40%" : "100%",
									gap: 6,
								}}>
								<Pressable
									disabled={!unlocked || !url}
									onPress={() => setViewer({ ...f, url })}
									accessibilityRole='button'
									accessibilityLabel={
										unlocked
											? `${f.label}, afficher en grand`
											: `${f.label}, masqué`
									}
									style={{
										aspectRatio: 4 / 3,
										borderRadius: 10,
										overflow: "hidden",
										backgroundColor: palette.muted20,
										alignItems: "center",
										justifyContent: "center",
									}}>
									{!visible ? (
										<Lock size={22} color={palette.muted} />
									) : url === undefined ? (
										<ActivityIndicator color={palette.muted} />
									) : url === null ? (
										<View style={{ alignItems: "center", gap: 4 }}>
											<ImageOff size={20} color={palette.muted} />
											<Text
												style={{
													fontSize: 12,
													color: palette.muted,
												}}>
												Aperçu indisponible
											</Text>
										</View>
									) : (
										<Animated.View
											entering={fadeIn}
											style={StyleSheet.absoluteFill}>
											<Image
												source={{ uri: url }}
												cachePolicy='memory'
												contentFit='cover'
												style={{ flex: 1 }}
												onError={() =>
													setUrls((u) => ({ ...u, [f.key]: null }))
												}
											/>
										</Animated.View>
									)}
								</Pressable>
								<Text
									style={{
										fontSize: 13,
										color: palette.muted,
										textAlign: "center",
									}}>
									{f.label}
								</Text>
							</View>
						);
					})}
				</View>
				<View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
					<PressableScale
						onPress={unlocked ? lockSensitive : onUnlock}
						disabled={unlocking}
						accessibilityRole='button'
						style={{
							height: 44,
							borderRadius: 12,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 8,
							backgroundColor: unlocked
								? palette.muted20
								: palette.tint20,
							opacity: unlocking ? 0.6 : 1,
						}}>
						{unlocked ? (
							<EyeOff size={18} color={palette.text} />
						) : (
							<ScanFace size={18} color={palette.tint} />
						)}
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_600SemiBold",
								color: unlocked ? palette.text : palette.tint,
							}}>
							{buttonLabel}
						</Text>
					</PressableScale>
				</View>
			</FormSection>

			{/* Affichage en grand */}
			<Modal
				visible={!!viewer && appActive}
				animationType='fade'
				presentationStyle='overFullScreen'
				transparent
				onRequestClose={() => setViewer(null)}>
				<View style={{ flex: 1, backgroundColor: "#000000" }}>
					{viewer?.url ? (
						<Image
							source={{ uri: viewer.url }}
							cachePolicy='memory'
							contentFit='contain'
							style={{ flex: 1 }}
							accessibilityLabel={viewer.label}
						/>
					) : null}
					<View
						style={{
							position: "absolute",
							top: insets.top + 8,
							left: 16,
							right: 16,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
						}}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							{viewer?.label}
						</Text>
						<Pressable
							onPress={() => setViewer(null)}
							hitSlop={12}
							accessibilityRole='button'
							accessibilityLabel='Fermer'
							style={{
								width: 36,
								height: 36,
								borderRadius: 18,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: "rgba(255,255,255,0.18)",
							}}>
							<X size={20} color='#FFFFFF' />
						</Pressable>
					</View>
				</View>
			</Modal>
		</>
	);
}
