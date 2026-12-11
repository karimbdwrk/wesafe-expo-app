/**
 * Fiche d'une formation côté centre (?id=) : visibilité publique, infos,
 * sessions, formateurs assignés (facultatif) et publication / archivage.
 * La visibilité réelle est calculée en base (center_training_visibility).
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Modal,
	Pressable,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import {
	Stack,
	useFocusEffect,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	Archive,
	CalendarDays,
	CalendarPlus,
	EyeOff,
	Pencil,
	Trash2,
	User,
	UserPlus,
} from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection } from "@/components/FormKit";
import { BottomActionBar, ChoiceRow, InfoRow } from "@/components/DocumentKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	FUNDING_OPTIONS,
	SESSION_STATUS,
	formatPrice,
	formatSessionDates,
	getLocationLabel,
	getTrainingVisibility,
	getUpcomingSessions,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import { handlePlanLimitError } from "@/utils/planLimitToast";

const Chip = ({ palette, tone, label }) => (
	<View
		style={{
			alignSelf: "flex-start",
			paddingHorizontal: 10,
			paddingVertical: 4,
			borderRadius: 999,
			backgroundColor: palette[`${tone}20`],
		}}>
		<Text
			style={{
				fontSize: 12,
				lineHeight: 16,
				fontFamily: "Inter_600SemiBold",
				color: palette[tone],
			}}>
			{label}
		</Text>
	</View>
);

const nameOf = (profile) =>
	[profile?.firstname, profile?.lastname].filter(Boolean).join(" ") ||
	"Formateur";

export default function CenterTraining() {
	const { id } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [training, setTraining] = useState(null);
	const [visibility, setVisibility] = useState(null);
	const [team, setTeam] = useState([]); // formateurs actifs du centre
	const [verifiedIds, setVerifiedIds] = useState(new Set());
	const [refreshing, setRefreshing] = useState(false);
	const [assignOpen, setAssignOpen] = useState(false);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const { data, error } = await supabase
				.from("trainings")
				.select(
					"*, training_sessions(*), training_trainers(trainer_id)",
				)
				.eq("id", id)
				.single();
			if (error) throw error;
			setTraining(data);

			const [visRes, teamRes, verRes] = await Promise.all([
				supabase.rpc("center_training_visibility"),
				supabase
					.from("center_trainers")
					.select(
						"trainer_id, trainers(profiles(firstname, lastname))",
					)
					.eq("center_id", user.id)
					.eq("status", "active"),
				supabase.rpc("center_trainers_for_category", {
					p_category: data.category_code,
				}),
			]);
			if (visRes.error) console.warn("Visibilité :", visRes.error);
			setVisibility(
				(visRes.data || []).find((v) => v.training_id === id) || null,
			);
			setTeam(teamRes.data || []);
			setVerifiedIds(
				new Set(
					(verRes.data || [])
						.filter((r) => r.verified)
						.map((r) => r.trainer_id),
				),
			);
		} catch (e) {
			console.error("Fiche formation :", e);
			toast.error("Impossible de charger la formation");
		}
	}, [accessToken, id, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	if (!training) {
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

	// ─── Données dérivées ────────────────────────────────────────
	const category = byCode[training.category_code];
	const sessions = [...(training.training_sessions || [])].sort((a, b) =>
		b.start_date.localeCompare(a.start_date),
	);
	const upcoming = getUpcomingSessions(sessions);
	const vis = getTrainingVisibility(training, visibility);
	const centerVerified = !!visibility?.center_verified;
	const assignedIds = (training.training_trainers || []).map(
		(t) => t.trainer_id,
	);
	const teamById = Object.fromEntries(team.map((t) => [t.trainer_id, t]));
	const assignable = team.filter((t) => !assignedIds.includes(t.trainer_id));
	const location =
		training.location_type === "remote"
			? "À distance"
			: [
					getLocationLabel(training.location_type),
					[training.postcode, training.city]
						.filter(Boolean)
						.join(" "),
				]
					.filter(Boolean)
					.join(" · ");
	const fundingLabel = FUNDING_OPTIONS.filter((f) =>
		(training.funding_options || []).includes(f.code),
	)
		.map((f) => f.badge)
		.join(", ");

	// ─── Actions ─────────────────────────────────────────────────
	const setStatus = async (status, successMessage) => {
		if (busy) return;
		setBusy(true);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("trainings")
				.update({ status })
				.eq("id", id);
			if (error) throw error;
			toast.success(successMessage);
			await load();
		} catch (e) {
			console.error("Statut de la formation :", e);
			if (!handlePlanLimitError(e))
				toast.error("La modification a échoué");
		} finally {
			setBusy(false);
		}
	};

	const publish = () => {
		if (!upcoming.length) {
			toast.error("Ajoutez au moins une session à venir pour publier.");
			return;
		}
		setStatus("published", "Formation publiée");
	};

	const confirmArchive = () =>
		Alert.alert(
			"Archiver la formation ?",
			"Elle sera retirée du catalogue. Les réservations existantes sont conservées.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Archiver",
					style: "destructive",
					onPress: () => setStatus("archived", "Formation archivée"),
				},
			],
		);

	const confirmDelete = () =>
		Alert.alert(
			"Supprimer la formation ?",
			"La formation et ses sessions seront supprimées définitivement.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Supprimer",
					style: "destructive",
					onPress: async () => {
						try {
							const { error } = await createSupabaseClient(
								accessToken,
							)
								.from("trainings")
								.delete()
								.eq("id", id);
							if (error) throw error;
							toast("Formation supprimée");
							router.back();
						} catch (e) {
							console.error("Suppression de la formation :", e);
							toast.error(
								e?.code === "23503"
									? "Des candidats ont réservé une session : archivez plutôt la formation."
									: "Impossible de supprimer la formation",
							);
						}
					},
				},
			],
		);

	const assign = async (trainerId) => {
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("training_trainers")
				.insert({ training_id: id, trainer_id: trainerId });
			if (error) throw error;
			setAssignOpen(false);
			await load();
		} catch (e) {
			console.error("Assignation :", e);
			toast.error(e?.message || "Impossible d'assigner ce formateur");
		}
	};

	const confirmUnassign = (trainerId, name) =>
		Alert.alert(`Retirer ${name} de cette formation ?`, undefined, [
			{ text: "Annuler", style: "cancel" },
			{
				text: "Retirer",
				style: "destructive",
				onPress: async () => {
					try {
						const { error } = await createSupabaseClient(
							accessToken,
						)
							.from("training_trainers")
							.delete()
							.eq("training_id", id)
							.eq("trainer_id", trainerId);
						if (error) throw error;
						await load();
					} catch (e) {
						console.error("Retrait du formateur :", e);
						toast.error("Impossible de retirer ce formateur");
					}
				},
			},
		]);

	// Bouton principal selon le statut
	let action = null;
	if (training.status === "draft")
		action = {
			label: "Publier",
			onPress: publish,
			disabled: !centerVerified,
			note: !centerVerified
				? "Vous pourrez publier dès que votre centre sera vérifié."
				: !upcoming.length
					? "Ajoutez au moins une session à venir pour publier."
					: null,
		};
	else if (training.status === "archived")
		action = {
			label: "Remettre en brouillon",
			onPress: () => setStatus("draft", "Formation remise en brouillon"),
		};

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: "Formation" }} />
			<ScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: action
						? 32
						: Math.max(insets.bottom, 16) + 24,
					gap: 28,
				}}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						tintColor={palette.tint}
						onRefresh={async () => {
							setRefreshing(true);
							await load();
							setRefreshing(false);
						}}
					/>
				}>
				{/* En-tête */}
				<View style={{ gap: 8 }}>
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							letterSpacing: 0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{category?.label || training.category_code}
					</Text>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 26,
							lineHeight: 31,
							letterSpacing: -0.5,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{training.title}
					</Text>
					<Chip palette={palette} tone={vis.tone} label={vis.label} />
					<Text
						style={{
							fontSize: 14,
							lineHeight: 20,
							color:
								vis.tone === "warning"
									? palette.warning
									: palette.muted,
						}}>
						{vis.message}
					</Text>
				</View>

				{/* Informations */}
				<FormSection palette={palette} title='Informations'>
					<InfoRow
						palette={palette}
						label='Durée'
						value={
							training.duration_hours
								? `${String(training.duration_hours).replace(".", ",")} h`
								: "—"
						}
					/>
					<InfoRow
						palette={palette}
						label='Prix indicatif'
						value={formatPrice(training.price_cents) || "—"}
					/>
					<InfoRow
						palette={palette}
						label='Lieu'
						value={location || "—"}
					/>
					<InfoRow
						palette={palette}
						label='Financements'
						value={fundingLabel || "—"}
					/>
					<ChoiceRow
						palette={palette}
						icon={Pencil}
						title='Modifier la formation'
						onPress={() =>
							router.push({
								pathname: "/trainingform",
								params: { id },
							})
						}
						last
					/>
				</FormSection>

				{/* Sessions */}
				<FormSection
					palette={palette}
					title={`Sessions · ${upcoming.length} à venir`}>
					{sessions.map((s) => {
						const past =
							s.end_date < new Date().toISOString().slice(0, 10);
						const status =
							s.status === "scheduled" && past
								? "completed"
								: s.status;
						return (
							<ChoiceRow
								key={s.id}
								palette={palette}
								icon={CalendarDays}
								tone={SESSION_STATUS[status]?.tone || "info"}
								title={formatSessionDates(
									s.start_date,
									s.end_date,
								)}
								subtitle={`${s.seats_taken}/${s.capacity} places confirmées`}
								trailing={
									status === "scheduled" ? undefined : (
										<Chip
											palette={palette}
											tone={SESSION_STATUS[status].tone}
											label={SESSION_STATUS[status].label}
										/>
									)
								}
								onPress={() =>
									router.push({
										pathname: "/trainingsession",
										params: { trainingId: id, id: s.id },
									})
								}
							/>
						);
					})}
					<ChoiceRow
						palette={palette}
						icon={CalendarPlus}
						title='Ajouter une session'
						onPress={() =>
							router.push({
								pathname: "/trainingsession",
								params: { trainingId: id },
							})
						}
						last
					/>
				</FormSection>

				{/* Formateurs */}
				<FormSection
					palette={palette}
					title='Formateurs assignés'
					footer={
						<FieldNote palette={palette}>
							Facultatif. Un formateur assigné doit être vérifié
							pour cette catégorie, sinon la formation n'est pas
							visible.
						</FieldNote>
					}>
					{assignedIds.map((trainerId) => {
						const name = nameOf(
							teamById[trainerId]?.trainers?.profiles,
						);
						const active = !!teamById[trainerId];
						const verified = active && verifiedIds.has(trainerId);
						return (
							<ChoiceRow
								key={trainerId}
								palette={palette}
								icon={User}
								tone={verified ? "success" : "warning"}
								title={active ? name : "Formateur parti"}
								subtitle={
									!active
										? "N'est plus rattaché à votre centre : retirez-le"
										: verified
											? "Vérifié pour cette catégorie"
											: "Pas encore vérifié pour cette catégorie"
								}
								trailing={null}
								onPress={() => confirmUnassign(trainerId, name)}
							/>
						);
					})}
					<ChoiceRow
						palette={palette}
						icon={UserPlus}
						title={
							team.length
								? "Assigner un formateur"
								: "Inviter des formateurs"
						}
						subtitle={
							team.length > 0 && assignable.length === 0
								? "Tous vos formateurs sont déjà assignés"
								: null
						}
						onPress={() =>
							team.length
								? assignable.length && setAssignOpen(true)
								: router.push("/centertrainers")
						}
						last
					/>
				</FormSection>

				{/* Gestion */}
				<FormSection palette={palette}>
					{training.status === "published" ? (
						<>
							<ChoiceRow
								palette={palette}
								icon={EyeOff}
								tone='warning'
								title='Repasser en brouillon'
								subtitle='La formation ne sera plus visible'
								trailing={null}
								onPress={() =>
									setStatus(
										"draft",
										"Formation repassée en brouillon",
									)
								}
							/>
							<ChoiceRow
								palette={palette}
								icon={Archive}
								tone='muted'
								title='Archiver'
								trailing={null}
								onPress={confirmArchive}
								last
							/>
						</>
					) : (
						<ChoiceRow
							palette={palette}
							icon={Trash2}
							tone='danger'
							title='Supprimer la formation'
							trailing={null}
							onPress={confirmDelete}
							last
						/>
					)}
				</FormSection>
			</ScrollView>

			{action ? (
				<BottomActionBar
					palette={palette}
					note={action.note}
					label={action.label}
					onPress={action.onPress}
					disabled={action.disabled}
					loading={busy}
				/>
			) : null}

			{/* Choix d'un formateur à assigner */}
			<Modal
				visible={assignOpen}
				animationType='slide'
				presentationStyle='pageSheet'
				onRequestClose={() => setAssignOpen(false)}>
				<View style={{ flex: 1, backgroundColor: palette.background }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							paddingHorizontal: 20,
							paddingTop: 20,
							paddingBottom: 12,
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
							Assigner
						</Text>
						<Pressable
							onPress={() => setAssignOpen(false)}
							hitSlop={10}
							accessibilityRole='button'
							style={({ pressed }) => ({
								opacity: pressed ? 0.5 : 1,
							})}>
							<Text
								style={{
									fontSize: 16,
									fontFamily: "Inter_600SemiBold",
									color: palette.tint,
								}}>
								Fermer
							</Text>
						</Pressable>
					</View>
					<ScrollView
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingTop: 8,
							paddingBottom: Math.max(insets.bottom, 16) + 16,
							gap: 12,
						}}>
						<FormSection palette={palette} title={category?.label}>
							{assignable.map((t, i) => {
								const verified = verifiedIds.has(t.trainer_id);
								return (
									<ChoiceRow
										key={t.trainer_id}
										palette={palette}
										icon={User}
										tone={verified ? "success" : "warning"}
										title={nameOf(t.trainers?.profiles)}
										subtitle={
											verified
												? "Vérifié pour cette catégorie"
												: "Pas vérifié : la formation ne sera pas visible"
										}
										trailing={null}
										onPress={() => assign(t.trainer_id)}
										last={i === assignable.length - 1}
									/>
								);
							})}
						</FormSection>
					</ScrollView>
				</View>
			</Modal>
		</View>
	);
}
