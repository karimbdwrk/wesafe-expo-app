/**
 * Formateurs du centre de formation : formateurs rattachés (avec leurs
 * spécialités vérifiées), invitations en attente, et invitation par email.
 * Le centre ne voit jamais les documents de formateur, seulement leurs
 * statuts ; le toucher d'un formateur ouvre sa fiche candidat (/profile).
 */
import React, { useCallback, useState } from "react";
import {
	Alert,
	Image,
	Pressable,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Briefcase, ChevronRight, Mail, User } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	Hairline,
	FormSection,
	PrimaryButton,
	RowInput,
} from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	getTrainerCategoryStatus,
	toTrainerSpecialties,
} from "@/constants/trainingRequirements";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import { handlePlanLimitError } from "@/utils/planLimitToast";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const shortDate = (iso) =>
	new Date(iso).toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "short",
	});

/**
 * Ligne d'un formateur rattaché : photo, nom et spécialités ; le toucher ouvre
 * son profil, le bouton « Retirer » met fin au rattachement.
 */
const TrainerRow = ({ palette, name, avatarUrl, subtitle, onOpen, onRemove, last }) => {
	const [broken, setBroken] = useState(false);
	return (
		<View>
			<Pressable
				onPress={onOpen}
				accessibilityRole='button'
				accessibilityLabel={`${name}, ${subtitle}. Ouvrir le profil`}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 60,
						paddingLeft: 16,
						paddingRight: 12,
						paddingVertical: 10,
					}}>
					{avatarUrl && !broken ? (
						<Image
							source={{ uri: avatarUrl }}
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
					<View style={{ flex: 1 }}>
						<Text
							numberOfLines={1}
							style={{ fontSize: 16, lineHeight: 21, color: palette.text }}>
							{name}
						</Text>
						<Text
							numberOfLines={2}
							style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
							{subtitle}
						</Text>
					</View>
					<Pressable
						onPress={onRemove}
						hitSlop={8}
						accessibilityRole='button'
						accessibilityLabel={`Retirer ${name}`}
						style={({ pressed }) => ({
							paddingHorizontal: 10,
							paddingVertical: 6,
							borderRadius: 999,
							backgroundColor: pressed
								? palette.danger20
								: "transparent",
						})}>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 18,
								fontFamily: "Inter_500Medium",
								color: palette.danger,
							}}>
							Retirer
						</Text>
					</Pressable>
					<ChevronRight size={18} color={palette.muted} />
				</View>
			</Pressable>
			{!last && <Hairline palette={palette} inset={16 + 36 + 12} />}
		</View>
	);
};

export default function CenterTrainers() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [links, setLinks] = useState([]);
	const [invitations, setInvitations] = useState([]);
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [email, setEmail] = useState("");
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);
	const [inviteError, setInviteError] = useState("");

	const load = useCallback(async () => {
		if (!accessToken || !user?.id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const [linksRes, invRes] = await Promise.all([
				supabase
					.from("center_trainers")
					.select(
						"trainer_id, status, started_at, trainers(id, profiles(firstname, lastname, avatar_url), trainer_category_status(category_code, status, expires_at))",
					)
					.eq("center_id", user.id)
					.eq("status", "active")
					.order("started_at", { ascending: false }),
				supabase
					.from("trainer_invitations")
					.select("id, email, created_at, expires_at")
					.eq("center_id", user.id)
					.eq("status", "pending")
					.gt("expires_at", new Date().toISOString())
					.order("created_at", { ascending: false }),
			]);
			if (linksRes.error) throw linksRes.error;
			if (invRes.error) throw invRes.error;
			setLinks(linksRes.data || []);
			setInvitations(invRes.data || []);
		} catch (e) {
			console.error("Formateurs du centre :", e);
			toast.error("Impossible de charger vos formateurs");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	// ─── Actions ─────────────────────────────────────────────────
	const normalizedEmail = email.trim().toLowerCase();
	const emailValid = EMAIL_RE.test(normalizedEmail);

	const sendInvitation = async () => {
		if (!emailValid || sending) return;
		setSending(true);
		setInviteError("");
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("trainer_invitations")
				.insert({
					center_id: user.id,
					email: normalizedEmail,
					message: message.trim() || null,
				});
			if (error) throw error;
			setEmail("");
			setMessage("");
			toast.success("Invitation envoyée", {
				description:
					"Le formateur la retrouvera dans son Espace formateur.",
			});
			load();
		} catch (e) {
			console.error("Invitation formateur :", e);
			if (handlePlanLimitError(e)) return;
			setInviteError(
				e?.code === "23505"
					? "Une invitation est déjà en attente pour cette adresse."
					: "L'invitation n'a pas pu être envoyée. Réessayez.",
			);
		} finally {
			setSending(false);
		}
	};

	const revoke = (inv) =>
		Alert.alert(
			"Annuler l'invitation ?",
			`${inv.email} ne pourra plus rejoindre votre centre avec cette invitation.`,
			[
				{ text: "Garder", style: "cancel" },
				{
					text: "Annuler l'invitation",
					style: "destructive",
					onPress: async () => {
						try {
							const { error } = await createSupabaseClient(
								accessToken,
							)
								.from("trainer_invitations")
								.update({ status: "revoked" })
								.eq("id", inv.id);
							if (error) throw error;
							setInvitations((list) =>
								list.filter((i) => i.id !== inv.id),
							);
						} catch (e) {
							console.error("Révocation :", e);
							toast.error("Impossible d'annuler l'invitation");
						}
					},
				},
			],
		);

	const endLink = (link, name) =>
		Alert.alert(
			`Retirer ${name} ?`,
			"Ce formateur ne pourra plus être assigné à vos formations. Vous pourrez l'inviter à nouveau.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Retirer",
					style: "destructive",
					onPress: async () => {
						try {
							const { error } = await createSupabaseClient(
								accessToken,
							)
								.from("center_trainers")
								.update({ status: "ended" })
								.eq("center_id", user.id)
								.eq("trainer_id", link.trainer_id);
							if (error) throw error;
							setLinks((list) =>
								list.filter(
									(l) => l.trainer_id !== link.trainer_id,
								),
							);
						} catch (e) {
							console.error("Fin du rattachement :", e);
							toast.error("Impossible de retirer ce formateur");
						}
					},
				},
			],
		);

	// Résumé des spécialités vérifiées d'un formateur
	const specialitiesOf = (trainer) => {
		const rows = trainer?.trainer_category_status || [];
		// Spécialités groupées affichées une fois (« SST et MAC SST »)
		const verified = toTrainerSpecialties(
			rows
				.filter((r) => getTrainerCategoryStatus(r) === "verified")
				.map((r) => byCode[r.category_code])
				.filter(Boolean),
			byCode,
		).map((s) => s.label);
		const pending = rows.filter((r) => r.status === "pending").length;
		if (verified.length) return `Vérifié : ${verified.join(", ")}`;
		if (pending) return "Vérification en cours";
		return "Aucune spécialité vérifiée";
	};

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			keyboardShouldPersistTaps='handled'
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 20,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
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
			<Text
				style={{
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
				}}>
				Seuls vos formateurs rattachés peuvent être assignés à vos
				formations. Chacun est vérifié par notre équipe, spécialité par
				spécialité.
			</Text>

			{/* Formateurs rattachés */}
			<FormSection
				palette={palette}
				title={`Formateurs rattachés${links.length ? ` · ${links.length}` : ""}`}
				footer={
					links.length ? (
						<FieldNote palette={palette}>
							Touchez un formateur pour ouvrir son profil.
						</FieldNote>
					) : null
				}>
				{links.length ? (
					links.map((link, i) => {
						const profile = link.trainers?.profiles;
						const name =
							[profile?.firstname, profile?.lastname]
								.filter(Boolean)
								.join(" ") || "Formateur";
						return (
							<TrainerRow
								key={link.trainer_id}
								palette={palette}
								name={name}
								avatarUrl={profile?.avatar_url}
								subtitle={specialitiesOf(link.trainers)}
								onOpen={() =>
									router.push({
										pathname: "/profile",
										params: { profile_id: link.trainer_id },
									})
								}
								onRemove={() => endLink(link, name)}
								last={i === links.length - 1}
							/>
						);
					})
				) : (
					<ChoiceRow
						palette={palette}
						icon={User}
						tone='muted'
						title={
							loaded
								? "Aucun formateur pour le moment"
								: "Chargement…"
						}
						subtitle={
							loaded ? "Invitez vos formateurs ci-dessous" : null
						}
						trailing={null}
						last
					/>
				)}
			</FormSection>

			{/* Invitations en attente */}
			{invitations.length ? (
				<FormSection
					palette={palette}
					title='Invitations en attente'
					footer={
						<FieldNote palette={palette}>
							Une invitation reste valable 30 jours. Touchez-la
							pour l'annuler.
						</FieldNote>
					}>
					{invitations.map((inv, i) => (
						<ChoiceRow
							key={inv.id}
							palette={palette}
							icon={Mail}
							tone='warning'
							title={inv.email}
							subtitle={`Envoyée le ${shortDate(inv.created_at)}`}
							trailing={null}
							onPress={() => revoke(inv)}
							last={i === invitations.length - 1}
						/>
					))}
				</FormSection>
			) : null}

			{/* Recruter */}
			<FormSection palette={palette}>
				<ChoiceRow
					palette={palette}
					icon={Briefcase}
					title='Recruter un formateur'
					subtitle='Publiez une offre ouverte à tous les candidats'
					onPress={() => router.push("/centerjoboffers")}
					last
				/>
			</FormSection>

			{/* Inviter */}
			<FormSection
				palette={palette}
				title='Inviter un formateur'
				footer={
					<FieldNote
						palette={palette}
						tone={inviteError ? "danger" : undefined}>
						{inviteError ||
							"Utilisez l'adresse email de son compte WeSafe : il retrouvera l'invitation dans son Espace formateur."}
					</FieldNote>
				}>
				<FormRow palette={palette} label='Email' required>
					<RowInput
						palette={palette}
						value={email}
						onChangeText={(v) => {
							setEmail(v);
							if (inviteError) setInviteError("");
						}}
						placeholder='formateur@exemple.fr'
						keyboardType='email-address'
						autoCapitalize='none'
						autoCorrect={false}
						autoComplete='email'
						textContentType='emailAddress'
					/>
				</FormRow>
				<FormRow palette={palette} label='Message' last minHeight={88}>
					<RowInput
						palette={palette}
						value={message}
						onChangeText={setMessage}
						placeholder='Facultatif'
						multiline
						maxLength={500}
						style={{ minHeight: 64, textAlignVertical: "top" }}
					/>
				</FormRow>
			</FormSection>

			<PrimaryButton
				palette={palette}
				label="Envoyer l'invitation"
				onPress={sendInvitation}
				disabled={!emailValid}
				loading={sending}
			/>
		</ScrollView>
	);
}
