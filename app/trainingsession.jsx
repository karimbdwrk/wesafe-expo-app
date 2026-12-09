/**
 * Ajout / modification d'une session de formation
 * (?trainingId=<formation> pour créer, &id=<session> pour modifier) :
 * dates, places, date limite d'inscription, horaires. Une session modifiée
 * peut être annulée (les réservations sont annulées en base) ou supprimée
 * si elle n'a jamais eu de réservation.
 */
import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ban, Trash2 } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	FormSection,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar, ChoiceRow } from "@/components/DocumentKit";
import {
	DateRow,
	toISODate,
	todayAndTomorrow,
} from "@/components/TrainingDocKit";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import Colors from "@/constants/Colors";
import { SESSION_STATUS } from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";
import { handlePlanLimitError } from "@/utils/planLimitToast";

const fromISO = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);

export default function TrainingSession() {
	const { trainingId, id } = useLocalSearchParams();
	const isEdit = !!id;
	const router = useRouter();
	const { accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [loading, setLoading] = useState(isEdit);
	const [session, setSession] = useState(null);
	const [startDate, setStartDate] = useState(null);
	const [endDate, setEndDate] = useState(null);
	const [deadline, setDeadline] = useState(null);
	const [capacity, setCapacity] = useState("");
	const [schedule, setSchedule] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		if (!isEdit || !accessToken) return;
		(async () => {
			try {
				const { data, error: e } = await createSupabaseClient(
					accessToken,
				)
					.from("training_sessions")
					.select("*")
					.eq("id", id)
					.single();
				if (e) throw e;
				setSession(data);
				setStartDate(fromISO(data.start_date));
				setEndDate(fromISO(data.end_date));
				setDeadline(fromISO(data.registration_deadline));
				setCapacity(String(data.capacity));
				setSchedule(data.schedule_details || "");
			} catch (e) {
				console.error("Chargement de la session :", e);
				toast.error("Impossible de charger la session");
				router.back();
			} finally {
				setLoading(false);
			}
		})();
	}, [id, accessToken]);

	const readOnly = session && session.status !== "scheduled";
	const seatsTaken = session?.seats_taken || 0;
	const { tomorrow } = todayAndTomorrow();

	// ─── Validation ──────────────────────────────────────────────
	const capacityValue = Number(capacity);
	let fieldError = "";
	if (endDate && startDate && endDate < startDate)
		fieldError = "La fin doit être après le début.";
	else if (deadline && startDate && deadline > startDate)
		fieldError =
			"La date limite d'inscription doit précéder le début de la session.";
	else if (
		capacity &&
		(!Number.isInteger(capacityValue) || capacityValue < 1)
	)
		fieldError = "Le nombre de places doit être un entier positif.";
	else if (capacity && capacityValue < seatsTaken)
		fieldError = `Au moins ${seatsTaken} places : des inscriptions sont déjà confirmées.`;
	else if (!isEdit && startDate && startDate < tomorrow)
		fieldError = "La session doit commencer à partir de demain.";

	const canSubmit =
		!readOnly && !!startDate && !!endDate && !!capacity && !fieldError;

	// ─── Actions ─────────────────────────────────────────────────
	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		const payload = {
			start_date: toISODate(startDate),
			end_date: toISODate(endDate),
			registration_deadline: deadline ? toISODate(deadline) : null,
			capacity: capacityValue,
			schedule_details: schedule.trim() || null,
		};
		try {
			const supabase = createSupabaseClient(accessToken);
			const { error: e } = isEdit
				? await supabase
						.from("training_sessions")
						.update(payload)
						.eq("id", id)
				: await supabase
						.from("training_sessions")
						.insert({ ...payload, training_id: trainingId });
			if (e) throw e;
			toast.success(isEdit ? "Session mise à jour" : "Session ajoutée");
			router.back();
		} catch (e) {
			console.error("Enregistrement de la session :", e);
			handlePlanLimitError(e);
			setError(
				e?.code === "P0001" && e.message
					? e.message
					: "L'enregistrement a échoué. Vérifiez votre connexion puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const cancelSession = () =>
		Alert.alert(
			"Annuler la session ?",
			seatsTaken
				? "Les inscriptions en cours seront annulées. Pensez à prévenir les candidats inscrits."
				: "La session ne sera plus proposée aux candidats.",
			[
				{ text: "Garder", style: "cancel" },
				{
					text: "Annuler la session",
					style: "destructive",
					onPress: async () => {
						try {
							const { error: e } = await createSupabaseClient(
								accessToken,
							)
								.from("training_sessions")
								.update({ status: "cancelled" })
								.eq("id", id);
							if (e) throw e;
							toast("Session annulée");
							router.back();
						} catch (e) {
							console.error("Annulation de la session :", e);
							toast.error("Impossible d'annuler la session");
						}
					},
				},
			],
		);

	const deleteSession = () =>
		Alert.alert("Supprimer la session ?", "Cette action est définitive.", [
			{ text: "Annuler", style: "cancel" },
			{
				text: "Supprimer",
				style: "destructive",
				onPress: async () => {
					try {
						const { error: e } = await createSupabaseClient(
							accessToken,
						)
							.from("training_sessions")
							.delete()
							.eq("id", id);
						if (e) throw e;
						toast("Session supprimée");
						router.back();
					} catch (e) {
						console.error("Suppression de la session :", e);
						toast.error(
							e?.code === "23503"
								? "Cette session a des réservations : annulez-la plutôt."
								: "Impossible de supprimer la session",
						);
					}
				},
			},
		]);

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
					headerTitle: isEdit ? "Session" : "Nouvelle session",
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
				{readOnly ? (
					<FieldNote palette={palette} tone='warning'>
						Session{" "}
						{SESSION_STATUS[session.status]?.label.toLowerCase()} :
						elle ne peut plus être modifiée.
					</FieldNote>
				) : null}

				<View
					pointerEvents={readOnly ? "none" : "auto"}
					style={{ gap: 28 }}>
					<FormSection
						palette={palette}
						title='Dates'
						footer={
							fieldError ? (
								<FieldNote palette={palette} tone='danger'>
									{fieldError}
								</FieldNote>
							) : null
						}>
						<DateRow
							palette={palette}
							isDark={isDark}
							label='Début'
							value={startDate}
							onChange={(d) => {
								setStartDate(d);
								if (!endDate || endDate < d) setEndDate(d);
							}}
							minimumDate={isEdit ? undefined : tomorrow}
						/>
						<DateRow
							palette={palette}
							isDark={isDark}
							label='Fin'
							value={endDate}
							onChange={setEndDate}
							minimumDate={startDate || tomorrow}
						/>
						<DateRow
							palette={palette}
							isDark={isDark}
							label='Inscriptions jusqu’au'
							value={deadline}
							onChange={setDeadline}
							maximumDate={startDate || undefined}
							last
						/>
					</FormSection>

					<FormSection
						palette={palette}
						title='Organisation'
						footer={
							seatsTaken ? (
								<FieldNote palette={palette}>
									{seatsTaken} place
									{seatsTaken > 1 ? "s" : ""} déjà confirmée
									{seatsTaken > 1 ? "s" : ""}.
								</FieldNote>
							) : null
						}>
						<FormRow palette={palette} label='Places' required>
							<RowInput
								palette={palette}
								value={capacity}
								onChangeText={(v) =>
									setCapacity(v.replace(/\D/g, ""))
								}
								placeholder='Ex. 12'
								keyboardType='number-pad'
								maxLength={4}
								style={{ fontVariant: ["tabular-nums"] }}
							/>
						</FormRow>
						<FormRow
							palette={palette}
							label='Horaires'
							minHeight={72}
							last>
							<RowInput
								palette={palette}
								value={schedule}
								onChangeText={setSchedule}
								placeholder='Ex. 9h–17h, du lundi au vendredi'
								multiline
								maxLength={500}
								style={{
									minHeight: 48,
									textAlignVertical: "top",
								}}
							/>
						</FormRow>
					</FormSection>
				</View>

				{isEdit && !readOnly ? (
					<FormSection palette={palette}>
						<ChoiceRow
							palette={palette}
							icon={Ban}
							tone='danger'
							title='Annuler la session'
							trailing={null}
							onPress={cancelSession}
							last={seatsTaken > 0}
						/>
						{seatsTaken === 0 ? (
							<ChoiceRow
								palette={palette}
								icon={Trash2}
								tone='danger'
								title='Supprimer la session'
								trailing={null}
								onPress={deleteSession}
								last
							/>
						) : null}
					</FormSection>
				) : null}

				{error ? (
					<FieldNote palette={palette} tone='danger'>
						{error}
					</FieldNote>
				) : null}
			</ScrollView>

			{!readOnly ? (
				<BottomActionBar
					palette={palette}
					label={isEdit ? "Enregistrer" : "Ajouter la session"}
					onPress={handleSubmit}
					disabled={!canSubmit}
					loading={submitting}
				/>
			) : null}
		</KeyboardAvoidingView>
	);
}
