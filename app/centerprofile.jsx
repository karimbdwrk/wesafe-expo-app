/*
 * Page publique d'un centre de formation (/centerprofile?id=) : présentation,
 * formations ouvertes à la réservation (mêmes règles de visibilité que le
 * catalogue : fetchPublicTrainings) et coordonnées. Ouverte depuis la fiche
 * d'une formation. Seuls les centres vérifiés sont affichés.
 */
import React, { useCallback, useState } from "react";
import { Linking, RefreshControl, ScrollView, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Globe, Phone } from "lucide-react-native";

import { FormSection } from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import TrainingCard from "@/components/TrainingCard";
import {
	AboutCard,
	CenteredState,
	EmptyNote,
	OrganizationHeader,
	SectionTitle,
} from "@/components/OrganizationProfileKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";
import { fetchPublicTrainings } from "@/utils/publicTrainings";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { isVerifiedCenter } from "@/components/VerifiedBadge";

const websiteUrl = (site) => (/^https?:\/\//.test(site) ? site : `https://${site}`);

export default function CenterProfileScreen() {
	const { id } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [center, setCenter] = useState(null);
	const [trainings, setTrainings] = useState([]);
	const [state, setState] = useState("loading"); // loading | ready | unavailable | error
	const [refreshing, setRefreshing] = useState(false);

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		try {
			const [{ data, error }, list] = await Promise.all([
				createSupabaseClient(accessToken)
					.from("training_centers")
					.select(
						"id, name, description, logo_url, city, postcode, phone, website, subscription_status, status",
					)
					.eq("id", id)
					.maybeSingle(),
				fetchPublicTrainings(accessToken, { centerId: id }),
			]);
			if (error) throw error;
			if (!data || data.status !== "verified") {
				setState("unavailable");
				return;
			}
			setCenter(data);
			setTrainings(list);
			setState("ready");
		} catch (e) {
			setState((s) => (s === "ready" ? s : "error"));
		}
	}, [accessToken, id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const onRefresh = async () => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	};

	if (state !== "ready") {
		return (
			<>
				<Stack.Screen options={{ headerTitle: "Centre de formation" }} />
				<CenteredState
					palette={palette}
					loading={state === "loading"}
					message={
						state === "unavailable"
							? "Ce centre de formation n'est pas disponible."
							: "Impossible de charger le centre. Vérifiez votre connexion."
					}
				/>
			</>
		);
	}

	return (
		<>
			<Stack.Screen options={{ headerTitle: center.name }} />
			<ScrollView
				style={{ flex: 1, backgroundColor: palette.background }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: insets.bottom + 32,
					gap: 24,
				}}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						tintColor={palette.tint}
					/>
				}>
				<OrganizationHeader
					palette={palette}
					name={center.name}
					logoUrl={center.logo_url}
					verified={isVerifiedCenter(center)}
					kind='Centre de formation'
					place={center.city}
				/>

				<AboutCard palette={palette} text={center.description} />

				<View style={{ gap: 12 }}>
					<SectionTitle
						palette={palette}
						title='Formations ouvertes'
						count={trainings.length}
					/>
					{trainings.length ? (
						trainings.map((t) => (
							<TrainingCard
								key={t.id}
								palette={palette}
								training={t}
								categoryLabel={byCode[t.category_code]?.label || ""}
								onPress={() =>
									router.push({ pathname: "/training", params: { id: t.id } })
								}
							/>
						))
					) : (
						<EmptyNote palette={palette}>
							Aucune session ouverte à la réservation pour le moment.
						</EmptyNote>
					)}
				</View>

				{center.phone || center.website ? (
					<FormSection palette={palette} title='Contacter le centre'>
						{center.phone ? (
							<ChoiceRow
								palette={palette}
								icon={Phone}
								title='Appeler'
								subtitle={center.phone}
								onPress={() =>
									Linking.openURL(`tel:${center.phone.replace(/\s/g, "")}`)
								}
								last={!center.website}
							/>
						) : null}
						{center.website ? (
							<ChoiceRow
								palette={palette}
								icon={Globe}
								title='Site web'
								subtitle={center.website}
								onPress={() => Linking.openURL(websiteUrl(center.website))}
								last
							/>
						) : null}
					</FormSection>
				) : null}
			</ScrollView>
		</>
	);
}
