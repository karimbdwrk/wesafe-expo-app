import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useFocusEffect } from "expo-router";
import { ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, CreditCard, HeartPulse } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection, FieldNote } from "@/components/FormKit";
import { ChoiceRow, DocumentStatusChip } from "@/components/DocumentKit";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const Documents = () => {
	const { user, userProfile, accessToken, loadUserData } = useAuth();
	const { isDark } = useTheme();
	const router = useRouter();

	const [socialSecurityStatus, setSocialSecurityStatus] = useState(null);
	const [idStatus, setIdStatus] = useState(null);

	useFocusEffect(
		useCallback(() => {
			loadUserData(user.id, accessToken);
		}, []),
	);

	useEffect(() => {
		console.log("User profile updated:", userProfile);
		setSocialSecurityStatus(
			userProfile?.social_security_verification_status || null,
		);
		setIdStatus(userProfile?.id_verification_status || null);
	}, [userProfile]);

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();

	/** Statut + chevron à droite de chaque ligne. */
	const trailing = (status) => (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
			<DocumentStatusChip palette={palette} status={status} />
			<ChevronRight size={18} color={palette.muted} />
		</View>
	);

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
			}}>
			<Animated.View entering={FadeIn.duration(200)} style={{ gap: 24 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						marginHorizontal: 4,
					}}>
					Ajoutez vos pièces justificatives pour faire vérifier votre
					profil par l'équipe WeSafe.
				</Text>

				<FormSection
					palette={palette}
					title='Pièces justificatives'
					footer={
						<FieldNote palette={palette}>
							Un profil vérifié rassure les recruteurs et accélère
							votre embauche.
						</FieldNote>
					}>
					<ChoiceRow
						palette={palette}
						icon={CreditCard}
						title="Pièce d'identité"
						subtitle="Carte d'identité, passeport ou titre de séjour"
						trailing={trailing(idStatus)}
						onPress={() => router.push("/iddocumentverification")}
					/>
					<ChoiceRow
						palette={palette}
						icon={HeartPulse}
						title='Sécurité sociale'
						subtitle='Carte Vitale ou attestation'
						trailing={trailing(socialSecurityStatus)}
						onPress={() =>
							router.push("/socialsecuritydocumentverification")
						}
						last
					/>
				</FormSection>
			</Animated.View>
		</ScrollView>
	);
};

export default Documents;
