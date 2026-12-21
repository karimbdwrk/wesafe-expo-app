/**
 * Création de l'entreprise (pro), en 3 étapes : informations, documents
 * (SIRET, forme juridique, KBIS), siège social (facultatif).
 * L'entreprise est ensuite validée par l'équipe WeSafe.
 */
import React, { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import axios from "axios";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import { Check, FileText, Upload, X } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
} from "@/components/ui/actionsheet";
import {
	FieldNote,
	FormRow,
	FormSection,
	PickerRow,
	RadioRow,
	RowInput,
	SheetHeader,
} from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import AddressField, {
	withAdministrativeArea,
} from "@/components/AddressField";
import { StepBody, StepFooter, StepHeader } from "@/components/StepFlowKit";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const DOCUMENTS_BUCKET = "kbis";

const LEGAL_FORMS = [
	{ label: "SASU — SAS Unipersonnelle", value: "SASU" },
	{ label: "SAS — Société par Actions Simplifiée", value: "SAS" },
	{ label: "EURL — SARL Unipersonnelle", value: "EURL" },
	{ label: "SARL — Société à Responsabilité Limitée", value: "SARL" },
	{ label: "ME — Micro-entreprise", value: "ME" },
	{ label: "EI — Entreprise Individuelle", value: "EI" },
	{ label: "SA — Société Anonyme", value: "SA" },
];

const STEPS = [
	{
		title: "Votre entreprise",
		subtitle: "Ces informations apparaîtront sur vos offres d'emploi.",
	},
	{
		title: "Vos justificatifs",
		subtitle:
			"Notre équipe vérifie chaque entreprise avant d'activer la publication d'offres.",
	},
	{
		title: "Votre siège social",
		subtitle: "Facultatif : vous pourrez le renseigner plus tard.",
	},
];

const formatPhone = (val) => {
	let digits = val.replace(/\D/g, "");
	if (digits.startsWith("0")) digits = digits.slice(1);
	if (digits.length > 0 && digits[0] !== "6" && digits[0] !== "7") {
		digits = "";
	}
	digits = digits.slice(0, 9);
	let formatted = "";
	for (let i = 0; i < digits.length; i++) {
		if (i === 1 || i === 3 || i === 5 || i === 7) formatted += " ";
		formatted += digits[i];
	}
	return formatted;
};

const formatSiret = (raw) => {
	if (raw.length <= 3) return raw;
	if (raw.length <= 6) return `${raw.slice(0, 3)} ${raw.slice(3)}`;
	if (raw.length <= 9)
		return `${raw.slice(0, 3)} ${raw.slice(3, 6)} ${raw.slice(6)}`;
	return `${raw.slice(0, 3)} ${raw.slice(3, 6)} ${raw.slice(6, 9)} ${raw.slice(9)}`;
};

const CreateCompany = () => {
	const router = useRouter();
	const { user, setJustSignup, setRole, loadSession, accessToken } =
		useAuth();
	const { create, update, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const scrollRef = useRef(null);
	const [step, setStep] = useState(1);
	const [submitting, setSubmitting] = useState(false);

	// Étape 1
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [legalLastname, setLegalLastname] = useState("");
	const [legalFirstname, setLegalFirstname] = useState("");
	const [phone, setPhone] = useState("");

	// Étape 2
	const [siret, setSiret] = useState("");
	const [legalForm, setLegalForm] = useState("");
	const [showLegalFormSheet, setShowLegalFormSheet] = useState(false);
	const [kbisImage, setKbisImage] = useState(null);

	// Étape 3
	const [addrSelected, setAddrSelected] = useState(null);
	const [complement, setComplement] = useState("");

	// ─── KBIS picker ─────────────────────────────────────────────
	const handlePickDocument = async () => {
		try {
			const result = await DocumentPicker.getDocumentAsync({
				type: ["application/pdf"],
				copyToCacheDirectory: true,
			});
			if (!result.canceled && result.assets?.[0])
				setKbisImage(result.assets[0]);
		} catch (e) {
			console.error("Document picker error:", e);
		}
	};

	// ─── KBIS upload ──────────────────────────────────────────────
	const uploadKBIS = async () => {
		if (!kbisImage?.uri) return null;
		const formData = new FormData();
		const originalName = kbisImage.uri.split("/").pop();
		const match = /\.(\w+)$/.exec(originalName);
		const extension = match?.[1] || "jpg";
		const mimeType = kbisImage.mimeType || `image/${extension}`;
		const storageFilename = `${user.id}/kbis_${Date.now()}.${extension}`;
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

	// ─── Create company ───────────────────────────────────────────
	const handleCreateCompany = async () => {
		setSubmitting(true);
		try {
			const companyPayload = {
				id: user.id,
				name: name.trim(),
				siret: siret.trim(),
				email: user.email,
				...(phone.replace(/\s/g, "").length === 9 && {
					phone: `+33${phone.replace(/\s/g, "")}`,
				}),
				last_minute_credits: 0,
				isConfirmed: false,
				description: description.trim(),
				legal_representative_lastname: legalLastname.trim(),
				legal_representative_firstname: legalFirstname.trim(),
				...(legalForm && { legal_form: legalForm }),
				...(addrSelected && {
					street: addrSelected.street,
					address_complement: complement.trim() || null,
					city: addrSelected.city,
					postcode: addrSelected.postcode,
					department: addrSelected.department,
					department_code: addrSelected.department_code,
					region: addrSelected.region,
					region_code: addrSelected.region_code,
					latitude: addrSelected.latitude,
					longitude: addrSelected.longitude,
				}),
			};

			trackActivity("company_created");
			const newCompanyResponse = await create(
				"companies",
				companyPayload,
			);

			const finalize = async () => {
				if (kbisImage) {
					try {
						const kbisUrl = await uploadKBIS();
						if (kbisUrl) {
							await update("companies", user.id, {
								kbis_url: kbisUrl,
								kbis_verification_status: "pending",
							});
						}
					} catch (e) {
						console.error("KBIS upload error:", e);
					}
				}
				try {
					const supabase = createSupabaseClient(accessToken);
					await supabase.functions.invoke(
						"send-company-validation-email",
						{
							body: {
								companyName: name.trim(),
								companyEmail: user.email,
							},
						},
					);
				} catch (e) {
					console.error("Erreur envoi email:", e);
				}
				if (typeof setJustSignup === "function") {
					setJustSignup(false);
					setRole("pro");
				}
				loadSession();
				router.push("/tabs/(tabs)");
			};

			if (newCompanyResponse?.status === 201) {
				await finalize();
				return;
			}
			if (
				newCompanyResponse?.status &&
				newCompanyResponse.status !== 201
			) {
				throw new Error(
					`Échec de la création. Statut: ${newCompanyResponse.status}`,
				);
			}
		} catch (error) {
			if (error?.status === 201) {
				try {
					const supabase = createSupabaseClient(accessToken);
					await supabase.functions.invoke(
						"send-company-validation-email",
						{
							body: {
								companyName: name.trim(),
								companyEmail: user.email,
							},
						},
					);
				} catch (e) {
					console.error("Erreur envoi email:", e);
				}
				if (typeof setJustSignup === "function") {
					setJustSignup(false);
					setRole("pro");
				}
				loadSession();
				router.push("/tabs/(tabs)");
				return;
			}
			console.error("Erreur création entreprise:", error);
			toast.error("Impossible de créer l'entreprise", {
				description: "Vérifiez vos informations puis réessayez.",
			});
		} finally {
			setSubmitting(false);
		}
	};

	// Ce qui manque pour passer à l'étape suivante (null = complet)
	const missing =
		step === 1
			? !name.trim()
				? "Indiquez le nom de l'entreprise."
				: !legalLastname.trim() || !legalFirstname.trim()
					? "Indiquez le nom et le prénom du représentant légal."
					: !description.trim()
						? "Ajoutez une courte description."
						: null
			: step === 2
				? siret.trim().length !== 14
					? "Le numéro SIRET doit comporter 14 chiffres."
					: !kbisImage
						? "Ajoutez votre extrait KBIS."
						: null
				: null;

	const goTo = (next) => {
		setStep(next);
		scrollRef.current?.scrollTo({ y: 0, animated: false });
	};

	const kbisName =
		kbisImage?.fileName || kbisImage?.name || "Document sélectionné";

	return (
		<>
			<KeyboardAvoidingContainer
				style={{ backgroundColor: palette.background }}>
				<KeyboardAwareScrollView
					ref={scrollRef}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 20,
						paddingBottom: 32,
						gap: 28,
					}}>
					<StepHeader
						palette={palette}
						step={step}
						total={STEPS.length}
						title={STEPS[step - 1].title}
						subtitle={STEPS[step - 1].subtitle}
					/>

					<StepBody step={step}>
						{/* ── Étape 1 : informations ── */}
						{step === 1 && (
							<>
								<FormSection
									palette={palette}
									title='Entreprise'>
									<FormRow
										palette={palette}
										label='Nom'
										required>
										<RowInput
											palette={palette}
											value={name}
											onChangeText={setName}
											placeholder='WeSafe SAS'
											autoCapitalize='sentences'
											textContentType='organizationName'
										/>
									</FormRow>
									<FormRow palette={palette} label='Email'>
										<Text
											numberOfLines={1}
											style={{
												flex: 1,
												fontSize: 16,
												lineHeight: 21,
												color: palette.muted,
											}}>
											{user?.email || ""}
										</Text>
									</FormRow>
									<FormRow
										palette={palette}
										label='Mobile'
										last>
										<Text
											style={{
												fontSize: 16,
												lineHeight: 21,
												color: palette.muted,
											}}>
											+33
										</Text>
										<RowInput
											palette={palette}
											value={phone}
											onChangeText={(v) =>
												setPhone(formatPhone(v))
											}
											placeholder='6 12 34 56 78'
											keyboardType='phone-pad'
											maxLength={13}
											style={{
												fontVariant: ["tabular-nums"],
											}}
										/>
									</FormRow>
								</FormSection>

								<FormSection
									palette={palette}
									title='Représentant légal'>
									<FormRow
										palette={palette}
										label='Nom'
										required>
										<RowInput
											palette={palette}
											value={legalLastname}
											onChangeText={setLegalLastname}
											placeholder='Dupont'
											textContentType='familyName'
										/>
									</FormRow>
									<FormRow
										palette={palette}
										label='Prénom'
										required
										last>
										<RowInput
											palette={palette}
											value={legalFirstname}
											onChangeText={setLegalFirstname}
											placeholder='Jean'
											textContentType='givenName'
										/>
									</FormRow>
								</FormSection>

								<FormSection
									palette={palette}
									title='Présentation'
									footer={
										<FieldNote palette={palette}>
											Activités, zones d'intervention,
											valeurs… Visible par les candidats.
										</FieldNote>
									}>
									<RowInput
										palette={palette}
										value={description}
										onChangeText={setDescription}
										placeholder='Décrivez votre entreprise'
										multiline
										textAlignVertical='top'
										autoCapitalize='sentences'
										style={{
											minHeight: 110,
											paddingHorizontal: 16,
											paddingTop: 14,
										}}
									/>
								</FormSection>
							</>
						)}

						{/* ── Étape 2 : justificatifs ── */}
						{step === 2 && (
							<>
								<FormSection
									palette={palette}
									title='Identifiants légaux'>
									<FormRow
										palette={palette}
										label='SIRET'
										required>
										<RowInput
											palette={palette}
											value={formatSiret(siret)}
											onChangeText={(t) =>
												setSiret(
													t
														.replace(/\D/g, "")
														.slice(0, 14),
												)
											}
											placeholder='14 chiffres'
											keyboardType='number-pad'
											maxLength={18}
											style={{
												fontVariant: ["tabular-nums"],
											}}
										/>
										{siret.length === 14 ? (
											<Check
												size={18}
												color={palette.success}
												strokeWidth={2.5}
											/>
										) : siret.length > 0 ? (
											<Text
												style={{
													fontSize: 13,
													lineHeight: 18,
													color: palette.muted,
													fontVariant: [
														"tabular-nums",
													],
												}}>
												{siret.length}/14
											</Text>
										) : null}
									</FormRow>
									<PickerRow
										palette={palette}
										label='Forme'
										value={legalForm}
										placeholder='Facultatif'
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
											Obligatoire. Au format PDF, daté de
											moins de 3 mois.
										</FieldNote>
									}>
									{kbisImage ? (
										<ChoiceRow
											palette={palette}
											icon={FileText}
											tone='success'
											title={kbisName}
											subtitle='Touchez pour remplacer'
											onPress={handlePickDocument}
											trailing={
												<Pressable
													onPress={() =>
														setKbisImage(null)
													}
													hitSlop={10}
													accessibilityRole='button'
													accessibilityLabel='Retirer le document'
													style={({ pressed }) => ({
														opacity: pressed
															? 0.5
															: 1,
													})}>
													<X
														size={18}
														color={palette.muted}
													/>
												</Pressable>
											}
											last
										/>
									) : (
										<ChoiceRow
											palette={palette}
											icon={Upload}
											title='Ajouter le KBIS'
											subtitle='Choisir un fichier PDF'
											onPress={handlePickDocument}
											last
										/>
									)}
								</FormSection>
							</>
						)}

						{/* ── Étape 3 : siège social ── */}
						{step === 3 && (
							<FormSection
								palette={palette}
								title='Adresse du siège'
								footer={
									<FieldNote palette={palette}>
										{addrSelected?.department
											? [
													addrSelected.department,
													addrSelected.region,
												]
													.filter(Boolean)
													.join(" · ")
											: "Tapez au moins 3 caractères puis choisissez une suggestion."}
									</FieldNote>
								}>
								<AddressField
									palette={palette}
									value={addrSelected}
									onChange={(a) =>
										setAddrSelected(
											withAdministrativeArea(a),
										)
									}
									complement={complement}
									onComplementChange={setComplement}
								/>
							</FormSection>
						)}
					</StepBody>
				</KeyboardAwareScrollView>

				<StepFooter
					palette={palette}
					note={missing}
					onBack={step > 1 ? () => goTo(step - 1) : null}
					label={
						step < STEPS.length
							? "Continuer"
							: "Créer mon entreprise"
					}
					onPress={
						step < STEPS.length
							? () => {
									if (!missing) goTo(step + 1);
								}
							: handleCreateCompany
					}
					disabled={!!missing}
					loading={submitting}
				/>
			</KeyboardAvoidingContainer>

			{/* Feuille — Forme juridique */}
			<Actionsheet
				isOpen={showLegalFormSheet}
				onClose={() => setShowLegalFormSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 32,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Forme juridique'
						actionLabel='Effacer'
						onAction={
							legalForm
								? () => {
										setLegalForm("");
										setShowLegalFormSheet(false);
									}
								: null
						}
					/>
					<View style={{ width: "100%", paddingHorizontal: 20 }}>
						<FormSection palette={palette}>
							{LEGAL_FORMS.map((f, i) => (
								<RadioRow
									key={f.value}
									palette={palette}
									label={f.label}
									selected={legalForm === f.value}
									onPress={() => {
										setLegalForm(f.value);
										setShowLegalFormSheet(false);
									}}
									last={i === LEGAL_FORMS.length - 1}
								/>
							))}
						</FormSection>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</>
	);
};

export default CreateCompany;
