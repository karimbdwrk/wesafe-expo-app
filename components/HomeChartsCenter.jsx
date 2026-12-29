/**
 * Statistiques de l'accueil du centre de formation, sur le modèle de l'accueil
 * entreprise (HomeChartsProMini) : 4 chiffres clés et courbe des demandes
 * d'inscription par période. La RLS limite les données au centre connecté.
 * Réservé aux offres Plus et Premium : en Standard, carte verrouillée qui
 * renvoie vers les offres.
 * Recyclages ciblés : compteur anonyme des candidats prévenus de vos sessions
 * (RPC center_recycling_alert_stats, Premium), invitation à passer Premium en
 * Plus. Même carte que `recycling-reach.jsx` du site.
 */
import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
	BellRing,
	BookOpen,
	ChartNoAxesCombined,
	Inbox,
	ChartPie,
	Lock,
	UserCheck,
} from "lucide-react-native";

import { SectionHeader, Skeleton } from "@/components/HomeSection";
import {
	buildBuckets,
	ChartCard,
	StatGrid,
	TrendChart,
} from "@/components/ProStatsKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";
import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { centerHasStats, isHighlightedCenter } from "@/constants/centerPlans";

const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Squelette au format de la section (4 tuiles + graphique). */
const StatsSkeleton = ({ palette }) => {
	const tile = {
		flex: 1,
		height: 112,
		padding: 14,
		gap: 10,
		borderRadius: 12,
		borderWidth: 1,
		borderColor: palette.border,
		backgroundColor: palette.cardBackground,
	};
	return (
		<View style={{ gap: 12 }}>
			{[0, 1].map((r) => (
				<View key={r} style={{ flexDirection: "row", gap: 12 }}>
					{[0, 1].map((c) => (
						<View key={c} style={tile}>
							<Skeleton width='70%' height={12} />
							<Skeleton width='45%' height={26} />
						</View>
					))}
				</View>
			))}
			<View style={[tile, { height: 260 }]}>
				<Skeleton width='40%' height={12} />
				<Skeleton width='55%' height={22} />
				<Skeleton width='100%' height={170} radius={8} />
			</View>
		</View>
	);
};

/** Offre Standard : aperçu de ce que débloquent les statistiques. */
const LockedStats = ({ palette, onPress }) => (
	<View
		style={{
			padding: 16,
			gap: 12,
			borderRadius: 12,
			borderCurve: "continuous",
			borderWidth: 1,
			borderColor: palette.border,
			backgroundColor: palette.cardBackground,
		}}>
		<View style={{ flexDirection: "row", gap: 12 }}>
			<Lock size={20} color={palette.tint} style={{ marginTop: 1 }} />
			<View style={{ flex: 1, gap: 4 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 20,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					Statistiques disponibles en Plus et Premium
				</Text>
				<Text style={{ fontSize: 14, lineHeight: 20, color: palette.muted }}>
					Suivez vos demandes d'inscription, le remplissage de vos sessions et
					vos inscrits confirmés, mois par mois.
				</Text>
			</View>
		</View>
		<PressableScale
			onPress={onPress}
			accessibilityRole='button'
			style={{
				height: 44,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: palette.tint,
			}}>
			<Text
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: "#FFFFFF",
				}}>
				Voir les offres
			</Text>
		</PressableScale>
	</View>
);

/** Recyclages ciblés : nombre de candidats prévenus (jamais leur identité). */
const RecyclingReach = ({ palette, premium, stats, onUpgrade }) => {
	if (premium && !stats) return null;
	const total = stats?.total ?? 0;
	const recent = stats?.last_30_days ?? 0;
	const card = {
		padding: 16,
		gap: 12,
		borderRadius: 12,
		borderCurve: "continuous",
		borderWidth: 1,
		borderColor: palette.border,
		backgroundColor: palette.cardBackground,
	};
	const title = {
		fontSize: 15,
		lineHeight: 20,
		fontFamily: "Inter_600SemiBold",
		color: palette.text,
	};
	const body = { fontSize: 14, lineHeight: 20, color: palette.muted };
	const number = (value, label) => (
		<View style={{ flex: 1, gap: 2 }}>
			<Text
				style={{
					fontSize: 24,
					lineHeight: 30,
					fontFamily: "Inter_600SemiBold",
					color: palette.text,
					fontVariant: ["tabular-nums"],
				}}>
				{value}
			</Text>
			<Text style={{ fontSize: 13, color: palette.muted }}>{label}</Text>
		</View>
	);
	return (
		<View style={card}>
			<View style={{ flexDirection: "row", gap: 12 }}>
				<BellRing size={20} color={palette.tint} style={{ marginTop: 1 }} />
				<View style={{ flex: 1, gap: 4 }}>
					<Text style={title}>Recyclages ciblés</Text>
					<Text style={body}>
						{!premium
							? "Avec Premium, vos sessions de recyclage sont signalées aux candidats de votre région dont la carte ou le diplôme arrive à échéance."
							: total === 0
								? "Aucun candidat prévenu pour l'instant : vos sessions de recyclage ouvertes seront signalées aux candidats de votre région dont la carte arrive à échéance."
								: `Vos sessions ont été signalées à ${plural(total, "candidat")} dont la carte arrive à échéance${recent ? `, dont ${recent} ces 30 derniers jours` : ""}. Leur identité n'est jamais transmise.`}
					</Text>
				</View>
			</View>
			{premium ? (
				total > 0 ? (
					<View style={{ flexDirection: "row", gap: 12 }}>
						{number(recent, "30 derniers jours")}
						{number(total, "au total")}
					</View>
				) : null
			) : (
				<PressableScale
					onPress={onUpgrade}
					accessibilityRole='button'
					style={{
						height: 44,
						borderRadius: 10,
						alignItems: "center",
						justifyContent: "center",
						borderWidth: 1,
						borderColor: palette.border,
					}}>
					<Text
						style={{
							fontSize: 15,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						Voir Premium
					</Text>
				</PressableScale>
			)}
		</View>
	);
};

export default function HomeChartsCenter({ refreshKey = 0 }) {
	const router = useRouter();
	const { accessToken, userTrainingCenter: center } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const unlocked = centerHasStats(center?.subscription_status);
	const premium = isHighlightedCenter(center?.subscription_status);
	const [loading, setLoading] = useState(true);
	const [trainings, setTrainings] = useState([]);
	const [bookings, setBookings] = useState([]);
	const [period, setPeriod] = useState("6M");
	const [recycling, setRecycling] = useState(null);

	const load = useCallback(async () => {
		if (!unlocked || !accessToken || !center?.id) return;
		const supabase = createSupabaseClient(accessToken);
		const [trainingsRes, bookingsRes, recyclingRes] = await Promise.all([
			supabase
				.from("trainings")
				.select(
					"id, status, is_publishable, training_sessions(id, start_date, capacity, seats_taken, status)",
				)
				.eq("center_id", center.id),
			supabase
				.from("training_bookings")
				.select("id, status, created_at, status_changed_at"),
			premium
				? supabase.rpc("center_recycling_alert_stats")
				: Promise.resolve({ data: null }),
		]);
		if (trainingsRes.error)
			console.warn("Stats centre (formations) :", trainingsRes.error);
		if (bookingsRes.error)
			console.warn("Stats centre (réservations) :", bookingsRes.error);
		setTrainings(trainingsRes.data || []);
		setBookings(bookingsRes.data || []);
		// Carte masquée si la RPC manque ou échoue
		if (recyclingRes.error)
			console.warn("Stats centre (recyclages) :", recyclingRes.error);
		const row = Array.isArray(recyclingRes.data)
			? recyclingRes.data[0]
			: recyclingRes.data;
		setRecycling(row || null);
		setLoading(false);
	}, [unlocked, premium, accessToken, center?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load, refreshKey]),
	);

	const kpis = useMemo(() => {
		const today = new Date().toISOString().slice(0, 10);
		const online = trainings.filter(
			(t) => t.status === "published" && t.is_publishable,
		).length;
		// Remplissage des sessions à venir (places confirmées / capacité)
		const upcoming = trainings
			.flatMap((t) => t.training_sessions || [])
			.filter((s) => s.status === "scheduled" && s.start_date >= today);
		const capacity = upcoming.reduce((acc, s) => acc + s.capacity, 0);
		const taken = upcoming.reduce((acc, s) => acc + s.seats_taken, 0);
		return {
			online,
			upcomingSessions: upcoming.length,
			fillRate: capacity ? Math.round((taken / capacity) * 100) : null,
			seatsLeft: capacity - taken,
			pending: bookings.filter((b) => b.status === "pending").length,
			confirmed: bookings.filter((b) => b.status === "confirmed").length,
		};
	}, [trainings, bookings]);

	// Demandes reçues (date de demande) et inscriptions confirmées (date de
	// confirmation) par période
	const { requests, confirmations } = useMemo(() => {
		const buckets = buildBuckets(period);
		return {
			requests: buckets.map(({ label, test }) => ({
				label,
				value: bookings.filter((b) => test(new Date(b.created_at)))
					.length,
			})),
			confirmations: buckets.map(({ label, test }) => ({
				label,
				value: bookings.filter(
					(b) =>
						b.status === "confirmed" &&
						test(new Date(b.status_changed_at || b.created_at)),
				).length,
			})),
		};
	}, [bookings, period]);

	const totalRequests = requests.reduce((acc, d) => acc + d.value, 0);
	const totalConfirmed = confirmations.reduce((acc, d) => acc + d.value, 0);

	return (
		<View style={{ gap: 12 }}>
			<SectionHeader
				title='Activité'
				icon={ChartNoAxesCombined}
				subtitle='Formations, sessions et inscriptions'
			/>
			{!unlocked ? (
				<LockedStats
					palette={palette}
					onPress={() => router.push("/centersubscription")}
				/>
			) : loading ? (
				<StatsSkeleton palette={palette} />
			) : (
				<>
					<StatGrid
						tiles={[
							{
								icon: BookOpen,
								label: "Formations en ligne",
								value: kpis.online,
								sub: plural(kpis.upcomingSessions, "session") + " à venir",
								onPress: () => router.push("/centertrainings"),
							},
							{
								icon: Inbox,
								accent: kpis.pending ? "warning" : "info",
								label: "Demandes à traiter",
								value: kpis.pending,
								sub: kpis.pending ? "à confirmer ou refuser" : "tout est traité",
								onPress: () => router.push("/trainingbookings"),
							},
							{
								icon: ChartPie,
								accent: "success",
								label: "Remplissage",
								value:
									kpis.fillRate === null ? "—" : `${kpis.fillRate} %`,
								sub:
									kpis.fillRate === null
										? "aucune session à venir"
										: `${plural(kpis.seatsLeft, "place")} libre${kpis.seatsLeft > 1 ? "s" : ""}`,
							},
							{
								icon: UserCheck,
								accent: "tint",
								label: "Inscrits confirmés",
								value: kpis.confirmed,
								sub: "depuis le début",
							},
						]}
					/>
					<ChartCard
						title="Demandes d'inscription"
						headline={plural(totalRequests, "demande")}
						caption={`${plural(totalConfirmed, "inscription")} confirmée${totalConfirmed > 1 ? "s" : ""} sur la période`}
						period={period}
						onPeriodChange={setPeriod}
						legend={[
							{ color: palette.tint, label: "Demandes" },
							{ color: palette.muted, label: "Confirmées" },
						]}>
						<TrendChart data={requests} data2={confirmations} />
					</ChartCard>
					<RecyclingReach
						palette={palette}
						premium={premium}
						stats={recycling}
						onUpgrade={() => router.push("/centersubscription")}
					/>
				</>
			)}
		</View>
	);
}
