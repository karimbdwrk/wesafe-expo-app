import React, { useState, useEffect, useCallback, useRef } from "react";
import useRejectionReason, { describeWithReason } from "@/hooks/useRejectionReason";
import * as DocumentPicker from "expo-document-picker";
import axios from "axios";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import {
	View,
	ScrollView,
	Pressable,
	Linking,
	KeyboardAvoidingView,
	Platform,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
	ActionsheetScrollView,
} from "@/components/ui/actionsheet";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import {
	FormSection,
	FormRow,
	RowInput,
	PickerRow,
	FieldNote,
	PrimaryButton,
	SheetHeader,
	CheckRow,
} from "@/components/FormKit";
import {
	CheckCircle,
	Clock,
	AlertCircle,
	FileText,
	Upload,
	X,
	Lightbulb,
	ShieldCheck,
	ExternalLink,
} from "lucide-react-native";

const LEGAL_FORMS = [
	{ label: "SASU — SAS Unipersonnelle", value: "SASU" },
	{ label: "SAS — Société par Actions Simplifiée", value: "SAS" },
	{ label: "EURL — SARL Unipersonnelle", value: "EURL" },
	{ label: "SARL — Société à Responsabilité Limitée", value: "SARL" },
	{ label: "ME — Micro-entreprise", value: "ME" },
	{ label: "EI — Entreprise Individuelle", value: "EI" },
	{ label: "SA — Société Anonyme", value: "SA" },
];

import { useDataContext } from "@/context/DataContext";
import { SUBMIT_KBIS_DOCUMENT } from "@/utils/activityEvents";
import Colors from "@/constants/Colors";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const DOCUMENTS_BUCKET = "kbis";

/** Présentation de chaque statut de vérification. */
const STATUS_CONFIG = {
	verified: {
		tone: "success",
		icon: ShieldCheck,
		title: "KBIS vérifié",
		description:
			"Votre entreprise est vérifiée. Aucune action n'est nécessaire.",
	},
	pending: {
		tone: "warning",
		icon: Clock,
		title: "Vérification en cours",
		description:
			"Notre équipe contrôle votre document. Vous serez notifié dès qu'il sera validé.",
	},
	rejected: {
		tone: "danger",
		icon: AlertCircle,
		title: "Document refusé",
		description:
			"Votre KBIS n'a pas pu être validé. Envoyez un extrait de moins de 3 mois ci-dessous.",
	},
};

/** Bandeau de statut : pastille colorée, titre et explication. */
const StatusHero = ({ palette, status, reason }) => {
	const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
	const description = describeWithReason(config.description, status, reason);
	const StatusIcon = config.icon;
	return (
		<View
			accessible
			accessibilityRole='summary'
			accessibilityLabel={`${config.title}. ${description}`}
			style={{
				alignItems: "center",
				paddingTop: 8,
				paddingHorizontal: 12,
			}}>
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

/** Ligne libellé / valeur en lecture seule. */
const ValueRow = ({ palette, label, value, last }) => (
	<FormRow palette={palette} label={label} last={last}>
		<Text
			numberOfLines={1}
			style={{
				flex: 1,
				fontSize: 16,
				lineHeight: 21,
				color: palette.muted,
			}}>
			{value}
		</Text>
	</FormRow>
);

/** Ligne fichier : icône PDF, nom, action à droite. */
const FileRow = ({ palette, name, caption, onPress, trailing, label }) => {
	const content = (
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
					backgroundColor: palette.danger20,
				}}>
				<FileText size={18} color={palette.danger} />
			</View>
			<View style={{ flex: 1 }}>
				<Text
					numberOfLines={1}
					ellipsizeMode='middle'
					style={{
						fontSize: 16,
						lineHeight: 21,
						color: palette.text,
					}}>
					{name}
				</Text>
				{caption ? (
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{caption}
					</Text>
				) : null}
			</View>
			{trailing}
		</View>
	);
	if (!onPress) return content;
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={label}
			style={({ pressed }) => ({
				backgroundColor: pressed ? palette.muted20 : "transparent",
			})}>
			{content}
		</Pressable>
	);
};

function KBISDocumentVerification() {
	const router = useRouter();
	const { user, userCompany, accessToken, loadUserData } = useAuth();
	const { update, getAll, getById, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const toast = useToast();

	const [kbisImage, setKbisImage] = useState(null);
	const scrollViewRef = useRef(null);

	const [siret, setSiret] = useState("");
	const [savedSiret, setSavedSiret] = useState("");
	const [legalForm, setLegalForm] = useState("");
	const [savedLegalForm, setSavedLegalForm] = useState("");

	const formatSiret = (raw) => {
		if (raw.length <= 3) return raw;
		if (raw.length <= 6) return `${raw.slice(0, 3)} ${raw.slice(3)}`;
		if (raw.length <= 9)
			return `${raw.slice(0, 3)} ${raw.slice(3, 6)} ${raw.slice(6)}`;
		return `${raw.slice(0, 3)} ${raw.slice(3, 6)} ${raw.slice(6, 9)} ${raw.slice(9)}`;
	};

	const [kbisUploadedStatus, setKbisUploadedStatus] = useState(null);
	const rejectionReason = useRejectionReason({
		table: "company_review_reasons",
		column: "kbis_rejection_reason",
		id: user?.id,
		status: kbisUploadedStatus,
		accessToken,
	});
	const [kbisUploadedUrl, setKbisUploadedUrl] = useState(null);

	const [isSubmitting, setIsSubmitting] = useState(false);

	useFocusEffect(
		useCallback(() => {
			console.log("KBIS Verification Screen focused");
			loadCompanyData();
			markKbisNotificationsRead();
		}, []),
	);

	const markKbisNotificationsRead = async () => {
		if (!user?.id) return;
		try {
			const { data: unread } = await getAll(
				"notifications",
				"id",
				`&recipient_id=eq.${user.id}&type=eq.kbis_status_update&is_read=eq.false`,
				1,
				50,
			);
			if (!unread?.length) return;
			const now = new Date().toISOString();
			await Promise.all(
				unread.map((n) =>
					update("notifications", n.id, {
						is_read: true,
						read_at: now,
						updated_at: now,
					}),
				),
			);
		} catch (error) {
			console.error("Error marking kbis notifications as read:", error);
		}
	};

	const loadCompanyData = async () => {
		try {
			if (user?.id) {
				const companyData = await getById(
					"companies",
					user.id,
					"kbis_verification_status,kbis_url,siret,legal_form",
				);

				if (companyData) {
					setKbisUploadedStatus(companyData.kbis_verification_status);
					setKbisUploadedUrl(companyData.kbis_url);
					if (companyData.siret) setSavedSiret(companyData.siret);
					if (companyData.legal_form) {
						setSavedLegalForm(companyData.legal_form);
						setLegalForm(companyData.legal_form);
					}

					console.log("Loaded company data:", {
						kbis_verification_status:
							companyData.kbis_verification_status,
						kbis_url: companyData.kbis_url,
					});
				}
			}
		} catch (error) {
			console.error("Error loading company data:", error);
		}
	};

	useEffect(() => {
		loadCompanyData();
	}, [userCompany]);

	useEffect(() => {
		console.log("KBIS Uploaded Status:", kbisUploadedStatus);
	}, [kbisUploadedStatus]);

	/* ------------------ */
	/* PDF picker         */
	/* ------------------ */

	const handlePickPDF = async () => {
		try {
			const result = await DocumentPicker.getDocumentAsync({
				type: "application/pdf",
				copyToCacheDirectory: true,
			});

			if (!result.canceled && result.assets && result.assets[0]) {
				setKbisImage(result.assets[0]);
			}
		} catch (error) {
			console.error("Document picker error:", error);
		}
	};

	/* ------------------ */
	/* Upload logic       */
	/* ------------------ */

	const uploadKBIS = async () => {
		if (!kbisImage?.uri) throw new Error("No KBIS to upload");

		const formData = new FormData();

		const originalName = kbisImage.uri.split("/").pop();
		const match = /\.(\w+)$/.exec(originalName);
		const extension = match?.[1] || "pdf";
		const mimeType = kbisImage.mimeType || "application/pdf";

		const storageFilename = `${userCompany.id}/kbis_${Date.now()}.${extension}`;

		formData.append("files", {
			uri: kbisImage.uri,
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

	const handleSubmitKBIS = async () => {
		trackActivity(SUBMIT_KBIS_DOCUMENT);
		console.log("Submitting KBIS...");
		setIsSubmitting(true);
		try {
			const kbisUrl = await uploadKBIS();

			const updatePayload = {
				kbis_url: kbisUrl,
				kbis_verification_status: "pending",
				...(siret.trim().length === 14 && { siret: siret.trim() }),
				...(legalForm && { legal_form: legalForm }),
			};
			await update("companies", userCompany.id, updatePayload);

			console.log("KBIS submitted successfully");

			// Recharger les données
			await loadUserData(user.id, accessToken);

			// Réinitialiser le formulaire
			setKbisImage(null);
			if (siret.trim().length === 14) setSavedSiret(siret.trim());
			if (legalForm) setSavedLegalForm(legalForm);
			setSiret("");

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
						title='KBIS soumis avec succès !'
						description='Votre KBIS est en cours de vérification.'
					/>
				),
			});
		} catch (error) {
			console.error("Submit KBIS error:", error);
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
						description="Une erreur est survenue lors de l'envoi de votre KBIS. Veuillez réessayer."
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

	const [showLegalFormSheet, setShowLegalFormSheet] = useState(false);

	const canUpload = kbisUploadedStatus !== "verified";
	const siretComplete = siret.length === 14;
	const footerHeight = 52 + 12 + Math.max(insets.bottom, 16);

	const openUploadedKbis = () => {
		Linking.openURL(kbisUploadedUrl).catch((err) =>
			console.error("Erreur ouverture document:", err),
		);
	};

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<KeyboardAvoidingView
				style={{ flex: 1 }}
				behavior={Platform.OS === "ios" ? "padding" : undefined}>
				<ScrollView
					ref={scrollViewRef}
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: canUpload ? footerHeight + 24 : 40,
					}}
					keyboardShouldPersistTaps='handled'>
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{ gap: 28 }}>
						{/* === Statut (document déjà envoyé) === */}
						{kbisUploadedStatus ? (
							<StatusHero
								palette={palette}
								status={kbisUploadedStatus}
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
								Envoyez votre extrait KBIS de moins de 3 mois
								pour faire vérifier votre entreprise.
							</Text>
						)}

						{kbisUploadedStatus && (
							<FormSection
								palette={palette}
								title='Document envoyé'>
								{savedSiret.length > 0 && (
									<ValueRow
										palette={palette}
										label='SIRET'
										value={formatSiret(savedSiret)}
									/>
								)}
								{savedLegalForm.length > 0 && (
									<ValueRow
										palette={palette}
										label='Forme'
										value={savedLegalForm}
									/>
								)}
								{kbisUploadedUrl ? (
									<FileRow
										palette={palette}
										name={kbisUploadedUrl.split("/").pop()}
										caption='Ouvrir le document'
										onPress={openUploadedKbis}
										label='Ouvrir le KBIS envoyé'
										trailing={
											<ExternalLink
												size={18}
												color={palette.muted}
											/>
										}
									/>
								) : (
									<ValueRow
										palette={palette}
										label='Fichier'
										value='Aucun'
										last
									/>
								)}
							</FormSection>
						)}

						{/* === Nouvel envoi (masqué si vérifié) === */}
						{canUpload && (
							<>
								<FormSection
									palette={palette}
									title={
										kbisUploadedStatus
											? "Nouvel envoi"
											: "Informations de l'entreprise"
									}
									footer={
										<FieldNote
											palette={palette}
											tone={
												siretComplete
													? "success"
													: "muted"
											}
											icon={
												siretComplete
													? CheckCircle
													: null
											}>
											{siretComplete
												? "SIRET complet"
												: `${siret.length}/14 chiffres`}
										</FieldNote>
									}>
									<FormRow
										palette={palette}
										label='SIRET'
										required>
										<RowInput
											palette={palette}
											placeholder='XXX XXX XXX XXXXX'
											value={formatSiret(siret)}
											onChangeText={(t) =>
												setSiret(
													t
														.replace(/\D/g, "")
														.slice(0, 14),
												)
											}
											onFocus={() =>
												scrollViewRef.current?.scrollToEnd(
													{
														animated: true,
													},
												)
											}
											keyboardType='numeric'
											maxLength={18}
											style={{
												fontVariant: ["tabular-nums"],
											}}
										/>
									</FormRow>
									<PickerRow
										palette={palette}
										label='Forme'
										value={legalForm}
										placeholder='Choisir'
										onPress={() =>
											setShowLegalFormSheet(true)
										}
										last
									/>
								</FormSection>

								<FormSection
									palette={palette}
									title='Extrait KBIS'
									footer={
										<FieldNote palette={palette}>
											PDF uniquement, daté de moins de 3
											mois.
										</FieldNote>
									}>
									{kbisImage ? (
										<FileRow
											palette={palette}
											name={
												kbisImage.fileName ||
												kbisImage.name ||
												"Document sélectionné"
											}
											caption='Prêt à être envoyé'
											trailing={
												<Pressable
													onPress={() =>
														setKbisImage(null)
													}
													hitSlop={12}
													accessibilityRole='button'
													accessibilityLabel='Retirer le document'
													style={({ pressed }) => ({
														width: 24,
														height: 24,
														borderRadius: 12,
														alignItems: "center",
														justifyContent:
															"center",
														backgroundColor:
															palette.muted50,
														opacity: pressed
															? 0.6
															: 1,
													})}>
													<X
														size={14}
														color={
															palette.cardBackground
														}
														strokeWidth={3}
													/>
												</Pressable>
											}
										/>
									) : (
										<Pressable
											onPress={handlePickPDF}
											accessibilityRole='button'
											accessibilityLabel='Sélectionner un PDF'
											style={({ pressed }) => ({
												backgroundColor: pressed
													? palette.muted20
													: "transparent",
											})}>
											<View
												style={{
													flexDirection: "row",
													alignItems: "center",
													gap: 12,
													minHeight: 60,
													paddingHorizontal: 16,
												}}>
												<View
													style={{
														width: 36,
														height: 36,
														borderRadius: 8,
														alignItems: "center",
														justifyContent:
															"center",
														backgroundColor:
															palette.tint20,
													}}>
													<Upload
														size={18}
														color={palette.tint}
													/>
												</View>
												<Text
													style={{
														flex: 1,
														fontSize: 16,
														lineHeight: 21,
														fontFamily:
															"Inter_500Medium",
														color: palette.tint,
													}}>
													Sélectionner un PDF
												</Text>
											</View>
										</Pressable>
									)}
								</FormSection>
							</>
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
									À propos du KBIS
								</Text>
								<Text
									style={{
										fontSize: 14,
										lineHeight: 20,
										color: palette.muted,
									}}>
									L'extrait KBIS est la carte d'identité de
									votre entreprise. Il doit dater de moins de
									3 mois pour être accepté. Vous pouvez
									l'obtenir gratuitement sur{" "}
									<Text
										onPress={() =>
											Linking.openURL(
												"https://www.infogreffe.fr",
											).catch(() => {})
										}
										accessibilityRole='link'
										style={{
											fontFamily: "Inter_500Medium",
											color: palette.tint,
										}}>
										infogreffe.fr
									</Text>
									.
								</Text>
							</View>
						</View>
					</Animated.View>
				</ScrollView>
			</KeyboardAvoidingView>

			{/* Action principale fixe : choisir le PDF, puis l'envoyer */}
			{canUpload && (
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
					{kbisImage ? (
						<PrimaryButton
							palette={palette}
							label={
								isSubmitting
									? "Envoi en cours…"
									: "Envoyer le KBIS"
							}
							loading={isSubmitting}
							disabled={!siretComplete}
							onPress={handleSubmitKBIS}
						/>
					) : (
						<PrimaryButton
							palette={palette}
							label='Sélectionner un PDF'
							onPress={handlePickPDF}
						/>
					)}
				</View>
			)}

			{/* Feuille — Forme juridique */}
			<Actionsheet
				isOpen={showLegalFormSheet}
				onClose={() => setShowLegalFormSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						paddingBottom: 32,
						paddingHorizontal: 0,
						backgroundColor: palette.background,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader palette={palette} title='Forme juridique' />
					<ActionsheetScrollView
						style={{ width: "100%" }}
						contentContainerStyle={{ paddingHorizontal: 20 }}>
						<FormSection palette={palette}>
							{LEGAL_FORMS.map((f, i) => (
								<CheckRow
									key={f.value}
									palette={palette}
									badge={f.value}
									label={f.label.split(" — ")[1] || f.label}
									selected={legalForm === f.value}
									onPress={() => {
										setLegalForm(f.value);
										setShowLegalFormSheet(false);
									}}
									last={i === LEGAL_FORMS.length - 1}
								/>
							))}
						</FormSection>
					</ActionsheetScrollView>
				</ActionsheetContent>
			</Actionsheet>
		</View>
	);
}

// Fichier enregistré : protégé (rien à protéger avant le premier envoi)
export default withSensitiveGate(KBISDocumentVerification, {
	enabled: (auth) => !!auth.userCompany?.kbis_url,
	title: "K-BIS protégé",
	message: "Déverrouillez pour afficher l'extrait K-BIS de l'entreprise.",
	prompt: "Afficher vos documents",
});
