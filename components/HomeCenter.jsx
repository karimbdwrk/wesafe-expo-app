/**
 * Accueil du centre de formation (phase 1) : statut du compte, avancement des
 * documents légaux, accès au catalogue de formations et aux formateurs.
 */
import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	Ban,
	BookOpen,
	Briefcase,
	Inbox,
	CircleCheck,
	Clock,
	CreditCard,
	FileText,
	UserPlus,
	XCircle,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection } from "@/components/FormKit";
import {
	ChoiceRow,
	DOC_STATUS,
	DocumentStatusChip,
} from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";
import {
	CENTER_DOCUMENTS,
	countVerifiedCenterDocuments,
	getCurrentCenterDocument,
} from "@/constants/trainingRequirements";
import { centerCanRecruit, getCenterPlan } from "@/constants/centerPlans";

/** Bandeau d'état du compte : ce qui se passe et quoi faire. */
const bannerFor = (center, verifiedCount, total) => {
	if (center?.status === "rejected")
		return {
			icon: XCircle,
			tone: "danger",
			title: "Dossier refusé",
			message:
				center.rejection_reason ||
				"Votre centre n'a pas été validé. Contactez le support pour en savoir plus.",
		};
	if (center?.status === "suspended")
		return {
			icon: Ban,
			tone: "muted",
			title: "Compte suspendu",
			message:
				"Vos formations ne sont plus visibles. Contactez le support.",
		};
	if (center?.status === "verified" && verifiedCount === total)
		return {
			icon: CircleCheck,
			tone: "success",
			title: "Centre vérifié",
			message: "Vos formations publiées sont visibles par les candidats.",
		};
	if (verifiedCount + pendingCount(center) < total)
		return {
			icon: FileText,
			tone: "tint",
			title: "Complétez votre dossier",
			message:
				"Envoyez vos 4 documents légaux pour que notre équipe vérifie votre centre.",
			cta: "Ajouter mes documents",
		};
	return {
		icon: Clock,
		tone: "warning",
		title: "Vérification en cours",
		message:
			"Notre équipe vérifie vos documents. Vous serez prévenu dès que votre centre sera validé.",
	};
};

const pendingCount = (center) =>
	CENTER_DOCUMENTS.filter(
		(d) =>
			getCurrentCenterDocument(
				center?.training_center_documents || [],
				d.code,
			)?.status === "pending",
	).length;

export default function HomeCenter() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { userTrainingCenter: center, refreshUser, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const [refreshing, setRefreshing] = useState(false);
	const [pendingBookings, setPendingBookings] = useState(0);

	// Demandes d'inscription à traiter (la RLS limite aux sessions du centre)
	const loadPendingBookings = useCallback(async () => {
		if (!accessToken) return;
		const { count, error } = await createSupabaseClient(accessToken)
			.from("training_bookings")
			.select("id", { count: "exact", head: true })
			.eq("status", "pending");
		if (!error) setPendingBookings(count || 0);
	}, [accessToken]);

	useFocusEffect(
		useCallback(() => {
			refreshUser();
			loadPendingBookings();
		}, [loadPendingBookings]),
	);

	const documents = center?.training_center_documents || [];
	const total = CENTER_DOCUMENTS.length;
	const verifiedCount = countVerifiedCenterDocuments(documents);
	const banner = bannerFor(center, verifiedCount, total);
	const BannerIcon = banner.icon;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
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
						await Promise.all([
							refreshUser(),
							loadPendingBookings(),
						]);
						setRefreshing(false);
					}}
				/>
			}>
			<View style={{ gap: 4 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 20,
						color: palette.muted,
					}}>
					Bonjour
				</Text>
				<Text
					accessibilityRole='header'
					numberOfLines={2}
					style={{
						fontSize: 28,
						lineHeight: 33,
						letterSpacing: -0.6,
						fontFamily: "Inter_700Bold",
						color: palette.text,
					}}>
					{center?.name || "Votre centre"}
				</Text>
			</View>

			{/* État du compte */}
			<Animated.View
				entering={FadeIn.duration(200)}
				accessible
				accessibilityLabel={`${banner.title}. ${banner.message}`}
				style={{
					borderRadius: 14,
					borderCurve: "continuous",
					padding: 16,
					gap: 12,
					backgroundColor: palette.cardBackground,
					borderWidth: 1,
					borderColor: palette.border,
				}}>
				<View style={{ flexDirection: "row", gap: 12 }}>
					<View
						style={{
							width: 40,
							height: 40,
							borderRadius: 20,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette[`${banner.tone}20`],
						}}>
						<BannerIcon size={20} color={palette[banner.tone]} />
					</View>
					<View style={{ flex: 1, gap: 2 }}>
						<Text
							style={{
								fontSize: 17,
								lineHeight: 22,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							{banner.title}
						</Text>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 20,
								color: palette.muted,
							}}>
							{banner.message}
						</Text>
					</View>
				</View>
				{banner.cta ? (
					<PressableScale
						onPress={() => router.push("/trainingcenterdocuments")}
						accessibilityRole='button'
						style={{
							height: 44,
							borderRadius: 10,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.tint,
						}}>
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							{banner.cta}
						</Text>
					</PressableScale>
				) : null}
			</Animated.View>

			{/* Documents */}
			<FormSection
				palette={palette}
				title={`Documents légaux · ${verifiedCount}/${total}`}>
				{CENTER_DOCUMENTS.map((def, i) => {
					const doc = getCurrentCenterDocument(documents, def.code);
					return (
						<ChoiceRow
							key={def.code}
							palette={palette}
							icon={FileText}
							tone={
								doc
									? DOC_STATUS[doc.status]?.tone || "muted"
									: "tint"
							}
							title={def.shortLabel}
							trailing={
								<DocumentStatusChip
									palette={palette}
									status={doc?.status}
								/>
							}
							onPress={() =>
								router.push({
									pathname: "/trainingcenterdocument",
									params: { type: def.code },
								})
							}
							last={i === total - 1}
						/>
					);
				})}
			</FormSection>

			{/* Catalogue et équipe */}
			<FormSection palette={palette} title='Votre activité'>
				<ChoiceRow
					palette={palette}
					icon={Inbox}
					tone={pendingBookings ? "warning" : "tint"}
					title='Réservations'
					subtitle={
						pendingBookings
							? `${pendingBookings} demande${pendingBookings > 1 ? "s" : ""} à traiter`
							: "Demandes d'inscription des candidats"
					}
					onPress={() => router.push("/trainingbookings")}
				/>
				<ChoiceRow
					palette={palette}
					icon={BookOpen}
					title='Mes formations'
					subtitle='Créez vos formations et programmez vos sessions'
					onPress={() => router.push("/centertrainings")}
				/>
				<ChoiceRow
					palette={palette}
					icon={UserPlus}
					title='Vos formateurs'
					subtitle='Invitez vos formateurs et suivez leur vérification'
					onPress={() => router.push("/centertrainers")}
				/>
				<ChoiceRow
					palette={palette}
					icon={Briefcase}
					title='Recruter des formateurs'
					subtitle={
						centerCanRecruit(center?.subscription_status)
							? "Publiez une offre et recevez des candidatures"
							: "Avec l'offre Premium"
					}
					onPress={() => router.push("/centerjoboffers")}
				/>
				<ChoiceRow
					palette={palette}
					icon={CreditCard}
					title='Abonnement'
					subtitle={`Offre ${getCenterPlan(center?.subscription_status).label}`}
					onPress={() => router.push("/centersubscription")}
					last
				/>
			</FormSection>
		</ScrollView>
	);
}
