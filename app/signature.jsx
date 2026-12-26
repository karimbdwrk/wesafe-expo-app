import React, { useState, useEffect, useCallback } from "react";
import useRejectionReason, { describeWithReason } from "@/hooks/useRejectionReason";
import { signedOrOriginal } from "@/utils/signedStorageUrl";
import Constants from "expo-constants";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ScrollView, View, Image as RNImage } from "react-native";
import axios from "axios";
import { decode } from "base64-arraybuffer";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import {
	PenTool,
	X,
	Clock,
	ShieldCheck,
	AlertCircle,
	Lightbulb,
	Lock,
} from "lucide-react-native";
import PressableScale from "@/components/PressableScale";
import { FormSection, FieldNote, PrimaryButton } from "@/components/FormKit";
import SignatureCapture from "@/components/SignatureCapture";

import { useAuth } from "@/context/AuthContext";
import { useImage } from "@/context/ImageContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const BUCKET_NAME = "signatures";
const STORAGE_URL = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}`;

/** Présentation de chaque statut de validation de la signature. */
const STATUS_CONFIG = {
	verified: {
		tone: "success",
		icon: ShieldCheck,
		title: "Signature validée",
		description:
			"Elle est utilisée pour signer vos contrats et ne peut plus être modifiée.",
	},
	pending: {
		tone: "warning",
		icon: Clock,
		title: "Validation en cours",
		description:
			"Notre équipe vérifie votre signature. Vous serez notifié dès qu'elle sera validée.",
	},
	rejected: {
		tone: "danger",
		icon: AlertCircle,
		title: "Signature refusée",
		description:
			"Votre signature n'a pas pu être validée. Dessinez-en une nouvelle.",
	},
};

/** Bandeau de statut : pastille colorée, titre et explication. */
const StatusHero = ({ palette, status, reason }) => {
	const config = STATUS_CONFIG[status];
	const description = describeWithReason(config.description, status, reason);
	if (!config) return null;
	const StatusIcon = config.icon;
	return (
		<View
			accessible
			accessibilityLabel={`${config.title}. ${description}`}
			style={{ alignItems: "center", paddingHorizontal: 12 }}>
			<View
				style={{
					width: 64,
					height: 64,
					borderRadius: 32,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette[`${config.tone}20`],
				}}>
				<StatusIcon size={30} color={palette[config.tone]} />
			</View>
			<Text
				style={{
					marginTop: 14,
					fontSize: 22,
					lineHeight: 28,
					letterSpacing: -0.3,
					fontFamily: "Inter_700Bold",
					color: palette.text,
					textAlign: "center",
				}}>
				{config.title}
			</Text>
			<Text
				style={{
					marginTop: 6,
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
					textAlign: "center",
				}}>
				{description}
			</Text>
		</View>
	);
};

const SignatureScreen = () => {
	const { setSignature, signature } = useImage();
	const {
		user,
		accessToken,
		loadUserData,
		userProfile,
		userCompany,
		refreshUser,
	} = useAuth();
	const { update, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const bg = isDark ? Colors.dark.background : Colors.light.background;
	const cardBg = isDark
		? Colors.dark.cardBackground
		: Colors.light.cardBackground;
	const border = isDark ? Colors.dark.border : Colors.light.border;
	const textPrimary = isDark ? Colors.dark.text : Colors.light.text;
	const muted = isDark ? Colors.dark.muted : Colors.light.muted;
	const tint = isDark ? Colors.dark.tint : Colors.light.tint;
	const tint20 = isDark ? Colors.dark.tint20 : Colors.light.tint20;
	const success = isDark ? Colors.dark.success : Colors.light.success;
	const success20 = isDark ? Colors.dark.success20 : Colors.light.success20;
	const warning = isDark ? Colors.dark.warning : Colors.light.warning;
	const warning20 = isDark ? Colors.dark.warning20 : Colors.light.warning20;
	const danger = isDark ? Colors.dark.danger : Colors.light.danger;
	const danger20 = isDark ? Colors.dark.danger20 : Colors.light.danger20;

	const { signatureUrl, isPro, type } = useLocalSearchParams();

	const [signatureImg, setSignatureImg] = useState(
		signatureUrl ??
			userProfile?.signature_url ??
			userCompany?.signature_url ??
			null,
	);
	const [signatureStatus, setSignatureStatus] = useState(
		userProfile?.signature_status ?? userCompany?.signature_status ?? null,
	);
	const [showActionsheet, setShowActionsheet] = useState(false);
	// Garde l'URL uploadée localement pour éviter qu'un refresh du contexte
	// ne réécrive avec l'ancien param de navigation
	const uploadedUrlRef = React.useRef(null);

	const rejectionReason = useRejectionReason({
		// Candidat : profile_sensitive ; entreprise : company_review_reasons
		table: userProfile ? "profile_sensitive" : "company_review_reasons",
		column: "signature_rejection_reason",
		id: user?.id,
		status: signatureStatus,
		accessToken,
	});

	const canEdit = signatureStatus !== "verified";

	// Aperçu : lien temporaire (bucket privé) ; une image base64 reste telle quelle
	const [signatureSrc, setSignatureSrc] = useState(null);
	useEffect(() => {
		let active = true;
		signedOrOriginal(accessToken, signatureImg).then(
			(url) => active && setSignatureSrc(url),
		);
		return () => {
			active = false;
		};
	}, [signatureImg, accessToken]);

	// Lire les nouvelles valeurs après chaque refresh du contexte
	useEffect(() => {
		// Si on vient de faire un upload, ne pas laisser le param stale écraser
		if (uploadedUrlRef.current) {
			setSignatureImg(uploadedUrlRef.current);
			setSignatureStatus(
				userProfile?.signature_status ??
					userCompany?.signature_status ??
					null,
			);
			return;
		}
		if (signatureUrl) {
			setSignatureImg(signatureUrl);
		} else {
			setSignatureImg(
				userProfile?.signature_url ??
					userCompany?.signature_url ??
					null,
			);
		}
		setSignatureStatus(
			userProfile?.signature_status ??
				userCompany?.signature_status ??
				null,
		);
	}, [userProfile, userCompany, signatureUrl]);

	// Recharger depuis Supabase à chaque fois qu'on arrive sur le screen
	useFocusEffect(
		useCallback(() => {
			refreshUser();
		}, []),
	);

	const handleSaveSign = (signature) => {
		setSignatureImg(signature);
		setSignature(signature);
	};

	useEffect(() => {
		signature && handleUpload(signature);
	}, [signature]);

	const handleUpload = async (signatureBase64) => {
		try {
			const bucket = "signatures";
			const fileName = `${user.id}-${Date.now()}.png`;
			const filePath = `${bucket}/${fileName}`;

			// Strip the base64 header
			const base64Data = signatureBase64.replace(
				/^data:image\/\w+;base64,/,
				"",
			);

			// Convert base64 to ArrayBuffer (works in React Native)
			const arrayBuffer = decode(base64Data);

			const response = await fetch(
				`${SUPABASE_URL}/storage/v1/object/${filePath}`,
				{
					method: "POST",
					headers: {
						"Content-Type": "image/png",
						Authorization: `Bearer ${accessToken}`,
						apikey: SUPABASE_API_KEY,
					},
					body: arrayBuffer,
				},
			);

			if (!response.ok) {
				const errorText = await response.text();
				throw new Error(
					`Upload failed: ${response.status} - ${errorText}`,
				);
			}

			const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${filePath}`;

			// Déterminer la bonne table si le param `type` n'est pas passé
			const table = type ?? (userCompany ? "companies" : "profiles");

			await update(table, user.id, {
				signature_url: publicUrl,
				signature_status: "pending",
			});
			// Mettre à jour l'aperçu immédiatement avec la nouvelle URL
			uploadedUrlRef.current = publicUrl;
			setSignatureImg(publicUrl);
			setSignatureStatus("pending");
			trackActivity(
				signatureImg ? "signature_updated" : "signature_created",
			);
			loadUserData(user.id, accessToken);
			setSignature(null);

			console.log("✅ Upload successful:", publicUrl);
		} catch (error) {
			console.error("❌ Upload error:", error.message || error);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const footerHeight = 52 + 12 + Math.max(insets.bottom, 16);

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: canEdit ? footerHeight + 24 : 40,
				}}>
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{ gap: 28 }}>
					{/* === Statut ou introduction === */}
					{signatureImg && STATUS_CONFIG[signatureStatus] ? (
						<StatusHero
							palette={palette}
							status={signatureStatus}
							reason={rejectionReason}
						/>
					) : (
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								marginHorizontal: 4,
							}}>
							Dessinez votre signature une fois : elle sera
							apposée sur vos contrats électroniques.
						</Text>
					)}

					{/* === Aperçu === */}
					<FormSection
						palette={palette}
						title='Votre signature'
						footer={
							signatureImg ? (
								<FieldNote
									palette={palette}
									icon={Lock}
									tone={
										signatureStatus === "verified"
											? "success"
											: "muted"
									}>
									{signatureStatus === "verified"
										? "Signature validée, elle ne peut plus être modifiée."
										: "Une fois validée, votre signature ne pourra plus être modifiée."}
								</FieldNote>
							) : null
						}>
						{signatureImg ? (
							<View
								accessible
								accessibilityRole='image'
								accessibilityLabel='Aperçu de votre signature'
								style={{
									height: 180,
									margin: 12,
									borderRadius: 8,
									padding: 12,
									backgroundColor: "#FFFFFF",
								}}>
								<RNImage
									source={{ uri: signatureSrc || signatureImg }}
									style={{ width: "100%", height: "100%" }}
									resizeMode='contain'
								/>
							</View>
						) : (
							<PressableScale
								onPress={() => setShowActionsheet(true)}
								accessibilityRole='button'
								accessibilityLabel='Créer ma signature'
								style={{
									height: 180,
									margin: 12,
									borderRadius: 8,
									borderWidth: 1.5,
									borderStyle: "dashed",
									borderColor: palette.border,
									alignItems: "center",
									justifyContent: "center",
									gap: 10,
								}}>
								<View
									style={{
										width: 48,
										height: 48,
										borderRadius: 24,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.tint20,
									}}>
									<PenTool size={22} color={palette.tint} />
								</View>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_500Medium",
										color: palette.muted,
									}}>
									Aucune signature pour le moment
								</Text>
							</PressableScale>
						)}
					</FormSection>

					{/* === À propos === */}
					<View
						style={{
							flexDirection: "row",
							gap: 10,
							padding: 16,
							borderRadius: 12,
							backgroundColor: palette.tint20,
						}}>
						<Lightbulb
							size={16}
							color={palette.tint}
							style={{ marginTop: 2 }}
						/>
						<View style={{ flex: 1, gap: 4 }}>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								À propos de la signature
							</Text>
							<Text
								style={{
									fontSize: 14,
									lineHeight: 20,
									color: palette.muted,
								}}>
								Votre signature électronique sert à signer vos
								documents officiels et vos contrats. Elle a la
								même valeur juridique qu'une signature
								manuscrite.
							</Text>
						</View>
					</View>
				</Animated.View>
			</ScrollView>

			{/* Action principale fixe */}
			{canEdit && (
				<View
					style={{
						position: "absolute",
						bottom: 0,
						left: 0,
						right: 0,
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: Math.max(insets.bottom, 16),
						backgroundColor: palette.background,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					<PrimaryButton
						palette={palette}
						label={
							signatureImg
								? "Refaire ma signature"
								: "Créer ma signature"
						}
						onPress={() => setShowActionsheet(true)}
					/>
				</View>
			)}

			{/* Feuille de dessin */}
			<Actionsheet
				isOpen={showActionsheet}
				onClose={() => setShowActionsheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.background,
						borderWidth: 0,
						paddingHorizontal: 0,
						paddingBottom: Math.max(insets.bottom, 16),
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator
							style={{ backgroundColor: palette.border }}
						/>
					</ActionsheetDragIndicatorWrapper>

					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							gap: 16,
						}}>
						{/* En-tête : titre, consigne, fermer */}
						<View
							style={{
								flexDirection: "row",
								alignItems: "flex-start",
								gap: 12,
								paddingTop: 4,
							}}>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									accessibilityRole='header'
									style={{
										fontSize: 20,
										lineHeight: 26,
										letterSpacing: -0.2,
										fontFamily: "Inter_700Bold",
										color: palette.text,
									}}>
									{signatureImg
										? "Nouvelle signature"
										: "Votre signature"}
								</Text>
								<Text
									style={{
										fontSize: 14,
										lineHeight: 20,
										color: palette.muted,
									}}>
									Signez sur la ligne, comme sur un document
									papier.
								</Text>
							</View>
							<PressableScale
								onPress={() => setShowActionsheet(false)}
								pressedScale={0.9}
								hitSlop={8}
								accessibilityRole='button'
								accessibilityLabel='Fermer'
								style={{
									width: 32,
									height: 32,
									borderRadius: 16,
									backgroundColor: palette.muted20,
									justifyContent: "center",
									alignItems: "center",
								}}>
								<X size={18} color={palette.text} />
							</PressableScale>
						</View>

						<SignatureCapture
							onSave={(sig) => {
								handleSaveSign(sig);
								setShowActionsheet(false);
							}}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</View>
	);
};

// Signature enregistrée : protégée (rien à protéger avant le premier envoi)
export default withSensitiveGate(SignatureScreen, {
	enabled: (auth) =>
		!!(auth.userProfile?.signature_url || auth.userCompany?.signature_url),
	title: "Signature protégée",
	message: "Déverrouillez pour afficher ou modifier votre signature.",
	prompt: "Afficher votre signature",
});
