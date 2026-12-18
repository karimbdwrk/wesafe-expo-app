/**
 * Ajout / modification d'une session de formation
 * (?trainingId=<formation> pour créer, &id=<session> pour modifier) :
 * dates, places, date limite d'inscription, horaires. Une session modifiée
 * peut être annulée (les réservations sont annulées en base) ou supprimée
 * si elle n'a jamais eu de réservation. Offres Plus et Premium : liste
 * d'émargement PDF des inscrits confirmés (utils/attendanceSheet.js).
 */
import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Image,
	Pressable,
	View,
} from "react-native";
import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import {
	Ban,
	ChevronRight,
	ClipboardList,
	Lock,
	Trash2,
	User,
} from "lucide-react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	FormSection,
	Hairline,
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
import {
	BOOKING_STATUS,
	PAYMENT_STATUS,
	SESSION_STATUS,
	paymentMethodLabel,
} from "@/constants/trainingCatalog";
import { centerHasAttendanceSheet } from "@/constants/centerPlans";
import {
	attendanceFileName,
	buildAttendanceSheetHtml,
} from "@/utils/attendanceSheet";
import { createSupabaseClient } from "@/lib/supabase";
import { handlePlanLimitError } from "@/utils/planLimitToast";

const fromISO = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);

/** Inscrit d'une session : photo, nom, statut ; le toucher ouvre sa fiche. */
const AttendeeRow = ({ palette, booking, onPress, last }) => {
	const [broken, setBroken] = useState(false);
	const p = booking.profiles || {};
	const name =
		[p.firstname, p.lastname].filter(Boolean).join(" ") || "Candidat";
	const status = BOOKING_STATUS[booking.status];
	// Règlement renseigné par le centre (modifiable depuis Réservations)
	const payment = PAYMENT_STATUS[booking.payment_status];
	const paymentText = payment
		? [payment.label, paymentMethodLabel(booking.payment_method)]
				.filter(Boolean)
				.join(" · ")
		: null;
	return (
		<View>
			<Pressable
				onPress={onPress}
				accessibilityRole='button'
				accessibilityLabel={`${name}, ${status?.label || ""}${paymentText ? `, règlement : ${paymentText}` : ""}. Ouvrir le profil`}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 56,
						paddingLeft: 16,
						paddingRight: 12,
						paddingVertical: 10,
					}}>
					{p.avatar_url && !broken ? (
						<Image
							source={{ uri: p.avatar_url }}
							onError={() => setBroken(true)}
							accessibilityIgnoresInvertColors
							style={{ width: 36, height: 36, borderRadius: 18 }}
						/>
					) : (
						<View
							style={{
								width: 36,
								height: 36,
								borderRadius: 18,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.info20,
							}}>
							<User size={18} color={palette.info} />
						</View>
					)}
					<View style={{ flex: 1, gap: 2 }}>
						<Text
							numberOfLines={1}
							style={{
								fontSize: 16,
								lineHeight: 21,
								color: palette.text,
							}}>
							{name}
						</Text>
						{paymentText ? (
							<Text
								numberOfLines={1}
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette[payment.tone] || palette.muted,
								}}>
								Règlement : {paymentText}
							</Text>
						) : null}
					</View>
					{status ? (
						<View
							style={{
								paddingHorizontal: 8,
								paddingVertical: 3,
								borderRadius: 999,
								backgroundColor: palette[`${status.tone}20`],
							}}>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									fontFamily: "Inter_600SemiBold",
									color: palette[status.tone],
								}}>
								{status.label}
							</Text>
						</View>
					) : null}
					<ChevronRight size={18} color={palette.muted} />
				</View>
			</Pressable>
			{!last && <Hairline palette={palette} inset={16 + 36 + 12} />}
		</View>
	);
};

export default function TrainingSession() {
	const { trainingId, id } = useLocalSearchParams();
	const isEdit = !!id;
	const router = useRouter();
	const { accessToken, userTrainingCenter } = useAuth();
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
	const [exporting, setExporting] = useState(false);
	const [attendees, setAttendees] = useState([]);

	useEffect(() => {
		if (!isEdit || !accessToken) return;
		(async () => {
			try {
				const { data, error: e } = await createSupabaseClient(
					accessToken,
				)
					.from("training_sessions")
					.select(
						"*, trainings(title, duration_hours, location_type, street, postcode, city, training_centers(name, nda_number, postcode, city))",
					)
					.eq("id", id)
					.single();
				if (e) throw e;
				setSession(data);
				setStartDate(fromISO(data.start_date));
				setEndDate(fromISO(data.end_date));
				setDeadline(fromISO(data.registration_deadline));
				setCapacity(String(data.capacity));
				setSchedule(data.schedule_details || "");
				// Inscrits (en attente et confirmés), affichés sous la session
				const { data: bookings } = await createSupabaseClient(accessToken)
					.from("training_bookings")
					.select(
						"id, candidate_id, status, payment_status, payment_method, profiles(firstname, lastname, avatar_url)",
					)
					.eq("session_id", id)
					.in("status", ["pending", "confirmed"])
					.order("created_at", { ascending: true });
				setAttendees(bookings || []);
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

	// ─── Liste d'émargement (Plus, Premium) ─────────────────────
	const attendanceUnlocked = centerHasAttendanceSheet(
		userTrainingCenter?.subscription_status,
	);

	const exportAttendance = async () => {
		if (!attendanceUnlocked) {
			router.push("/centersubscription");
			return;
		}
		if (exporting) return;
		setExporting(true);
		try {
			const supabase = createSupabaseClient(accessToken);
			const [bookingsRes, trainersRes] = await Promise.all([
				supabase
					.from("training_bookings")
					.select("profiles(firstname, lastname)")
					.eq("session_id", id)
					.eq("status", "confirmed"),
				supabase
					.from("training_trainers")
					.select("trainers(profiles(firstname, lastname))")
					.eq("training_id", session.training_id),
			]);
			if (bookingsRes.error) throw bookingsRes.error;
			const attendees = (bookingsRes.data || [])
				.map((b) => b.profiles)
				.filter(Boolean);
			// Formateurs : facultatif, la feuille reste utilisable sans
			const trainerNames = (trainersRes.data || [])
				.map((t) => t.trainers?.profiles)
				.filter(Boolean)
				.map((p) => [p.firstname, p.lastname].filter(Boolean).join(" "));

			const training = session.trainings || {};
			const html = buildAttendanceSheetHtml({
				center: training.training_centers,
				training,
				session,
				attendees,
				trainerNames,
			});
			// Le fichier temporaire d'impression n'est pas toujours lisible par
			// l'app (Android, Expo Go) : on récupère le PDF en base64 et on
			// l'écrit nous-mêmes dans le cache, sous un nom lisible
			const { base64 } = await Print.printToFileAsync({
				html,
				width: 842,
				height: 595,
				base64: true,
			});
			const fileName = attendanceFileName(training, session);
			const uri = `${FileSystem.cacheDirectory}${fileName}`;
			await FileSystem.writeAsStringAsync(uri, base64, {
				encoding: FileSystem.EncodingType.Base64,
			});
			if (await Sharing.isAvailableAsync()) {
				await Sharing.shareAsync(uri, {
					mimeType: "application/pdf",
					UTI: "com.adobe.pdf",
					dialogTitle: fileName,
				});
			} else {
				await Print.printAsync({ html, width: 842, height: 595 });
			}
		} catch (e) {
			console.error("Liste d'émargement :", e);
			toast.error("Impossible de générer la liste d'émargement");
		} finally {
			setExporting(false);
		}
	};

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
		<KeyboardAvoidingContainer
			style={{ backgroundColor: palette.background }}>
			<Stack.Screen
				options={{
					headerTitle: isEdit ? "Session" : "Nouvelle session",
				}}
			/>
			<KeyboardAwareScrollView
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

				{isEdit && attendees.length ? (
					<FormSection
						palette={palette}
						title={`Inscrits · ${attendees.length}`}
						footer={
							<FieldNote palette={palette}>
								Confirmez ou refusez les demandes depuis
								l'écran Réservations.
							</FieldNote>
						}>
						{attendees.map((b, i) => (
							<AttendeeRow
								key={b.id}
								palette={palette}
								booking={b}
								onPress={() =>
									router.push({
										pathname: "/profile",
										params: { profile_id: b.candidate_id },
									})
								}
								last={i === attendees.length - 1}
							/>
						))}
					</FormSection>
				) : null}

				{isEdit && session?.status !== "cancelled" ? (
					<FormSection
						palette={palette}
						title='Émargement'
						footer={
							<FieldNote palette={palette}>
								{attendanceUnlocked
									? `PDF à imprimer : ${seatsTaken} inscrit${seatsTaken > 1 ? "s" : ""} confirmé${seatsTaken > 1 ? "s" : ""}, une case par demi-journée et la signature du formateur.`
									: "Incluse dans les offres Plus et Premium."}
							</FieldNote>
						}>
						<ChoiceRow
							palette={palette}
							icon={attendanceUnlocked ? ClipboardList : Lock}
							title={
								exporting
									? "Génération du PDF…"
									: "Liste d'émargement (PDF)"
							}
							subtitle={
								attendanceUnlocked ? undefined : "Voir les offres"
							}
							onPress={exportAttendance}
							last
						/>
					</FormSection>
				) : null}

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
			</KeyboardAwareScrollView>

			{!readOnly ? (
				<BottomActionBar
					palette={palette}
					label={isEdit ? "Enregistrer" : "Ajouter la session"}
					onPress={handleSubmit}
					disabled={!canSubmit}
					loading={submitting}
				/>
			) : null}
		</KeyboardAvoidingContainer>
	);
}
