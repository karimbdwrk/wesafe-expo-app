/**
 * Offres de formateur côté candidat : offres publiées par les centres et
 * « Mes candidatures ». Un centre arrivant ici (notification) est redirigé
 * vers ses propres offres.
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import {
	Redirect,
	useFocusEffect,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import { Briefcase, MapPin } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { SegmentedControl } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import VerifiedBadge, { isVerifiedCenter } from "@/components/VerifiedBadge";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINER_APPLICATION_STATUS,
	getContractLabel,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";

const OfferCard = ({ palette, offer, specialities, status, onPress }) => {
	const center = offer.training_centers;
	return (
		<PressableScale onPress={onPress} accessibilityRole='button'>
			<View
				style={{
					borderRadius: 12,
					borderCurve: "continuous",
					padding: 16,
					gap: 8,
					backgroundColor: palette.cardBackground,
					borderWidth: 1,
					borderColor: palette.border,
				}}>
				<View
					style={{
						flexDirection: "row",
						gap: 12,
						alignItems: "flex-start",
					}}>
					<View style={{ flex: 1, gap: 2 }}>
						{specialities ? (
							<Text
								numberOfLines={1}
								style={{
									fontSize: 12,
									lineHeight: 16,
									letterSpacing: 0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.tint,
								}}>
								{specialities}
							</Text>
						) : null}
						<Text
							numberOfLines={2}
							style={{
								fontSize: 17,
								lineHeight: 22,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							{offer.title}
						</Text>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 4,
							}}>
							<Text
								numberOfLines={1}
								style={{
									flexShrink: 1,
									fontSize: 14,
									lineHeight: 19,
									color: palette.muted,
								}}>
								{center?.name || "Centre de formation"}
							</Text>
							<VerifiedBadge
								palette={palette}
								kind="center"
								verified={isVerifiedCenter(center)}
								size={13}
							/>
						</View>
					</View>
					{status ? (
						<View
							style={{
								paddingHorizontal: 8,
								paddingVertical: 3,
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
					) : null}
				</View>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 6,
					}}>
					<MapPin size={14} color={palette.muted} />
					<Text
						numberOfLines={1}
						style={{
							flex: 1,
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{[
							offer.location_type === "remote"
								? "À distance"
								: offer.city || center?.city,
							getContractLabel(offer.contract_type),
							offer.pay,
						]
							.filter(Boolean)
							.join(" · ")}
					</Text>
				</View>
			</View>
		</PressableScale>
	);
};

export default function TrainerJobOffers() {
	const params = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, role, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [tab, setTab] = useState(
		params.tab === "applications" ? "applications" : "offers",
	);
	const [offers, setOffers] = useState([]);
	const [applications, setApplications] = useState([]);
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);

	const load = useCallback(async () => {
		if (!accessToken || !user?.id || role === "center") return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const [offersRes, appsRes] = await Promise.all([
				supabase
					.from("trainer_job_offers")
					.select(
						"id, title, category_codes, contract_type, pay, location_type, city, published_at, training_centers(name, city, subscription_status, status)",
					)
					.eq("status", "published")
					.order("published_at", { ascending: false }),
				supabase
					.from("trainer_job_applications")
					.select(
						"id, status, created_at, trainer_job_offers(id, title, category_codes, contract_type, pay, location_type, city, status, training_centers(name, city, subscription_status, status))",
					)
					.eq("candidate_id", user.id)
					.order("created_at", { ascending: false }),
			]);
			if (offersRes.error) throw offersRes.error;
			if (appsRes.error) throw appsRes.error;
			setOffers(offersRes.data || []);
			setApplications(appsRes.data || []);
		} catch (e) {
			console.error("Offres de formateur :", e);
			toast.error("Impossible de charger les offres");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id, role]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	if (role === "center") return <Redirect href='/centerjoboffers' />;

	const specialitiesOf = (offer) =>
		(offer?.category_codes || [])
			.map((c) => byCode[c]?.label || c)
			.join(", ");
	const open = (offerId) =>
		router.push({ pathname: "/trainerjoboffer", params: { id: offerId } });

	const list = tab === "offers" ? offers : applications;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 12,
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
			<SegmentedControl
				palette={palette}
				options={[
					{ key: "offers", label: "Offres" },
					{
						key: "applications",
						label: applications.length
							? `Mes candidatures (${applications.length})`
							: "Mes candidatures",
					},
				]}
				value={tab}
				onChange={setTab}
			/>

			{!loaded ? (
				<ActivityIndicator
					color={palette.tint}
					style={{ marginTop: 48 }}
				/>
			) : !list.length ? (
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{ alignItems: "center", gap: 10, paddingTop: 48 }}>
					<Briefcase size={28} color={palette.muted} />
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
							paddingHorizontal: 24,
						}}>
						{tab === "offers"
							? "Aucune offre de formateur pour le moment."
							: "Vous n'avez pas encore postulé à une offre de formateur."}
					</Text>
				</Animated.View>
			) : tab === "offers" ? (
				offers.map((o) => (
					<Animated.View key={o.id} entering={FadeIn.duration(200)}>
						<OfferCard
							palette={palette}
							offer={o}
							specialities={specialitiesOf(o)}
							status={
								applications.find(
									(a) =>
										a.trainer_job_offers?.id === o.id &&
										(a.status === "applied" ||
											a.status === "selected"),
								)
									? { tone: "info", label: "Postulé" }
									: null
							}
							onPress={() => open(o.id)}
						/>
					</Animated.View>
				))
			) : (
				applications.map((a) =>
					a.trainer_job_offers ? (
						<Animated.View
							key={a.id}
							entering={FadeIn.duration(200)}>
							<OfferCard
								palette={palette}
								offer={a.trainer_job_offers}
								specialities={specialitiesOf(
									a.trainer_job_offers,
								)}
								status={TRAINER_APPLICATION_STATUS[a.status]}
								onPress={() => open(a.trainer_job_offers.id)}
							/>
						</Animated.View>
					) : null,
				)
			)}
		</ScrollView>
	);
}
