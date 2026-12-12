/**
 * Espace du centre de formation (ouvert depuis l'avatar du header) :
 * identité et statut, informations légales, documents, assistance, déconnexion.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Linking, ScrollView, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	CircleHelp,
	CreditCard,
	FileText,
	Mail,
	Lock,
	LogOut,
	MessagesSquare,
	Pencil,
	Settings,
	UserPlus,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection, Hairline } from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import LogoUploader from "@/components/LogoUploader";
import { useAuth } from "@/context/AuthContext";
import { useImage } from "@/context/ImageContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	CENTER_DOCUMENTS,
	CENTER_STATUS,
	countVerifiedCenterDocuments,
} from "@/constants/trainingRequirements";
import { centerHasMessaging, getCenterPlan } from "@/constants/centerPlans";
import SupportChatSheet, {
	fetchSupportUnread,
} from "@/components/SupportChatSheet";

const formatSiret = (v = "") =>
	[v.slice(0, 3), v.slice(3, 6), v.slice(6, 9), v.slice(9, 14)]
		.filter(Boolean)
		.join(" ");

const formatNda = (v = "") =>
	[v.slice(0, 2), v.slice(2, 4), v.slice(4, 9), v.slice(9, 11)]
		.filter(Boolean)
		.join(" ");

const InfoLine = ({ palette, label, value, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: 12,
				minHeight: 48,
				paddingHorizontal: 16,
				paddingVertical: 13,
			}}>
			<Text
				style={{
					flexShrink: 0,
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
				}}>
				{label}
			</Text>
			<Text
				style={{
					flex: 1,
					textAlign: "right",
					fontSize: 15,
					lineHeight: 21,
					fontFamily: "Inter_500Medium",
					color: palette.text,
					fontVariant: ["tabular-nums"],
				}}>
				{value || "—"}
			</Text>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

export default function TrainingCenterSpace() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const {
		userTrainingCenter: center,
		signOut,
		refreshUser,
		user,
		accessToken,
	} = useAuth();
	// Ouverture directe du support depuis une notification
	const { openSupport } = useLocalSearchParams();
	const supportUnlocked = centerHasMessaging(center?.subscription_status);
	const [supportOpen, setSupportOpen] = useState(false);
	const [supportUnread, setSupportUnread] = useState(0);

	useFocusEffect(
		useCallback(() => {
			if (!supportUnlocked) return;
			fetchSupportUnread(accessToken, user?.id).then(setSupportUnread);
		}, [supportUnlocked, accessToken, user?.id]),
	);

	useEffect(() => {
		if (openSupport === "true" && supportUnlocked) setSupportOpen(true);
	}, [openSupport, supportUnlocked]);

	const openSupportChat = () => {
		if (!supportUnlocked) {
			Alert.alert(
				"Messagerie de support",
				"Échangez en direct avec l'équipe WeSafe avec les offres Plus et Premium. Vous pouvez toujours nous écrire à support@wesafeapp.fr.",
				[
					{ text: "Plus tard", style: "cancel" },
					{
						text: "Voir les offres",
						onPress: () => router.push("/centersubscription"),
					},
				],
			);
			return;
		}
		setSupportUnread(0);
		setSupportOpen(true);
	};
	// Photo prise depuis l'écran /camera (feuille du logo)
	const { image } = useImage();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const status = CENTER_STATUS[center?.status] || CENTER_STATUS.pending;
	const verifiedCount = countVerifiedCenterDocuments(
		center?.training_center_documents || [],
	);
	const address = [
		center?.street,
		[center?.postcode, center?.city].filter(Boolean).join(" "),
	]
		.filter(Boolean)
		.join(", ");

	const confirmSignOut = () =>
		Alert.alert(
			"Se déconnecter ?",
			"Vous pourrez vous reconnecter à tout moment.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Se déconnecter",
					style: "destructive",
					onPress: signOut,
				},
			],
		);

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 24,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 28,
			}}>
			{/* Identité */}
			<View style={{ alignItems: "center", gap: 10 }}>
				{center ? (
					<View style={{ marginBottom: 6 }}>
						<LogoUploader
							image={image}
							table='training_centers'
							name={center.name}
							initialUrl={center.logo_url}
							sheetTitle='Logo du centre'
							noun='du centre'
							note='Utilisez une image nette, de préférence sur fond blanc. Le logo apparaît sur vos formations et sur la page publique de votre centre.'
							onUploaded={refreshUser}
						/>
					</View>
				) : null}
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
					{center?.name || "Mon centre"}
				</Text>
				<View
					style={{
						paddingHorizontal: 10,
						paddingVertical: 4,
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
			</View>

			<FormSection palette={palette} title='Vérification'>
				<ChoiceRow
					palette={palette}
					icon={FileText}
					tone={
						verifiedCount === CENTER_DOCUMENTS.length
							? "success"
							: "tint"
					}
					title='Documents légaux'
					subtitle={`${verifiedCount} sur ${CENTER_DOCUMENTS.length} vérifiés`}
					onPress={() => router.push("/trainingcenterdocuments")}
					last
				/>
			</FormSection>

			<FormSection
				palette={palette}
				title='Équipe pédagogique'
				footer={
					center?.status === "verified"
						? null
						: "Disponible dès que votre centre sera validé."
				}>
				<ChoiceRow
					palette={palette}
					icon={UserPlus}
					title='Vos formateurs'
					onPress={() => router.push("/centertrainers")}
					// Comme sur l'accueil : centre validé uniquement
					disabled={center?.status !== "verified"}
					last
				/>
			</FormSection>

			<FormSection palette={palette} title='Abonnement'>
				<ChoiceRow
					palette={palette}
					icon={CreditCard}
					title={`Offre ${getCenterPlan(center?.subscription_status).label}`}
					subtitle='Limites, offres et facturation'
					onPress={() => router.push("/centersubscription")}
					last
				/>
			</FormSection>

			<FormSection palette={palette} title='Informations du centre'>
				<InfoLine
					palette={palette}
					label='SIRET'
					value={formatSiret(center?.siret)}
				/>
				<InfoLine
					palette={palette}
					label='NDA'
					value={formatNda(center?.nda_number)}
				/>
				<InfoLine palette={palette} label='Adresse' value={address} />
				<InfoLine
					palette={palette}
					label='Email'
					value={center?.email}
				/>
				<InfoLine
					palette={palette}
					label='Téléphone'
					value={center?.phone}
				/>
				<ChoiceRow
					palette={palette}
					icon={Pencil}
					title='Modifier les informations'
					subtitle='Nom, présentation, coordonnées, adresse'
					onPress={() =>
						router.push({
							pathname: "/createtrainingcenter",
							params: { edit: "1" },
						})
					}
					last
				/>
			</FormSection>

			<FormSection palette={palette} title='Assistance'>
				<ChoiceRow
					palette={palette}
					icon={CircleHelp}
					title="Centre d'aide"
					onPress={() => router.push("/faqcenter")}
				/>
				<ChoiceRow
					palette={palette}
					icon={MessagesSquare}
					title='Messagerie de support'
					subtitle={
						!supportUnlocked
							? "Offres Plus et Premium"
							: supportUnread
								? `${supportUnread} message${supportUnread > 1 ? "s" : ""} non lu${supportUnread > 1 ? "s" : ""}`
								: "Discuter avec l'équipe WeSafe"
					}
					trailing={
						supportUnlocked ? undefined : (
							<Lock size={16} color={palette.muted} />
						)
					}
					onPress={openSupportChat}
				/>
				<ChoiceRow
					palette={palette}
					icon={Mail}
					title='support@wesafeapp.fr'
					subtitle='Écrire au support par e-mail'
					onPress={() =>
						Linking.openURL(
							`mailto:support@wesafeapp.fr?subject=${encodeURIComponent(
								`Centre de formation${center?.name ? ` · ${center.name}` : ""}`,
							)}`,
						).catch(() =>
							Alert.alert(
								"Aucune application e-mail",
								"Écrivez-nous à support@wesafeapp.fr.",
							),
						)
					}
				/>
				<ChoiceRow
					palette={palette}
					icon={Settings}
					title='Paramètres'
					subtitle='Notifications, thème, compte'
					onPress={() => router.push("/settings")}
					last
				/>
			</FormSection>

			<FormSection palette={palette}>
				<ChoiceRow
					palette={palette}
					icon={LogOut}
					tone='danger'
					title='Se déconnecter'
					trailing={null}
					onPress={confirmSignOut}
					last
				/>
			</FormSection>
			<SupportChatSheet
				palette={palette}
				isOpen={supportOpen}
				onClose={() => setSupportOpen(false)}
			/>
		</ScrollView>
	);
}
