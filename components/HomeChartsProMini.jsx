import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
	Briefcase,
	Users,
	CheckCircle,
	Clock,
	Trophy,
	ChartNoAxesCombined,
	ChevronRight,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { SectionHeader, Skeleton } from "@/components/HomeSection";
import {
	useProStats,
	formatAvg,
	StatGrid,
	ChartCard,
	TrendChart,
	TREND_LEGEND,
	trendSummary,
	TopAgentsList,
} from "@/components/ProStatsKit";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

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

/**
 * Aperçu des statistiques sur l'accueil pro : 4 chiffres clés, courbe d'activité,
 * podium des agents, puis accès à l'écran Statistiques complet.
 */
const HomeChartsProMini = ({ refreshKey = 0 }) => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const router = useRouter();
	const { loading, kpis, topAgents, period, setPeriod, lineData, lineData2 } =
		useProStats(refreshKey);

	const avg = formatAvg(kpis.avgMs);
	const summary = trendSummary(lineData, lineData2);

	return (
		<View style={{ gap: 28 }}>
			<View style={{ gap: 12 }}>
				<SectionHeader
					title='Activité'
					icon={ChartNoAxesCombined}
					subtitle='Offres classiques, hors Last Minute'
					actionLabel='Détails'
					onAction={() => router.push("/analytics")}
				/>
				{loading ? (
					<StatsSkeleton palette={palette} />
				) : (
					<>
						<StatGrid
							tiles={[
								{
									icon: Briefcase,
									label: "Missions publiées",
									value: kpis.jobsTotal,
									sub: "actives",
									onPress: () =>
										router.push({
											pathname: "/offers",
											params: { isLastMinute: false },
										}),
								},
								{
									icon: Users,
									accent: "info",
									label: "Candidatures reçues",
									value: kpis.applicationsTotal,
									onPress: () =>
										router.push({
											pathname: "/applicationspro",
											params: { isLastMinute: false },
										}),
								},
								{
									icon: CheckCircle,
									accent: "success",
									label: "Missions pourvues",
									value: `${kpis.fillRate} %`,
								},
								{
									icon: Clock,
									accent: "warning",
									label: "Temps moyen de recrutement",
									value: avg.value,
									sub: avg.sub,
								},
							]}
						/>
						<ChartCard
							title='Missions publiées'
							headline={summary.headline}
							caption={summary.caption}
							period={period}
							onPeriodChange={setPeriod}
							legend={TREND_LEGEND(palette)}>
							<TrendChart data={lineData} data2={lineData2} />
						</ChartCard>
					</>
				)}
			</View>

			{!loading && topAgents.length > 0 && (
				<View style={{ gap: 12 }}>
					<SectionHeader
						title='Agents les plus recrutés'
						icon={Trophy}
						accent='warning'
						subtitle='Par nombre de contrats signés'
					/>
					<TopAgentsList agents={topAgents} />
				</View>
			)}

			{!loading && (
				<PressableScale
					onPress={() => router.push("/analytics")}
					accessibilityRole='button'
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						paddingVertical: 14,
						paddingHorizontal: 16,
						borderRadius: 12,
						borderWidth: 1,
						borderColor: palette.border,
						backgroundColor: palette.cardBackground,
					}}>
					<View
						style={{
							width: 30,
							height: 30,
							borderRadius: 8,
							backgroundColor: palette.tint20,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<ChartNoAxesCombined size={16} color={palette.tint} />
					</View>
					<View style={{ flex: 1 }}>
						<Text
							style={{
								fontSize: 16,
								lineHeight: 21,
								fontFamily: "Inter_500Medium",
								color: palette.text,
							}}>
							Toutes les statistiques
						</Text>
						<Text
							style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
							Répartition par poste, Last Minute…
						</Text>
					</View>
					<ChevronRight size={18} color={palette.muted} />
				</PressableScale>
			)}
		</View>
	);
};

export default HomeChartsProMini;
