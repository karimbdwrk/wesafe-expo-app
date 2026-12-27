import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useFocusEffect } from "expo-router";
import {
	ScrollView,
	ActivityIndicator,
	View,
	Pressable,
} from "react-native";
import axios from "axios";
import Constants from "expo-constants";
import { toast as notify } from "sonner-native";
import { openWebsite } from "@/utils/openWebsite";
import { openCheckout, reloadAfterPayment } from "@/utils/openCheckout";
import { companySubscriptionQuery, subscriptionView } from "@/utils/companySubscription";
import { euros, ttcLabel, useBillingGrid, yearlyFreeMonths } from "@/utils/billingPlans";
import { Text } from "@/components/ui/text";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
	AlertDialogHeader,
	AlertDialogBody,
	AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import { FormSection, FieldNote } from "@/components/FormKit";
import {
	CreditCard,
	Calendar,
	AlertCircle,
	Zap,
	Star,
	Check,
	ShieldCheck,
	ChevronRight,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";
import {
	SELECT_SUBSCRIPTION_PLAN,
	CANCEL_SUBSCRIPTION,
} from "@/utils/activityEvents";

// accent : clé de token de couleur (constants/Colors.ts)
// Chaque formule ne liste que ce qu'elle ajoute à la précédente (intro « Tout …, plus : »).
// Mêmes libellés que le site (wesafe-dashboard/src/lib/pricing-data.ts) ; prix, quotas et
// crédits tirés de la grille (utils/billingPlans.js : prix HT, TTC calculé).
const PLAN_STYLE = {
	standard: { subtitle: "Pour commencer à recruter", Icon: CreditCard, accent: "muted" },
	standard_plus: {
		subtitle: "L'essentiel pour gérer vos recrutements efficacement",
		Icon: Zap,
		accent: "info",
		intro: "Tout Standard, plus :",
	},
	premium: {
		subtitle: "Le meilleur de WeSafe",
		Icon: Star,
		accent: "success",
		intro: "Tout Standard+, plus :",
	},
};

const offers = (n) => (n == null ? "Offres illimitées" : `${n} offres publiées sur 30 jours`);

/** Formules d'après la grille. */
const buildPlans = (grid) =>
	grid.companyPlans.map((p) => {
		const features =
			p.key === "standard"
				? [offers(p.maxJobs30d), "Suivi des candidatures", "Badge entreprise vérifiée", "Support par email"]
				: p.key === "standard_plus"
					? [
							offers(p.maxJobs30d),
							"Annonces prioritaires",
							"Messagerie avec les candidats",
							"Répertoire des candidats scannés",
							"Support prioritaire",
						]
					: [
							offers(p.maxJobs30d),
							...(p.monthlyLastMinuteCredits
								? [`${p.monthlyLastMinuteCredits} crédits Last Minute offerts chaque mois`]
								: []),
							"Génération et signature de contrats",
							"Annonces en tête des résultats",
						];
		return {
			key: p.key,
			label: p.label,
			popular: p.popular,
			monthlyHT: p.monthlyHT || null,
			yearlyHT: p.yearlyHT || null,
			freeMonths: yearlyFreeMonths(p),
			features,
			...PLAN_STYLE[p.key],
		};
	});

/** Pastille de statut. */
const Pill = ({ palette, accent, label }) => (
	<View
		style={{
			height: 24,
			paddingHorizontal: 10,
			borderRadius: 12,
			justifyContent: "center",
			backgroundColor: palette[`${accent}20`],
		}}>
		<Text
			style={{
				fontSize: 12,
				fontFamily: "Inter_600SemiBold",
				color: accent === "muted" ? palette.text : palette[accent],
			}}>
			{label}
		</Text>
	</View>
);

const PLAN_RANK = { standard: 0, standard_plus: 1, premium: 2 };

const SubscriptionScreen = () => {
	const {
		accessToken,
		userCompany,
		user,
		checkSubscription,
		refreshUser,
		refreshToken,
	} = useAuth();
	const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
	const { getAll, trackActivity } = useDataContext();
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
						description='Votre entreprise doit être active pour accéder aux abonnements.'
					/>
				),
			});
			router.replace("/dashboard");
		}
	}, [userCompany?.company_status]);

	const palette = isDark ? Colors.dark : Colors.light;

	const [subscriptions, setSubscriptions] = useState([]);
	const [interval, setInterval] = useState("monthly");
	const grid = useBillingGrid();
	const PLANS = buildPlans(grid);
	const [showCancelDialog, setShowCancelDialog] = useState(false);
	const [cancelLoading, setCancelLoading] = useState(false);

	// Factures et gestion de l'abonnement : page du site dans une feuille de l'app
	const openSite = (path) =>
		openWebsite(accessToken, path, { refreshToken, inApp: true });

	// Paiement de la formule choisie dans une feuille de l'app (abonnement en
	// cours : changement d'offre au prorata), puis mise à jour de l'écran
	const [paying, setPaying] = useState(null);
	const buyPlan = async (planKey) => {
		if (paying) return;
		setPaying(planKey);
		const result = await openCheckout({
			accessToken,
			refreshToken,
			params: { achat: "abonnement", plan: planKey, cycle: interval },
		});
		setPaying(null);
		if (result === "cancelled") return;
		notify.success(
			result === "scheduled" ? "Changement de formule programmé" : "Paiement confirmé",
			{
				description:
					result === "scheduled"
						? "Il prendra effet à la fin de la période en cours."
						: "Votre formule est mise à jour.",
			},
		);
		reloadAfterPayment(async () => {
			await refreshUser();
			await loadData();
		});
	};

	const handleCancel = async () => {
		if (!activeSub?.stripe_subscription_id) return;
		trackActivity(CANCEL_SUBSCRIPTION, {
			plan: userCompany?.subscription_status,
			interval: activeSub?.interval,
		});
		setCancelLoading(true);
		try {
			await axios.post(
				`${SUPABASE_URL}/functions/v1/cancel-subscription`,
				{ subscriptionId: activeSub.stripe_subscription_id },
				{
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${accessToken}`,
					},
				},
			);
			// On ne touche PAS à subscription_status ici :
			// l'accès reste actif jusqu'à current_period_end.
			// Le downgrade se fait via webhook Stripe à expiration.
			setShowCancelDialog(false);
			// Affichage immédiat ; la table est mise à jour par le webhook du site
			// quelques secondes plus tard, relue ensuite
			setSubscriptions((prev) => prev.map((sub) => ({ ...sub, status: "canceled" })));
			await refreshUser();
			for (const delay of [3000, 8000, 15000]) setTimeout(() => loadData(), delay);

			// Email de confirmation de résiliation
			try {
				await axios.post(
					`${SUPABASE_URL}/functions/v1/send-subscription-confirmation-email`,
					// Destinataire, formule et fin de période lus en base par la fonction
					{ action: "cancel" },
					{
						headers: {
							Authorization: `Bearer ${accessToken}`,
							"Content-Type": "application/json",
						},
					},
				);
				console.log("✅ Email résiliation envoyé");
			} catch (emailErr) {
				console.error(
					"❌ Erreur email résiliation:",
					emailErr.response?.data ?? emailErr.message,
				);
			}
		} catch (err) {
			console.error(
				"❌ Erreur résiliation:",
				err.response?.data ?? err.message,
			);
		} finally {
			setCancelLoading(false);
		}
	};

	// Abonnement Stripe tenu par le webhook du site (company_subscriptions)
	const loadData = async () => {
		if (!user?.id) return;
		const { data } = await getAll(...companySubscriptionQuery(user.id));
		setSubscriptions((data ?? []).map(subscriptionView).filter(Boolean));
	};

	useFocusEffect(
		useCallback(() => {
			loadData();

			if (!user?.id || !accessToken) return;
			const supabase = createSupabaseClient(accessToken);
			const channel = supabase
				.channel(`subscription-company-${user.id}`)
				.on(
					"postgres_changes",
					{
						event: "UPDATE",
						schema: "public",
						table: "companies",
						filter: `id=eq.${user.id}`,
					},
					() => {
						refreshUser();
					},
				)
				.subscribe();

			return () => {
				supabase.removeChannel(channel);
			};
		}, [user?.id, accessToken]),
	);

	useEffect(() => {
		loadData();
	}, []);

	const formatDate = (dateString) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("fr-FR", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});
	};

	const activeSub = subscriptions.length > 0 ? subscriptions[0] : null;

	const resolvedStatus = userCompany?.subscription_status ?? "standard";
	const currentRank = PLAN_RANK[resolvedStatus] ?? -1;

	const isExpiredOrCanceled =
		!activeSub ||
		(activeSub.status === "canceled" &&
			new Date(activeSub.current_period_end) <= new Date());

	const activePlan = PLANS.find((p) => p.key === resolvedStatus);
	const activeInterval = isExpiredOrCanceled
		? null
		: (activeSub?.interval ?? null);
	const activeIntervalLabel =
		activeInterval === "yearly"
			? "Annuel"
			: activeInterval === "monthly"
				? "Mensuel"
				: null;
	const activePrice =
		activeInterval === "yearly"
			? activePlan?.yearlyHT
			: activePlan?.monthlyHT;

	const willEnd = activeSub?.status !== "active" && !isExpiredOrCanceled;
	const activeAccent = activePlan?.accent ?? "tint";
	const freeMonths = Math.max(...PLANS.map((p) => p.freeMonths));

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: 48,
				gap: 28,
			}}>
			{/* Formule active */}
			{resolvedStatus && (
				<View
					style={{
						padding: 16,
						gap: 4,
						borderRadius: 12,
						borderWidth: 1,
						borderColor: palette.border,
						backgroundColor: palette.cardBackground,
					}}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
						}}>
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								letterSpacing: 0.1,
								fontFamily: "Inter_500Medium",
								color: palette.muted,
							}}>
							Votre formule
						</Text>
						<Pill
							palette={palette}
							accent={
								resolvedStatus === "standard"
									? "muted"
									: willEnd
										? "warning"
										: "success"
							}
							label={
								resolvedStatus === "standard"
									? "Gratuit"
									: willEnd
										? "Résiliée"
										: "Active"
							}
						/>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						{activePlan?.Icon && (
							<activePlan.Icon
								size={22}
								color={
									activeAccent === "muted"
										? palette.text
										: palette[activeAccent]
								}
							/>
						)}
						<Text
							style={{
								fontSize: 28,
								lineHeight: 34,
								letterSpacing: -0.6,
								fontFamily: "Inter_700Bold",
								color: palette.text,
							}}>
							{activePlan?.label ?? resolvedStatus}
						</Text>
					</View>
					{activePrice ? (
						<Text
							style={{ fontSize: 15, lineHeight: 21, color: palette.muted }}>
							{euros(activePrice)} HT par {activeInterval === "yearly" ? "an" : "mois"} ({ttcLabel(activePrice, grid)})
							{activeIntervalLabel ? ` · ${activeIntervalLabel}` : ""}
						</Text>
					) : null}
					{activeSub?.current_period_end && resolvedStatus !== "standard" ? (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
								marginTop: 8,
							}}>
							<Calendar
								size={14}
								color={willEnd ? palette.warning : palette.muted}
							/>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: willEnd ? palette.warning : palette.muted,
								}}>
								{activeSub.status === "active"
									? "Renouvellement le "
									: "Actif jusqu'au "}
								{formatDate(activeSub.current_period_end)}
							</Text>
						</View>
					) : null}
				</View>
			)}

			{/* Facturation sur le site web */}
			<FormSection
				palette={palette}
				footer={
					<FieldNote palette={palette}>
						Paiement sécurisé par Stripe sur wesafeapp.fr, sans quitter l’app.
						Retrouvez ici vos factures et la gestion de votre abonnement.
					</FieldNote>
				}>
				<Pressable
					onPress={() => openSite("/dashboard/billing")}
					accessibilityRole='link'
					style={({ pressed }) => ({
						backgroundColor: pressed ? palette.muted20 : "transparent",
					})}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							minHeight: 56,
							paddingHorizontal: 16,
						}}>
						<View
							style={{
								width: 32,
								height: 32,
								borderRadius: 8,
								backgroundColor: palette.tint20,
								alignItems: "center",
								justifyContent: "center",
							}}>
							<CreditCard size={17} color={palette.tint} />
						</View>
						<View style={{ flex: 1 }}>
							<Text
								style={{
									fontSize: 16,
									lineHeight: 21,
									fontFamily: "Inter_500Medium",
									color: palette.text,
								}}>
								Facturation et paiement
							</Text>
							<Text
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								Factures, carte, résiliation
							</Text>
						</View>
						<ChevronRight size={18} color={palette.muted} />
					</View>
				</Pressable>
			</FormSection>

			{/* Formules */}
			<View style={{ gap: 12 }}>
				<Text
					accessibilityRole='header'
					style={{
						fontSize: 20,
						lineHeight: 24,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					Nos formules
				</Text>

				{/* Mensuel / annuel */}
				<View
					accessibilityRole='tablist'
					style={{
						flexDirection: "row",
						padding: 2,
						borderRadius: 9,
						backgroundColor: palette.muted20,
					}}>
					{[
						{ value: "monthly", label: "Mensuel" },
						{ value: "yearly", label: `Annuel · ${freeMonths} mois offerts` },
					].map((opt) => {
						const active = interval === opt.value;
						return (
							<PressableScale
								key={opt.value}
								onPress={() => setInterval(opt.value)}
								pressedScale={0.97}
								accessibilityRole='tab'
								accessibilityState={{ selected: active }}
								style={{
									flex: 1,
									height: 34,
									borderRadius: 7,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: active
										? palette.cardBackground
										: "transparent",
									borderWidth: active ? 1 : 0,
									borderColor: palette.border,
								}}>
								<Text
									style={{
										fontSize: 14,
										fontFamily: active
											? "Inter_600SemiBold"
											: "Inter_500Medium",
										color: active ? palette.text : palette.muted,
									}}>
									{opt.label}
								</Text>
							</PressableScale>
						);
					})}
				</View>

				{PLANS.map((plan) => {
					const planRank = PLAN_RANK[plan.key];
					const isCurrent = plan.key === resolvedStatus;
					const isUpgrade = planRank > currentRank;
					const accentColor =
						plan.accent === "muted" ? palette.text : palette[plan.accent];
					return (
						<View
							key={plan.key}
							style={{
								borderRadius: 12,
								borderWidth: isCurrent ? 2 : 1,
								borderColor: isCurrent ? accentColor : palette.border,
								backgroundColor: palette.cardBackground,
								padding: 16,
								gap: 14,
							}}>
							{/* En-tête */}
							<View
								style={{
									flexDirection: "row",
									alignItems: "flex-start",
									gap: 12,
								}}>
								<View
									style={{
										width: 36,
										height: 36,
										borderRadius: 10,
										backgroundColor: palette[`${plan.accent}20`],
										alignItems: "center",
										justifyContent: "center",
									}}>
									<plan.Icon size={18} color={accentColor} />
								</View>
								<View style={{ flex: 1, gap: 2 }}>
									<Text
										style={{
											fontSize: 18,
											lineHeight: 22,
											letterSpacing: -0.2,
											fontFamily: "Inter_600SemiBold",
											color: palette.text,
										}}>
										{plan.label}
									</Text>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{plan.subtitle}
									</Text>
								</View>
								{isCurrent ? (
									<Pill
										palette={palette}
										accent='success'
										label='Votre formule'
									/>
								) : plan.popular ? (
									<Pill palette={palette} accent='info' label='Populaire' />
								) : null}
							</View>

							{/* Prix */}
							{plan.monthlyHT === null ? (
								<Text
									style={{
										fontSize: 28,
										lineHeight: 34,
										letterSpacing: -0.6,
										fontFamily: "Inter_700Bold",
										color: palette.text,
									}}>
									Gratuit
								</Text>
							) : (
								<View style={{ gap: 2 }}>
									<View
										style={{
											flexDirection: "row",
											alignItems: "baseline",
											gap: 4,
										}}>
										<Text
											style={{
												fontSize: 28,
												lineHeight: 34,
												letterSpacing: -0.6,
												fontFamily: "Inter_700Bold",
												color: palette.text,
											}}>
											{euros(interval === "yearly" ? plan.yearlyHT : plan.monthlyHT)}
										</Text>
										<Text style={{ fontSize: 15, color: palette.muted }}>
											{interval === "yearly" ? "HT par an" : "HT par mois"}
										</Text>
									</View>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{ttcLabel(interval === "yearly" ? plan.yearlyHT : plan.monthlyHT, grid)}
										{interval === "yearly" ? (
											<Text
												style={{
													fontFamily: "Inter_600SemiBold",
													color: palette.success,
												}}>
												{` · ${plan.freeMonths} mois offerts`}
											</Text>
										) : (
											` · ou ${euros(plan.yearlyHT)} HT par an`
										)}
									</Text>
								</View>
							)}

							{/* Fonctionnalités */}
							<View style={{ gap: 8 }}>
								{plan.intro ? (
									<Text
										style={{
											fontSize: 15,
											lineHeight: 21,
											fontWeight: "600",
											color: palette.muted,
										}}>
										{plan.intro}
									</Text>
								) : null}
								{plan.features.map((feat, i) => (
									<View
										key={i}
										style={{
											flexDirection: "row",
											alignItems: "flex-start",
											gap: 10,
										}}>
										<Check
											size={16}
											strokeWidth={2.5}
											color={
												plan.accent === "muted"
													? palette.muted
													: palette[plan.accent]
											}
											style={{ marginTop: 2 }}
										/>
										<Text
											style={{
												flex: 1,
												fontSize: 15,
												lineHeight: 21,
												color: palette.text,
											}}>
											{feat}
										</Text>
									</View>
								))}
							</View>

							{/* Action */}
							{!isCurrent && plan.key !== "standard" && (
								<PressableScale
									onPress={() => {
										trackActivity(SELECT_SUBSCRIPTION_PLAN, {
											plan: plan.key,
											interval,
											action: isUpgrade ? "upgrade" : "select",
										});
										buyPlan(plan.key);
									}}
									disabled={Boolean(paying)}
									accessibilityRole='button'
									accessibilityHint='Ouvre le paiement sécurisé'
									style={{
										height: 50,
										borderRadius: 12,
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "center",
										gap: 8,
										backgroundColor: palette[plan.accent],
										opacity: paying && paying !== plan.key ? 0.5 : 1,
									}}>
									<Text
										style={{
											fontSize: 17,
											fontFamily: "Inter_600SemiBold",
											color: "#FFFFFF",
										}}>
										{isUpgrade
											? "Passer à " + plan.label
											: "Choisir " + plan.label}
									</Text>
									{paying === plan.key ? (
										<ActivityIndicator size='small' color='#FFFFFF' />
									) : null}
								</PressableScale>
							)}
						</View>
					);
				})}
			</View>

			{/* Résiliation */}
			{resolvedStatus !== "standard" && activeSub?.status === "active" && (
				<FormSection
					palette={palette}
					footer={
						<FieldNote palette={palette}>
							Vous gardez l’accès à votre formule jusqu’au{" "}
							{formatDate(activeSub.current_period_end)}.
						</FieldNote>
					}>
					<Pressable
						onPress={() => setShowCancelDialog(true)}
						accessibilityRole='button'
						style={({ pressed }) => ({
							backgroundColor: pressed ? palette.muted20 : "transparent",
						})}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								minHeight: 52,
								paddingHorizontal: 16,
							}}>
							<Text
								style={{
									flex: 1,
									fontSize: 16,
									lineHeight: 21,
									fontFamily: "Inter_500Medium",
									color: palette.danger,
								}}>
								Résilier l’abonnement
							</Text>
							<ChevronRight size={18} color={palette.muted} />
						</View>
					</Pressable>
				</FormSection>
			)}

			<AlertDialog
				isOpen={showCancelDialog}
				onClose={() => setShowCancelDialog(false)}>
				<AlertDialogBackdrop />
				<AlertDialogContent
					style={{
						backgroundColor: palette.cardBackground,
						borderRadius: 20,
						borderWidth: 1,
						borderColor: palette.border,
						padding: 24,
						margin: 20,
					}}>
					<AlertDialogHeader style={{ paddingBottom: 0 }}>
						<View style={{ alignItems: "center", width: "100%", gap: 12 }}>
							<View
								style={{
									width: 56,
									height: 56,
									borderRadius: 28,
									backgroundColor: palette.danger20,
									alignItems: "center",
									justifyContent: "center",
								}}>
								<AlertCircle size={26} color={palette.danger} />
							</View>
							<Text
								style={{
									fontSize: 20,
									lineHeight: 25,
									letterSpacing: -0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
									textAlign: "center",
								}}>
								Résilier {activePlan?.label ?? "l’abonnement"} ?
							</Text>
						</View>
					</AlertDialogHeader>
					<AlertDialogBody style={{ marginTop: 8, marginBottom: 20 }}>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							Votre abonnement ne sera pas renouvelé. Vous gardez l’accès
							jusqu’au {formatDate(activeSub?.current_period_end)}, puis votre
							compte repassera en Standard (gratuit).
						</Text>
					</AlertDialogBody>
					<AlertDialogFooter style={{ paddingTop: 0 }}>
						<View style={{ width: "100%", gap: 4 }}>
							<PressableScale
								onPress={handleCancel}
								disabled={cancelLoading}
								accessibilityRole='button'
								style={{
									height: 50,
									borderRadius: 12,
									backgroundColor: palette.danger,
									alignItems: "center",
									justifyContent: "center",
									opacity: cancelLoading ? 0.6 : 1,
								}}>
								{cancelLoading ? (
									<ActivityIndicator color='#FFFFFF' size='small' />
								) : (
									<Text
										style={{
											fontSize: 17,
											fontFamily: "Inter_600SemiBold",
											color: "#FFFFFF",
										}}>
										Résilier
									</Text>
								)}
							</PressableScale>
							<PressableScale
								onPress={() => setShowCancelDialog(false)}
								disabled={cancelLoading}
								accessibilityRole='button'
								style={{
									height: 44,
									alignItems: "center",
									justifyContent: "center",
								}}>
								<Text
									style={{
										fontSize: 17,
										fontFamily: "Inter_500Medium",
										color: palette.tint,
									}}>
									Garder mon abonnement
								</Text>
							</PressableScale>
						</View>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</ScrollView>
	);
};

export default SubscriptionScreen;
