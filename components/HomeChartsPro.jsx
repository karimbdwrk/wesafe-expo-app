import React, { useState } from "react";
import {
	ActivityIndicator,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import { useRouter } from "expo-router";
import {
	Briefcase,
	Users,
	CheckCircle,
	Clock,
	UserCheck,
	TrendingUp,
	Zap,
	Timer,
	Target,
	Trophy,
	Plus,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { SectionHeader } from "@/components/HomeSection";
import {
	useProStats,
	formatAvg,
	StatGrid,
	ChartCard,
	TrendChart,
	TREND_LEGEND,
	trendSummary,
	CategoryChart,
	CATEGORY_LEGEND,
	TopAgentsList,
} from "@/components/ProStatsKit";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const SCOPES = [
	{ key: "classic", label: "Offres classiques" },
	{ key: "lm", label: "Last Minute" },
];

/** Contrôle segmenté pleine largeur (Classiques / Last Minute). */
const ScopeControl = ({ value, onChange, palette }) => (
	<View
		accessibilityRole='tablist'
		style={{
			flexDirection: "row",
			padding: 2,
			borderRadius: 9,
			backgroundColor: palette.muted20,
		}}>
		{SCOPES.map(({ key, label }) => {
			const active = value === key;
			return (
				<PressableScale
					key={key}
					onPress={() => onChange(key)}
					pressedScale={0.97}
					accessibilityRole='tab'
					accessibilityState={{ selected: active }}
					style={{
						flex: 1,
						height: 34,
						borderRadius: 7,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 6,
						backgroundColor: active ? palette.cardBackground : "transparent",
						borderWidth: active ? 1 : 0,
						borderColor: palette.border,
					}}>
					{key === "lm" && (
						<Zap size={13} color={active ? palette.warning : palette.muted} />
					)}
					<Text
						style={{
							fontSize: 14,
							fontFamily: active ? "Inter_600SemiBold" : "Inter_500Medium",
							color: active ? palette.text : palette.muted,
						}}>
						{label}
					</Text>
				</PressableScale>
			);
		})}
	</View>
);

/**
 * Écran Statistiques : chiffres clés, évolution et répartition par poste,
 * pour les offres classiques ou Last Minute, puis le podium des agents.
 */
const HomeChartsPro = () => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const router = useRouter();
	const [scope, setScope] = useState("classic");
	const {
		loading,
		refreshing,
		fetchStats,
		kpis,
		lmKpis,
		topAgents,
		period,
		setPeriod,
		catPeriod,
		setCatPeriod,
		lmPeriod,
		setLmPeriod,
		lmCatPeriod,
		setLmCatPeriod,
		lineData,
		lineData2,
		catChartData,
		lmLineData,
		lmLineData2,
		lmCatChartData,
	} = useProStats();

	const isLm = scope === "lm";
	const avg = formatAvg(isLm ? lmKpis.avgMs : kpis.avgMs);
	const summary = isLm
		? trendSummary(lmLineData, lmLineData2)
		: trendSummary(lineData, lineData2);

	const classicTiles = [
		{
			icon: Briefcase,
			label: "Missions publiées",
			value: kpis.jobsTotal,
			sub: "actives",
			onPress: () =>
				router.push({ pathname: "/offers", params: { isLastMinute: false } }),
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
		{
			icon: UserCheck,
			label: "Agents recrutés",
			value: kpis.uniqueAgents ?? "—",
			sub: "profils uniques",
		},
		{
			icon: TrendingUp,
			label: "Candidatures par mission",
			value: kpis.avgAppsPerJob ?? "—",
			sub: "en moyenne",
		},
	];

	const lmTiles = [
		{
			icon: Zap,
			accent: "warning",
			label: "Missions Last Minute",
			value: lmKpis.active,
			sub: "actives",
			onPress: () =>
				router.push({ pathname: "/offers", params: { isLastMinute: true } }),
		},
		{
			icon: Users,
			accent: "info",
			label: "Candidatures reçues",
			value: lmKpis.apps,
			sub: "sur missions LM",
			onPress: () =>
				router.push({
					pathname: "/applicationspro",
					params: { isLastMinute: true },
				}),
		},
		{
			icon: Target,
			accent: "success",
			label: "Missions pourvues",
			value: `${lmKpis.fillRate} %`,
		},
		{
			icon: Timer,
			accent: "warning",
			label: "Temps moyen de pourvoi",
			value: avg.value,
			sub: avg.sub,
		},
		{
			icon: UserCheck,
			label: "Agents recrutés",
			value: lmKpis.uniqueAgents ?? "—",
			sub: "profils uniques",
		},
		{
			icon: TrendingUp,
			label: "Candidatures par mission",
			value: lmKpis.avgAppsPerJob ?? "—",
			sub: "en moyenne",
		},
	];

	return (
		<ScrollView
			showsVerticalScrollIndicator={false}
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: 48,
				gap: 28,
			}}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					onRefresh={() => fetchStats({ silent: true })}
					tintColor={palette.tint}
				/>
			}>
			<ScopeControl value={scope} onChange={setScope} palette={palette} />

			{loading ? (
				<View style={{ paddingVertical: 48, alignItems: "center" }}>
					<ActivityIndicator color={palette.tint} />
				</View>
			) : isLm && lmKpis.total === 0 ? (
				// Aucune mission Last Minute : état vide avec action
				<View
					style={{
						alignItems: "center",
						gap: 12,
						paddingVertical: 40,
						paddingHorizontal: 24,
						borderRadius: 12,
						borderWidth: 1,
						borderColor: palette.border,
						backgroundColor: palette.cardBackground,
					}}>
					<View
						style={{
							width: 52,
							height: 52,
							borderRadius: 26,
							backgroundColor: palette.warning20,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<Zap size={24} color={palette.warning} />
					</View>
					<Text
						style={{
							fontSize: 17,
							lineHeight: 22,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
							textAlign: "center",
						}}>
						Aucune donnée Last Minute
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						Publiez une annonce Last Minute pour voir vos statistiques
						apparaître ici.
					</Text>
					<PressableScale
						onPress={() => router.push("/postjob")}
						accessibilityRole='button'
						style={{
							marginTop: 4,
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
							height: 40,
							paddingHorizontal: 18,
							borderRadius: 20,
							backgroundColor: palette.tint,
						}}>
						<Plus size={16} color='#FFFFFF' strokeWidth={2.5} />
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_600SemiBold",
								color: "#FFFFFF",
							}}>
							Publier une offre
						</Text>
					</PressableScale>
				</View>
			) : (
				<>
					<StatGrid tiles={isLm ? lmTiles : classicTiles} />

					<ChartCard
						title={isLm ? "Missions Last Minute publiées" : "Missions publiées"}
						headline={summary.headline}
						caption={summary.caption}
						period={isLm ? lmPeriod : period}
						onPeriodChange={isLm ? setLmPeriod : setPeriod}
						legend={TREND_LEGEND(palette)}>
						{isLm ? (
							<TrendChart data={lmLineData} data2={lmLineData2} />
						) : (
							<TrendChart data={lineData} data2={lineData2} />
						)}
					</ChartCard>

					{(() => {
						const data = isLm ? lmCatChartData : catChartData;
						return (
							<ChartCard
								title='Répartition par poste'
								caption='Missions publiées et candidatures reçues par type de poste'
								period={isLm ? lmCatPeriod : catPeriod}
								onPeriodChange={isLm ? setLmCatPeriod : setCatPeriod}
								legend={CATEGORY_LEGEND(palette)}
								emptyLabel={
									data.barData.length === 0
										? isLm
											? "Aucune mission LM sur cette période"
											: "Aucune mission sur cette période"
										: null
								}>
								<CategoryChart chartData={data} />
							</ChartCard>
						);
					})()}
				</>
			)}

			{!loading && topAgents.length > 0 && (
				<View style={{ gap: 12 }}>
					<SectionHeader
						title='Agents les plus recrutés'
						icon={Trophy}
						accent='warning'
						subtitle='Toutes offres, par nombre de contrats signés'
					/>
					<TopAgentsList agents={topAgents} />
				</View>
			)}
		</ScrollView>
	);
};

export default HomeChartsPro;
