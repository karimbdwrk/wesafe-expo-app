/**
 * Espace du centre de formation (ouvert depuis l'avatar du header) :
 * identité et statut, informations légales, documents, assistance, déconnexion.
 */
import React from "react";
import { Alert, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	CreditCard,
	FileText,
	LifeBuoy,
	LogOut,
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
import { getCenterPlan } from "@/constants/centerPlans";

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
	const { userTrainingCenter: center, signOut, refreshUser } = useAuth();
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
					last
				/>
			</FormSection>

			<FormSection palette={palette} title='Assistance'>
				<ChoiceRow
					palette={palette}
					icon={LifeBuoy}
					title='Contacter le support'
					onPress={() => router.push("/contactus")}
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
		</ScrollView>
	);
}
