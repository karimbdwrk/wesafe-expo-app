/**
 * Fiche d'une offre de formateur côté candidat (?id=) : missions, profil,
 * conditions, centre, et candidature (message facultatif) ou suivi / retrait.
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	KeyboardAvoidingView,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection, PrimaryButton } from "@/components/FormKit";
import { BottomActionBar, InfoRow } from "@/components/DocumentKit";
import VerifiedBadge, { isVerifiedCenter } from "@/components/VerifiedBadge";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINER_APPLICATION_STATUS,
	getContractLabel,
	getLocationLabel,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import { confirmWithBiometrics } from "@/utils/sensitiveUnlock";

const longDate = (iso) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

const Paragraph = ({ palette, title, children }) => (
	<View style={{ gap: 6 }}>
		<Text
			accessibilityRole='header'
			style={{
				fontSize: 17,
				lineHeight: 22,
				fontFamily: "Inter_600SemiBold",
				color: palette.text,
			}}>
			{title}
		</Text>
		<Text style={{ fontSize: 15, lineHeight: 22, color: palette.text }}>
			{children}
		</Text>
	</View>
);

export default function TrainerJobOffer() {
	const { id } = useLocalSearchParams();
	const insets = useSafeAreaInsets();
	const { user, role, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [offer, setOffer] = useState(null);
	const [application, setApplication] = useState(null);
	const [notFound, setNotFound] = useState(false);
	const [sheetOpen, setSheetOpen] = useState(false);
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);
	const [applyError, setApplyError] = useState("");

	const isCandidate = role === "candidat";

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const { data, error } = await supabase
				.from("trainer_job_offers")
				.select(
					"*, training_centers(name, city, website, subscription_status, status)",
				)
				.eq("id", id)
				.maybeSingle();
			if (error) throw error;
			if (!data) {
				setNotFound(true);
				return;
			}
			setOffer(data);
			if (isCandidate && user?.id) {
				const { data: mine } = await supabase
					.from("trainer_job_applications")
					.select("id, status, created_at")
					.eq("offer_id", id)
					.eq("candidate_id", user.id)
					.order("created_at", { ascending: false })
					.limit(1);
				setApplication(mine?.[0] || null);
			}
		} catch (e) {
			console.error("Offre de formateur :", e);
			toast.error("Impossible de charger l'offre");
		}
	}, [accessToken, id, isCandidate, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	if (notFound) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					padding: 32,
					backgroundColor: palette.background,
				}}>
				<Text
					style={{
						fontSize: 15,
						color: palette.muted,
						textAlign: "center",
					}}>
					Cette offre n'est plus disponible.
				</Text>
			</View>
		);
	}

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

	const center = offer.training_centers;
	const active =
		application &&
		(application.status === "applied" || application.status === "selected");
	const appStatus = application
		? TRAINER_APPLICATION_STATUS[application.status]
		: null;
	const canApply = isCandidate && offer.status === "published" && !active;

	const apply = async () => {
		if (sending) return;
		setSending(true);
		setApplyError("");
		try {
			// Candidature confirmée par Face ID / empreinte / code du téléphone
			if (!(await confirmWithBiometrics("Confirmer votre candidature"))) {
				return;
			}
			const { error } = await createSupabaseClient(accessToken)
				.from("trainer_job_applications")
				.insert({
					offer_id: id,
					candidate_id: user.id,
					message: message.trim() || null,
				});
			if (error) throw error;
			setSheetOpen(false);
			toast.success("Candidature envoyée", {
				description: "Le centre vous recontactera.",
			});
			await load();
		} catch (e) {
			console.error("Candidature formateur :", e);
			setApplyError(
				e?.code === "23505"
					? "Vous avez déjà postulé à cette offre."
					: e?.code === "P0001"
						? "Cette offre n'est plus ouverte."
						: "La candidature n'a pas pu être envoyée. Réessayez.",
			);
		} finally {
			setSending(false);
		}
	};

	const withdraw = () =>
		Alert.alert("Retirer votre candidature ?", "Le centre sera prévenu.", [
			{ text: "Garder", style: "cancel" },
			{
				text: "Retirer",
				style: "destructive",
				onPress: async () => {
					try {
						const { error } = await createSupabaseClient(
							accessToken,
						)
							.from("trainer_job_applications")
							.update({ status: "withdrawn" })
							.eq("id", application.id);
						if (error) throw error;
						toast("Candidature retirée");
						await load();
					} catch (e) {
						console.error("Retrait de candidature :", e);
						toast.error("Impossible de retirer la candidature");
					}
				},
			},
		]);

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: "Offre de formateur" }} />
			<ScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: canApply
						? 32
						: Math.max(insets.bottom, 16) + 24,
					gap: 28,
				}}>
				<View style={{ gap: 6 }}>
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							letterSpacing: 0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{(offer.category_codes || [])
							.map((c) => byCode[c]?.label || c)
							.join(", ")}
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
						{offer.title}
					</Text>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
						}}>
						<Text
							style={{
								flexShrink: 1,
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
							}}>
							{[center?.name, center?.city]
								.filter(Boolean)
								.join(" · ") || "Centre de formation"}
						</Text>
						<VerifiedBadge
							palette={palette}
							kind="center"
							verified={isVerifiedCenter(center)}
						/>
					</View>
				</View>

				{appStatus ? (
					<View
						style={{
							borderRadius: 12,
							padding: 16,
							gap: 10,
							backgroundColor: palette[`${appStatus.tone}20`],
						}}>
						<Text
							style={{
								fontSize: 16,
								lineHeight: 21,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							Candidature {appStatus.label.toLowerCase()}
						</Text>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 20,
								color: palette.text,
							}}>
							{application.status === "selected"
								? "Vous faites partie des formateurs du centre. Faites vérifier vos spécialités depuis votre Espace formateur."
								: application.status === "applied"
									? "Le centre examine votre candidature et vous recontactera."
									: application.status === "rejected"
										? "Le centre n'a pas retenu votre candidature."
										: "Vous avez retiré votre candidature."}
						</Text>
						{active ? (
							<Pressable
								onPress={withdraw}
								accessibilityRole='button'
								hitSlop={8}
								style={({ pressed }) => ({
									opacity: pressed ? 0.5 : 1,
								})}>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.danger,
									}}>
									Retirer ma candidature
								</Text>
							</Pressable>
						) : null}
					</View>
				) : null}

				<FormSection palette={palette} title='Conditions'>
					<InfoRow
						palette={palette}
						label='Contrat'
						value={getContractLabel(offer.contract_type)}
					/>
					<InfoRow
						palette={palette}
						label='Rémunération'
						value={offer.pay || "À discuter"}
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
						last
					/>
				</FormSection>

				{offer.description ? (
					<Paragraph palette={palette} title='Missions'>
						{offer.description}
					</Paragraph>
				) : null}
				{offer.requirements ? (
					<Paragraph palette={palette} title='Profil recherché'>
						{offer.requirements}
					</Paragraph>
				) : null}

				{!isCandidate ? (
					<FieldNote palette={palette}>
						Seuls les comptes candidats peuvent postuler.
					</FieldNote>
				) : offer.status !== "published" ? (
					<FieldNote palette={palette}>
						Cette offre est clôturée.
					</FieldNote>
				) : null}
			</ScrollView>

			{canApply ? (
				<BottomActionBar
					palette={palette}
					label='Postuler'
					onPress={() => {
						setMessage("");
						setApplyError("");
						setSheetOpen(true);
					}}
				/>
			) : null}

			<Modal
				visible={sheetOpen}
				animationType='slide'
				presentationStyle='pageSheet'
				onRequestClose={() => setSheetOpen(false)}>
				<KeyboardAvoidingView
					style={{ flex: 1, backgroundColor: palette.background }}
					behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
							Postuler
						</Text>
						<Pressable
							onPress={() => setSheetOpen(false)}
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
								Annuler
							</Text>
						</Pressable>
					</View>
					<ScrollView
						keyboardShouldPersistTaps='handled'
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingTop: 8,
							paddingBottom: Math.max(insets.bottom, 16) + 16,
							gap: 24,
						}}>
						<FormSection
							palette={palette}
							title='Votre message'
							footer={
								<FieldNote palette={palette}>
									Expérience de formateur, spécialités,
									disponibilités. Le centre verra aussi vos
									nom, téléphone et email.
								</FieldNote>
							}>
							<TextInput
								value={message}
								onChangeText={setMessage}
								placeholder='Bonjour, je suis formateur…'
								placeholderTextColor={palette.muted}
								multiline
								maxLength={1500}
								style={{
									minHeight: 140,
									padding: 16,
									fontSize: 16,
									lineHeight: 22,
									fontFamily: "Inter_400Regular",
									color: palette.text,
									textAlignVertical: "top",
								}}
							/>
						</FormSection>

						{applyError ? (
							<FieldNote palette={palette} tone='danger'>
								{applyError}
							</FieldNote>
						) : null}

						<PrimaryButton
							palette={palette}
							label='Envoyer ma candidature'
							onPress={apply}
							loading={sending}
						/>
					</ScrollView>
				</KeyboardAvoidingView>
			</Modal>
		</View>
	);
}
