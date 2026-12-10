/**
 * Logo d'une entreprise (dashboard) ou d'un centre de formation (« Mon
 * centre » : table="training_centers"), sur le modèle de l'avatar du compte
 * candidat : carré arrondi (un logo n'est pas une personne et ses coins ne
 * doivent pas être rognés), initiales si pas de logo, pastille appareil photo,
 * voile de chargement pendant l'envoi, feuille de choix de la source.
 */
import React, { useState, useEffect } from "react";
import Constants from "expo-constants";
import axios from "axios";
import { useRouter } from "expo-router";

import {
	ActivityIndicator,
	Alert,
	View,
	Image,
	Modal,
	Pressable,
	useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
} from "@/components/ui/actionsheet";
import PressableScale from "@/components/PressableScale";
import { FieldNote, Hairline, groupCard } from "@/components/FormKit";

import { useDataContext } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { useImage } from "@/context/ImageContext";
import { useTheme } from "@/context/ThemeContext";
import CropPreview from "@/components/CropPreview";
import Colors from "@/constants/Colors";
import { Building2, Camera, Images, X } from "lucide-react-native";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const BUCKET_NAME = "logos";
const STORAGE_URL = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}`;

const LOGO_SIZE = 112;
const LOGO_RADIUS = 28;
const BADGE_SIZE = 34;

/** Initiales du nom de l'entreprise (ex. « Aizen Sécurité » → « AS »). */
const getInitials = (name) =>
	(name || "")
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((word) => word.charAt(0))
		.join("")
		.toUpperCase();

/** Ligne de la feuille : pastille d'icône, titre, sous-titre. */
const SourceRow = ({ palette, icon: IconCmp, title, subtitle, onPress }) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={title}
		style={({ pressed }) => ({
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
		</View>
	</Pressable>
);

const LogoUploader = ({
	image,
	// Table dont la ligne id = user.id reçoit logo_url
	table = "companies",
	name,
	initialUrl,
	sheetTitle = "Logo de l'entreprise",
	noun = "de l'entreprise",
	note = "Utilisez une image nette, de préférence sur fond blanc. Le logo apparaît sur vos offres et vos contrats.",
	onUploaded,
}) => {
	const { user, userCompany, accessToken } = useAuth();
	const ownerName = name ?? userCompany?.name;
	const { update } = useDataContext();
	const { setImage } = useImage();
	const { isDark } = useTheme();
	const { width: screenWidth } = useWindowDimensions();
	const tint = isDark ? Colors.dark.tint : Colors.light.tint;
	const border = isDark ? Colors.dark.border : Colors.light.border;
	const elevated = isDark ? Colors.dark.elevated : Colors.light.elevated;
	const muted = isDark ? Colors.dark.muted : Colors.light.muted;

	const [logoUrl, setLogoUrl] = useState(
		(initialUrl !== undefined ? initialUrl : userCompany?.logo_url) || null,
	);
	const [loading, setLoading] = useState(false);
	const [rawPhoto, setRawPhoto] = useState(null);
	const [showCropModal, setShowCropModal] = useState(false);
	const [pendingReopen, setPendingReopen] = useState(false);

	useEffect(() => {
		image && handleUpload(image);
	}, [image]);

	const pickImage = async () => {
		console.log("open picker clicked !");

		let result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: false,
			quality: 1,
		});

		console.log("result :", result);

		if (result.assets && result.assets[0]) {
			const asset = result.assets[0];
			setRawPhoto({
				uri: asset.uri,
				width: asset.width,
				height: asset.height,
			});
			setShowCropModal(true);
		}
	};

	const handleUpload = async (values) => {
		// setAvatarLoading(true);
		setLoading(true); // voile de chargement sur le logo
		console.log("handleUpload values", values, accessToken);

		try {
			console.log("values to upload", values);
			const formData = new FormData();
			let filename = values.uri.split("/").pop();
			let match = /\.(\w+)$/.exec(filename);
			let type = match ? `image/${match[1]}` : `image`;
			formData.append("files", { uri: values.uri, name: filename, type });

			const response = await axios.post(
				`${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${filename}`,
				formData,
				{
					headers: {
						"Content-Type": "multipart/form-data",
						Authorization: `Bearer ${accessToken}`, // Required if using RLS
						apikey: SUPABASE_API_KEY,
					},
				},
			);
			console.log("Response upload:", response.data);
			const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}/${filename}`;
			await update(table, user.id, { logo_url: publicUrl });
			setLogoUrl(publicUrl);
			setImage(null);
			onUploaded?.(publicUrl);
		} catch (error) {
			console.error("Error upload:", error);
			Alert.alert(
				"Logo non enregistré",
				"L'envoi de l'image a échoué. Vérifiez votre connexion et réessayez.",
			);
		} finally {
			setLoading(false);
		}
	};

	const router = useRouter();
	const insets = useSafeAreaInsets();
	const palette = isDark ? Colors.dark : Colors.light;
	const [showSheet, setShowSheet] = useState(false);
	const initials = getInitials(ownerName);

	return (
		<>
			<PressableScale
				onPress={() => setShowSheet(true)}
				pressedScale={0.95}
				accessibilityRole='button'
				accessibilityLabel={
					logoUrl ? `Modifier le logo ${noun}` : "Ajouter un logo"
				}
				accessibilityState={{ busy: loading }}
				style={{ width: LOGO_SIZE, height: LOGO_SIZE }}>
				<View
					style={{
						width: LOGO_SIZE,
						height: LOGO_SIZE,
						borderRadius: LOGO_RADIUS,
						borderCurve: "continuous",
						overflow: "hidden",
						alignItems: "center",
						justifyContent: "center",
						// Fond blanc derrière un logo (souvent conçu pour fond clair)
						backgroundColor: logoUrl ? "#FFFFFF" : palette.tint20,
						borderWidth: logoUrl ? 1 : 0,
						borderColor: palette.border,
					}}>
					{logoUrl ? (
						<Image
							accessibilityIgnoresInvertColors
							source={{ uri: logoUrl }}
							style={{ width: "100%", height: "100%" }}
							resizeMode='cover'
						/>
					) : initials ? (
						<Text
							style={{
								fontSize: 40,
								lineHeight: 48,
								letterSpacing: -0.5,
								fontFamily: "Inter_600SemiBold",
								color: palette.tint,
							}}>
							{initials}
						</Text>
					) : (
						<Building2 size={44} color={palette.tint} />
					)}

					{/* Voile pendant l'envoi */}
					{loading && (
						<View
							style={{
								position: "absolute",
								top: 0,
								left: 0,
								right: 0,
								bottom: 0,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: "rgba(0,0,0,0.45)",
							}}>
							<ActivityIndicator color='#FFFFFF' />
						</View>
					)}
				</View>

				{/* Pastille appareil photo, détourée par un anneau couleur du fond */}
				<View
					style={{
						position: "absolute",
						right: -6,
						bottom: -6,
						width: BADGE_SIZE,
						height: BADGE_SIZE,
						borderRadius: BADGE_SIZE / 2,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.tint,
						borderWidth: 3,
						borderColor: palette.background,
					}}>
					<Camera size={15} color='#FFFFFF' strokeWidth={2.25} />
				</View>
			</PressableScale>

			{/* Feuille : choix de la source */}
			<Actionsheet isOpen={showSheet} onClose={() => setShowSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						padding: 0,
						borderWidth: 0,
						backgroundColor: palette.background,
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
							paddingBottom: Math.max(insets.bottom, 16) + 8,
							gap: 16,
						}}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								paddingTop: 4,
							}}>
							<Text
								accessibilityRole='header'
								style={{
									fontSize: 22,
									lineHeight: 28,
									letterSpacing: -0.3,
									fontFamily: "Inter_700Bold",
									color: palette.text,
								}}>
								{sheetTitle}
							</Text>
							<PressableScale
								onPress={() => setShowSheet(false)}
								pressedScale={0.9}
								hitSlop={8}
								accessibilityRole='button'
								accessibilityLabel='Fermer'
								style={{
									width: 32,
									height: 32,
									borderRadius: 16,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.muted20,
								}}>
								<X size={18} color={palette.text} />
							</PressableScale>
						</View>

						<View style={{ gap: 8 }}>
							<View style={groupCard(palette)}>
								<SourceRow
									palette={palette}
									icon={Images}
									title='Choisir dans la photothèque'
									subtitle='Recadrez ensuite votre logo en carré'
									onPress={() => {
										setShowSheet(false);
										// Laisser la feuille se fermer avant d'ouvrir le sélecteur
										setTimeout(pickImage, 350);
									}}
								/>
								<Hairline
									palette={palette}
									inset={16 + 36 + 12}
								/>
								<SourceRow
									palette={palette}
									icon={Camera}
									title='Prendre une photo'
									subtitle="Photographiez votre logo avec l'appareil photo"
									onPress={() => {
										router.push("/camera");
										setShowSheet(false);
									}}
								/>
							</View>
							<View style={{ paddingHorizontal: 4 }}>
								<FieldNote palette={palette}>{note}</FieldNote>
							</View>
						</View>
					</View>
				</ActionsheetContent>
			</Actionsheet>

			{/* Recadrage */}
			<Modal
				visible={showCropModal}
				animationType='slide'
				presentationStyle='fullScreen'
				onDismiss={() => {
					if (pendingReopen) {
						setPendingReopen(false);
						pickImage();
					}
				}}
				onRequestClose={() => {
					setRawPhoto(null);
					setShowCropModal(false);
				}}>
				{rawPhoto && (
					<CropPreview
						uri={rawPhoto.uri}
						naturalWidth={rawPhoto.width}
						naturalHeight={rawPhoto.height}
						screenWidth={screenWidth}
						frameRatio={1}
						tint={tint}
						onConfirm={(result) => {
							setRawPhoto(null);
							setShowCropModal(false);
							handleUpload({
								uri: result.uri,
								width: result.width,
								height: result.height,
							});
						}}
						onCancel={() => {
							setRawPhoto(null);
							setPendingReopen(true);
							setShowCropModal(false);
						}}
						onClose={() => {
							setRawPhoto(null);
							setShowCropModal(false);
						}}
					/>
				)}
			</Modal>
		</>
	);
};

export default LogoUploader;
