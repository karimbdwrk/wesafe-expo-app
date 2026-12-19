/**
 * Espace formateur (rôle cumulable avec candidat), ouvert depuis le compte :
 * - pas encore formateur : présentation + « Devenir formateur » ;
 * - invitations des centres (accepter / refuser via respond_trainer_invitation) ;
 * - pièce d'identité, spécialités vérifiées par catégorie, centres de rattachement.
 */
import React, { useCallback, useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	Briefcase,
	Building2,
	Check,
	GraduationCap,
	IdCard,
	Plus,
	ShieldCheck,
	Users,
	X,
} from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormSection,
	Hairline,
	PrimaryButton,
} from "@/components/FormKit";
import {
	ChoiceRow,
	DOC_STATUS,
	DocumentStatusChip,
} from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	getTrainerIdentity,
	getTrainerSpecialityState,
	toTrainerSpecialties,
} from "@/constants/trainingRequirements";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import { handlePlanLimitError } from "@/utils/planLimitToast";

/** Petit bouton d'action d'une invitation (Refuser / Accepter). */
const InviteButton = ({
	palette,
	label,
	icon: Icon,
	primary,
	onPress,
	disabled,
}) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		accessibilityRole='button'
		accessibilityState={{ disabled }}
		style={{ flex: 1, opacity: disabled ? 0.5 : 1 }}>
		<View
			style={{
				height: 40,
				borderRadius: 10,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: 6,
				backgroundColor: primary ? palette.tint : palette.muted20,
			}}>
			<Icon size={16} color={primary ? "#FFFFFF" : palette.text} />
			<Text
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: primary ? "#FFFFFF" : palette.text,
				}}>
				{label}
			</Text>
		</View>
	</PressableScale>
);

/** Ligne d'argument de la présentation (non cliquable). */
const Benefit = ({ palette, icon: Icon, title, text, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 14,
			}}>
			<View
				style={{
					width: 32,
					height: 32,
					borderRadius: 8,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.tint20,
				}}>
				<Icon size={18} color={palette.tint} />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				<Text
					style={{
						fontSize: 14,
						lineHeight: 20,
						color: palette.muted,
					}}>
					{text}
				</Text>
			</View>
		</View>
		{!last && <Hairline palette={palette} inset={60} />}
	</View>
);

export default function TrainerSpace() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const {
		user,
		accessToken,
		userProfile,
		userTrainer,
		isTrainer,
		refreshUser,
	} = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [invitations, setInvitations] = useState([]);
	const [refreshing, setRefreshing] = useState(false);
	const [becoming, setBecoming] = useState(false);
	const [respondingId, setRespondingId] = useState(null);

	const email = (user?.email || "").toLowerCase();

	const loadInvitations = useCallback(async () => {
		if (!accessToken || !email) return;
		try {
			const { data, error } = await createSupabaseClient(accessToken)
				.from("trainer_invitations")
				.select(
					"id, message, created_at, expires_at, training_centers(name, city)",
				)
				.eq("email", email)
				.eq("status", "pending")
				.gt("expires_at", new Date().toISOString())
				.order("created_at", { ascending: false });
			if (error) throw error;
			setInvitations(data || []);
		} catch (e) {
			console.error("Invitations formateur :", e);
		}
	}, [accessToken, email]);

	useFocusEffect(
		useCallback(() => {
			refreshUser();
			loadInvitations();
		}, [loadInvitations]),
	);

	const onRefresh = async () => {
		setRefreshing(true);
		await Promise.all([refreshUser(), loadInvitations()]);
		setRefreshing(false);
	};

	// ─── Actions ─────────────────────────────────────────────────
	const becomeTrainer = async () => {
		if (becoming) return;
		setBecoming(true);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("trainers")
				.insert({ id: user.id });
			if (error) throw error;
			await refreshUser();
			toast.success("Bienvenue dans votre espace formateur", {
				description: "Ajoutez votre première spécialité.",
			});
		} catch (e) {
			console.error("Devenir formateur :", e);
			toast.error("Impossible de créer votre espace formateur");
		} finally {
			setBecoming(false);
		}
	};

	const respond = async (invitation, accept) => {
		setRespondingId(invitation.id);
		try {
			const { error } = await createSupabaseClient(accessToken).rpc(
				"respond_trainer_invitation",
				{ p_invitation_id: invitation.id, p_accept: accept },
			);
			if (error) throw error;
			setInvitations((list) =>
				list.filter((i) => i.id !== invitation.id),
			);
			if (accept) {
				await refreshUser();
				toast.success(
					`Vous avez rejoint ${invitation.training_centers?.name || "le centre"}`,
				);
			} else {
				toast("Invitation refusée");
			}
		} catch (e) {
			console.error("Réponse à l'invitation :", e);
			// Limite du centre : le formateur ne peut pas changer l'offre du centre
			if (!handlePlanLimitError(e, { withAction: false }))
				toast.error(
					e?.message || "Impossible de répondre à l'invitation",
				);
		} finally {
			setRespondingId(null);
		}
	};

	const confirmDecline = (invitation) =>
		Alert.alert(
			"Refuser l'invitation ?",
			`${invitation.training_centers?.name || "Le centre"} devra vous inviter à nouveau.`,
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Refuser",
					style: "destructive",
					onPress: () => respond(invitation, false),
				},
			],
		);

	const leaveCenter = (link) =>
		Alert.alert(
			`Quitter ${link.training_centers?.name || "ce centre"} ?`,
			"Vous ne pourrez plus être assigné à ses formations. Le centre pourra vous inviter à nouveau.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Quitter",
					style: "destructive",
					onPress: async () => {
						try {
							const { error } = await createSupabaseClient(
								accessToken,
							)
								.from("center_trainers")
								.update({ status: "ended" })
								.eq("center_id", link.center_id)
								.eq("trainer_id", user.id);
							if (error) throw error;
							await refreshUser();
						} catch (e) {
							console.error("Fin du rattachement :", e);
							toast.error("Impossible de quitter ce centre");
						}
					},
				},
			],
		);

	// ─── Données affichées ───────────────────────────────────────
	// Même pièce d'identité que le profil candidat : pas de second envoi
	const identity = getTrainerIdentity(userProfile, userTrainer);
	// Une ligne par spécialité (SST et MAC SST regroupés)
	const specialities = toTrainerSpecialties(
		(userTrainer?.trainer_category_status || [])
			.map((row) => byCode[row.category_code])
			.filter(Boolean),
		byCode,
	);
	const verifiedCount = specialities.filter(
		(c) => getTrainerSpecialityState(userTrainer, c).status === "verified",
	).length;
	const activeCenters = (userTrainer?.center_trainers || []).filter(
		(l) => l.status === "active",
	);

	// ─── Rendu ───────────────────────────────────────────────────
	const invitationsSection = invitations.length ? (
		<FormSection
			palette={palette}
			title={
				invitations.length > 1
					? `${invitations.length} invitations`
					: "Invitation"
			}>
			{invitations.map((inv, i) => (
				<Animated.View key={inv.id} entering={FadeIn.duration(200)}>
					<View style={{ padding: 16, gap: 12 }}>
						<View style={{ flexDirection: "row", gap: 12 }}>
							<View
								style={{
									width: 40,
									height: 40,
									borderRadius: 10,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.info20,
								}}>
								<Building2 size={20} color={palette.info} />
							</View>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									style={{
										fontSize: 16,
										lineHeight: 21,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									{inv.training_centers?.name ||
										"Centre de formation"}
								</Text>
								<Text
									style={{
										fontSize: 14,
										lineHeight: 20,
										color: palette.muted,
									}}>
									{[
										inv.training_centers?.city,
										"vous invite à rejoindre son équipe",
									]
										.filter(Boolean)
										.join(" · ")}
								</Text>
							</View>
						</View>
						{inv.message ? (
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.text,
									fontStyle: "italic",
								}}>
								« {inv.message} »
							</Text>
						) : null}
						<View style={{ flexDirection: "row", gap: 10 }}>
							<InviteButton
								palette={palette}
								label='Refuser'
								icon={X}
								disabled={respondingId === inv.id}
								onPress={() => confirmDecline(inv)}
							/>
							<InviteButton
								palette={palette}
								label='Accepter'
								icon={Check}
								primary
								disabled={respondingId === inv.id}
								onPress={() => respond(inv, true)}
							/>
						</View>
					</View>
					{i < invitations.length - 1 && (
						<Hairline palette={palette} />
					)}
				</Animated.View>
			))}
		</FormSection>
	) : null;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 24,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 28,
			}}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={palette.tint}
					onRefresh={onRefresh}
				/>
			}>
			{/* En-tête */}
			<View style={{ alignItems: "center", gap: 10 }}>
				<View
					style={{
						width: 72,
						height: 72,
						borderRadius: 20,
						borderCurve: "continuous",
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.tint20,
					}}>
					<GraduationCap size={34} color={palette.tint} />
				</View>
				<Text
					accessibilityRole='header'
					style={{
						fontSize: 22,
						lineHeight: 28,
						letterSpacing: -0.3,
						fontFamily: "Inter_700Bold",
						color: palette.text,
						textAlign: "center",
					}}>
					{isTrainer
						? "Espace formateur"
						: "Vous êtes aussi formateur ?"}
				</Text>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
						paddingHorizontal: 12,
					}}>
					{isTrainer
						? specialities.length
							? `${verifiedCount} spécialité${verifiedCount > 1 ? "s" : ""} vérifiée${verifiedCount > 1 ? "s" : ""} sur ${specialities.length} · ${activeCenters.length} centre${activeCenters.length > 1 ? "s" : ""}`
							: "Ajoutez vos spécialités pour être assigné aux formations des centres."
						: "Proposez vos compétences aux centres de formation, sans quitter votre profil candidat."}
				</Text>
			</View>

			{invitationsSection}

			{!isTrainer ? (
				<>
					<FormSection palette={palette}>
						<Benefit
							palette={palette}
							icon={ShieldCheck}
							title='Faites vérifier vos spécialités'
							text='SSIAP, APS, SST… chaque spécialité est vérifiée par notre équipe à partir de vos justificatifs.'
						/>
						<Benefit
							palette={palette}
							icon={Users}
							title='Rejoignez un ou plusieurs centres'
							text='Les centres vous invitent avec votre adresse email, puis vous assignent à leurs formations.'
						/>
						<Benefit
							palette={palette}
							icon={GraduationCap}
							title='Gardez votre profil candidat'
							text="Vous continuez à postuler aux offres d'emploi comme avant."
							last
						/>
					</FormSection>
					<PrimaryButton
						palette={palette}
						label='Devenir formateur'
						onPress={becomeTrainer}
						loading={becoming}
					/>
				</>
			) : (
				<>
					<FormSection
						palette={palette}
						title='Identité'
						footer={
							<FieldNote palette={palette}>
								La pièce d'identité de votre profil candidat sert
								aussi pour toutes vos spécialités : rien à
								renvoyer.
							</FieldNote>
						}>
						<ChoiceRow
							palette={palette}
							icon={IdCard}
							tone={
								identity.status
									? DOC_STATUS[identity.status]?.tone ||
										"muted"
									: "tint"
							}
							title="Pièce d'identité"
							subtitle={
								identity.status
									? "Celle de votre profil candidat"
									: "À ajouter dans vos documents"
							}
							trailing={
								<DocumentStatusChip
									palette={palette}
									status={identity.status}
								/>
							}
							onPress={() =>
								router.push("/iddocumentverification")
							}
							last
						/>
					</FormSection>

					<FormSection palette={palette} title='Spécialités'>
						{specialities.map((category) => {
							const state = getTrainerSpecialityState(
								userTrainer,
								category,
							);
							return (
								<ChoiceRow
									key={category.code}
									palette={palette}
									icon={GraduationCap}
									tone={
										DOC_STATUS[state.status]?.tone ||
										"muted"
									}
									title={category.label}
									subtitle={`${state.progress.sent} sur ${state.progress.total} documents envoyés`}
									trailing={
										<DocumentStatusChip
											palette={palette}
											status={state.status}
										/>
									}
									onPress={() =>
										router.push({
											pathname: "/trainercategory",
											params: { code: category.code },
										})
									}
								/>
							);
						})}
						<ChoiceRow
							palette={palette}
							icon={Plus}
							title='Ajouter une spécialité'
							onPress={() =>
								router.push("/trainercategorypicker")
							}
							last
						/>
					</FormSection>

					<FormSection
						palette={palette}
						title='Mes centres'
						footer={
							<FieldNote palette={palette}>
								{activeCenters.length
									? "Touchez un centre pour le quitter."
									: `Les centres vous invitent avec l'adresse de votre compte : ${email}.`}
							</FieldNote>
						}>
						{activeCenters.length ? (
							activeCenters.map((link, i) => (
								<ChoiceRow
									key={link.center_id}
									palette={palette}
									icon={Building2}
									tone='info'
									title={
										link.training_centers?.name ||
										"Centre de formation"
									}
									subtitle={link.training_centers?.city}
									trailing={null}
									onPress={() => leaveCenter(link)}
									last={i === activeCenters.length - 1}
								/>
							))
						) : (
							<ChoiceRow
								palette={palette}
								icon={Building2}
								tone='muted'
								title='Aucun centre pour le moment'
								trailing={null}
								last
							/>
						)}
					</FormSection>
				</>
			)}

			<FormSection palette={palette}>
				<ChoiceRow
					palette={palette}
					icon={Briefcase}
					title='Offres de formateur'
					subtitle='Postulez aux offres des centres de formation'
					onPress={() => router.push("/trainerjoboffers")}
					last
				/>
			</FormSection>
		</ScrollView>
	);
}
