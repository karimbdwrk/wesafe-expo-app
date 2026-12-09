/**
 * Création / modification d'une offre de formateur (?id= pour modifier).
 * Une nouvelle offre est enregistrée en brouillon ; la publication se fait
 * depuis sa fiche (centerjoboffer), une fois le centre vérifié.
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

import {
	FieldNote,
	FormRow,
	FormSection,
	PickerRow,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar, SegmentedControl } from "@/components/DocumentKit";
import AddressField, { addressFromRow } from "@/components/AddressField";
import TrainingCategorySheet from "@/components/TrainingCategorySheet";
import {
	DateRow,
	toISODate,
	todayAndTomorrow,
} from "@/components/TrainingDocKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	LOCATION_TYPES,
	TRAINER_CONTRACT_TYPES,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";

const fromISO = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);

export default function TrainerJobOfferForm() {
	const { id } = useLocalSearchParams();
	const isEdit = !!id;
	const router = useRouter();
	const { user, accessToken, userTrainingCenter } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { categories, byCode } = useTrainingCategories(accessToken);

	const [loading, setLoading] = useState(isEdit);
	const [title, setTitle] = useState("");
	const [codes, setCodes] = useState([]);
	const [contractType, setContractType] = useState("freelance");
	const [pay, setPay] = useState("");
	const [startDate, setStartDate] = useState(null);
	const [description, setDescription] = useState("");
	const [requirements, setRequirements] = useState("");
	const [locationType, setLocationType] = useState("onsite");
	const [address, setAddress] = useState(() =>
		addressFromRow(userTrainingCenter),
	);
	const [sheetOpen, setSheetOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		if (!isEdit || !accessToken) return;
		(async () => {
			try {
				const { data, error: e } = await createSupabaseClient(
					accessToken,
				)
					.from("trainer_job_offers")
					.select("*")
					.eq("id", id)
					.single();
				if (e) throw e;
				setTitle(data.title || "");
				setCodes(data.category_codes || []);
				setContractType(data.contract_type || "freelance");
				setPay(data.pay || "");
				setStartDate(fromISO(data.start_date));
				setDescription(data.description || "");
				setRequirements(data.requirements || "");
				setLocationType(data.location_type || "onsite");
				setAddress(addressFromRow(data));
			} catch (e) {
				console.error("Chargement de l'offre :", e);
				toast.error("Impossible de charger l'offre");
				router.back();
			} finally {
				setLoading(false);
			}
		})();
	}, [id, accessToken]);

	const needsAddress = locationType !== "remote";
	const { tomorrow } = todayAndTomorrow();
	const codesLabel = codes.map((c) => byCode[c]?.label || c).join(", ");
	const canSubmit =
		title.trim().length > 0 &&
		codes.length > 0 &&
		(!needsAddress || !!address);

	const toggleCode = (category) => {
		setCodes((list) => {
			const next = list.includes(category.code)
				? list.filter((c) => c !== category.code)
				: [...list, category.code];
			// Intitulé proposé tant qu'il est vide
			if (!title.trim() && next.length === 1)
				setTitle(`Formateur ${byCode[next[0]]?.label || ""}`.trim());
			return next;
		});
	};

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		const payload = {
			title: title.trim(),
			category_codes: codes,
			contract_type: contractType,
			pay: pay.trim() || null,
			start_date: startDate ? toISODate(startDate) : null,
			description: description.trim() || null,
			requirements: requirements.trim() || null,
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
					.from("trainer_job_offers")
					.update(payload)
					.eq("id", id);
				if (e) throw e;
				toast.success("Offre mise à jour");
				router.back();
			} else {
				const { data, error: e } = await supabase
					.from("trainer_job_offers")
					.insert({ ...payload, center_id: user.id })
					.select("id")
					.single();
				if (e) throw e;
				toast.success("Brouillon créé");
				router.replace({
					pathname: "/centerjoboffer",
					params: { id: data.id },
				});
			}
		} catch (e) {
			console.error("Enregistrement de l'offre :", e);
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
					headerTitle: isEdit ? "Modifier l'offre" : "Nouvelle offre",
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
				<FormSection palette={palette} title='Poste'>
					<PickerRow
						palette={palette}
						label='Spécialités'
						required
						value={codesLabel}
						placeholder='Choisir'
						onPress={() => setSheetOpen(true)}
					/>
					<FormRow palette={palette} label='Intitulé' required>
						<RowInput
							palette={palette}
							value={title}
							onChangeText={setTitle}
							placeholder='Ex. Formateur SSIAP 1'
							maxLength={120}
						/>
					</FormRow>
					<FormRow palette={palette} label='Rémunération'>
						<RowInput
							palette={palette}
							value={pay}
							onChangeText={setPay}
							placeholder='Ex. 250 € / jour'
							maxLength={80}
						/>
					</FormRow>
					<DateRow
						palette={palette}
						isDark={isDark}
						label='Début'
						value={startDate}
						onChange={setStartDate}
						minimumDate={tomorrow}
						last
					/>
				</FormSection>

				<View style={{ gap: 12 }}>
					<SegmentedControl
						palette={palette}
						options={TRAINER_CONTRACT_TYPES}
						value={contractType}
						onChange={setContractType}
					/>
				</View>

				<FormSection palette={palette} title='Présentation'>
					<FormRow palette={palette} label='Missions' minHeight={96}>
						<RowInput
							palette={palette}
							value={description}
							onChangeText={setDescription}
							placeholder='Formations à animer, rythme, public…'
							multiline
							maxLength={3000}
							style={{ minHeight: 72, textAlignVertical: "top" }}
						/>
					</FormRow>
					<FormRow
						palette={palette}
						label='Profil'
						minHeight={72}
						last>
						<RowInput
							palette={palette}
							value={requirements}
							onChangeText={setRequirements}
							placeholder='Expérience, diplômes, carte CNAPS…'
							multiline
							maxLength={1500}
							style={{ minHeight: 48, textAlignVertical: "top" }}
						/>
					</FormRow>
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
							title='Lieu'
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

				<FieldNote palette={palette}>
					Le candidat retenu rejoint automatiquement vos formateurs.
					Il devra faire vérifier ses spécialités pour être assigné à
					vos formations.
				</FieldNote>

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
							? "Spécialités, intitulé et lieu sont obligatoires."
							: "Spécialités et intitulé sont obligatoires."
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
				values={codes}
				onToggle={toggleCode}
				title='Spécialités'
				onClose={() => setSheetOpen(false)}
			/>
		</KeyboardAvoidingView>
	);
}
