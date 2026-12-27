import { useEffect, useRef, useState, useCallback } from "react";
import useRejectionReason, { describeWithReason } from "@/hooks/useRejectionReason";
import { useRouter, useFocusEffect } from "expo-router";
import {
	ScrollView,
	Alert,
	Modal,
	View,
	Pressable,
	StyleSheet,
	ActivityIndicator,
	Image as RNImage,
	useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import axios from "axios";
import Constants from "expo-constants";
import { CameraView, useCameraPermissions } from "expo-camera";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import {
	Stamp,
	Camera,
	Images,
	Clock,
	ShieldCheck,
	AlertCircle,
	X,
	Lightbulb,
	Lock,
	ChevronRight,
} from "lucide-react-native";

import PressableScale from "@/components/PressableScale";
import { FormSection, FieldNote, PrimaryButton } from "@/components/FormKit";
import CropPreview from "@/components/CropPreview";
import StampPreview from "@/components/StampPreview";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { STAMP_TAKE_PHOTO, STAMP_PICK_GALLERY } from "@/utils/activityEvents";
import { signedOrOriginal } from "@/utils/signedStorageUrl";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const BUCKET_NAME = "stamps";

// Voile de la caméra (l'interface caméra reste sombre quel que soit le thème)
const CAMERA_OVERLAY = "rgba(0,0,0,0.58)";
const GLASS = "rgba(0,0,0,0.45)";

/** Présentation de chaque statut de validation du tampon. */
const STATUS_CONFIG = {
	verified: {
		tone: "success",
		icon: ShieldCheck,
		title: "Tampon validé",
		description:
			"Il est apposé sur vos contrats et ne peut plus être modifié.",
	},
	pending: {
		tone: "warning",
		icon: Clock,
		title: "Validation en cours",
		description:
			"Notre équipe vérifie votre tampon. Vous serez notifié dès qu'il sera validé.",
	},
	rejected: {
		tone: "danger",
		icon: AlertCircle,
		title: "Tampon refusé",
		description:
			"Votre tampon n'a pas pu être validé. Envoyez une nouvelle photo, nette et bien éclairée.",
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

/** Ligne d'action : pastille d'icône, titre, sous-titre, chevron. */
const SourceRow = ({
	palette,
	icon: IconCmp,
	title,
	subtitle,
	onPress,
	disabled,
	last,
}) => (
	<View>
		<Pressable
			onPress={onPress}
			disabled={disabled}
			accessibilityRole='button'
			accessibilityState={{ disabled }}
			style={({ pressed }) => ({
				opacity: disabled ? 0.4 : 1,
				backgroundColor: pressed ? palette.muted20 : "transparent",
			})}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					minHeight: 60,
					paddingHorizontal: 16,
					paddingVertical: 10,
				}}>
				<View
					style={{
						width: 36,
						height: 36,
						borderRadius: 8,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.tint20,
					}}>
					<IconCmp size={18} color={palette.tint} />
				</View>
				<View style={{ flex: 1 }}>
					<Text
						style={{
							fontSize: 16,
							lineHeight: 21,
							color: palette.text,
						}}>
						{title}
					</Text>
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{subtitle}
					</Text>
				</View>
				<ChevronRight size={18} color={palette.muted} />
			</View>
		</Pressable>
		{!last && (
			<View
				style={{
					height: 1,
					marginLeft: 16 + 36 + 12,
					backgroundColor: palette.border,
				}}
			/>
		)}
	</View>
);

const StampScreen = () => {
	const { user, userCompany, refreshUser, accessToken } = useAuth();
	const { isDark } = useTheme();
	const { update, trackActivity } = useDataContext();
	const router = useRouter();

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

	const [showCameraModal, setShowCameraModal] = useState(false);
	// Caméra montée seulement une fois la fenêtre ouverte : montée pendant
	// l'animation, l'aperçu iOS garde une taille fausse (moitié d'écran, cadre décalé)
	const [modalShown, setModalShown] = useState(false);
	const [rawPhoto, setRawPhoto] = useState(null);
	// Photo recadrée en attente de réglage du seuil (StampPreview)
	const [croppedUri, setCroppedUri] = useState(null);
	const [pickSource, setPickSource] = useState(null);
	const [pendingReopenGallery, setPendingReopenGallery] = useState(false);
	const [facing, setFacing] = useState("back");
	const [cameraPermission, requestCameraPermission] = useCameraPermissions();
	const cameraRef = useRef(null);
	// Taille de la zone d'aperçu caméra (pour faire correspondre le cadre à la photo)
	const [previewSize, setPreviewSize] = useState(null);
	const { width: screenWidth } = useWindowDimensions();
	const [uploading, setUploading] = useState(false);
	const [stampStatus, setStampStatus] = useState(null);
	const rejectionReason = useRejectionReason({
		table: "company_review_reasons",
		column: "stamp_rejection_reason",
		id: user?.id,
		status: stampStatus,
		accessToken,
	});
	const canEdit = stampStatus !== "verified";

	// useEffect(() => {
	// 	console.log("userCompany stamp url:", userCompany?.stamp_url);
	// }, [userCompany]);

	useFocusEffect(
		useCallback(() => {
			refreshUser();
		}, []),
	);

	useEffect(() => {
		setStampStatus(userCompany?.stamp_status ?? null);
	}, [userCompany]);

	const uploadToSupabase = async (filepath) => {
		setUploading(true);
		try {
			const formData = new FormData();
			let filename = filepath.split("/").pop();
			let match = /\.(\w+)$/.exec(filename);
			let type = match ? `image/${match[1]}` : `image`;
			formData.append("files", { uri: filepath, name: filename, type });

			const response = await axios.post(
				`${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${filename}`,
				formData,
				{
					headers: {
						"Content-Type": "multipart/form-data",
						Authorization: `Bearer ${accessToken}`,
						apikey: SUPABASE_API_KEY,
					},
				},
			);

			const publicUrl = `${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${filename}`;
			await update("companies", user.id, {
				stamp_url: publicUrl,
				stamp_status: "pending",
			});
			setStampStatus("pending");

			await refreshUser();
			Alert.alert("Succès", "Le tampon a été mis à jour avec succès !");
		} catch (error) {
			console.error("Error upload:", error);
			Alert.alert("Erreur", "Échec de l'envoi du tampon");
		} finally {
			setUploading(false);
		}
	};

	const handleTakePhoto = async () => {
		trackActivity(STAMP_TAKE_PHOTO);
		if (!cameraPermission?.granted) {
			const { granted } = await requestCameraPermission();
			if (!granted) {
				Alert.alert(
					"Permission requise",
					"L'accès à la caméra est nécessaire",
				);
				return;
			}
		}
		setPickSource("camera");
		setRawPhoto(null);
		setShowCameraModal(true);
	};

	const captureDocument = async () => {
		if (!cameraRef.current) return;
		try {
			const photo = await cameraRef.current.takePictureAsync({
				quality: 1,
			});
			// L'aperçu affiche la photo en mode "cover" : on calcule la largeur
			// (en pixels photo) de la zone visible dans le cadre guide, centré dans l'aperçu
			let initialCropWidth;
			if (previewSize && photo.width && photo.height) {
				const previewScale = Math.max(
					previewSize.width / photo.width,
					previewSize.height / photo.height,
				);
				initialCropWidth =
					Math.round(screenWidth * 0.88) / previewScale;
			}
			setRawPhoto({
				uri: photo.uri,
				width: photo.width,
				height: photo.height,
				initialCropWidth,
			});
		} catch (e) {
			console.error("Capture error:", e);
		}
	};

	// Retour à la source : caméra (dans le modal) ou réouverture de la galerie
	const restartCapture = () => {
		setRawPhoto(null);
		setCroppedUri(null);
		if (pickSource === "gallery") {
			setPendingReopenGallery(true);
			setShowCameraModal(false);
		}
	};

	const closeCaptureModal = () => {
		setRawPhoto(null);
		setCroppedUri(null);
		setShowCameraModal(false);
		setModalShown(false);
	};

	const handlePickFromGallery = async () => {
		trackActivity(STAMP_PICK_GALLERY);
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			Alert.alert(
				"Permission requise",
				"L'accès à la galerie est nécessaire",
			);
			return;
		}

		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: false,
			quality: 1,
		});

		if (!result.canceled && result.assets?.[0]) {
			const asset = result.assets[0];
			setRawPhoto({
				uri: asset.uri,
				width: asset.width,
				height: asset.height,
			});
			setPickSource("gallery");
			setShowCameraModal(true);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const stampUrl = userCompany?.stamp_url;
	// Aperçu : lien temporaire (bucket privé)
	const [stampSrc, setStampSrc] = useState(null);
	useEffect(() => {
		let active = true;
		signedOrOriginal(accessToken, stampUrl).then(
			(url) => active && setStampSrc(url),
		);
		return () => {
			active = false;
		};
	}, [stampUrl, accessToken]);
	const frameSize = Math.round(screenWidth * 0.88);

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: Math.max(insets.bottom, 16) + 24,
				}}>
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{ gap: 28 }}>
					{/* === Statut ou introduction === */}
					{stampUrl && STATUS_CONFIG[stampStatus] ? (
						<StatusHero palette={palette} status={stampStatus} reason={rejectionReason} />
					) : (
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								marginHorizontal: 4,
							}}>
							Ajoutez le tampon officiel de votre entreprise : il
							sera apposé sur vos contrats à côté de votre
							signature.
						</Text>
					)}

					{/* === Aperçu === */}
					<FormSection
						palette={palette}
						title='Votre tampon'
						footer={
							stampUrl ? (
								<FieldNote
									palette={palette}
									icon={Lock}
									tone={
										stampStatus === "verified"
											? "success"
											: "muted"
									}>
									{stampStatus === "verified"
										? "Tampon validé, il ne peut plus être modifié."
										: "Une fois validé, votre tampon ne pourra plus être modifié."}
								</FieldNote>
							) : null
						}>
						<View
							style={{
								height: 240,
								margin: 12,
								borderRadius: 8,
								alignItems: "center",
								justifyContent: "center",
								// Fond « papier » : le tampon est noir sur transparent
								backgroundColor: stampUrl
									? "#FFFFFF"
									: "transparent",
								borderWidth: stampUrl ? 0 : 1.5,
								borderStyle: "dashed",
								borderColor: palette.border,
								overflow: "hidden",
							}}>
							{stampUrl ? (
								<RNImage
									source={{ uri: stampSrc || stampUrl }}
									resizeMode='contain'
									accessibilityLabel="Tampon de l'entreprise"
									style={{ width: "80%", height: "80%" }}
								/>
							) : (
								<View style={{ alignItems: "center", gap: 10 }}>
									<View
										style={{
											width: 48,
											height: 48,
											borderRadius: 24,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: palette.tint20,
										}}>
										<Stamp size={22} color={palette.tint} />
									</View>
									<Text
										style={{
											fontSize: 15,
											fontFamily: "Inter_500Medium",
											color: palette.muted,
										}}>
										Aucun tampon pour le moment
									</Text>
								</View>
							)}
							{uploading && (
								<View
									style={{
										...StyleSheet.absoluteFillObject,
										alignItems: "center",
										justifyContent: "center",
										gap: 10,
										backgroundColor: palette.cardBackground,
										opacity: 0.94,
									}}>
									<ActivityIndicator color={palette.tint} />
									<Text
										style={{
											fontSize: 15,
											fontFamily: "Inter_500Medium",
											color: palette.text,
										}}>
										Envoi en cours…
									</Text>
								</View>
							)}
						</View>
					</FormSection>

					{/* === Sources (masquées si validé) === */}
					{canEdit && (
						<FormSection
							palette={palette}
							title={
								stampUrl
									? "Remplacer le tampon"
									: "Ajouter un tampon"
							}
							footer={
								<FieldNote palette={palette}>
									Tamponnez une feuille blanche et
									photographiez-la bien à plat, sous un bon
									éclairage. Le fond est rendu transparent
									automatiquement.
								</FieldNote>
							}>
							<SourceRow
								palette={palette}
								icon={Camera}
								title='Prendre une photo'
								subtitle='Cadrez le tampon avec la caméra'
								onPress={handleTakePhoto}
								disabled={uploading}
							/>
							<SourceRow
								palette={palette}
								icon={Images}
								title='Choisir dans la photothèque'
								subtitle='Utilisez une photo ou un scan existant'
								onPress={handlePickFromGallery}
								disabled={uploading}
								last
							/>
						</FormSection>
					)}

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
								À propos du tampon
							</Text>
							<Text
								style={{
									fontSize: 14,
									lineHeight: 20,
									color: palette.muted,
								}}>
								Le tampon sert à valider vos documents
								officiels. Assurez-vous qu'il soit bien lisible
								et conforme à l'identité de votre entreprise.
							</Text>
						</View>
					</View>
				</Animated.View>
			</ScrollView>

			{/* Caméra / recadrage / réglage du tampon */}
			<Modal
				visible={showCameraModal}
				animationType='slide'
				presentationStyle='fullScreen'
				onShow={() => setModalShown(true)}
				onDismiss={() => {
					setModalShown(false);
					if (pendingReopenGallery) {
						setPendingReopenGallery(false);
						handlePickFromGallery();
					}
				}}
				onRequestClose={closeCaptureModal}>
				<View style={{ flex: 1, backgroundColor: "#000000" }}>
					{croppedUri ? (
						<StampPreview
							uri={croppedUri}
							output='uri'
							onConfirm={async (processedUri) => {
								closeCaptureModal();
								await uploadToSupabase(processedUri);
							}}
							onCancel={restartCapture}
						/>
					) : rawPhoto ? (
						<CropPreview
							uri={rawPhoto.uri}
							naturalWidth={rawPhoto.width}
							naturalHeight={rawPhoto.height}
							screenWidth={screenWidth}
							frameRatio={1}
							initialCropWidth={rawPhoto.initialCropWidth}
							allowZoomOut
							tint={palette.tint}
							onConfirm={(result) => {
								setRawPhoto(null);
								setCroppedUri(result.uri);
							}}
							// pickSource === "camera" : rawPhoto reset → retour caméra dans le modal
							onCancel={restartCapture}
							onClose={closeCaptureModal}
						/>
					) : cameraPermission?.granted ? (
						<View style={{ flex: 1, backgroundColor: "#000000" }}>
							{/* Aperçu + cadre guide 1:1, centré dans la zone caméra (hors barre du bas) */}
							<View
								style={{ flex: 1 }}
								onLayout={(e) =>
									setPreviewSize({
										width: e.nativeEvent.layout.width,
										height: e.nativeEvent.layout.height,
									})
								}>
								{modalShown ? (
									// Position absolue (comme le scanner) : en flex, l'aperçu iOS
									// ne prenait que le haut de l'écran, au-dessus du voile
									<CameraView
										ref={cameraRef}
										style={StyleSheet.absoluteFill}
										facing={facing}
									/>
								) : null}
								<View
									style={{
										...StyleSheet.absoluteFillObject,
										zIndex: 5,
									}}
									pointerEvents='none'>
									<View
										style={{
											flex: 1,
											backgroundColor: CAMERA_OVERLAY,
										}}
									/>
									<View
										style={{
											flexDirection: "row",
											height: frameSize,
										}}>
										<View
											style={{
												flex: 1,
												backgroundColor: CAMERA_OVERLAY,
											}}
										/>
										<View
											style={{
												width: frameSize,
												height: frameSize,
												borderWidth: 2,
												borderColor:
													"rgba(255,255,255,0.9)",
												borderRadius: 16,
											}}
										/>
										<View
											style={{
												flex: 1,
												backgroundColor: CAMERA_OVERLAY,
											}}
										/>
									</View>
									<View
										style={{
											flex: 1,
											backgroundColor: CAMERA_OVERLAY,
											alignItems: "center",
											paddingTop: 16,
										}}>
										<View
											style={{
												paddingHorizontal: 14,
												paddingVertical: 8,
												borderRadius: 18,
												backgroundColor: GLASS,
											}}>
											<Text
												style={{
													fontSize: 15,
													fontFamily:
														"Inter_500Medium",
													color: "#FFFFFF",
												}}>
												Cadrez le tampon dans le carré
											</Text>
										</View>
									</View>
								</View>

								{/* Fermer */}
								<PressableScale
									onPress={closeCaptureModal}
									pressedScale={0.9}
									hitSlop={8}
									accessibilityRole='button'
									accessibilityLabel='Fermer la caméra'
									style={{
										position: "absolute",
										top: insets.top + 8,
										left: 16,
										zIndex: 10,
										width: 44,
										height: 44,
										borderRadius: 22,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: GLASS,
									}}>
									<X size={22} color='#FFFFFF' />
								</PressableScale>
							</View>

							{/* Déclencheur façon Appareil photo */}
							<View
								style={{
									alignItems: "center",
									paddingTop: 20,
									paddingBottom:
										Math.max(insets.bottom, 16) + 12,
									backgroundColor: "#000000",
									zIndex: 10,
								}}>
								<PressableScale
									onPress={captureDocument}
									pressedScale={0.92}
									accessibilityRole='button'
									accessibilityLabel='Prendre la photo'
									style={{
										width: 76,
										height: 76,
										borderRadius: 38,
										borderWidth: 4,
										borderColor: "#FFFFFF",
										alignItems: "center",
										justifyContent: "center",
									}}>
									<View
										style={{
											width: 62,
											height: 62,
											borderRadius: 31,
											backgroundColor: "#FFFFFF",
										}}
									/>
								</PressableScale>
							</View>
						</View>
					) : (
						<View
							style={{
								flex: 1,
								justifyContent: "center",
								alignItems: "center",
								paddingHorizontal: 32,
								gap: 16,
								backgroundColor: palette.background,
							}}>
							<View
								style={{
									width: 72,
									height: 72,
									borderRadius: 36,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.tint20,
								}}>
								<Camera size={32} color={palette.tint} />
							</View>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								L'accès à la caméra est nécessaire pour
								photographier votre tampon.
							</Text>
							<PrimaryButton
								palette={palette}
								label='Autoriser la caméra'
								onPress={requestCameraPermission}
								style={{ alignSelf: "stretch" }}
							/>
							<Pressable
								onPress={closeCaptureModal}
								accessibilityRole='button'
								style={({ pressed }) => ({
									height: 44,
									justifyContent: "center",
									opacity: pressed ? 0.5 : 1,
								})}>
								<Text
									style={{
										fontSize: 17,
										fontFamily: "Inter_500Medium",
										color: palette.tint,
									}}>
									Annuler
								</Text>
							</Pressable>
						</View>
					)}
				</View>
			</Modal>
		</View>
	);
};

// Tampon enregistré : protégé (rien à protéger avant le premier envoi)
export default withSensitiveGate(StampScreen, {
	enabled: (auth) => !!auth.userCompany?.stamp_url,
	title: "Tampon protégé",
	message: "Déverrouillez pour afficher ou modifier le tampon de l'entreprise.",
	prompt: "Afficher le tampon",
});
