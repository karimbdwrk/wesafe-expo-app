/**
 * Abonnement du centre de formation : offre actuelle, utilisation des limites
 * (sessions actives, formateurs rattachés) et choix d'une offre.
 * L'achat et la résiliation se font sur le dashboard web ; le webhook Stripe
 * met à jour training_centers.subscription_status.
 */
import React, { useCallback, useEffect, useState } from "react";
import {
	ActivityIndicator,
	AppState,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import { Redirect, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, CreditCard, Lock } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection, PrimaryButton } from "@/components/FormKit";
import { ChoiceRow, SegmentedControl } from "@/components/DocumentKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	BILLING_WEB_PATH,
	CENTER_PLANS,
	CENTER_PLAN_RANK,
	getCenterPlan,
} from "@/constants/centerPlans";
import { createSupabaseClient } from "@/lib/supabase";
import { openWebsite } from "@/utils/openWebsite";
import { openCheckout, reloadAfterPayment } from "@/utils/openCheckout";
import { centerPlanOf, euros, ttcLabel, useBillingGrid, yearlyFreeMonths } from "@/utils/billingPlans";

/** Jauge d'utilisation d'une limite. */
const UsageRow = ({ palette, label, used, max, last }) => {
	const ratio = max ? Math.min(used / max, 1) : 0;
	const tone = !max ? "success" : used >= max ? "warning" : "tint";
	return (
		<View
			style={{
				paddingHorizontal: 16,
				paddingVertical: 14,
				gap: 8,
				borderBottomWidth: last ? 0 : 1,
				borderBottomColor: palette.border,
			}}>
			<View
				style={{
					flexDirection: "row",
					justifyContent: "space-between",
					gap: 12,
				}}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.text,
					}}>
					{label}
				</Text>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						fontFamily: "Inter_600SemiBold",
						color: palette[tone],
						fontVariant: ["tabular-nums"],
					}}>
					{max ? `${used} / ${max}` : `${used} · illimité`}
				</Text>
			</View>
			{max ? (
				<View
					style={{
						height: 6,
						borderRadius: 3,
						backgroundColor: palette.muted20,
						overflow: "hidden",
					}}>
					<View
						style={{
							width: `${ratio * 100}%`,
							height: 6,
							borderRadius: 3,
							backgroundColor: palette[tone],
						}}
					/>
				</View>
			) : null}
		</View>
	);
};

/** Carte d'une offre. */
const PlanCard = ({ palette, plan, interval, current, onChoose, grid, loading, disabled }) => {
	const accent = palette[plan.accent] || palette.tint;
	const amount = interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
	const price =
		plan.priceMonthly == null
			? "Gratuit"
			: `${euros(amount)} HT / ${interval === "yearly" ? "an" : "mois"}`;
	const freeMonths = yearlyFreeMonths({ monthlyHT: plan.priceMonthly, yearlyHT: plan.priceYearly });
	return (
		<View
			style={{
				borderRadius: 12,
				borderCurve: "continuous",
				padding: 16,
				gap: 12,
				backgroundColor: palette.cardBackground,
				borderWidth: current ? 2 : 1,
				borderColor: current ? accent : palette.border,
			}}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "flex-start",
					gap: 12,
				}}>
				<View style={{ flex: 1, gap: 2 }}>
					<Text
						style={{
							fontSize: 20,
							lineHeight: 25,
							letterSpacing: -0.2,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{plan.label}
					</Text>
					<Text
						style={{
							fontSize: 14,
							lineHeight: 19,
							color: palette.muted,
						}}>
						{plan.subtitle}
					</Text>
				</View>
				{current ? (
					<View
						style={{
							paddingHorizontal: 10,
							paddingVertical: 4,
							borderRadius: 999,
							backgroundColor: palette[`${plan.accent}20`],
						}}>
						<Text
							style={{
								fontSize: 12,
								lineHeight: 16,
								fontFamily: "Inter_600SemiBold",
								color:
									plan.accent === "muted"
										? palette.text
										: accent,
							}}>
							Offre actuelle
						</Text>
					</View>
				) : null}
			</View>
			<View
				style={{
					flexDirection: "row",
					alignItems: "baseline",
					gap: 8,
				}}>
				<Text
					style={{
						fontSize: 22,
						lineHeight: 28,
						fontFamily: "Inter_700Bold",
						color: palette.text,
						fontVariant: ["tabular-nums"],
					}}>
					{price}
				</Text>
				{interval === "yearly" && freeMonths > 0 ? (
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							fontFamily: "Inter_600SemiBold",
							color: palette.success,
						}}>
						{freeMonths} mois offerts
					</Text>
				) : null}
			</View>
			{plan.priceMonthly != null ? (
				<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted, marginTop: -6 }}>
					{ttcLabel(amount, grid)}
				</Text>
			) : null}
			<View style={{ gap: 8 }}>
				{plan.features.map((f) => (
					<View
						key={f}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}>
						<Check
							size={16}
							color={palette.success}
							strokeWidth={2.5}
						/>
						<Text
							style={{
								flex: 1,
								fontSize: 15,
								lineHeight: 21,
								color: palette.text,
							}}>
							{f}
						</Text>
					</View>
				))}
			</View>
			{onChoose ? (
				<PrimaryButton
					palette={palette}
					label={`Passer à ${plan.label}`}
					onPress={onChoose}
					loading={loading}
					disabled={disabled}
					height={44}
				/>
			) : null}
		</View>
	);
};

export default function CenterSubscription() {
	const insets = useSafeAreaInsets();
	const { role, accessToken, userTrainingCenter, refreshUser, refreshToken } =
		useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [usage, setUsage] = useState(null);
	const [interval, setBillingInterval] = useState("monthly");
	const billingGrid = useBillingGrid();
	const [refreshing, setRefreshing] = useState(false);

	const planKey =
		usage?.plan ||
		userTrainingCenter?.subscription_status ||
		"center_standard";
	const plan = getCenterPlan(planKey);
	const rank = CENTER_PLAN_RANK[plan.key] ?? 0;

	const load = useCallback(async () => {
		if (!accessToken || role !== "center") return;
		try {
			const { data, error } = await createSupabaseClient(accessToken).rpc(
				"center_subscription_usage",
			);
			if (error) throw error;
			const row = Array.isArray(data) ? data[0] : data;
			setUsage(row || null);
			// L'offre a pu changer sur le web : resynchronise le contexte
			if (
				row?.plan &&
				row.plan !== userTrainingCenter?.subscription_status
			)
				refreshUser?.();
		} catch (e) {
			console.error("Abonnement centre :", e);
			toast.error("Impossible de charger votre abonnement");
		}
	}, [accessToken, role, userTrainingCenter?.subscription_status]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	// Retour du navigateur après un achat : recharge
	useEffect(() => {
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") load();
		});
		return () => sub.remove();
	}, [load]);

	if (role && role !== "center") return <Redirect href='/tabs/(tabs)' />;

	// Factures et gestion : page du site dans une feuille de l'app
	const openSite = (path) =>
		openWebsite(accessToken, path, { refreshToken, inApp: true });

	// Paiement de l'offre choisie dans une feuille de l'app (abonnement en cours :
	// changement d'offre au prorata), puis offre relue
	const [paying, setPaying] = useState(null);
	const choose = async (key) => {
		if (paying) return;
		setPaying(key);
		const result = await openCheckout({
			accessToken,
			refreshToken,
			params: { achat: "abonnement-centre", plan: key, cycle: interval },
		});
		setPaying(null);
		if (result === "cancelled") return;
		toast.success(
			result === "scheduled" ? "Changement d’offre programmé" : "Paiement confirmé",
			{
				description:
					result === "scheduled"
						? "Il prendra effet à la fin de la période en cours."
						: "Votre offre est mise à jour.",
			},
		);
		reloadAfterPayment(load);
	};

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
					onRefresh={async () => {
						setRefreshing(true);
						await load();
						setRefreshing(false);
					}}
				/>
			}>
			<FormSection
				palette={palette}
				title={`Offre ${plan.label}`}
				footer='Les réservations sont toujours illimitées. Une session est active tant qu’elle est programmée et pas encore terminée.'>
				{usage ? (
					<>
						<UsageRow
							palette={palette}
							label='Sessions actives'
							used={usage.active_sessions ?? 0}
							max={usage.max_sessions}
						/>
						<UsageRow
							palette={palette}
							label='Formateurs rattachés'
							used={usage.active_trainers ?? 0}
							max={usage.max_trainers}
						/>
						<UsageRow
							palette={palette}
							label='Offres de formateur (30 jours)'
							used={usage.trainer_offers_30d ?? 0}
							max={usage.max_trainer_offers}
							last
						/>
					</>
				) : (
					<ActivityIndicator
						color={palette.tint}
						style={{ marginVertical: 24 }}
					/>
				)}
			</FormSection>

			<View style={{ gap: 12 }}>
				<SegmentedControl
					palette={palette}
					options={[
						{ key: "monthly", label: "Mensuel" },
						{ key: "yearly", label: "Annuel" },
					]}
					value={interval}
					onChange={setBillingInterval}
				/>
				{CENTER_PLANS.map((base) => {
					// Prix HT lus sur le site (copie de secours sinon)
					const g = centerPlanOf(billingGrid, base.key);
					return { ...base, priceMonthly: g.monthlyHT || null, priceYearly: g.yearlyHT || null };
				}).map((p) => (
					<PlanCard
						key={p.key}
						grid={billingGrid}
						palette={palette}
						plan={p}
						interval={interval}
						current={p.key === plan.key}
						onChoose={
							CENTER_PLAN_RANK[p.key] > rank ? () => choose(p.key) : null
						}
						loading={paying === p.key}
						disabled={Boolean(paying) && paying !== p.key}
					/>
				))}
				<FieldNote palette={palette} icon={Lock}>
					Paiement sécurisé par Stripe sur wesafeapp.fr, sans quitter
					l’app. Votre offre est mise à jour dès le paiement confirmé.
				</FieldNote>
			</View>

			{rank > 0 ? (
				<FormSection
					palette={palette}
					footer='Changement d’offre, factures ou résiliation : votre abonnement reste actif jusqu’à la fin de la période payée.'>
					<ChoiceRow
						palette={palette}
						icon={CreditCard}
						title='Gérer mon abonnement'
						subtitle='Factures, changement d’offre, résiliation'
						onPress={() => openSite(BILLING_WEB_PATH)}
						last
					/>
				</FormSection>
			) : null}
		</ScrollView>
	);
}
