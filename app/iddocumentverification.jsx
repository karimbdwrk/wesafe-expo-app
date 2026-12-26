import React, { useState, useEffect, useCallback, useRef } from "react";
import { createSupabaseClient } from "@/lib/supabase";
import * as ImagePicker from "expo-image-picker";
import axios from "axios";
import Constants from "expo-constants";
import { useFocusEffect } from "expo-router";
import { useCameraPermissions } from "expo-camera";
import {
	Modal,
	Pressable,
	ScrollView,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import {
	CheckCircle,
	AlertCircle,
	BookOpen,
	IdCard,
	Search,
	X,
} from "lucide-react-native";

import DateTimePicker from "@react-native-community/datetimepicker";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
} from "@/components/ui/actionsheet";
import {
	FormSection,
	FieldNote,
	Hairline,
	PickerRow,
	PrimaryButton,
	RowInput,
} from "@/components/FormKit";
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
import { SUBMIT_ID_DOCUMENT } from "@/utils/activityEvents";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import CropPreview from "@/components/CropPreview";
import SensitiveDocuments from "@/components/SensitiveDocuments";
import {
	COUNTRIES,
	flagEmoji,
	getCountryByCode,
	normalizeCountry,
} from "@/constants/countries";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const DOCUMENTS_BUCKET = "identity-documents";

/** Textes du bandeau de statut. */
const STATUS_TEXTS = {
	verified: {
		title: "Identité vérifiée",
		description:
			"Votre pièce d'identité a été validée par l'équipe WeSafe.",
	},
	pending: {
		title: "Vérification en cours",
		description:
			"Notre équipe vérifie votre document. Vous pouvez suivre son statut ici.",
	},
	rejected: {
		title: "Document refusé",
		description:
			"Votre document n'a pas pu être validé. Envoyez une nouvelle photo, nette et en cours de validité.",
	},
};

/** Fichiers envoyés pour le type de pièce enregistré (aperçu protégé). */
const uploadedFiles = (profile) => {
	switch (profile?.id_type) {
		case "passport":
			return [
				{ key: "passport", label: "Page avec photo", url: profile.passport_url },
			];
		case "national_id":
			return [
				{ key: "front", label: "Recto", url: profile.national_id_front_url },
				{ key: "back", label: "Verso", url: profile.national_id_back_url },
			];
		case "residence_permit":
			return [
				{ key: "front", label: "Recto", url: profile.residence_permit_front_url },
				{ key: "back", label: "Verso", url: profile.residence_permit_back_url },
			];
		default:
			return [];
	}
};

const typeLabel = (type) =>
	type === "passport"
		? "Passeport"
		: type === "residence_permit"
			? "Titre de séjour"
			: "Carte d'identité nationale";

export default function IDDocumentVerification() {
	const { user, userProfile, accessToken, loadUserData } = useAuth();
	const { update, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const toast = useToast();
	const { width: screenWidth, height: screenHeight } = useWindowDimensions();
	const [cameraPermission, requestCameraPermission] = useCameraPermissions();

	const [documentType, setDocumentType] = useState(null);
	const [frontImage, setFrontImage] = useState(null);
	const [backImage, setBackImage] = useState(null);

	const [documentUploadedType, setDocumentUploadedType] = useState(null);
	// Motif du refus saisi par l'équipe : profile_sensitive (lisible par le titulaire seulement)
	const [rejectionReason, setRejectionReason] = useState(null);
	useEffect(() => {
		if (!user?.id || !accessToken) return;
		createSupabaseClient(accessToken)
			.from("profile_sensitive")
			// Toutes les colonnes : le motif n'existe qu'après la migration 20270201090000
			.select("*")
			.eq("id", user.id)
			.maybeSingle()
			.then(({ data }) => setRejectionReason(data?.id_rejection_reason || null));
	}, [user?.id, accessToken, userProfile?.id_verification_status]);
	const [documentUploadedStatus, setDocumentUploadedStatus] = useState(null);
	const [documentUploadedValidityDate, setDocumentUploadedValidityDate] =
		useState(null);

	const [isDatePickerVisible, setDatePickerVisibility] = useState(false);
	const [date, setDate] = useState(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Nationalité
	const [nationalityQuery, setNationalityQuery] = useState("");
	const [nationalitySuggestions, setNationalitySuggestions] = useState([]);
	const [selectedNationality, setSelectedNationality] = useState(null);
	const [loadingNationalities, setLoadingNationalities] = useState(false);
	const searchTimeoutRef = useRef(null);
	const documentTypeRef = useRef(null);
	const cameraRef = useRef(null);
	const [showCameraSheet, setShowCameraSheet] = useState(false);
	const [cameraTarget, setCameraTarget] = useState(null);
	const [facing, setFacing] = useState("back");
	const [rawPhoto, setRawPhoto] = useState(null);
	const [pickSource, setPickSource] = useState("camera");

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

	// Recherche locale (constants/countries.js) : l'API restcountries v3.1 a été fermée
	const searchNationality = async (query) => {
		const needle = normalizeCountry(query.trim());
		if (needle.length < 2) {
			setNationalitySuggestions([]);
			return;
		}
		// Rang : code ISO exact (« DZ »), puis nom qui commence par la saisie, puis nom qui la contient
		const rank = (c) => {
			if (c.code.toLowerCase() === needle) return 0;
			const name = normalizeCountry(c.name);
			if (name.startsWith(needle)) return 1;
			if (name.includes(needle)) return 2;
			return -1;
		};
		const matches = COUNTRIES.map((c) => ({ c, r: rank(c) }))
			.filter((m) => m.r >= 0)
			.sort((x, y) => x.r - y.r);
		setNationalitySuggestions(
			matches.slice(0, 8).map(({ c }) => ({
				code: c.code,
				name: c.name,
				flag: flagEmoji(c.code),
			})),
		);
	};

	const handleNationalityChange = (text) => {
		setNationalityQuery(text);
		if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
		searchTimeoutRef.current = setTimeout(
			() => searchNationality(text),
			300,
		);
	};

	const handleSelectNationality = (country) => {
		setSelectedNationality(country);
		setNationalityQuery(country.name);
		setNationalitySuggestions([]);
		update("profiles", user.id, { nationality: country.code });
	};

	useFocusEffect(
		useCallback(() => {
			console.log("Document Verification Screen focused");
			loadUserData(user.id, accessToken);
		}, []),
	);

	useEffect(() => {
		console.log("User profile updated:", userProfile);
		setDocumentUploadedType(userProfile?.id_type || null);
		setDocumentUploadedStatus(userProfile?.id_verification_status || null);
		setDocumentUploadedValidityDate(userProfile?.id_validity_date || null);
		// Charger la nationalité stockée (ignoré pour titre de séjour)
		const code = userProfile?.nationality;
		if (code && documentTypeRef.current !== "residence_permit") {
			const c = getCountryByCode(code);
			const country = c
				? { code: c.code, name: c.name, flag: flagEmoji(c.code) }
				: { code, name: code, flag: "" };
			setSelectedNationality(country);
			setNationalityQuery(country.name);
		}
	}, [userProfile]);

	useEffect(() => {
		if (date) {
			console.log("Selected date:", date);
		}
	}, [date]);

	const handleConfirmDate = (event, selectedDate) => {
		if (selectedDate) {
			const simpleDate = new Date(selectedDate)
				.toISOString()
				.split("T")[0];
			setDate(simpleDate);
		}
	};

	/* ------------------ */
	/* Image picker       */
	/* ------------------ */

	const pickImage = async (side) => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();

		if (status !== "granted") {
			console.warn("Permission denied");
			return;
		}

		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ImagePicker.MediaTypeOptions.Images,
			quality: 1,
		});

		if (!result.canceled) {
			const asset = result.assets[0];
			setCameraTarget(side);
			setPickSource("gallery");
			setRawPhoto({
				uri: asset.uri,
				width: asset.width,
				height: asset.height,
			});
			setShowCameraSheet(true);
		}
	};

	const canSubmit =
		documentType === "passport"
			? !!frontImage
			: !!frontImage && !!backImage;

	/* ------------------ */
	/* Upload logic       */
	/* ------------------ */

	const uploadDocument = async ({ image, side, documentType }) => {
		if (!image?.uri) throw new Error("No image to upload");

		const formData = new FormData();

		const originalName = image.uri.split("/").pop();
		const match = /\.(\w+)$/.exec(originalName);
		const extension = match?.[1] || "jpg";
		const mimeType = `image/${extension}`;

		const storageFilename = `${user.id}/${documentType}_${side}_${Date.now()}.${extension}`;

		formData.append("files", {
			uri: image.uri,
			name: storageFilename,
			type: mimeType,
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

	const handleSubmitDocuments = async () => {
		trackActivity(SUBMIT_ID_DOCUMENT);
		console.log("Submitting documents...");
		setIsSubmitting(true);
		try {
			if (documentType === "passport") {
				const passportUrl = await uploadDocument({
					image: frontImage,
					side: "main",
					documentType: "passport",
				});

				await update("profiles", user.id, {
					id_type: documentType,
					id_validity_date: date,
					passport_url: passportUrl,
					id_verification_status: "pending",
				});
			}

			if (documentType === "national_id") {
				const frontUrl = await uploadDocument({
					image: frontImage,
					side: "front",
					documentType: "national_id",
				});

				const backUrl = await uploadDocument({
					image: backImage,
					side: "back",
					documentType: "national_id",
				});

				await update("profiles", user.id, {
					id_type: documentType,
					id_validity_date: date,
					national_id_front_url: frontUrl,
					national_id_back_url: backUrl,
					id_verification_status: "pending",
				});
			}

			if (documentType === "residence_permit") {
				const frontUrl = await uploadDocument({
					image: frontImage,
					side: "front",
					documentType: "residence_permit",
				});

				const backUrl = await uploadDocument({
					image: backImage,
					side: "back",
					documentType: "residence_permit",
				});

				await update("profiles", user.id, {
					id_type: documentType,
					id_validity_date: date,
					residence_permit_front_url: frontUrl,
					residence_permit_back_url: backUrl,
					id_verification_status: "pending",
				});
			}

			console.log("Documents submitted successfully");

			// Recharger les données utilisateur
			await loadUserData(user.id, accessToken);

			// Réinitialiser le formulaire
			documentTypeRef.current = null;
			setDocumentType(null);
			setFrontImage(null);
			setBackImage(null);
			setDate(null);

			toast.show({
				placement: "top",
				duration: 5000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={
							isDark ? Colors.dark.success : Colors.light.success
						}
						title='Documents soumis avec succès !'
						description='Vos documents sont en cours de vérification.'
					/>
				),
			});
		} catch (error) {
			console.error("Submit documents error:", error);
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Erreur lors de la soumission'
						description="Une erreur est survenue lors de l'envoi de vos documents. Veuillez réessayer."
					/>
				),
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	/* ------------------ */
	/* UI                 */
	/* ------------------ */

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const needsBack =
		documentType === "national_id" || documentType === "residence_permit";

	// Sélection du type (liste de choix et contrôle segmenté) : mêmes effets qu'avant
	const selectType = {
		passport: () => {
			documentTypeRef.current = "passport";
			setDocumentType("passport");
			handleSelectNationality({
				code: "FR",
				name: "France",
				flag: "🇫🇷",
			});
		},
		national_id: () => {
			documentTypeRef.current = "national_id";
			setDocumentType("national_id");
			handleSelectNationality({
				code: "FR",
				name: "France",
				flag: "🇫🇷",
			});
		},
		residence_permit: () => {
			documentTypeRef.current = "residence_permit";
			setDocumentType("residence_permit");
			setSelectedNationality(null);
			setNationalityQuery("");
		},
	};

	// Numéros d'étape selon le type (nationalité seulement pour le titre de séjour)
	const firstStep = documentType === "residence_permit" ? 2 : 1;
	const steps = {
		front: firstStep,
		back: firstStep + 1,
		date: firstStep + (needsBack ? 2 : 1),
	};

	const submitHint = !canSubmit
		? documentType === "passport"
			? "Ajoutez la photo de votre passeport."
			: "Ajoutez le recto et le verso de votre carte."
		: !date
			? "Indiquez la date d'expiration du document."
			: null;

	return (
		<>
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<ScrollView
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
						{documentUploadedStatus ? (
							<DocumentStatusHero
								palette={palette}
								status={documentUploadedStatus}
								texts={withRejectionReason(STATUS_TEXTS, documentUploadedStatus, rejectionReason)}
							/>
						) : (
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									marginHorizontal: 4,
								}}>
								Ajoutez une pièce d'identité en cours de
								validité pour faire vérifier votre profil.
							</Text>
						)}

						{/* === Document envoyé === */}
						{documentUploadedStatus && (
							<FormSection
								palette={palette}
								title='Document envoyé'>
								<InfoRow
									palette={palette}
									label='Type'
									value={typeLabel(documentUploadedType)}
									last={!documentUploadedValidityDate}
								/>
								{documentUploadedValidityDate && (
									<InfoRow
										palette={palette}
										label="Valide jusqu'au"
										value={new Date(
											documentUploadedValidityDate,
										).toLocaleDateString("fr-FR")}
										last
									/>
								)}
							</FormSection>
						)}

						{/* === Aperçu protégé (Face ID / code du téléphone) === */}
						{documentUploadedStatus && (
							<SensitiveDocuments
								palette={palette}
								items={uploadedFiles(userProfile)}
							/>
						)}

						{/* === Choix du type === */}
						{documentUploadedStatus !== "verified" &&
							!documentType && (
								<FormSection
									palette={palette}
									title={
										documentUploadedStatus
											? "Envoyer un nouveau document"
											: "Type de document"
									}
									footer={
										<FieldNote palette={palette}>
											🇫🇷 Seuls les documents français
											(carte nationale d'identité,
											passeport) ou un titre de séjour en
											cours de validité sont acceptés.
										</FieldNote>
									}>
									<ChoiceRow
										palette={palette}
										icon={BookOpen}
										title='Passeport'
										subtitle='Une seule photo'
										onPress={selectType.passport}
									/>
									<ChoiceRow
										palette={palette}
										icon={IdCard}
										title="Carte d'identité nationale"
										subtitle='Recto et verso'
										onPress={selectType.national_id}
									/>
									<ChoiceRow
										palette={palette}
										icon={IdCard}
										title='Titre de séjour'
										subtitle='Recto et verso'
										onPress={selectType.residence_permit}
										last
									/>
								</FormSection>
							)}

						{/* === Formulaire === */}
						{documentType && (
							<>
								{/* Type : contrôle segmenté (même effet que la liste de choix) */}
								<Animated.View
									layout={LinearTransition.duration(250)}
									style={{ gap: 8 }}>
									<SegmentedControl
										palette={palette}
										value={documentType}
										onChange={(key) => selectType[key]()}
										options={[
											{
												key: "passport",
												label: "Passeport",
											},
											{
												key: "national_id",
												label: "Carte d'identité",
											},
											{
												key: "residence_permit",
												label: "Titre de séjour",
											},
										]}
									/>
									<View style={{ marginHorizontal: 4 }}>
										<FieldNote palette={palette}>
											{documentType === "passport"
												? "Photographiez la page avec votre photo."
												: "Photographiez les deux faces de la carte."}
										</FieldNote>
									</View>
								</Animated.View>

								{/* Nationalité — uniquement pour titre de séjour */}
								{documentType === "residence_permit" && (
									<Animated.View
										entering={FadeIn.duration(220)}
										exiting={FadeOut.duration(150)}
										layout={LinearTransition.duration(250)}>
										<StepSection
											palette={palette}
											step={1}
											title='Nationalité'
											done={!!selectedNationality}
											footer={
												loadingNationalities ? (
													<FieldNote
														palette={palette}>
														Recherche en cours…
													</FieldNote>
												) : nationalityQuery.trim()
														.length >= 2 &&
												  nationalitySuggestions.length ===
														0 &&
												  !selectedNationality ? (
													<FieldNote
														palette={palette}>
														Aucun pays trouvé.
													</FieldNote>
												) : null
											}>
											{selectedNationality ? (
												<View
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: 12,
														minHeight: 52,
														paddingHorizontal: 16,
													}}>
													<Text
														style={{
															fontSize: 22,
														}}>
														{
															selectedNationality.flag
														}
													</Text>
													<Text
														style={{
															flex: 1,
															fontSize: 16,
															fontFamily:
																"Inter_500Medium",
															color: palette.text,
														}}>
														{
															selectedNationality.name
														}
													</Text>
													<Text
														style={{
															fontSize: 13,
															color: palette.muted,
														}}>
														{
															selectedNationality.code
														}
													</Text>
													<Pressable
														onPress={() => {
															setSelectedNationality(
																null,
															);
															setNationalityQuery(
																"",
															);
														}}
														hitSlop={10}
														accessibilityRole='button'
														accessibilityLabel='Changer de nationalité'
														style={({
															pressed,
														}) => ({
															width: 24,
															height: 24,
															borderRadius: 12,
															alignItems:
																"center",
															justifyContent:
																"center",
															backgroundColor:
																palette.muted20,
															opacity: pressed
																? 0.5
																: 1,
														})}>
														<X
															size={14}
															color={
																palette.muted
															}
														/>
													</Pressable>
												</View>
											) : (
												<View
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: 10,
														paddingHorizontal: 16,
													}}>
													<Search
														size={18}
														color={palette.muted}
													/>
													<RowInput
														palette={palette}
														placeholder='Pays ou code (ex. DZ)'
														value={nationalityQuery}
														onChangeText={
															handleNationalityChange
														}
														autoCorrect={false}
													/>
												</View>
											)}
											{nationalitySuggestions.map(
												(country) => (
													<View key={country.code}>
														<Hairline
															palette={palette}
														/>
														<Pressable
															onPress={() =>
																handleSelectNationality(
																	country,
																)
															}
															accessibilityRole='button'
															style={({
																pressed,
															}) => ({
																flexDirection:
																	"row",
																alignItems:
																	"center",
																gap: 12,
																minHeight: 48,
																paddingHorizontal: 16,
																backgroundColor:
																	pressed
																		? palette.muted20
																		: "transparent",
															})}>
															<Text
																style={{
																	fontSize: 20,
																	width: 28,
																}}>
																{country.flag}
															</Text>
															<Text
																style={{
																	flex: 1,
																	fontSize: 16,
																	color: palette.text,
																}}>
																{country.name}
															</Text>
															<Text
																style={{
																	fontSize: 13,
																	fontFamily:
																		"Inter_600SemiBold",
																	color: palette.muted,
																}}>
																{country.code}
															</Text>
														</Pressable>
													</View>
												),
											)}
										</StepSection>
									</Animated.View>
								)}

								{/* Photos */}
								<Animated.View
									layout={LinearTransition.duration(250)}>
									<StepSection
										palette={palette}
										step={steps.front}
										title={
											documentType === "passport"
												? "Page avec photo"
												: "Recto de la carte"
										}
										done={!!frontImage}
										footer={
											<FieldNote palette={palette}>
												Photo nette, sans reflet, les
												quatre coins visibles.
											</FieldNote>
										}>
										<DocumentSlot
											palette={palette}
											label={
												documentType === "passport"
													? "Page avec photo du passeport"
													: "Recto de la carte"
											}
											image={frontImage}
											placeholder={
												<DocIllustration
													palette={palette}
													variant={
														documentType ===
														"passport"
															? "passport"
															: "id_front"
													}
													caption={
														documentType ===
														"passport"
															? "Page d'identité, avec votre photo"
															: "Face avec votre photo"
													}
												/>
											}
											onPick={() => pickImage("front")}
											onCamera={() => {
												setCameraTarget("front");
												setShowCameraSheet(true);
											}}
											onRemove={() => setFrontImage(null)}
										/>
									</StepSection>
								</Animated.View>
								{needsBack && (
									<Animated.View
										entering={FadeIn.duration(220)}
										exiting={FadeOut.duration(150)}
										layout={LinearTransition.duration(250)}>
										<StepSection
											palette={palette}
											step={steps.back}
											title='Verso de la carte'
											done={!!backImage}>
											<DocumentSlot
												palette={palette}
												label='Verso de la carte'
												image={backImage}
												placeholder={
													<DocIllustration
														palette={palette}
														variant='id_back'
														caption='Face avec les lignes de code en bas'
													/>
												}
												onPick={() => pickImage("back")}
												onCamera={() => {
													setCameraTarget("back");
													setShowCameraSheet(true);
												}}
												onRemove={() =>
													setBackImage(null)
												}
											/>
										</StepSection>
									</Animated.View>
								)}

								{/* Validité */}
								<Animated.View
									layout={LinearTransition.duration(250)}>
									<StepSection
										palette={palette}
										step={steps.date}
										title='Validité'
										done={!!date}
										footer={
											<FieldNote palette={palette}>
												Le document doit être en cours
												de validité.
											</FieldNote>
										}>
										<PickerRow
											palette={palette}
											label='Expire le'
											value={
												date
													? new Date(
															date,
														).toLocaleDateString(
															"fr-FR",
														)
													: null
											}
											placeholder='Choisir une date'
											onPress={() =>
												setDatePickerVisibility(true)
											}
											last
										/>
									</StepSection>
								</Animated.View>
							</>
						)}
					</Animated.View>
				</ScrollView>

				{documentType && (
					<BottomActionBar
						palette={palette}
						note={submitHint}
						label={
							isSubmitting
								? "Envoi en cours…"
								: "Envoyer les documents"
						}
						loading={isSubmitting}
						disabled={!canSubmit || !date}
						onPress={handleSubmitDocuments}
					/>
				)}
			</View>

			{/* Date d'expiration */}
			<Actionsheet
				isOpen={isDatePickerVisible}
				onClose={() => setDatePickerVisibility(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						padding: 0,
						borderWidth: 0,
						backgroundColor: palette.cardBackground,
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
							paddingTop: 4,
							paddingBottom: Math.max(insets.bottom, 16) + 8,
							gap: 8,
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
							Date d'expiration
						</Text>
						<DateTimePicker
							value={date ? new Date(date) : new Date()}
							mode='date'
							display='spinner'
							onChange={handleConfirmDate}
							minimumDate={new Date()}
							locale='fr-FR'
							style={{ width: "100%" }}
							textColor={palette.text}
						/>
						<PrimaryButton
							palette={palette}
							label='Valider'
							onPress={() => setDatePickerVisibility(false)}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>

			{/* Caméra / recadrage */}
			<Modal
				visible={showCameraSheet}
				animationType='slide'
				presentationStyle='fullScreen'
				onRequestClose={() => setShowCameraSheet(false)}>
				<View style={StyleSheet.absoluteFill}>
					{rawPhoto ? (
						<CropPreview
							uri={rawPhoto.uri}
							naturalWidth={rawPhoto.width}
							naturalHeight={rawPhoto.height}
							screenWidth={screenWidth}
							tint={palette.tint}
							onConfirm={(result) => {
								if (cameraTarget === "front")
									setFrontImage(result);
								if (cameraTarget === "back")
									setBackImage(result);
								setRawPhoto(null);
								setShowCameraSheet(false);
							}}
							onCancel={() => {
								setRawPhoto(null);
								if (pickSource === "gallery") {
									setShowCameraSheet(false);
									const side = cameraTarget;
									setTimeout(() => pickImage(side), 350);
								}
								// camera : rawPhoto=null → retour vue caméra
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
							frameRatio={4 / 3}
							hint='Placez le document à plat, dans le cadre'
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
