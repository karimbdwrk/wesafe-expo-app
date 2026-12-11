/**
 * Photo de profil du candidat, au style de l'app Contacts : avatar rond
 * (initiales si pas de photo), pastille appareil photo, voile de chargement
 * pendant l'envoi, et feuille de choix de la source.
 */
import React, { useState, useEffect } from "react";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import axios from "axios";
import { ActivityIndicator, Image, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as ImageManipulator from "expo-image-manipulator";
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
import Colors from "@/constants/Colors";
import { Camera, User, Images, FileText, X } from "lucide-react-native";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const BUCKET_NAME = "avatars";
const STORAGE_URL = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}`;

const AVATAR_SIZE = 112;
const BADGE_SIZE = 34;

/** Initiales prénom + nom (ex. « KB »), vide si aucun nom. */
const getInitials = (profile) =>
	[profile?.firstname, profile?.lastname]
		.map((part) => (part || "").trim().charAt(0))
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

const AvatarUploader = ({ image, onUpload }) => {
	const { user, userProfile, accessToken, loadUserData } = useAuth();
	const { update } = useDataContext();
	const { setImage } = useImage();
	const { isDark } = useTheme();
	const router = useRouter();

	const [showActionsheet, setShowActionsheet] = React.useState(false);
	const handleClose = () => setShowActionsheet(false);

	const [avatarUrl, setAvatarUrl] = useState(userProfile?.avatar_url || null);
	const [localPreview, setLocalPreview] = useState(null);
	const [loading, setLoading] = useState(false);
	const [cacheKey, setCacheKey] = useState(() => Date.now());

	// Synchronise l'état local quand userProfile change depuis l'extérieur
	useEffect(() => {
		if (userProfile?.avatar_url) {
			setAvatarUrl(userProfile.avatar_url);
		}
	}, [userProfile?.avatar_url]);

	useEffect(() => {
		image && handleUpload(image);
	}, [image]);

	const pickImage = async () => {
		console.log("open picker clicked !");
		setShowActionsheet(false);

		let result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect: [1, 1],
			quality: 1,
		});

		console.log("result :", result);

		if (result.assets) {
			console.log("result assets mimeType :", result.assets[0].mimeType);
			handleUpload(result.assets[0]);
		}
	};

	const pickDocument = async () => {
		console.log("open document picker clicked !");
		setShowActionsheet(false);

		let result = await DocumentPicker.getDocumentAsync({
			type: "image/*",
			copyToCacheDirectory: true,
		});

		console.log("document result :", result);

		if (result.assets && result.assets.length > 0) {
			const file = result.assets[0];
			handleUpload(file);
		}
	};

	// Recadre l'image en carré 1:1 centré (800×800)
	const cropToSquare = async (uri) => {
		const { width, height } = await new Promise((resolve) => {
			Image.getSize(uri, (w, h) => resolve({ width: w, height: h }));
		});
		const size = Math.min(width, height);
		const originX = Math.floor((width - size) / 2);
		const originY = Math.floor((height - size) / 2);
		const result = await ImageManipulator.manipulateAsync(
			uri,
			[
				{ crop: { originX, originY, width: size, height: size } },
				{ resize: { width: 800, height: 800 } },
			],
			{ compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
		);
		return result.uri;
	};

	const handleUpload = async (values) => {
		setImage(null); // évite les doubles déclenchements
		setLocalPreview(values.uri); // affichage immédiat avant upload
		setLoading(true);

		try {
			const squareUri = await cropToSquare(values.uri);
			setLocalPreview(squareUri); // met à jour avec la version recadrée
			const formData = new FormData();
			const filename = squareUri.split("/").pop();
			const type = "image/jpeg";
			formData.append("files", { uri: squareUri, name: filename, type });

			// Nom de fichier unique par upload → URL différente à chaque fois → pas de cache CDN
			const storagePath = `${user.id}/avatar_${Date.now()}.jpg`;

			await axios.post(
				`${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${storagePath}`,
				formData,
				{
					headers: {
						Authorization: `Bearer ${accessToken}`,
						apikey: SUPABASE_API_KEY,
					},
				},
			);

			const publicUrl = `${STORAGE_URL}/${storagePath}`;
			await update("profiles", user.id, { avatar_url: publicUrl });
			setAvatarUrl(publicUrl);
			// localPreview reste = squareUri (affichage immédiat côté client)
			await loadUserData(user.id, accessToken);
			if (typeof onUpload === "function") onUpload();
		} catch (error) {
			console.error("Error upload response:", error.response?.data);
			console.error("Error upload:", error);
			setLocalPreview(null); // en cas d'erreur, revenir à l'URL CDN
		} finally {
			setLoading(false);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const initials = getInitials(userProfile);
	const photoUri = localPreview
		? localPreview
		: avatarUrl
			? `${avatarUrl}?v=${cacheKey}`
			: null;

	return (
		<>
			<PressableScale
				onPress={() => setShowActionsheet(true)}
				pressedScale={0.95}
				accessibilityRole='button'
				accessibilityLabel={
					photoUri
						? "Modifier la photo de profil"
						: "Ajouter une photo de profil"
				}
				accessibilityState={{ busy: loading }}
				style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}>
				<View
					style={{
						width: AVATAR_SIZE,
						height: AVATAR_SIZE,
						borderRadius: AVATAR_SIZE / 2,
						overflow: "hidden",
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.tint20,
					}}>
					{photoUri ? (
						<Image
							key={`avatar-${cacheKey}`}
							source={{ uri: photoUri }}
							style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}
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
						<User size={48} color={palette.tint} />
					)}

					{/* Voile pendant l'envoi : la nouvelle photo reste visible dessous */}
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
						right: 0,
						bottom: 0,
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

			<Actionsheet isOpen={showActionsheet} onClose={handleClose}>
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
						{/* En-tête */}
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
								Photo de profil
							</Text>
							<PressableScale
								onPress={handleClose}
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

						{/* Sources */}
						<View style={{ gap: 8 }}>
							<View style={groupCard(palette)}>
								<SourceRow
									palette={palette}
									icon={Camera}
									title='Prendre une photo'
									subtitle="Utilisez l'appareil photo"
									onPress={() => {
										router.push("/camera");
										setShowActionsheet(false);
									}}
								/>
								<Hairline
									palette={palette}
									inset={16 + 36 + 12}
								/>
								<SourceRow
									palette={palette}
									icon={Images}
									title='Choisir dans la photothèque'
									subtitle='Sélectionnez une photo existante'
									onPress={pickImage}
								/>
								<Hairline
									palette={palette}
									inset={16 + 36 + 12}
								/>
								<SourceRow
									palette={palette}
									icon={FileText}
									title='Choisir un fichier'
									subtitle='Importez une image depuis Fichiers'
									onPress={pickDocument}
								/>
							</View>
							<View style={{ paddingHorizontal: 4 }}>
								<FieldNote palette={palette}>
									Une photo nette, de face et sur fond neutre
									rassure les recruteurs. Elle est recadrée en
									carré automatiquement.
								</FieldNote>
							</View>
						</View>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</>
	);
};

export default AvatarUploader;
