/**
 * Création / modification d'une formation du catalogue (?id= pour modifier).
 * Une nouvelle formation est enregistrée en brouillon ; la publication se fait
 * depuis sa fiche (centertraining), une fois les sessions ajoutées.
 */
import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	CheckRow,
	FieldNote,
	FormRow,
	FormSection,
	PickerRow,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar, SegmentedControl } from "@/components/DocumentKit";
import AddressField, { addressFromRow } from "@/components/AddressField";
import TrainingCategorySheet from "@/components/TrainingCategorySheet";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINER_DOC_TYPES,
	getTrainerRequirements,
} from "@/constants/trainingRequirements";
import { FUNDING_OPTIONS, LOCATION_TYPES } from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";

/** « 1 250,50 » → 125050 ; vide → null ; invalide → NaN */
const parsePriceCents = (v) => {
	const clean = v.replace(/\s/g, "").replace(",", ".");
	if (!clean) return null;
	const n = Number(clean);
	return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};

/** « 35 » ou « 10,5 » → nombre ; vide → null ; invalide → NaN */
const parseHours = (v) => {
	const clean = v.replace(",", ".").trim();
	if (!clean) return null;
	const n = Number(clean);
	return Number.isFinite(n) && n > 0 ? n : NaN;
};

const centsToInput = (cents) =>
	cents == null ? "" : String(cents / 100).replace(".", ",");

export default function TrainingForm() {
	const { id } = useLocalSearchParams();
	const isEdit = !!id;
	const router = useRouter();
	const { user, accessToken, userTrainingCenter } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { categories, byCode } = useTrainingCategories(accessToken);

	const [loading, setLoading] = useState(isEdit);
	const [categoryCode, setCategoryCode] = useState(null);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [prerequisites, setPrerequisites] = useState("");
	const [hours, setHours] = useState("");
	const [price, setPrice] = useState("");
	const [funding, setFunding] = useState([]);
	const [locationType, setLocationType] = useState("onsite");
	const [address, setAddress] = useState(() =>
		addressFromRow(userTrainingCenter),
	);
	const [sheetOpen, setSheetOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");

	// Modification : préremplissage
	useEffect(() => {
		if (!isEdit || !accessToken) return;
		(async () => {
			try {
				const { data, error: e } = await createSupabaseClient(
					accessToken,
				)
					.from("trainings")
					.select("*")
					.eq("id", id)
					.single();
				if (e) throw e;
				setCategoryCode(data.category_code);
				setTitle(data.title || "");
				setDescription(data.description || "");
				setPrerequisites(data.prerequisites || "");
				setHours(
					data.duration_hours != null
						? String(data.duration_hours).replace(".", ",")
						: "",
				);
				setPrice(centsToInput(data.price_cents));
				setFunding(data.funding_options || []);
				setLocationType(data.location_type || "onsite");
				setAddress(addressFromRow(data));
			} catch (e) {
				console.error("Chargement de la formation :", e);
				toast.error("Impossible de charger la formation");
				router.back();
			} finally {
				setLoading(false);
			}
		})();
	}, [id, accessToken]);

	const category = byCode[categoryCode];
	const requirements = getTrainerRequirements(category);
	const needsAddress = locationType !== "remote";
	const hoursValue = parseHours(hours);
	const priceValue = parsePriceCents(price);

	let fieldError = "";
	if (Number.isNaN(hoursValue)) fieldError = "Durée invalide (en heures).";
	else if (Number.isNaN(priceValue)) fieldError = "Prix invalide.";

	const canSubmit =
		!!categoryCode &&
		title.trim().length > 0 &&
		(!needsAddress || !!address) &&
		!fieldError;

	const toggleFunding = (code) =>
		setFunding((list) =>
			list.includes(code)
				? list.filter((c) => c !== code)
				: [...list, code],
		);

	const selectCategory = (c) => {
		// Titre proposé à partir de la catégorie s'il est vide ou encore celui par défaut
		if (!title.trim() || title === category?.label) setTitle(c.label);
		setCategoryCode(c.code);
		setSheetOpen(false);
	};

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		const payload = {
			category_code: categoryCode,
			title: title.trim(),
			description: description.trim() || null,
			prerequisites: prerequisites.trim() || null,
			duration_hours: hoursValue,
			price_cents: priceValue,
			funding_options: funding,
			location_type: locationType,
			street: needsAddress ? address?.street || null : null,
			postcode: needsAddress ? address?.postcode || null : null,
			city: needsAddress ? address?.city || null : null,
			department_code: needsAddress
				? address?.department_code || null
				: null,
			latitude: needsAddress ? (address?.latitude ?? null) : null,
			longitude: needsAddress ? (address?.longitude ?? null) : null,
		};
		try {
			const supabase = createSupabaseClient(accessToken);
			if (isEdit) {
				const { error: e } = await supabase
					.from("trainings")
					.update(payload)
					.eq("id", id);
				if (e) throw e;
				toast.success("Formation mise à jour");
				router.back();
			} else {
				const { data, error: e } = await supabase
					.from("trainings")
					.insert({ ...payload, center_id: user.id })
					.select("id")
					.single();
				if (e) throw e;
				toast.success("Brouillon créé", {
					description: "Ajoutez une session pour pouvoir publier.",
				});
				router.replace({
					pathname: "/centertraining",
					params: { id: data.id },
				});
			}
		} catch (e) {
			console.error("Enregistrement de la formation :", e);
			setError(
				"L'enregistrement a échoué. Vérifiez votre connexion puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	if (loading) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.background,
				}}>
				<ActivityIndicator color={palette.tint} />
			</View>
		);
	}

	return (
		<KeyboardAvoidingView
			style={{ flex: 1, backgroundColor: palette.background }}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
			keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
			<Stack.Screen
				options={{
					headerTitle: isEdit
						? "Modifier la formation"
						: "Nouvelle formation",
				}}
			/>
			<ScrollView
				keyboardShouldPersistTaps='handled'
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: 32,
					gap: 28,
				}}>
				<FormSection palette={palette} title='Formation'>
					<PickerRow
						palette={palette}
						label='Catégorie'
						required
						value={category?.label || ""}
						placeholder='Choisir'
						onPress={() => setSheetOpen(true)}
					/>
					<FormRow palette={palette} label='Intitulé' required>
						<RowInput
							palette={palette}
							value={title}
							onChangeText={setTitle}
							placeholder='Ex. SSIAP 1 — initial'
							maxLength={120}
						/>
					</FormRow>
					<FormRow palette={palette} label='Durée'>
						<RowInput
							palette={palette}
							value={hours}
							onChangeText={setHours}
							placeholder='Nombre d’heures'
							keyboardType='decimal-pad'
						/>
						{hours ? (
							<Text
								style={{ fontSize: 16, color: palette.muted }}>
								h
							</Text>
						) : null}
					</FormRow>
					<FormRow palette={palette} label='Prix' last>
						<RowInput
							palette={palette}
							value={price}
							onChangeText={setPrice}
							placeholder='Indicatif, TTC'
							keyboardType='decimal-pad'
						/>
						{price ? (
							<Text
								style={{ fontSize: 16, color: palette.muted }}>
								€
							</Text>
						) : null}
					</FormRow>
				</FormSection>

				{fieldError ? (
					<FieldNote palette={palette} tone='danger'>
						{fieldError}
					</FieldNote>
				) : null}

				<FormSection
					palette={palette}
					title='Présentation'
					footer={
						<FieldNote palette={palette}>
							Le paiement se fait directement auprès de votre
							centre : le prix est affiché à titre indicatif.
						</FieldNote>
					}>
					<FormRow palette={palette} label='Programme' minHeight={96}>
						<RowInput
							palette={palette}
							value={description}
							onChangeText={setDescription}
							placeholder='Objectifs, contenu, évaluation…'
							multiline
							maxLength={3000}
							style={{ minHeight: 72, textAlignVertical: "top" }}
						/>
					</FormRow>
					<FormRow
						palette={palette}
						label='Prérequis'
						minHeight={72}
						last>
						<RowInput
							palette={palette}
							value={prerequisites}
							onChangeText={setPrerequisites}
							placeholder='Ex. carte CNAPS, PSC1…'
							multiline
							maxLength={1000}
							style={{ minHeight: 48, textAlignVertical: "top" }}
						/>
					</FormRow>
				</FormSection>

				<FormSection palette={palette} title='Financements acceptés'>
					{FUNDING_OPTIONS.map((f, i) => (
						<CheckRow
							key={f.code}
							palette={palette}
							badge={f.badge}
							label={f.label}
							selected={funding.includes(f.code)}
							onPress={() => toggleFunding(f.code)}
							last={i === FUNDING_OPTIONS.length - 1}
						/>
					))}
				</FormSection>

				<View style={{ gap: 12 }}>
					<SegmentedControl
						palette={palette}
						options={LOCATION_TYPES}
						value={locationType}
						onChange={setLocationType}
					/>
					{needsAddress ? (
						<FormSection
							palette={palette}
							title='Lieu de la formation'
							footer={
								<FieldNote palette={palette}>
									Par défaut, l'adresse de votre centre.
								</FieldNote>
							}>
							<AddressField
								palette={palette}
								value={address}
								onChange={setAddress}
								required
							/>
						</FormSection>
					) : null}
				</View>

				{category ? (
					<FormSection
						palette={palette}
						title='Justificatifs exigés des formateurs'
						footer={
							<FieldNote palette={palette}>
								Assigner un formateur est facultatif. S'il est
								assigné, il doit être vérifié pour cette
								catégorie avec ces documents.
							</FieldNote>
						}>
						{requirements.map((code, i) => (
							<View
								key={code}
								style={{
									minHeight: 44,
									justifyContent: "center",
									paddingHorizontal: 16,
									paddingVertical: 10,
									borderBottomWidth:
										i < requirements.length - 1 ? 1 : 0,
									borderBottomColor: palette.border,
								}}>
								<Text
									style={{
										fontSize: 15,
										lineHeight: 20,
										color: palette.text,
									}}>
									{TRAINER_DOC_TYPES[code]?.label || code}
								</Text>
							</View>
						))}
					</FormSection>
				) : null}

				{error ? (
					<FieldNote palette={palette} tone='danger'>
						{error}
					</FieldNote>
				) : null}
			</ScrollView>

			<BottomActionBar
				palette={palette}
				note={
					canSubmit
						? null
						: needsAddress
							? "Catégorie, intitulé et lieu sont obligatoires."
							: "Catégorie et intitulé sont obligatoires."
				}
				label={isEdit ? "Enregistrer" : "Créer le brouillon"}
				onPress={handleSubmit}
				disabled={!canSubmit}
				loading={submitting}
			/>

			<TrainingCategorySheet
				palette={palette}
				visible={sheetOpen}
				categories={categories}
				value={categoryCode}
				onSelect={selectCategory}
				onClose={() => setSheetOpen(false)}
			/>
		</KeyboardAvoidingView>
	);
}
