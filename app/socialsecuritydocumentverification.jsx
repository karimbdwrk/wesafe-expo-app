import React, { useState, useEffect, useCallback, useRef } from "react";
import * as ImagePicker from "expo-image-picker";
import axios from "axios";
import Constants from "expo-constants";
import { useFocusEffect } from "expo-router";
import {
	Modal,
	ScrollView,
	StyleSheet,
	View,
	KeyboardAvoidingView,
	Platform,
	useWindowDimensions,
} from "react-native";
import Animated, {
	FadeIn,
	LinearTransition,
	ZoomIn,
} from "react-native-reanimated";
import {
	AlertCircle,
	CircleCheck,
	CreditCard,
	FileText,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection, FieldNote, RowInput } from "@/components/FormKit";
import {
	BottomActionBar,
	CameraPermissionView,
	ChoiceRow,
	DocumentCameraView,
	DocumentSlot,
	DocumentStatusHero,
	withRejectionReason,
	DocIllustration,
	InfoRow,
	SegmentedControl,
	StepSection,
} from "@/components/DocumentKit";

import { useDataContext } from "@/context/DataContext";
import { createSupabaseClient } from "@/lib/supabase";
import { SUBMIT_SOCIAL_SECURITY_DOCUMENT } from "@/utils/activityEvents";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useCameraPermissions } from "expo-camera";
import CropPreview from "@/components/CropPreview";
import SensitiveDocuments from "@/components/SensitiveDocuments";
import { useSensitiveUnlocked } from "@/utils/sensitiveUnlock";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const DOCUMENTS_BUCKET = "social-security-documents";

/** Textes du bandeau de statut. */
const STATUS_TEXTS = {
	verified: {
		title: "Document vérifié",
		description:
			"Votre justificatif de sécurité sociale a été validé par l'équipe WeSafe.",
	},
	pending: {
		title: "Vérification en cours",
		description:
			"Notre équipe vérifie votre document. Vous pouvez suivre son statut ici.",
	},
	rejected: {
		title: "Document refusé",
		description:
			"Votre document n'a pas pu être validé. Envoyez une nouvelle photo, nette et lisible.",
	},
};

const docLabel = (type) =>
	type === "carte_vitale"
		? "Carte Vitale"
		: "Attestation de sécurité sociale";

export default function SocialSecurityDocumentVerification({ navigation }) {
	const { user, userProfile, accessToken, loadUserData } = useAuth();
	const { update, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const { width: screenWidth } = useWindowDimensions();
	const [cameraPermission, requestCameraPermission] = useCameraPermissions();
	const cameraRef = useRef(null);

	const [documentType, setDocumentType] = useState(null);
	const [documentImage, setDocumentImage] = useState(null);
	const [showCameraSheet, setShowCameraSheet] = useState(false);
	const [rawPhoto, setRawPhoto] = useState(null);
	const [pickSource, setPickSource] = useState("camera");
	const [facing] = useState("back");

	const [uploadedType, setUploadedType] = useState(null);
	const [uploadedStatus, setUploadedStatus] = useState(null);

	// carte_vitale → 4:3 paysage ; attestation → 3:4 portrait
	const frameRatio = documentType === "carte_vitale" ? 4 / 3 : 3 / 4;

	// Numéro de sécurité sociale
	const [socialSecurityNumber, setSocialSecurityNumber] = useState("");
	const [ssnSaved, setSsnSaved] = useState(false);
	const [ssnError, setSsnError] = useState(null);
	// Numéro enregistré : table profile_sensitive (lisible par le titulaire seulement)
	const [savedSsn, setSavedSsn] = useState(null);
	// Motif du refus saisi par l'équipe (migration 20270201090000), même table
	const [rejectionReason, setRejectionReason] = useState(null);

	const loadSavedSsn = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		const { data } = await createSupabaseClient(accessToken)
			.from("profile_sensitive")
			// Toutes les colonnes : le motif n'existe qu'après la migration 20270201090000
			.select("*")
			.eq("id", user.id)
			.maybeSingle();
		setSavedSsn(data?.social_security_number || null);
		setRejectionReason(data?.social_security_rejection_reason || null);
	}, [user?.id, accessToken]);

	const scrollViewRef = useRef(null);
	const [ssnInputY, setSsnInputY] = useState(0);
	// Numéro masqué (2 derniers chiffres visibles) tant que les documents sont verrouillés
	const sensitiveUnlocked = useSensitiveUnlocked();

	const formatSSN = (raw) => {
		const digits = raw.replace(/\D/g, "").slice(0, 15);
		const parts = [
			digits.slice(0, 1),
			digits.slice(1, 3),
			digits.slice(3, 5),
			digits.slice(5, 7),
			digits.slice(7, 10),
			digits.slice(10, 13),
			digits.slice(13, 15),
		].filter(Boolean);
		return parts.join(" ");
	};

	const handleSSNChange = (text) => {
		const formatted = formatSSN(text);
		setSocialSecurityNumber(formatted);
		setSsnSaved(false);
		setSsnError(null);
	};

	const validateSSN = () => {
		const digits = socialSecurityNumber.replace(/\D/g, "");
		if (digits.length === 0) {
			setSsnError("Le numéro de sécurité sociale est obligatoire");
			return false;
		}
		if (digits.length !== 15) {
			setSsnError("Le numéro doit contenir 15 chiffres");
			return false;
		}
		return true;
	};

	useFocusEffect(
		useCallback(() => {
			loadUserData(user.id, accessToken);
			loadSavedSsn();
		}, []),
	);

	useEffect(() => {
		setUploadedType(userProfile?.social_security_doc_type || null);
		setUploadedStatus(
			userProfile?.social_security_verification_status || null,
		);
	}, [userProfile]);

	/* ------------------ */
	/* Image picker       */
	/* ------------------ */

	const pickImage = async () => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();

		if (status !== "granted") return;

		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ImagePicker.MediaTypeOptions.Images,
			quality: 1,
		});

		if (!result.canceled) {
			const asset = result.assets[0];
			setPickSource("gallery");
			setRawPhoto({
				uri: asset.uri,
				width: asset.width,
				height: asset.height,
			});
			setShowCameraSheet(true);
		}
	};

	const captureDocument = async () => {
		if (!cameraRef.current) return;
		try {
			const photo = await cameraRef.current.takePictureAsync({
				quality: 0.85,
			});
			setPickSource("camera");
			setRawPhoto(photo);
		} catch (e) {
			console.error("captureDocument error:", e);
		}
	};

	/* ------------------ */
	/* Upload logic       */
	/* ------------------ */

	const uploadDocument = async () => {
		if (!documentImage?.uri) throw new Error("No image");

		const originalName = documentImage.uri.split("/").pop();
		const match = /\.(\w+)$/.exec(originalName);
		const extension = match?.[1] || "jpg";

		const storageFilename = `${user.id}/social_security_${documentType}_${Date.now()}.${extension}`;

		const formData = new FormData();
		formData.append("files", {
			uri: documentImage.uri,
			name: storageFilename,
			type: `image/${extension}`,
		});

		await axios.post(
			`${SUPABASE_URL}/storage/v1/object/${DOCUMENTS_BUCKET}/${storageFilename}`,
			formData,
			{
				headers: {
					"Content-Type": "multipart/form-data",
					Authorization: `Bearer ${accessToken}`,
					apikey: SUPABASE_API_KEY,
				},
			},
		);

		return `${SUPABASE_URL}/storage/v1/object/public/${DOCUMENTS_BUCKET}/${storageFilename}`;
	};

	/* ------------------ */
	/* Submit             */
	/* ------------------ */

	const handleSubmit = async () => {
		trackActivity(SUBMIT_SOCIAL_SECURITY_DOCUMENT);
		if (!validateSSN()) return;
		try {
			const fileUrl = await uploadDocument();

			await update("profiles", user.id, {
				social_security_doc_type: documentType,
				social_security_document_url: fileUrl,
				social_security_verification_status: "pending",
				social_security_number: socialSecurityNumber.trim(),
			});

			loadUserData(user.id, accessToken);
			loadSavedSsn();
			setDocumentType(null);
			setDocumentImage(null);
			setSocialSecurityNumber("");
			setSsnError(null);
		} catch (error) {
			console.error("Submit error:", error);
		}
	};

	/* ------------------ */
	/* UI                 */
	/* ------------------ */

	const palette = isDark ? Colors.dark : Colors.light;
	const ssnDigits = socialSecurityNumber.replace(/\D/g, "").length;
	const ssnComplete = ssnDigits === 15;

	return (
		<>
			<KeyboardAvoidingView
				style={{ flex: 1, backgroundColor: palette.background }}
				behavior={Platform.OS === "ios" ? "padding" : "height"}>
				<ScrollView
					ref={scrollViewRef}
					style={{ flex: 1 }}
					keyboardShouldPersistTaps='handled'
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: 32,
					}}>
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{ gap: 28 }}>
						{/* === Statut ou introduction === */}
						{uploadedStatus ? (
							<DocumentStatusHero
								palette={palette}
								status={uploadedStatus}
								texts={withRejectionReason(STATUS_TEXTS, uploadedStatus, rejectionReason)}
							/>
						) : (
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									marginHorizontal: 4,
								}}>
								Ajoutez votre carte Vitale ou une attestation de
								sécurité sociale, avec votre numéro, pour
								compléter votre dossier.
							</Text>
						)}

						{/* === Document envoyé === */}
						{uploadedStatus && (
							<FormSection
								palette={palette}
								title='Document envoyé'>
								<InfoRow
									palette={palette}
									label='Type'
									value={docLabel(uploadedType)}
									last={!savedSsn}
								/>
								{savedSsn && (
									<InfoRow
										palette={palette}
										label='Numéro'
										value={
											sensitiveUnlocked
												? formatSSN(savedSsn)
												: formatSSN(savedSsn).replace(
														/\d(?=[\d ]{2,}$)/g,
														"•",
													)
										}
										last
									/>
								)}
							</FormSection>
						)}

						{/* === Aperçu protégé (Face ID / code du téléphone) === */}
						{uploadedStatus && (
							<SensitiveDocuments
								palette={palette}
								title='Votre document'
								items={[
									{
										key: "document",
										label: docLabel(uploadedType),
										url: userProfile?.social_security_document_url,
									},
								]}
							/>
						)}

						{/* === Choix du document === */}
						{!documentType && uploadedStatus !== "verified" && (
							<FormSection
								palette={palette}
								title={
									uploadedStatus
										? "Envoyer un nouveau document"
										: "Type de document"
								}>
								<ChoiceRow
									palette={palette}
									icon={CreditCard}
									title='Carte Vitale'
									subtitle="Carte d'assurance maladie"
									onPress={() =>
										setDocumentType("carte_vitale")
									}
								/>
								<ChoiceRow
									palette={palette}
									icon={FileText}
									title='Attestation de sécurité sociale'
									subtitle="Attestation de droits à l'Assurance maladie"
									onPress={() =>
										setDocumentType(
											"social_security_certificate",
										)
									}
									last
								/>
							</FormSection>
						)}

						{/* === Formulaire === */}
						{documentType && (
							<>
								{/* Type : contrôle segmenté (même effet que la liste de choix) */}
								<SegmentedControl
									palette={palette}
									value={documentType}
									onChange={(key) => setDocumentType(key)}
									options={[
										{
											key: "carte_vitale",
											label: "Carte Vitale",
										},
										{
											key: "social_security_certificate",
											label: "Attestation",
										},
									]}
								/>

								{/* Étape 1 : photo */}
								<Animated.View
									layout={LinearTransition.duration(250)}>
									<StepSection
										palette={palette}
										step={1}
										title={
											documentType === "carte_vitale"
												? "Photo de la carte"
												: "Photo de l'attestation"
										}
										done={!!documentImage}
										footer={
											<FieldNote palette={palette}>
												{documentType === "carte_vitale"
													? "Face avec votre numéro, nette et sans reflet."
													: "Page entière, à plat, bien éclairée et lisible."}
											</FieldNote>
										}>
										<DocumentSlot
											palette={palette}
											label={docLabel(documentType)}
											image={documentImage}
											aspectRatio={frameRatio}
											placeholder={
												<DocIllustration
													palette={palette}
													variant={
														documentType ===
														"carte_vitale"
															? "vitale"
															: "certificate"
													}
													caption={
														documentType ===
														"carte_vitale"
															? "Face avec la puce et votre numéro"
															: "Attestation de droits, en entier"
													}
												/>
											}
											onPick={pickImage}
											onCamera={() => {
												setPickSource("camera");
												setRawPhoto(null);
												setShowCameraSheet(true);
											}}
											onRemove={() =>
												setDocumentImage(null)
											}
										/>
									</StepSection>
								</Animated.View>

								{/* Étape 2 : numéro */}
								<Animated.View
									layout={LinearTransition.duration(250)}
									onLayout={(e) =>
										setSsnInputY(e.nativeEvent.layout.y)
									}>
									<StepSection
										palette={palette}
										step={2}
										title='Numéro de sécurité sociale'
										done={ssnComplete}
										footer={
											ssnError ? (
												<FieldNote
													palette={palette}
													tone='danger'
													icon={AlertCircle}>
													{ssnError}
												</FieldNote>
											) : (
												<FieldNote palette={palette}>
													Les 15 chiffres indiqués sur
													votre carte Vitale ou votre
													attestation, clé comprise.
												</FieldNote>
											)
										}>
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 8,
												paddingHorizontal: 16,
											}}>
											<RowInput
												palette={palette}
												placeholder='1 23 45 67 890 123 45'
												value={socialSecurityNumber}
												onChangeText={handleSSNChange}
												keyboardType='number-pad'
												maxLength={21}
												accessibilityLabel='Numéro de sécurité sociale'
												accessibilityHint={`${ssnDigits} chiffres sur 15`}
												onFocus={() => {
													setTimeout(() => {
														scrollViewRef.current?.scrollTo(
															{
																y:
																	ssnInputY -
																	20,
																animated: true,
															},
														);
													}, 150);
												}}
												style={{
													fontFamily:
														"Inter_500Medium",
													fontVariant: [
														"tabular-nums",
													],
													letterSpacing: 1,
													color: ssnError
														? palette.danger
														: palette.text,
												}}
											/>
											{ssnComplete ? (
												<Animated.View
													entering={ZoomIn.duration(
														180,
													)}>
													<CircleCheck
														size={20}
														color={palette.success}
														strokeWidth={2.25}
													/>
												</Animated.View>
											) : (
												<Text
													style={{
														fontSize: 13,
														fontVariant: [
															"tabular-nums",
														],
														color: palette.muted,
													}}>
													{ssnDigits}/15
												</Text>
											)}
										</View>
									</StepSection>
								</Animated.View>
							</>
						)}
					</Animated.View>
				</ScrollView>

				{documentType && (
					<BottomActionBar
						palette={palette}
						note={
							!documentImage
								? "Ajoutez une photo du document."
								: null
						}
						label='Envoyer le document'
						disabled={!documentImage}
						onPress={handleSubmit}
					/>
				)}
			</KeyboardAvoidingView>

			{/* Caméra / recadrage */}
			<Modal
				visible={showCameraSheet}
				animationType='slide'
				presentationStyle='fullScreen'
				onRequestClose={() => {
					setRawPhoto(null);
					setShowCameraSheet(false);
				}}>
				<View style={StyleSheet.absoluteFill}>
					{rawPhoto ? (
						<CropPreview
							uri={rawPhoto.uri}
							naturalWidth={rawPhoto.width}
							naturalHeight={rawPhoto.height}
							screenWidth={screenWidth}
							frameRatio={frameRatio}
							tint={palette.tint}
							onConfirm={(result) => {
								setDocumentImage(result);
								setRawPhoto(null);
								setShowCameraSheet(false);
							}}
							onCancel={() => {
								setRawPhoto(null);
								if (pickSource === "gallery") {
									setShowCameraSheet(false);
									setTimeout(() => pickImage(), 350);
								}
							}}
							onClose={() => {
								setRawPhoto(null);
								setShowCameraSheet(false);
							}}
						/>
					) : cameraPermission?.granted ? (
						<DocumentCameraView
							cameraRef={cameraRef}
							facing={facing}
							frameRatio={frameRatio}
							hint={
								documentType === "carte_vitale"
									? "Placez la carte à plat, dans le cadre"
									: "Placez l'attestation à plat, dans le cadre"
							}
							onCapture={captureDocument}
							onClose={() => setShowCameraSheet(false)}
						/>
					) : (
						<CameraPermissionView
							palette={palette}
							message="L'accès à la caméra est nécessaire pour photographier votre document."
							onRequest={requestCameraPermission}
							onClose={() => setShowCameraSheet(false)}
						/>
					)}
				</View>
			</Modal>
		</>
	);
}
