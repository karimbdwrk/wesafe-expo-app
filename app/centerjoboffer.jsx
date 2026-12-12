/**
 * Fiche d'une offre de formateur côté centre (?id=) : informations,
 * publication / clôture, et candidats (retenir → rattachement automatique,
 * refuser, contacter). Les candidats viennent de center_offer_applicants().
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Linking,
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
import { Archive, EyeOff, Pencil, Trash2 } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection } from "@/components/FormKit";
import { BottomActionBar, ChoiceRow, InfoRow } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	JOB_OFFER_STATUS,
	TRAINER_APPLICATION_STATUS,
	getContractLabel,
	getLocationLabel,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import {
	fetchTrainerOfferQuota,
	trainerOfferQuotaReached,
} from "@/utils/trainerOfferQuota";
import { handlePlanLimitError } from "@/utils/planLimitToast";

const Chip = ({ palette, tone, label }) => (
	<View
		style={{
			alignSelf: "flex-start",
			paddingHorizontal: 8,
			paddingVertical: 3,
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

const SmallButton = ({ palette, label, tone, filled, onPress, disabled }) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		accessibilityRole='button'
		style={{ flex: 1, opacity: disabled ? 0.5 : 1 }}>
		<View
			style={{
				height: 38,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: filled ? palette[tone] : palette[`${tone}20`],
			}}>
			<Text
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: filled ? "#FFFFFF" : palette[tone],
				}}>
				{label}
			</Text>
		</View>
	</PressableScale>
);

const longDate = (iso) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

export default function CenterJobOffer() {
	const { id } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { accessToken, userTrainingCenter } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [offer, setOffer] = useState(null);
	const [applicants, setApplicants] = useState([]);
	const [refreshing, setRefreshing] = useState(false);
	const [busy, setBusy] = useState(false);
	const [busyApp, setBusyApp] = useState(null);
	const [quota, setQuota] = useState(null);

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const [offerRes, appsRes, quotaRes] = await Promise.all([
				supabase
					.from("trainer_job_offers")
					.select("*")
					.eq("id", id)
					.single(),
				supabase.rpc("center_offer_applicants", { p_offer: id }),
				fetchTrainerOfferQuota(supabase),
			]);
			setQuota(quotaRes);
			if (offerRes.error) throw offerRes.error;
			setOffer(offerRes.data);
			if (appsRes.error) console.warn("Candidats :", appsRes.error);
			setApplicants(appsRes.data || []);
		} catch (e) {
			console.error("Fiche offre :", e);
			toast.error("Impossible de charger l'offre");
		}
	}, [accessToken, id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	if (!offer) {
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

	const centerVerified = userTrainingCenter?.status === "verified";
	const quotaReached = trainerOfferQuotaReached(quota, offer);
	const status = JOB_OFFER_STATUS[offer.status];
	const pendingCount = applicants.filter(
		(a) => a.status === "applied",
	).length;

	// ─── Actions sur l'offre ─────────────────────────────────────
	const setStatus = async (next, successMessage) => {
		if (busy) return;
		setBusy(true);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("trainer_job_offers")
				.update({ status: next })
				.eq("id", id);
			if (error) throw error;
			toast.success(successMessage);
			await load();
		} catch (e) {
			console.error("Statut de l'offre :", e);
			if (handlePlanLimitError(e)) return;
			toast.error(
				e?.code === "P0001" && e.message
					? e.message
					: "La modification a échoué",
			);
		} finally {
			setBusy(false);
		}
	};

	const confirmClose = () =>
		Alert.alert(
			"Clôturer l'offre ?",
			"Elle ne sera plus visible et n'acceptera plus de candidatures.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Clôturer",
					style: "destructive",
					onPress: () => setStatus("closed", "Offre clôturée"),
				},
			],
		);

	const confirmDelete = () =>
		Alert.alert("Supprimer l'offre ?", "Cette action est définitive.", [
			{ text: "Annuler", style: "cancel" },
			{
				text: "Supprimer",
				style: "destructive",
				onPress: async () => {
					try {
						const { error } = await createSupabaseClient(
							accessToken,
						)
							.from("trainer_job_offers")
							.delete()
							.eq("id", id);
						if (error) throw error;
						toast("Offre supprimée");
						router.back();
					} catch (e) {
						console.error("Suppression de l'offre :", e);
						toast.error("Impossible de supprimer l'offre");
					}
				},
			},
		]);

	// ─── Actions sur les candidatures ────────────────────────────
	const decide = async (app, next, successMessage) => {
		setBusyApp(app.application_id);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("trainer_job_applications")
				.update({ status: next })
				.eq("id", app.application_id);
			if (error) throw error;
			toast.success(successMessage);
			await load();
		} catch (e) {
			console.error("Candidature formateur :", e);
			if (!handlePlanLimitError(e))
				toast.error("La modification a échoué");
		} finally {
			setBusyApp(null);
		}
	};

	const confirmSelect = (app, name) =>
		Alert.alert(
			`Retenir ${name} ?`,
			"Il rejoindra vos formateurs et sera prévenu. Il devra faire vérifier ses spécialités pour être assigné à vos formations.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Retenir",
					onPress: () =>
						decide(
							app,
							"selected",
							`${name} a rejoint vos formateurs`,
						),
				},
			],
		);

	const confirmReject = (app, name) =>
		Alert.alert(
			`Refuser la candidature de ${name} ?`,
			"Le candidat sera prévenu.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Refuser",
					style: "destructive",
					onPress: () =>
						decide(app, "rejected", "Candidature refusée"),
				},
			],
		);

	// Bouton principal
	let action = null;
	if (offer.status === "draft" || offer.status === "closed")
		action = {
			label: offer.status === "draft" ? "Publier" : "Republier",
			onPress: () => setStatus("published", "Offre publiée"),
			disabled: !centerVerified || quotaReached,
			note: !centerVerified
				? "Vous pourrez publier dès que votre centre sera vérifié."
				: quotaReached
					? `Vous avez publié ${quota.max} offres sur les 30 derniers jours, le maximum de votre abonnement. Une place se libère 30 jours après chaque publication.`
					: null,
		};

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: "Offre" }} />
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
				<View style={{ gap: 8 }}>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 26,
							lineHeight: 31,
							letterSpacing: -0.5,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{offer.title}
					</Text>
					<Chip
						palette={palette}
						tone={status.tone}
						label={status.label}
					/>
				</View>

				{/* Candidats */}
				<FormSection
					palette={palette}
					title={
						pendingCount
							? `Candidats · ${pendingCount} à traiter`
							: `Candidats · ${applicants.length}`
					}>
					{applicants.length ? (
						applicants.map((a, i) => {
							const name =
								[a.firstname, a.lastname]
									.filter(Boolean)
									.join(" ") || "Candidat";
							const appStatus =
								TRAINER_APPLICATION_STATUS[a.status];
							const verified = (a.verified_categories || [])
								.map((c) => byCode[c]?.label || c)
								.join(", ");
							return (
								<View
									key={a.application_id}
									style={{
										padding: 16,
										gap: 10,
										borderBottomWidth:
											i < applicants.length - 1 ? 1 : 0,
										borderBottomColor: palette.border,
									}}>
									<View
										style={{
											flexDirection: "row",
											gap: 12,
											alignItems: "flex-start",
										}}>
										<View style={{ flex: 1, gap: 2 }}>
											<Text
												style={{
													fontSize: 16,
													lineHeight: 21,
													fontFamily:
														"Inter_600SemiBold",
													color: palette.text,
												}}>
												{name}
											</Text>
											<Text
												style={{
													fontSize: 13,
													lineHeight: 18,
													color: verified
														? palette.success
														: palette.muted,
												}}>
												{verified
													? `Vérifié : ${verified}`
													: "Aucune spécialité vérifiée"}
											</Text>
										</View>
										{a.status !== "applied" ? (
											<Chip
												palette={palette}
												tone={appStatus.tone}
												label={appStatus.label}
											/>
										) : null}
									</View>
									{a.message ? (
										<Text
											style={{
												fontSize: 15,
												lineHeight: 21,
												color: palette.text,
												fontStyle: "italic",
											}}>
											« {a.message} »
										</Text>
									) : null}
									{a.status === "applied" ||
									a.status === "selected" ? (
										<View
											style={{
												flexDirection: "row",
												gap: 10,
											}}>
											{a.phone ? (
												<SmallButton
													palette={palette}
													label='Appeler'
													tone='tint'
													onPress={() =>
														Linking.openURL(
															`tel:${a.phone.replace(/\s/g, "")}`,
														)
													}
												/>
											) : null}
											{a.email ? (
												<SmallButton
													palette={palette}
													label='Email'
													tone='tint'
													onPress={() =>
														Linking.openURL(
															`mailto:${a.email}?subject=${encodeURIComponent(offer.title)}`,
														)
													}
												/>
											) : null}
										</View>
									) : null}
									{a.status === "applied" ? (
										<View
											style={{
												flexDirection: "row",
												gap: 10,
											}}>
											<SmallButton
												palette={palette}
												label='Refuser'
												tone='danger'
												disabled={
													busyApp === a.application_id
												}
												onPress={() =>
													confirmReject(a, name)
												}
											/>
											<SmallButton
												palette={palette}
												label='Retenir'
												tone='tint'
												filled
												disabled={
													busyApp === a.application_id
												}
												onPress={() =>
													confirmSelect(a, name)
												}
											/>
										</View>
									) : null}
								</View>
							);
						})
					) : (
						<View
							style={{
								paddingHorizontal: 16,
								paddingVertical: 14,
							}}>
							<Text
								style={{ fontSize: 15, color: palette.muted }}>
								{offer.status === "published"
									? "Aucune candidature pour le moment."
									: "Publiez l'offre pour recevoir des candidatures."}
							</Text>
						</View>
					)}
				</FormSection>

				{/* Informations */}
				<FormSection palette={palette} title="L'offre">
					<InfoRow
						palette={palette}
						label='Spécialités'
						value={
							(offer.category_codes || [])
								.map((c) => byCode[c]?.label || c)
								.join(", ") || "—"
						}
					/>
					<InfoRow
						palette={palette}
						label='Contrat'
						value={getContractLabel(offer.contract_type)}
					/>
					<InfoRow
						palette={palette}
						label='Rémunération'
						value={offer.pay || "—"}
					/>
					<InfoRow
						palette={palette}
						label='Début'
						value={
							offer.start_date
								? longDate(offer.start_date)
								: "Dès que possible"
						}
					/>
					<InfoRow
						palette={palette}
						label='Lieu'
						value={
							offer.location_type === "remote"
								? "À distance"
								: [
										getLocationLabel(offer.location_type),
										offer.city,
									]
										.filter(Boolean)
										.join(" · ")
						}
					/>
					<ChoiceRow
						palette={palette}
						icon={Pencil}
						title="Modifier l'offre"
						onPress={() =>
							router.push({
								pathname: "/trainerjobofferform",
								params: { id },
							})
						}
						last
					/>
				</FormSection>

				{/* Gestion */}
				<FormSection palette={palette}>
					{offer.status === "published" ? (
						<>
							<ChoiceRow
								palette={palette}
								icon={EyeOff}
								tone='warning'
								title='Repasser en brouillon'
								trailing={null}
								onPress={() =>
									setStatus(
										"draft",
										"Offre repassée en brouillon",
									)
								}
							/>
							<ChoiceRow
								palette={palette}
								icon={Archive}
								tone='muted'
								title="Clôturer l'offre"
								trailing={null}
								onPress={confirmClose}
								last
							/>
						</>
					) : (
						<ChoiceRow
							palette={palette}
							icon={Trash2}
							tone='danger'
							title="Supprimer l'offre"
							subtitle={
								applicants.length
									? "Les candidatures seront aussi supprimées"
									: null
							}
							trailing={null}
							onPress={confirmDelete}
							last
						/>
					)}
				</FormSection>

				{offer.status === "published" ? (
					<FieldNote palette={palette}>
						Visible par tous les candidats de la plateforme.
					</FieldNote>
				) : null}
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
		</View>
	);
}
