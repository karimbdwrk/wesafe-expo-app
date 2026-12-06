import React, { useState, useEffect, useCallback } from "react";
import { View, ScrollView, Linking } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { createSupabaseClient } from "@/lib/supabase";
import { BUY_CREDITS, CREDITS_RECEIVED } from "@/utils/activityEvents";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import {
	Zap,
	ShieldCheck,
	ExternalLink,
	ShoppingBag,
	RefreshCw,
	Send,
	Lock,
} from "lucide-react-native";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";

/** Titre de groupe en petites capitales, au-dessus d'une liste groupée. */
const GroupLabel = ({ palette, children }) => (
	<Text
		accessibilityRole='header'
		style={{
			fontSize: 13,
			lineHeight: 18,
			letterSpacing: 0.2,
			fontFamily: "Inter_600SemiBold",
			color: palette.muted,
			textTransform: "uppercase",
			marginLeft: 4,
			marginBottom: 8,
		}}>
		{children}
	</Text>
);

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

/** Étape numérotée de « Comment ça marche ». */
const StepRow = ({ palette, icon: IconCmp, title, subtitle, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
			}}>
			<View
				style={{
					width: 32,
					height: 32,
					borderRadius: 8,
					backgroundColor: palette.warning20,
					alignItems: "center",
					justifyContent: "center",
				}}>
				<IconCmp size={17} color={palette.warning} />
			</View>
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{title}
				</Text>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
					}}>
					{subtitle}
				</Text>
			</View>
		</View>
		{!last && (
			<View
				style={{
					height: 1,
					marginLeft: 60,
					backgroundColor: palette.border,
				}}
			/>
		)}
	</View>
);

const {
	WEBSITE_URL = "https://wesafe-dashboard-gxat3vt1m-infowesafeapp-8042s-projects.vercel.app",
} = Constants.expoConfig.extra;

const BuyCreditsScreen = () => {
	const { user, userCompany, accessToken } = useAuth();
	const { getById, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const router = useRouter();
	const toast = useToast();
	useEffect(() => {
		if (userCompany && userCompany.company_status !== "active") {
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={ShieldCheck}
						color={isDark ? Colors.dark.muted : Colors.light.muted}
						title='Compte non activé'
						description='Votre entreprise doit être active pour accéder aux crédits.'
					/>
				),
			});
			router.replace("/dashboard");
		}
	}, [userCompany?.company_status]);

	const [credits, setCredits] = useState(0);

	const loadCompanyCredits = async () => {
		if (!user?.id) return;
		const data = await getById("companies", user.id, `last_minute_credits`);
		setCredits(data?.last_minute_credits ?? 0);
	};

	useFocusEffect(
		useCallback(() => {
			loadCompanyCredits();

			if (!user?.id || !accessToken) return;
			const supabase = createSupabaseClient(accessToken);
			const channel = supabase
				.channel(`buycredits-${user.id}`)
				.on(
					"postgres_changes",
					{
						event: "UPDATE",
						schema: "public",
						table: "companies",
						filter: `id=eq.${user.id}`,
					},
					(payload) => {
						const newCredits = payload.new?.last_minute_credits;
						if (newCredits === undefined) return;
						setCredits((prev) => {
							if (newCredits > prev) {
								trackActivity(CREDITS_RECEIVED, {
									previous_credits: prev,
									new_credits: newCredits,
									delta: newCredits - prev,
								});
							}
							return newCredits;
						});
					},
				)
				.subscribe();

			return () => {
				supabase.removeChannel(channel);
			};
		}, [user?.id, accessToken]),
	);

	const openWebsite = async (source = "banner") => {
		trackActivity(BUY_CREDITS, { source });
		const refreshToken = await SecureStore.getItemAsync("refresh_token");
		const base = `${WEBSITE_URL}/dashboard/billing`;
		if (accessToken && refreshToken) {
			await Linking.openURL(
				`${base}#access_token=${accessToken}&refresh_token=${refreshToken}&token_type=bearer`,
			);
		} else {
			await Linking.openURL(base);
		}
	};

	// ── Rendu
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 24,
				paddingBottom: 48,
				gap: 28,
			}}
			showsVerticalScrollIndicator={false}>
			{/* ── Solde ── */}
			<View
				accessible
				accessibilityLabel={`${credits} crédit${credits > 1 ? "s" : ""} Last Minute disponible${credits > 1 ? "s" : ""}`}
				style={{ alignItems: "center" }}>
				<View
					style={{
						width: 56,
						height: 56,
						borderRadius: 28,
						backgroundColor: palette.warning20,
						alignItems: "center",
						justifyContent: "center",
						marginBottom: 12,
					}}>
					<Zap
						size={26}
						color={palette.warning}
						fill={palette.warning}
					/>
				</View>
				{/* Le chiffre réapparaît en fondu quand le solde change (achat reçu en temps réel) */}
				<Animated.Text
					key={credits}
					entering={reduceMotion ? undefined : FadeIn.duration(300)}
					style={{
						fontSize: 56,
						lineHeight: 62,
						letterSpacing: -1.5,
						fontFamily: "Inter_700Bold",
						color: palette.text,
						fontVariant: ["tabular-nums"],
					}}>
					{credits}
				</Animated.Text>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.muted,
					}}>
					crédit{credits > 1 ? "s" : ""} Last Minute disponible
					{credits > 1 ? "s" : ""}
				</Text>
				<Text
					style={{
						marginTop: 4,
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
						textAlign: "center",
					}}>
					1 crédit = 1 annonce publiée en Last Minute
				</Text>
			</View>

			{/* ── Pack ── */}
			<View>
				<GroupLabel palette={palette}>Recharger</GroupLabel>
				<View style={[groupCard(palette), { padding: 20, gap: 16 }]}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "flex-start",
							justifyContent: "space-between",
							gap: 12,
						}}>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								style={{
									fontSize: 20,
									lineHeight: 25,
									letterSpacing: -0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								Pack 10 crédits
							</Text>
							<Text
								style={{
									fontSize: 14,
									lineHeight: 19,
									color: palette.muted,
								}}>
								3 € l'annonce au lieu de 5 €
							</Text>
						</View>
						<View
							style={{
								paddingHorizontal: 8,
								paddingVertical: 4,
								borderRadius: 999,
								backgroundColor: palette.success20,
							}}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 16,
									fontFamily: "Inter_600SemiBold",
									color: palette.success,
								}}>
								−40 %
							</Text>
						</View>
					</View>

					<View
						style={{
							flexDirection: "row",
							alignItems: "baseline",
							gap: 8,
						}}>
						<Text
							style={{
								fontSize: 34,
								lineHeight: 40,
								letterSpacing: -0.7,
								fontFamily: "Inter_700Bold",
								color: palette.text,
							}}>
							30 €
						</Text>
						<Text
							style={{
								fontSize: 17,
								lineHeight: 22,
								color: palette.muted,
								textDecorationLine: "line-through",
							}}>
							50 €
						</Text>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 19,
								fontFamily: "Inter_500Medium",
								color: palette.success,
							}}>
							20 € d'économie
						</Text>
					</View>

					<PressableScale
						onPress={() => openWebsite("pack_10_credits")}
						accessibilityRole='link'
						accessibilityLabel='Acheter le pack de 10 crédits sur le site WeSafe'
						accessibilityHint='Ouvre le navigateur'
						style={{
							height: 52,
							borderRadius: 12,
							backgroundColor: palette.warning,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 8,
						}}>
						<Text
							style={{
								fontSize: 17,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							Acheter sur wesafeapp.fr
						</Text>
						<ExternalLink size={17} color='#FFFFFF' />
					</PressableScale>

					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 6,
						}}>
						<Lock size={12} color={palette.muted} />
						<Text
							style={{
								fontSize: 12,
								lineHeight: 16,
								letterSpacing: 0.1,
								color: palette.muted,
							}}>
							Paiement sécurisé sur notre site
						</Text>
					</View>
				</View>
			</View>

			{/* ── Comment ça marche ── */}
			<View>
				<GroupLabel palette={palette}>Comment ça marche</GroupLabel>
				<View style={groupCard(palette)}>
					<StepRow
						palette={palette}
						icon={ShoppingBag}
						title='Achetez sur le site'
						subtitle='Vous êtes connecté automatiquement à votre espace.'
					/>
					<StepRow
						palette={palette}
						icon={RefreshCw}
						title='Vos crédits arrivent ici'
						subtitle='Le solde se met à jour tout seul après le paiement.'
					/>
					<StepRow
						palette={palette}
						icon={Send}
						title='Publiez en Last Minute'
						subtitle="Activez l'option en publiant une offre : 1 crédit est utilisé."
						last
					/>
				</View>
			</View>
		</ScrollView>
	);
};

export default BuyCreditsScreen;
