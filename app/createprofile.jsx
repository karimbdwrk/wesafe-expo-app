/**
 * Création du profil candidat, en 4 étapes : identité, adresse, profil
 * (taille, poids, langues, permis), récapitulatif.
 */
import React, { useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetScrollView,
} from "@/components/ui/actionsheet";
import {
	CheckRow,
	FieldNote,
	FormRow,
	FormSection,
	PickerRow,
	PrimaryButton,
	RadioRow,
	RowInput,
	SheetHeader,
} from "@/components/FormKit";
import { InfoRow } from "@/components/DocumentKit";
import { Switch } from "@/components/ui/switch";
import AddressField, {
	withAdministrativeArea,
} from "@/components/AddressField";
import { StepBody, StepFooter, StepHeader } from "@/components/StepFlowKit";

import { useAuth } from "@/context/AuthContext";
import { createSupabaseClient } from "@/lib/supabase";
import { useDataContext } from "@/context/DataContext";
import { CREATE_PROFILE } from "@/utils/activityEvents";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { DRIVING_LICENSES } from "@/constants/drivinglicences";
import { languages as LANGUAGES } from "@/constants/languages";

const GENDERS = [
	{ label: "Homme", value: "male" },
	{ label: "Femme", value: "female" },
];

const DL_GROUP_LABELS = {
	moto: "Moto",
	vehicule_leger: "Véhicule léger",
	poids_lourd: "Poids lourd",
	transport_personnes: "Transport de personnes",
};

const STEPS = [
	{
		title: "Qui êtes-vous ?",
		subtitle: "Ces informations figurent sur votre profil et vos contrats.",
	},
	{
		title: "Où habitez-vous ?",
		subtitle: "Pour vous proposer des missions près de chez vous.",
	},
	{
		title: "Votre profil",
		subtitle: "Les recruteurs en sécurité privée y prêtent attention.",
	},
	{
		title: "Tout est correct ?",
		subtitle: "Vous pourrez modifier ces informations plus tard.",
	},
];

const DEFAULT_DATE = new Date(1990, 0, 1);

const formatDate = (d) =>
	`${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

const formatName = (val) => {
	const cleaned = val.replace(/[^a-zA-ZÀ-ÖØ-öø-ÿ \-]/g, "");
	return cleaned
		.toLowerCase()
		.replace(/(^|[\s\-])(\S)/g, (_, sep, char) => sep + char.toUpperCase());
};

const formatPhone = (val) => {
	let digits = val.replace(/\D/g, "");
	// Supprimer le 0 initial si présent
	if (digits.startsWith("0")) digits = digits.slice(1);
	// N'accepter que les numéros mobiles (6 ou 7)
	if (digits.length > 0 && digits[0] !== "6" && digits[0] !== "7") {
		digits = "";
	}
	// Limiter à 9 chiffres
	digits = digits.slice(0, 9);
	// Formater : X XX XX XX XX
	let formatted = "";
	for (let i = 0; i < digits.length; i++) {
		if (i === 1 || i === 3 || i === 5 || i === 7) formatted += " ";
		formatted += digits[i];
	}
	return formatted;
};

const groupedLicenses = Object.entries(DRIVING_LICENSES).reduce(
	(acc, [key, dl]) => {
		if (!acc[dl.category]) acc[dl.category] = [];
		acc[dl.category].push({ key, ...dl });
		return acc;
	},
	{},
);

/** Unité affichée à droite d'un champ numérique. */
const Unit = ({ palette, children }) => (
	<Text style={{ fontSize: 16, lineHeight: 21, color: palette.muted }}>
		{children}
	</Text>
);

const CreateProfile = () => {
	const router = useRouter();
	const { user, setJustSignup, loadSession, accessToken } = useAuth();
	const { create, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { height: screenHeight } = useWindowDimensions();

	const scrollRef = useRef(null);
	const [step, setStep] = useState(1);
	const [submitting, setSubmitting] = useState(false);

	// Étape 1
	const [firstname, setFirstname] = useState("");
	const [lastname, setLastname] = useState("");
	const [birthdayDate, setBirthdayDate] = useState(DEFAULT_DATE);
	const [birthdaySet, setBirthdaySet] = useState(false);
	const [showDatePicker, setShowDatePicker] = useState(false);
	const [gender, setGender] = useState("");
	const [phone, setPhone] = useState("");

	// Étape 2
	const [addrSelected, setAddrSelected] = useState(null);

	// Étape 3
	const [height, setHeight] = useState("");
	const [weight, setWeight] = useState("");
	const [drivingLicenses, setDrivingLicenses] = useState([]);
	const [showDrivingLicenseSheet, setShowDrivingLicenseSheet] =
		useState(false);
	const [languages, setLanguages] = useState([]);
	const [showLanguageSheet, setShowLanguageSheet] = useState(false);
	// Débute dans la sécurité (pas de carte pro ni de diplôme)
	const [isBeginner, setIsBeginner] = useState(false);
	// Alertes de recyclage proposées cochées (désactivables dans les paramètres)
	const [recyclingAlerts, setRecyclingAlerts] = useState(true);

	const toggleIn = (setter, value) =>
		setter((prev) =>
			prev.includes(value)
				? prev.filter((v) => v !== value)
				: [...prev, value],
		);

	const handleCreateProfile = async () => {
		if (!firstname.trim() || !lastname.trim()) {
			toast.error("Merci de remplir votre nom et prénom");
			return;
		}
		setSubmitting(true);
		try {
			const profileData = {
				lastname,
				firstname,
				email: user.email,
				...(phone.replace(/\s/g, "").length === 9 && {
					phone: `+33${phone.replace(/\s/g, "")}`,
				}),
				...(birthdaySet && {
					birthday: `${birthdayDate.getFullYear()}-${String(birthdayDate.getMonth() + 1).padStart(2, "0")}-${String(birthdayDate.getDate()).padStart(2, "0")}`,
				}),
				...(gender && { gender }),
				...(addrSelected && {
					street: addrSelected.street,
					city: addrSelected.city,
					postcode: addrSelected.postcode,
					department: addrSelected.department,
					region: addrSelected.region,
					department_code: addrSelected.department_code,
					region_code: addrSelected.region_code,
					latitude: addrSelected.latitude,
					longitude: addrSelected.longitude,
				}),
				...(height && { height: parseFloat(height) }),
				...(weight && { weight: parseFloat(weight) }),
				...(drivingLicenses.length > 0 && {
					driving_licenses: drivingLicenses.join(", "),
				}),
				...(languages.length > 0 && {
					languages: languages.join(", "),
				}),
				is_beginner: isBeginner,
				recycling_alerts: recyclingAlerts,
				profile_status: "pending",
			};

			trackActivity(CREATE_PROFILE);
			await create("profiles", profileData);
			try {
				const supabase = createSupabaseClient(accessToken);
				await supabase.functions.invoke(
					"send-candidate-welcome-email",
					{
						body: {
							firstName: firstname.trim(),
							candidateEmail: user.email,
						},
					},
				);
			} catch (e) {
				console.error("Erreur envoi email bienvenue:", e);
			}
			await loadSession();
			setJustSignup(false);
			await new Promise((resolve) => setTimeout(resolve, 500));
			router.replace("/tabs/(tabs)");
		} catch (error) {
			toast.error("Impossible de créer le profil", {
				description: "Vérifiez votre connexion puis réessayez.",
			});
			console.log("❌ Error create profile", error);
		} finally {
			setSubmitting(false);
		}
	};

	// Ce qui manque pour passer à l'étape suivante (null = complet)
	const missing =
		step === 1
			? !firstname.trim()
				? "Indiquez votre prénom."
				: !lastname.trim()
					? "Indiquez votre nom."
					: !birthdaySet
						? "Indiquez votre date de naissance."
						: !gender
							? "Indiquez votre genre."
							: null
			: step === 2
				? !addrSelected
					? "Choisissez votre adresse dans les suggestions."
					: null
				: step === 3
					? !height.trim()
						? "Indiquez votre taille."
						: !weight.trim()
							? "Indiquez votre poids."
							: !languages.length
								? "Ajoutez au moins une langue parlée."
								: null
					: null;

	const goTo = (next) => {
		setStep(next);
		scrollRef.current?.scrollTo({ y: 0, animated: false });
	};

	const languageNames = languages
		.map((code) => LANGUAGES.find((l) => l.code === code)?.name || code)
		.join(", ");
	const genderLabel = GENDERS.find((g) => g.value === gender)?.label;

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
						{/* ---- Étape 1 : identité ---- */}
						{step === 1 && (
							<>
								<FormSection palette={palette} title='Identité'>
									<FormRow
										palette={palette}
										label='Prénom'
										required>
										<RowInput
											palette={palette}
											value={firstname}
											onChangeText={(v) =>
												setFirstname(formatName(v))
											}
											placeholder='Jean'
											textContentType='givenName'
											returnKeyType='next'
										/>
									</FormRow>
									<FormRow
										palette={palette}
										label='Nom'
										required>
										<RowInput
											palette={palette}
											value={lastname}
											onChangeText={(v) =>
												setLastname(formatName(v))
											}
											placeholder='Dupont'
											textContentType='familyName'
										/>
									</FormRow>
									<PickerRow
										palette={palette}
										label='Naissance'
										required
										value={
											birthdaySet
												? formatDate(birthdayDate)
												: null
										}
										placeholder='Choisir une date'
										onPress={() => setShowDatePicker(true)}
										last
									/>
								</FormSection>

								<FormSection palette={palette} title='Genre'>
									{GENDERS.map((g, i) => (
										<RadioRow
											key={g.value}
											palette={palette}
											label={g.label}
											selected={gender === g.value}
											onPress={() =>
												setGender(
													gender === g.value
														? ""
														: g.value,
												)
											}
											last={i === GENDERS.length - 1}
										/>
									))}
								</FormSection>

								<FormSection
									palette={palette}
									title='Contact'
									footer={
										<FieldNote palette={palette}>
											Facultatif. Les recruteurs pourront
											vous appeler une fois sélectionné.
										</FieldNote>
									}>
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
							</>
						)}

						{/* ---- Étape 2 : adresse ---- */}
						{step === 2 && (
							<FormSection
								palette={palette}
								title='Adresse'
								footer={
									addrSelected?.department ? (
										<FieldNote palette={palette}>
											{[
												addrSelected.department,
												addrSelected.region,
											]
												.filter(Boolean)
												.join(" · ")}
										</FieldNote>
									) : (
										<FieldNote palette={palette}>
											Tapez au moins 3 caractères puis
											choisissez une suggestion.
										</FieldNote>
									)
								}>
								<AddressField
									palette={palette}
									value={addrSelected}
									onChange={(a) =>
										setAddrSelected(
											withAdministrativeArea(a),
										)
									}
									required
								/>
							</FormSection>
						)}

						{/* ---- Étape 3 : profil ---- */}
						{step === 3 && (
							<>
								<FormSection palette={palette} title='Physique'>
									<FormRow
										palette={palette}
										label='Taille'
										required>
										<RowInput
											palette={palette}
											value={height}
											onChangeText={setHeight}
											placeholder='175'
											keyboardType='numeric'
											maxLength={3}
										/>
										<Unit palette={palette}>cm</Unit>
									</FormRow>
									<FormRow
										palette={palette}
										label='Poids'
										required
										last>
										<RowInput
											palette={palette}
											value={weight}
											onChangeText={setWeight}
											placeholder='70'
											keyboardType='numeric'
											maxLength={3}
										/>
										<Unit palette={palette}>kg</Unit>
									</FormRow>
								</FormSection>

								<FormSection
									palette={palette}
									title='Compétences'>
									<PickerRow
										palette={palette}
										label='Langues'
										required
										value={languageNames}
										placeholder='Choisir'
										onPress={() =>
											setShowLanguageSheet(true)
										}
									/>
									<PickerRow
										palette={palette}
										label='Permis'
										value={drivingLicenses.join(", ")}
										placeholder='Aucun'
										onPress={() =>
											setShowDrivingLicenseSheet(true)
										}
										last
									/>
								</FormSection>

								<FormSection
									palette={palette}
									title='Expérience'
									footer="Vous n'avez pas encore de carte professionnelle ni de diplôme de sécurité ? Activez cette option : vous pourrez réserver une formation pour démarrer, puis postuler aux offres une fois votre carte pro ajoutée.">
									<FormRow
										palette={palette}
										label='Je débute'
										minHeight={56}
										last>
										<View style={{ flex: 1 }} />
										<Switch
											value={isBeginner}
											onValueChange={setIsBeginner}
										/>
									</FormRow>
								</FormSection>

								<FormSection
									palette={palette}
									title='Recyclages'
									footer="Quand une carte CNAPS, un SSIAP ou un SST arrive à échéance, WeSafe vous signale les sessions de recyclage ouvertes dans votre région. Aucun centre ne reçoit vos coordonnées. Désactivable à tout moment dans les paramètres.">
									<FormRow
										palette={palette}
										label='Me prévenir avant expiration'
										minHeight={56}
										last>
										<View style={{ flex: 1 }} />
										<Switch
											value={recyclingAlerts}
											onValueChange={setRecyclingAlerts}
										/>
									</FormRow>
								</FormSection>
							</>
						)}

						{/* ---- Étape 4 : récapitulatif ---- */}
						{step === 4 && (
							<>
								<FormSection palette={palette} title='Identité'>
									<InfoRow
										palette={palette}
										label='Prénom'
										value={firstname || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Nom'
										value={lastname || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Naissance'
										value={
											birthdaySet
												? formatDate(birthdayDate)
												: "—"
										}
									/>
									<InfoRow
										palette={palette}
										label='Genre'
										value={genderLabel || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Mobile'
										value={phone ? `+33 ${phone}` : "—"}
										last
									/>
								</FormSection>
								<FormSection palette={palette} title='Adresse'>
									<InfoRow
										palette={palette}
										label='Adresse'
										value={addrSelected?.label || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Département'
										value={addrSelected?.department || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Région'
										value={addrSelected?.region || "—"}
										last
									/>
								</FormSection>
								<FormSection palette={palette} title='Profil'>
									<InfoRow
										palette={palette}
										label='Taille'
										value={height ? `${height} cm` : "—"}
									/>
									<InfoRow
										palette={palette}
										label='Poids'
										value={weight ? `${weight} kg` : "—"}
									/>
									<InfoRow
										palette={palette}
										label='Langues'
										value={languageNames || "—"}
									/>
									<InfoRow
										palette={palette}
										label='Permis'
										value={
											drivingLicenses.length
												? drivingLicenses.join(", ")
												: "—"
										}
									/>
									<InfoRow
										palette={palette}
										label='Expérience'
										value={
											isBeginner
												? "Je débute dans la sécurité"
												: "Agent de sécurité"
										}
										last
									/>
								</FormSection>
							</>
						)}
					</StepBody>
				</KeyboardAwareScrollView>

				<StepFooter
					palette={palette}
					note={missing}
					onBack={step > 1 ? () => goTo(step - 1) : null}
					label={
						step < STEPS.length ? "Continuer" : "Créer mon profil"
					}
					onPress={
						step < STEPS.length
							? () => {
									if (!missing) goTo(step + 1);
								}
							: handleCreateProfile
					}
					disabled={!!missing}
					loading={submitting}
				/>
			</KeyboardAvoidingContainer>

			{/* Feuille — Date de naissance (iOS) */}
			{Platform.OS === "ios" && (
				<Actionsheet
					isOpen={showDatePicker}
					onClose={() => setShowDatePicker(false)}>
					<ActionsheetBackdrop />
					<ActionsheetContent
						style={{
							paddingBottom: 32,
							paddingHorizontal: 0,
							backgroundColor: palette.cardBackground,
						}}>
						<ActionsheetDragIndicatorWrapper>
							<ActionsheetDragIndicator />
						</ActionsheetDragIndicatorWrapper>
						<SheetHeader
							palette={palette}
							title='Date de naissance'
						/>
						<DateTimePicker
							value={birthdayDate}
							mode='date'
							display='spinner'
							locale='fr-FR'
							maximumDate={new Date()}
							minimumDate={new Date(1920, 0, 1)}
							onChange={(_, d) => {
								if (d) setBirthdayDate(d);
							}}
							style={{ width: "100%" }}
							textColor={palette.text}
						/>
						<View
							style={{
								width: "100%",
								paddingHorizontal: 20,
								marginTop: 8,
							}}>
							<PrimaryButton
								palette={palette}
								label='Valider'
								onPress={() => {
									setBirthdaySet(true);
									setShowDatePicker(false);
								}}
							/>
						</View>
					</ActionsheetContent>
				</Actionsheet>
			)}

			{/* Android : sélecteur natif */}
			{Platform.OS === "android" && showDatePicker && (
				<DateTimePicker
					value={birthdayDate}
					mode='date'
					display='calendar'
					maximumDate={new Date()}
					minimumDate={new Date(1920, 0, 1)}
					onChange={(_, d) => {
						setShowDatePicker(false);
						if (d) {
							setBirthdayDate(d);
							setBirthdaySet(true);
						}
					}}
				/>
			)}

			{/* Feuille — Langues */}
			<Actionsheet
				isOpen={showLanguageSheet}
				onClose={() => setShowLanguageSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Langues parlées'
						onClear={
							languages.length > 0 ? () => setLanguages([]) : null
						}
					/>
					<ActionsheetScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%", height: screenHeight * 0.5 }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 16,
						}}>
						<FormSection palette={palette}>
							{LANGUAGES.map((lang, i) => (
								<CheckRow
									key={lang.code}
									palette={palette}
									badge={lang.code}
									label={lang.name}
									selected={languages.includes(lang.code)}
									onPress={() =>
										toggleIn(setLanguages, lang.code)
									}
									last={i === LANGUAGES.length - 1}
								/>
							))}
						</FormSection>
					</ActionsheetScrollView>
					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: 32,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						<PrimaryButton
							palette={palette}
							label={
								languages.length > 0
									? `Valider (${languages.length})`
									: "Valider"
							}
							onPress={() => setShowLanguageSheet(false)}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>

			{/* Feuille — Permis de conduire */}
			<Actionsheet
				isOpen={showDrivingLicenseSheet}
				onClose={() => setShowDrivingLicenseSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Permis de conduire'
						onClear={
							drivingLicenses.length > 0
								? () => setDrivingLicenses([])
								: null
						}
					/>
					<ActionsheetScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%", height: screenHeight * 0.5 }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 16,
							gap: 24,
						}}>
						{Object.entries(groupedLicenses).map(
							([groupKey, items]) => (
								<FormSection
									key={groupKey}
									palette={palette}
									title={
										DL_GROUP_LABELS[groupKey] || groupKey
									}>
									{items.map((dl, i) => (
										<CheckRow
											key={dl.key}
											palette={palette}
											badge={dl.acronym}
											label={dl.name}
											selected={drivingLicenses.includes(
												dl.acronym,
											)}
											onPress={() =>
												toggleIn(
													setDrivingLicenses,
													dl.acronym,
												)
											}
											last={i === items.length - 1}
										/>
									))}
								</FormSection>
							),
						)}
					</ActionsheetScrollView>
					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: 32,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						<PrimaryButton
							palette={palette}
							label={
								drivingLicenses.length > 0
									? `Valider (${drivingLicenses.length})`
									: "Valider"
							}
							onPress={() => setShowDrivingLicenseSheet(false)}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</>
	);
};

export default CreateProfile;
