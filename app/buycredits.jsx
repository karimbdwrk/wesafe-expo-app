import React, { useState, useEffect, useCallback } from "react";
import { View, ScrollView, ActivityIndicator } from "react-native";
import { toast as notify } from "sonner-native";
import { useFocusEffect, useRouter } from "expo-router";
import { openCheckout, reloadAfterPayment } from "@/utils/openCheckout";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { createSupabaseClient } from "@/lib/supabase";
import { BUY_CREDITS, CREDITS_RECEIVED } from "@/utils/activityEvents";
import { companyPlanOf, euros, ttcLabel, useBillingGrid } from "@/utils/billingPlans";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import {
	Zap,
	ShieldCheck,
	Minus,
	Plus,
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

/** Origine d'un lot de crédits (registre des crédits, migration 20270205090000). */
const SOURCE_LABEL = {
	monthly_premium: "Premium du mois",
	purchase: "Achetés",
	admin_grant: "Offerts par WeSafe",
};
const MOVE_LABEL = {
	grant: "Ajout",
	consume: "Annonce Last Minute",
	expire: "Expiration",
	revoke: "Retrait",
	refund: "Remboursement",
	adjust: "Ajustement",
};
const shortDate = (iso) =>
	new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

const BuyCreditsScreen = () => {
	const { user, userCompany, accessToken, refreshToken } = useAuth();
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
	const [lots, setLots] = useState([]);
	const [moves, setMoves] = useState([]);
	const grid = useBillingGrid();
	const pack = grid.lastMinute.pack;
	const unitHT = grid.lastMinute.unitHT;
	const packUnit = Math.round((pack.priceHT / pack.credits) * 100) / 100;
	const packSaving = Math.round((1 - pack.priceHT / (unitHT * pack.credits)) * 100);
	const includedMonthly = companyPlanOf(grid, userCompany?.subscription_status).monthlyLastMinuteCredits;

	// Lots disponibles et derniers mouvements (lecture par l'entreprise elle-même, RLS)
	const loadLedger = async () => {
		if (!user?.id || !accessToken) return;
		const supabase = createSupabaseClient(accessToken);
		const [g, t] = await Promise.all([
			supabase
				.from("credit_grants")
				.select("id, source, remaining, expires_at")
				.eq("company_id", user.id)
				.is("expired_at", null)
				.is("revoked_at", null)
				.gt("remaining", 0)
				.order("expires_at", { ascending: true, nullsFirst: false }),
			supabase
				.from("credit_transactions")
				.select("id, kind, quantity, reason, created_at")
				.eq("company_id", user.id)
				.order("created_at", { ascending: false })
				.limit(15),
		]);
		const now = Date.now();
		setLots((g.data ?? []).filter((l) => !l.expires_at || new Date(l.expires_at).getTime() > now));
		setMoves(t.data ?? []);
	};

	const loadCompanyCredits = async () => {
		if (!user?.id) return;
		const data = await getById("companies", user.id, `last_minute_credits`);
		setCredits(data?.last_minute_credits ?? 0);
		loadLedger();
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
						loadLedger();
					},
				)
				.subscribe();

			return () => {
				supabase.removeChannel(channel);
			};
		}, [user?.id, accessToken]),
	);

	// Paiement dans une feuille de l'app (page /paiement-app du site), puis
	// solde relu (le temps réel le met aussi à jour à l'arrivée du webhook)
	const [units, setUnits] = useState(1);
	const [paying, setPaying] = useState(null);
	const maxUnits = grid.lastMinute.maxUnitsPerPurchase ?? 20;
	const buy = async (kind) => {
		if (paying) return;
		trackActivity(BUY_CREDITS, {
			source: kind === "pack" ? "pack_10_credits" : "unit",
			quantity: kind === "pack" ? pack.credits : units,
		});
		setPaying(kind);
		const result = await openCheckout({
			accessToken,
			refreshToken,
			params:
				kind === "pack"
					? { achat: "credits", type: "pack" }
					: { achat: "credits", type: "unite", quantite: units },
		});
		setPaying(null);
		if (result !== "paid") return;
		const added = kind === "pack" ? pack.credits : units;
		notify.success("Paiement confirmé", {
			description: `${added} crédit${added > 1 ? "s" : ""} Last Minute ajouté${added > 1 ? "s" : ""} à votre solde.`,
		});
		reloadAfterPayment(loadCompanyCredits);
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
				{includedMonthly > 0 ? (
					<Text
						style={{
							marginTop: 4,
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
							textAlign: "center",
						}}>
						{`Votre formule inclut ${includedMonthly} crédits par mois, remis à ${includedMonthly} au début de chaque mois d'abonnement et utilisés en premier.`}
					</Text>
				) : null}
			</View>

			{/* ── Détail du solde ── */}
			{lots.length > 0 ? (
				<View>
					<GroupLabel palette={palette}>Vos crédits</GroupLabel>
					<View style={groupCard(palette)}>
						{lots.map((l, i) => (
							<View
								key={l.id}
								style={{
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									paddingHorizontal: 16,
									paddingVertical: 12,
									borderTopWidth: i ? 1 : 0,
									borderTopColor: palette.border,
								}}>
								<View style={{ flex: 1, gap: 1 }}>
									<Text style={{ fontSize: 15, lineHeight: 20, fontFamily: "Inter_500Medium", color: palette.text }}>
										{SOURCE_LABEL[l.source] ?? l.source}
									</Text>
									<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
										{l.expires_at ? `À utiliser avant le ${shortDate(l.expires_at)}` : "Sans date de fin"}
									</Text>
								</View>
								<Text
									style={{
										fontSize: 17,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
										fontVariant: ["tabular-nums"],
									}}>
									{l.remaining}
								</Text>
							</View>
						))}
					</View>
				</View>
			) : null}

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
								{`Pack ${pack.credits} crédits`}
							</Text>
							<Text
								style={{
									fontSize: 14,
									lineHeight: 19,
									color: palette.muted,
								}}>
								{`${euros(packUnit)} HT l'annonce au lieu de ${euros(unitHT)} HT`}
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
								{`−${packSaving} %`}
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
							{euros(pack.priceHT)}
						</Text>
						<Text style={{ fontSize: 15, lineHeight: 20, color: palette.muted }}>
							{`HT · ${ttcLabel(pack.priceHT, grid)}`}
						</Text>
					</View>

					<PressableScale
						onPress={() => buy("pack")}
						disabled={Boolean(paying)}
						accessibilityRole='button'
						accessibilityLabel={`Acheter le pack de ${pack.credits} crédits`}
						accessibilityHint='Ouvre le paiement sécurisé'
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
							{`Acheter le pack · ${euros(pack.priceHT)} HT`}
						</Text>
						{paying === "pack" ? (
							<ActivityIndicator size='small' color='#FFFFFF' />
						) : null}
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
							Paiement sécurisé par Stripe, sans quitter l’app
						</Text>
					</View>
				</View>
			</View>

			{/* ── À l'unité ── */}
			<View>
				<GroupLabel palette={palette}>À l’unité</GroupLabel>
				<View style={[groupCard(palette), { padding: 20, gap: 16 }]}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								style={{
									fontSize: 17,
									lineHeight: 22,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{`${euros(unitHT)} HT le crédit`}
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{`${ttcLabel(unitHT, grid)} · valables ${grid.lastMinute.purchaseValidityMonths} mois`}
							</Text>
						</View>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								borderRadius: 12,
								backgroundColor: palette.muted20,
							}}>
							<PressableScale
								onPress={() => setUnits((n) => Math.max(1, n - 1))}
								disabled={units <= 1}
								hitSlop={6}
								accessibilityRole='button'
								accessibilityLabel='Un crédit de moins'
								style={{
									width: 40,
									height: 40,
									alignItems: "center",
									justifyContent: "center",
									opacity: units <= 1 ? 0.35 : 1,
								}}>
								<Minus size={18} color={palette.text} />
							</PressableScale>
							<Text
								accessibilityLiveRegion='polite'
								style={{
									minWidth: 28,
									textAlign: "center",
									fontSize: 17,
									fontFamily: "Inter_600SemiBold",
									fontVariant: ["tabular-nums"],
									color: palette.text,
								}}>
								{units}
							</Text>
							<PressableScale
								onPress={() => setUnits((n) => Math.min(maxUnits, n + 1))}
								disabled={units >= maxUnits}
								hitSlop={6}
								accessibilityRole='button'
								accessibilityLabel='Un crédit de plus'
								style={{
									width: 40,
									height: 40,
									alignItems: "center",
									justifyContent: "center",
									opacity: units >= maxUnits ? 0.35 : 1,
								}}>
								<Plus size={18} color={palette.text} />
							</PressableScale>
						</View>
					</View>
					<PressableScale
						onPress={() => buy("unit")}
						disabled={Boolean(paying)}
						accessibilityRole='button'
						accessibilityLabel={`Acheter ${units} crédit${units > 1 ? "s" : ""}`}
						accessibilityHint='Ouvre le paiement sécurisé'
						style={{
							height: 48,
							borderRadius: 12,
							borderWidth: 1,
							borderColor: palette.warning,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 8,
							opacity: paying && paying !== "unit" ? 0.5 : 1,
						}}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette.warning,
							}}>
							{`Acheter ${units} crédit${units > 1 ? "s" : ""} · ${euros(Math.round(unitHT * units * 100) / 100)} HT`}
						</Text>
						{paying === "unit" ? (
							<ActivityIndicator size='small' color={palette.warning} />
						) : null}
					</PressableScale>
				</View>
			</View>

			{/* ── Comment ça marche ── */}
			<View>
				<GroupLabel palette={palette}>Comment ça marche</GroupLabel>
				<View style={groupCard(palette)}>
					<StepRow
						palette={palette}
						icon={ShoppingBag}
						title='Payez en quelques secondes'
						subtitle='Paiement sécurisé par Stripe, facture envoyée par email.'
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

			{/* ── Historique ── */}
			{moves.length > 0 ? (
				<View>
					<GroupLabel palette={palette}>Historique</GroupLabel>
					<View style={groupCard(palette)}>
						{moves.map((m, i) => (
							<View
								key={m.id}
								style={{
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									gap: 12,
									paddingHorizontal: 16,
									paddingVertical: 12,
									borderTopWidth: i ? 1 : 0,
									borderTopColor: palette.border,
								}}>
								<View style={{ flex: 1, gap: 1 }}>
									<Text style={{ fontSize: 15, lineHeight: 20, color: palette.text }}>
										{MOVE_LABEL[m.kind] ?? m.kind}
									</Text>
									<Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
										{[shortDate(m.created_at), m.kind === "consume" ? m.reason : null].filter(Boolean).join(" · ")}
									</Text>
								</View>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: m.quantity > 0 ? palette.success : palette.text,
										fontVariant: ["tabular-nums"],
									}}>
									{m.quantity > 0 ? `+${m.quantity}` : m.quantity}
								</Text>
							</View>
						))}
					</View>
				</View>
			) : null}
		</ScrollView>
	);
};

export default BuyCreditsScreen;
