/**
 * Offres de formateur du centre : publiées, brouillons et clôturées, avec le
 * nombre de candidatures à traiter.
 */
import React, { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import { ChevronRight, Plus, Sparkles, Users } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { PrimaryButton } from "@/components/FormKit";
import { SegmentedControl } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	JOB_OFFER_STATUS,
	getContractLabel,
} from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";
import { fetchTrainerOfferQuota } from "@/utils/trainerOfferQuota";

const FILTERS = [
	{ key: "published", label: "Publiées" },
	{ key: "draft", label: "Brouillons" },
	{ key: "closed", label: "Clôturées" },
];

const FIRST_OFFER_STEPS = [
	"Décrivez le poste et les spécialités recherchées",
	"Recevez les candidatures dans l'app",
	"Retenez un candidat : il rejoint vos formateurs",
];

const EMPTY = {
	published: "Aucune offre publiée.",
	draft: "Aucun brouillon.",
	closed: "Aucune offre clôturée.",
};

export default function CenterJobOffers() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [offers, setOffers] = useState([]);
	const [filter, setFilter] = useState("published");
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [quota, setQuota] = useState(null);

	const load = useCallback(async () => {
		if (!accessToken || !user?.id) return;
		const supabase = createSupabaseClient(accessToken);
		fetchTrainerOfferQuota(supabase).then(setQuota);
		try {
			const { data, error } = await supabase
				.from("trainer_job_offers")
				.select(
					"id, title, status, contract_type, location_type, city, updated_at, trainer_job_applications(status)",
				)
				.eq("center_id", user.id)
				.order("updated_at", { ascending: false });
			if (error) throw error;
			setOffers(data || []);
		} catch (e) {
			console.error("Offres de formateur :", e);
			toast.error("Impossible de charger vos offres");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const create = () => router.push("/trainerjobofferform");
	const visible = offers.filter((o) => o.status === filter);
	const quotaFull = !!quota && quota.used >= quota.max;
	const quotaLabel = quota
		? quotaFull
			? `Quota atteint : ${quota.max} offres publiées`
			: `${quota.used} offre${quota.used > 1 ? "s" : ""} publiée${quota.used > 1 ? "s" : ""} sur ${quota.max}`
		: "";

	return (
		<>
			<Stack.Screen
				options={{
					headerRight: () => (
						<Pressable
							onPress={create}
							hitSlop={10}
							accessibilityRole='button'
							accessibilityLabel='Nouvelle offre'
							style={({ pressed }) => ({
								opacity: pressed ? 0.5 : 1,
							})}>
							<Plus size={24} color={palette.tint} />
						</Pressable>
					),
				}}
			/>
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
				{quota && offers.length > 0 ? (
					<PressableScale
						onPress={() => router.push("/centersubscription")}
						accessibilityRole='button'
						accessibilityLabel={`${quotaLabel}, voir les offres d'abonnement`}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								padding: 16,
								borderRadius: 12,
								borderCurve: "continuous",
								backgroundColor: quotaFull
									? palette.warning20
									: palette.tint20,
							}}>
							<Sparkles
								size={22}
								color={quotaFull ? palette.warning : palette.tint}
							/>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									style={{
										fontSize: 15,
										lineHeight: 20,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									{quotaLabel}
								</Text>
								<Text
									style={{
										fontSize: 13,
										lineHeight: 18,
										color: palette.muted,
									}}>
									{quotaFull
										? "Une place se libère 30 jours après chaque publication. Passez à une offre supérieure pour publier davantage."
										: "Sur 30 jours glissants. Clôturer une offre ne libère pas de place."}
								</Text>
							</View>
							<ChevronRight size={18} color={palette.muted} />
						</View>
					</PressableScale>
				) : null}

				{offers.length > 0 ? (
					<SegmentedControl
						palette={palette}
						options={FILTERS}
						value={filter}
						onChange={setFilter}
					/>
				) : null}

				{loaded && !offers.length ? (
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{
							gap: 20,
							padding: 24,
							marginTop: 8,
							borderRadius: 20,
							borderCurve: "continuous",
							backgroundColor: palette.cardBackground,
							borderWidth: 1,
							borderColor: palette.border,
						}}>
						<View
							style={{
								width: 72,
								height: 72,
								borderRadius: 36,
								alignSelf: "center",
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint20,
							}}>
							<Users size={32} color={palette.tint} />
						</View>
						<View style={{ gap: 8 }}>
							<Text
								style={{
									fontSize: 24,
									lineHeight: 29,
									letterSpacing: -0.4,
									fontFamily: "Inter_700Bold",
									color: palette.text,
									textAlign: "center",
								}}>
								Publiez votre première offre
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								Trouvez votre prochain formateur parmi les
								profils vérifiés de WeSafe.
							</Text>
						</View>
						<View style={{ gap: 12 }}>
							{FIRST_OFFER_STEPS.map((step, i) => (
								<View
									key={step}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
									}}>
									<View
										style={{
											width: 28,
											height: 28,
											borderRadius: 14,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: palette.tint20,
										}}>
										<Text
											style={{
												fontSize: 13,
												lineHeight: 16,
												fontFamily: "Inter_600SemiBold",
												color: palette.tint,
											}}>
											{i + 1}
										</Text>
									</View>
									<Text
										style={{
											flex: 1,
											fontSize: 15,
											lineHeight: 21,
											color: palette.text,
										}}>
										{step}
									</Text>
								</View>
							))}
						</View>
						<PrimaryButton
							palette={palette}
							label='Publier ma première offre'
							onPress={create}
							height={56}
						/>
						{quota ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
									textAlign: "center",
								}}>
								{`Votre abonnement inclut ${quota.max} offres sur 30 jours glissants.`}
							</Text>
						) : null}
					</Animated.View>
				) : null}

				{offers.length > 0 && !visible.length ? (
					<Text
						style={{
							paddingTop: 32,
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						{EMPTY[filter]}
					</Text>
				) : null}

				{visible.map((o) => {
					const apps = o.trainer_job_applications || [];
					const pending = apps.filter(
						(a) => a.status === "applied",
					).length;
					const status = JOB_OFFER_STATUS[o.status];
					return (
						<Animated.View
							key={o.id}
							entering={FadeIn.duration(200)}>
							<PressableScale
								onPress={() =>
									router.push({
										pathname: "/centerjoboffer",
										params: { id: o.id },
									})
								}
								accessibilityRole='button'>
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
										<Text
											numberOfLines={2}
											style={{
												flex: 1,
												fontSize: 17,
												lineHeight: 22,
												fontFamily: "Inter_600SemiBold",
												color: palette.text,
											}}>
											{o.title}
										</Text>
										{o.status !== "published" ? (
											<View
												style={{
													paddingHorizontal: 8,
													paddingVertical: 3,
													borderRadius: 999,
													backgroundColor:
														palette[
															`${status.tone}20`
														],
												}}>
												<Text
													style={{
														fontSize: 12,
														lineHeight: 16,
														fontFamily:
															"Inter_600SemiBold",
														color: palette[
															status.tone
														],
													}}>
													{status.label}
												</Text>
											</View>
										) : null}
									</View>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{[
											getContractLabel(o.contract_type),
											o.location_type === "remote"
												? "À distance"
												: o.city,
											`${apps.length} candidature${apps.length > 1 ? "s" : ""}`,
										]
											.filter(Boolean)
											.join(" · ")}
									</Text>
									{pending > 0 ? (
										<Text
											style={{
												fontSize: 13,
												lineHeight: 18,
												fontFamily: "Inter_600SemiBold",
												color: palette.warning,
											}}>
											{pending} à traiter
										</Text>
									) : null}
								</View>
							</PressableScale>
						</Animated.View>
					);
				})}
			</ScrollView>
		</>
	);
}
