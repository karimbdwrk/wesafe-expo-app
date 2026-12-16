/**
 * Statistiques entreprise : logique partagée par l'aperçu de l'accueil pro
 * (HomeChartsProMini) et l'écran Statistiques (HomeChartsPro), plus les briques
 * visuelles communes (tuiles de chiffres, sélecteur de période, graphiques).
 */
import React, { useEffect, useState, useMemo } from "react";
import { Dimensions, Image, View } from "react-native";
import axios from "axios";
import Constants from "expo-constants";
import { LineChart, BarChart } from "react-native-gifted-charts";
import { ChevronRight } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { CATEGORY } from "@/constants/categories";

const getCatColors = (isDark) =>
	isDark
		? [
				"#e2e8f0",
				"#cbd5e1",
				"#94a3b8",
				"#b0c1d0",
				"#f1f5f9",
				"#a8b4be",
				"#d1d5db",
				"#9ca3af",
			]
		: [
				"#1e293b",
				"#334155",
				"#475569",
				"#64748b",
				"#374151",
				"#4b5563",
				"#6b7280",
				"#0f172a",
			];

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
export const SCREEN_WIDTH = Dimensions.get("window").width;

export const PERIODS = [
	{ key: "1W", label: "1 sem." },
	{ key: "1M", label: "1 mois" },
	{ key: "6M", label: "6 mois" },
	{ key: "1Y", label: "1 an" },
];

const MONTH_LABELS = [
	"Jan",
	"Fév",
	"Mar",
	"Avr",
	"Mai",
	"Jun",
	"Jul",
	"Aoû",
	"Sep",
	"Oct",
	"Nov",
	"Déc",
];
const DAY_LABELS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

// Génère les buckets selon la période choisie
export const buildBuckets = (period) => {
	const now = new Date();
	const buckets = [];

	if (period === "1W") {
		// 7 derniers jours, libellé = jour semaine
		for (let i = 6; i >= 0; i--) {
			const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
			buckets.push({
				label: DAY_LABELS[d.getDay()],
				test: (date) =>
					date.getFullYear() === d.getFullYear() &&
					date.getMonth() === d.getMonth() &&
					date.getDate() === d.getDate(),
			});
		}
	} else if (period === "1M") {
		// 4 semaines, libellé = "S1"...
		for (let i = 3; i >= 0; i--) {
			const end = new Date(
				now.getFullYear(),
				now.getMonth(),
				now.getDate() - i * 7,
			);
			const start = new Date(
				now.getFullYear(),
				now.getMonth(),
				now.getDate() - (i + 1) * 7 + 1,
			);
			buckets.push({
				label: `S${4 - i}`,
				test: (date) => date >= start && date <= end,
			});
		}
	} else if (period === "6M") {
		// 6 derniers mois
		for (let i = 5; i >= 0; i--) {
			const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
			buckets.push({
				label: MONTH_LABELS[d.getMonth()],
				test: (date) =>
					date.getFullYear() === d.getFullYear() &&
					date.getMonth() === d.getMonth(),
			});
		}
	} else {
		// 1Y → 12 derniers mois
		for (let i = 11; i >= 0; i--) {
			const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
			buckets.push({
				label: MONTH_LABELS[d.getMonth()],
				test: (date) =>
					date.getFullYear() === d.getFullYear() &&
					date.getMonth() === d.getMonth(),
			});
		}
	}
	return buckets;
};

// ─────────────────────────────────────────────────────────────────────────────
// Données (logique reprise telle quelle des deux anciens composants)
// ─────────────────────────────────────────────────────────────────────────────
export const useProStats = (refreshKey = 0) => {
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();

	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [kpis, setKpis] = useState({
		jobsTotal: 0,
		applicationsTotal: 0,
		fillRate: 0,
		avgMs: null,
	});
	const [lmKpis, setLmKpis] = useState({
		total: 0,
		active: 0,
		apps: 0,
		fillRate: 0,
		avgMs: null,
		uniqueAgents: 0,
		avgAppsPerJob: 0,
	});
	const [allJobs, setAllJobs] = useState([]);
	const [allApplications, setAllApplications] = useState([]);
	const [topAgents, setTopAgents] = useState([]);
	const [period, setPeriod] = useState("6M");
	const [catPeriod, setCatPeriod] = useState("6M");
	const [lmPeriod, setLmPeriod] = useState("6M");
	const [lmCatPeriod, setLmCatPeriod] = useState("6M");

	const lineData = useMemo(() => {
		const buckets = buildBuckets(period);
		return buckets.map(({ label, test }) => {
			const count = allJobs.filter((j) => test(new Date(j.created_at))).length;
			return { value: count, label };
		});
	}, [allJobs, period]);

	const lineData2 = useMemo(() => {
		const buckets = buildBuckets(period);
		return buckets.map(({ label, test }) => {
			const count = allApplications.filter((a) =>
				test(new Date(a.created_at)),
			).length;
			return { value: count, label };
		});
	}, [allApplications, period]);

	const catChartData = useMemo(() => {
		const buckets = buildBuckets(catPeriod);
		const periodJobs = allJobs.filter((j) =>
			buckets.some((b) => b.test(new Date(j.created_at))),
		);
		const periodApps = allApplications.filter((a) =>
			buckets.some((b) => b.test(new Date(a.created_at))),
		);
		const total = periodJobs.length || 1;

		// map job_id → category
		const jobCatMap = {};
		allJobs.forEach((j) => {
			jobCatMap[j.id] = j.category;
		});

		// count candidatures par catégorie
		const appCounts = {};
		periodApps.forEach((a) => {
			const cat = jobCatMap[a.job_id];
			if (cat) appCounts[cat] = (appCounts[cat] || 0) + 1;
		});

		const sorted = CATEGORY.map((cat, i) => ({
			cat,
			count: periodJobs.filter((j) => j.category === cat.id).length,
			i,
		}))
			.filter(({ count }) => count > 0)
			.sort((a, b) => b.count - a.count);

		const barData = sorted.map(({ cat, count, i }) => ({
			value: count,
			label: cat.acronym,
			frontColor: getCatColors(isDark)[i % 8],
			pct: Math.round((count / total) * 100),
		}));

		const lineData = sorted.map(({ cat }) => ({
			value: appCounts[cat.id] || 0,
		}));

		return { barData, lineData };
	}, [allJobs, allApplications, catPeriod, isDark]);

	// ── Last Minute charts ──────────────────────────────────────────
	const lmJobs = useMemo(
		() => allJobs.filter((j) => j.isLastMinute),
		[allJobs],
	);

	const lmLineData = useMemo(() => {
		const buckets = buildBuckets(lmPeriod);
		return buckets.map(({ label, test }) => ({
			value: lmJobs.filter((j) => test(new Date(j.created_at))).length,
			label,
		}));
	}, [lmJobs, lmPeriod]);

	const lmLineData2 = useMemo(() => {
		const buckets = buildBuckets(lmPeriod);
		const lmJobIds = new Set(lmJobs.map((j) => j.id));
		return buckets.map(({ label, test }) => ({
			value: allApplications.filter(
				(a) => lmJobIds.has(a.job_id) && test(new Date(a.created_at)),
			).length,
			label,
		}));
	}, [lmJobs, allApplications, lmPeriod]);

	const lmCatChartData = useMemo(() => {
		const buckets = buildBuckets(lmCatPeriod);
		const periodJobs = lmJobs.filter((j) =>
			buckets.some((b) => b.test(new Date(j.created_at))),
		);
		const lmJobIds = new Set(lmJobs.map((j) => j.id));
		const periodApps = allApplications.filter(
			(a) =>
				lmJobIds.has(a.job_id) &&
				buckets.some((b) => b.test(new Date(a.created_at))),
		);
		const total = periodJobs.length || 1;

		const jobCatMap = {};
		lmJobs.forEach((j) => {
			jobCatMap[j.id] = j.category;
		});

		const appCounts = {};
		periodApps.forEach((a) => {
			const cat = jobCatMap[a.job_id];
			if (cat) appCounts[cat] = (appCounts[cat] || 0) + 1;
		});

		const sorted = CATEGORY.map((cat, i) => ({
			cat,
			count: periodJobs.filter((j) => j.category === cat.id).length,
			i,
		}))
			.filter(({ count }) => count > 0)
			.sort((a, b) => b.count - a.count);

		const barData = sorted.map(({ cat, count, i }) => ({
			value: count,
			label: cat.acronym,
			frontColor: getCatColors(isDark)[i % 8],
			pct: Math.round((count / total) * 100),
		}));

		const lineData = sorted.map(({ cat }) => ({
			value: appCounts[cat.id] || 0,
		}));

		return { barData, lineData };
	}, [lmJobs, allApplications, lmCatPeriod, isDark]);

	useEffect(() => {
		if (!user?.id || !accessToken) return;
		fetchStats();
	}, [user?.id, accessToken, refreshKey]);

	// silent : rafraîchissement (pull-to-refresh) sans remplacer le contenu par un spinner
	const fetchStats = async ({ silent = false } = {}) => {
		if (silent) setRefreshing(true);
		else setLoading(true);
		try {
			const headers = {
				apikey: SUPABASE_API_KEY,
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/json",
			};
			const base = `${SUPABASE_URL}/rest/v1`;

			// Récupère TOUS les jobs (archivés ou non) pour avoir l'historique complet du chart
			const [jobsRes, appsRes, filledAppsRes] = await Promise.all([
				axios.get(
					`${base}/jobs?company_id=eq.${user.id}&select=id,created_at,category,status,isLastMinute,start_date`,
					{ headers },
				),
				axios.get(
					`${base}/applications?company_id=eq.${user.id}&select=id,job_id,current_status,created_at,updated_at`,
					{ headers: { ...headers, Prefer: "count=exact" } },
				),
				axios.get(
					`${base}/applications?company_id=eq.${user.id}&current_status=eq.contract_signed_pro&select=id,job_id,candidate_id,created_at,updated_at`,
					{ headers },
				),
			]);

			const jobs = jobsRes.data ?? [];
			const applications = appsRes.data ?? [];
			const filledApps = filledAppsRes.data ?? [];

			// KPI : jobs actifs uniquement (hors Last Minute)
			const activeJobs = jobs.filter((j) => j.status !== "archived");
			const nonLmJobs = activeJobs.filter((j) => !j.isLastMinute);
			const nonLmJobIds = new Set(nonLmJobs.map((j) => j.id));
			const jobsTotal = nonLmJobs.length;
			const applicationsTotal = applications.filter((a) =>
				nonLmJobIds.has(a.job_id),
			).length;

			const filledJobIds = new Set(
				(
					await axios.get(
						`${base}/applications?company_id=eq.${user.id}&current_status=eq.contract_signed_pro&select=job_id`,
						{ headers },
					)
				).data.map((a) => a.job_id),
			);
			const fillRate =
				jobsTotal > 0 ? Math.round((filledJobIds.size / jobsTotal) * 100) : 0;

			let avgMs = null;
			if (filledApps.length > 0) {
				const totalMs = filledApps.reduce((acc, a) => {
					const diff = new Date(a.updated_at) - new Date(a.created_at);
					return acc + (diff > 0 ? diff : 0);
				}, 0);
				avgMs = Math.round(totalMs / filledApps.length);
			}

			const uniqueAgents = new Set(filledApps.map((a) => a.candidate_id)).size;
			const avgAppsPerJob =
				jobsTotal > 0
					? Math.round((applicationsTotal / jobsTotal) * 10) / 10
					: 0;

			// Stats Last Minute
			const lmJobs = jobs.filter((j) => j.status !== "archived" && j.isLastMinute);

			// Missions réellement actives : < 7j ET start_date null ou <= aujourd'hui
			const now = new Date();
			const limit7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
			const todayStart = new Date(now);
			todayStart.setHours(0, 0, 0, 0);
			todayStart.setDate(todayStart.getDate() - 1);
			const lmActive = lmJobs.filter((j) => {
				if (new Date(j.created_at) < limit7d) return false;
				if (j.start_date) {
					const sd = new Date(j.start_date);
					sd.setHours(0, 0, 0, 0);
					if (sd < todayStart) return false;
				}
				return true;
			}).length;
			const lmJobIds = new Set(lmJobs.map((j) => j.id));
			const lmAppsTotal = applications.filter((a) =>
				lmJobIds.has(a.job_id),
			).length;
			const lmFilledIds = new Set(
				filledApps.filter((a) => lmJobIds.has(a.job_id)).map((a) => a.job_id),
			);
			const lmFillRate =
				lmJobs.length > 0
					? Math.round((lmFilledIds.size / lmJobs.length) * 100)
					: 0;
			const lmFilledApps = filledApps.filter((a) => lmJobIds.has(a.job_id));
			let lmAvgMs = null;
			if (lmFilledApps.length > 0) {
				const totalMs = lmFilledApps.reduce((acc, a) => {
					const diff = new Date(a.updated_at) - new Date(a.created_at);
					return acc + (diff > 0 ? diff : 0);
				}, 0);
				lmAvgMs = Math.round(totalMs / lmFilledApps.length);
			}

			setKpis({
				jobsTotal,
				applicationsTotal,
				fillRate,
				avgMs,
				uniqueAgents,
				avgAppsPerJob,
			});
			setLmKpis({
				total: lmJobs.length,
				active: lmActive,
				apps: lmAppsTotal,
				fillRate: lmFillRate,
				avgMs: lmAvgMs,
				uniqueAgents: new Set(lmFilledApps.map((a) => a.candidate_id)).size,
				avgAppsPerJob:
					lmJobs.length > 0
						? Math.round((lmAppsTotal / lmJobs.length) * 10) / 10
						: 0,
			});
			setAllJobs(jobs);
			setAllApplications(applications);

			// Top 3 agents (par nb de contrats signés)
			const agentCounts = {};
			for (const a of filledApps) {
				agentCounts[a.candidate_id] = (agentCounts[a.candidate_id] || 0) + 1;
			}
			const top3Ids = Object.entries(agentCounts)
				.sort((a, b) => b[1] - a[1])
				.slice(0, 3)
				.map(([id, count]) => ({ id, count }));

			if (top3Ids.length > 0) {
				const ids = top3Ids.map((a) => a.id).join(",");
				const profilesRes = await axios.get(
					`${base}/profiles?id=in.(${ids})&select=id,firstname,lastname,avatar_url`,
					{ headers },
				);
				const profileMap = {};
				for (const p of profilesRes.data ?? []) {
					profileMap[p.id] = p;
				}
				setTopAgents(
					top3Ids.map(({ id, count }) => ({
						...profileMap[id],
						count,
					})),
				);
			} else {
				setTopAgents([]);
			}
		} catch (e) {
			console.error(
				"HomeChartsPro fetchStats:",
				e?.response?.data ?? e.message,
			);
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	};

	return {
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
	};
};

// ─────────────────────────────────────────────────────────────────────────────
// Briques visuelles
// ─────────────────────────────────────────────────────────────────────────────
const usePalette = () => {
	const { isDark } = useTheme();
	return isDark ? Colors.dark : Colors.light;
};

// Largeur utile d'un graphique dans une carte (marges d'écran 20 + padding 16 + axe Y)
const Y_AXIS_WIDTH = 28;
export const CHART_WIDTH = SCREEN_WIDTH - 40 - 32 - Y_AXIS_WIDTH - 8;

/** Temps moyen → valeur courte + légende (mêmes paliers qu'avant). */
export const formatAvg = (avgMs) => {
	if (avgMs === null || avgMs === undefined)
		return { value: "—", sub: "pas encore de données" };
	const mins = Math.round(avgMs / 60000);
	if (mins < 60) return { value: `${mins} min`, sub: "minutes en moyenne" };
	const hours = Math.round(avgMs / 3600000);
	if (hours < 24) return { value: `${hours} h`, sub: "heures en moyenne" };
	return {
		value: `${Math.round(avgMs / 86400000)} j`,
		sub: "jours en moyenne",
	};
};

/** Tuile de chiffre clé : libellé + icône, grande valeur, légende. */
export const StatTile = ({
	icon: Icon,
	accent = "tint",
	label,
	value,
	sub,
	onPress,
}) => {
	const palette = usePalette();
	const content = (
		<>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				{Icon && <Icon size={14} color={palette[accent]} strokeWidth={2.25} />}
				<Text
					numberOfLines={2}
					style={{
						flex: 1,
						fontSize: 13,
						lineHeight: 17,
						letterSpacing: 0.1,
						fontFamily: "Inter_500Medium",
						color: palette.muted,
					}}>
					{label}
				</Text>
				{onPress && <ChevronRight size={14} color={palette.muted} />}
			</View>
			<Text
				numberOfLines={1}
				adjustsFontSizeToFit
				style={{
					marginTop: 10,
					fontSize: 28,
					lineHeight: 32,
					letterSpacing: -0.6,
					fontFamily: "Inter_700Bold",
					color: palette.text,
				}}>
				{value}
			</Text>
			{sub ? (
				<Text
					numberOfLines={1}
					style={{
						marginTop: 2,
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
					}}>
					{sub}
				</Text>
			) : null}
		</>
	);
	const tileStyle = {
		flex: 1,
		minHeight: 112,
		padding: 14,
		borderRadius: 12,
		borderWidth: 1,
		borderColor: palette.border,
		backgroundColor: palette.cardBackground,
	};
	if (!onPress) return <View style={tileStyle}>{content}</View>;
	return (
		<PressableScale
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={`${label} : ${value}`}
			style={tileStyle}>
			{content}
		</PressableScale>
	);
};

/** Grille de tuiles sur deux colonnes. */
export const StatGrid = ({ tiles }) => {
	const rows = [];
	for (let i = 0; i < tiles.length; i += 2) rows.push(tiles.slice(i, i + 2));
	return (
		<View style={{ gap: 12 }}>
			{rows.map((row, r) => (
				<View key={r} style={{ flexDirection: "row", gap: 12 }}>
					{row.map((tile) => (
						<StatTile key={tile.label} {...tile} />
					))}
					{row.length === 1 && <View style={{ flex: 1 }} />}
				</View>
			))}
		</View>
	);
};

/** Contrôle segmenté iOS pour la période. */
export const PeriodControl = ({ value, onChange }) => {
	const palette = usePalette();
	return (
		<View
			accessibilityRole='tablist'
			style={{
				flexDirection: "row",
				padding: 2,
				borderRadius: 9,
				backgroundColor: palette.muted20,
			}}>
			{PERIODS.map(({ key, label }) => {
				const active = value === key;
				return (
					<PressableScale
						key={key}
						onPress={() => onChange(key)}
						pressedScale={0.95}
						accessibilityRole='tab'
						accessibilityState={{ selected: active }}
						style={{
							flex: 1,
							height: 30,
							borderRadius: 7,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: active ? palette.cardBackground : "transparent",
							borderWidth: active ? 1 : 0,
							borderColor: palette.border,
						}}>
						<Text
							style={{
								fontSize: 13,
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
};

/** Légende compacte : trait (courbe) ou carré (barres). */
export const ChartLegend = ({ items }) => {
	const palette = usePalette();
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
			{items.map(({ color, label, bar }) => (
				<View
					key={label}
					style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<View
						style={{
							width: bar ? 10 : 14,
							height: bar ? 10 : 3,
							borderRadius: bar ? 3 : 2,
							backgroundColor: color,
						}}
					/>
					<Text style={{ fontSize: 13, color: palette.muted }}>{label}</Text>
				</View>
			))}
		</View>
	);
};

/**
 * Carte de graphique : titre, chiffre de synthèse, sélecteur de période,
 * légende puis graphique (ou état vide).
 */
export const ChartCard = ({
	title,
	headline,
	caption,
	period,
	onPeriodChange,
	legend,
	emptyLabel,
	children,
}) => {
	const palette = usePalette();
	return (
		<View
			style={{
				borderRadius: 12,
				borderWidth: 1,
				borderColor: palette.border,
				backgroundColor: palette.cardBackground,
				padding: 16,
				gap: 14,
				overflow: "hidden",
			}}>
			<View style={{ gap: 2 }}>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						letterSpacing: 0.1,
						fontFamily: "Inter_500Medium",
						color: palette.muted,
					}}>
					{title}
				</Text>
				{headline ? (
					<Text
						style={{
							fontSize: 22,
							lineHeight: 28,
							letterSpacing: -0.4,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{headline}
					</Text>
				) : null}
				{caption ? (
					<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
						{caption}
					</Text>
				) : null}
			</View>
			{onPeriodChange && (
				<PeriodControl value={period} onChange={onPeriodChange} />
			)}
			{emptyLabel ? (
				<View style={{ paddingVertical: 28, alignItems: "center" }}>
					<Text style={{ fontSize: 15, lineHeight: 21, color: palette.muted }}>
						{emptyLabel}
					</Text>
				</View>
			) : (
				<>
					{legend && <ChartLegend items={legend} />}
					{children}
				</>
			)}
		</View>
	);
};

const sumValues = (data) => data.reduce((acc, d) => acc + (d.value || 0), 0);
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Résumé chiffré d'une courbe missions / candidatures. */
export const trendSummary = (data, data2) => {
	const missions = sumValues(data);
	const apps = sumValues(data2);
	return {
		headline: plural(missions, "mission"),
		caption: `${plural(apps, "candidature")} sur la période`,
	};
};

/** Courbe missions (violet, aire) + candidatures (gris). */
export const TrendChart = ({ data, data2 }) => {
	const palette = usePalette();
	return (
		<LineChart
			data={data}
			data2={data2}
			width={CHART_WIDTH}
			height={170}
			spacing={CHART_WIDTH / (data.length + 1)}
			initialSpacing={12}
			color1={palette.tint}
			color2={palette.muted}
			thickness1={2.5}
			thickness2={2}
			areaChart
			startFillColor1={palette.tint}
			endFillColor1={palette.tint}
			startOpacity1={0.18}
			endOpacity1={0}
			startFillColor2={palette.cardBackground}
			endFillColor2={palette.cardBackground}
			startOpacity2={0}
			endOpacity2={0}
			rulesType='solid'
			rulesColor={palette.border}
			yAxisThickness={0}
			yAxisLabelWidth={Y_AXIS_WIDTH}
			xAxisColor={palette.border}
			yAxisTextStyle={{ color: palette.muted, fontSize: 11 }}
			xAxisLabelTextStyle={{ color: palette.muted, fontSize: 11 }}
			dataPointsColor1={palette.tint}
			dataPointsColor2={palette.muted}
			dataPointsRadius={3}
			noOfSections={4}
			maxValue={Math.max(
				...data.map((d) => d.value),
				...data2.map((d) => d.value),
				4,
			)}
			isAnimated
			animationDuration={600}
			curved
		/>
	);
};

export const TREND_LEGEND = (palette) => [
	{ color: palette.tint, label: "Missions" },
	{ color: palette.muted, label: "Candidatures" },
];

/** Barres par poste (missions) + ligne des candidatures, info-bulle au toucher. */
export const CategoryChart = ({ chartData }) => {
	const palette = usePalette();
	const barData = chartData.barData.map((d) => ({
		...d,
		frontColor: palette.tint,
	}));
	return (
		<BarChart
			data={barData}
			showLine
			lineData={chartData.lineData}
			lineConfig={{
				color: palette.muted,
				thickness: 2,
				curved: false,
				dataPointsColor: palette.muted,
				dataPointsRadius: 4,
				dataPointsWidth: 4,
				shiftY: 0,
			}}
			height={190}
			width={CHART_WIDTH}
			barWidth={24}
			spacing={20}
			initialSpacing={12}
			barBorderTopLeftRadius={6}
			barBorderTopRightRadius={6}
			rulesType='solid'
			rulesColor={palette.border}
			yAxisThickness={0}
			yAxisLabelWidth={Y_AXIS_WIDTH}
			xAxisColor={palette.border}
			yAxisTextStyle={{ color: palette.muted, fontSize: 11 }}
			xAxisLabelTextStyle={{ color: palette.muted, fontSize: 11 }}
			noOfSections={4}
			maxValue={Math.max(
				...chartData.barData.map((d) => d.value),
				...chartData.lineData.map((d) => d.value),
				4,
			)}
			isAnimated
			animationDuration={500}
			renderTooltip={(item) => (
				<View
					style={{
						backgroundColor: palette.text,
						paddingHorizontal: 8,
						paddingVertical: 4,
						borderRadius: 6,
						marginBottom: 4,
					}}>
					<Text
						style={{
							color: palette.background,
							fontSize: 12,
							fontFamily: "Inter_600SemiBold",
						}}>
						{plural(item.value, "mission")} · {item.pct} %
					</Text>
				</View>
			)}
		/>
	);
};

export const CATEGORY_LEGEND = (palette) => [
	{ color: palette.tint, label: "Missions", bar: true },
	{ color: palette.muted, label: "Candidatures" },
];

/** Classement des agents les plus recrutés, en liste groupée. */
export const TopAgentsList = ({ agents }) => {
	const palette = usePalette();
	return (
		<View
			style={{
				borderRadius: 12,
				borderWidth: 1,
				borderColor: palette.border,
				backgroundColor: palette.cardBackground,
				overflow: "hidden",
			}}>
			{agents.map((agent, idx) => (
				<View key={agent.id ?? idx}>
					{idx > 0 && (
						<View
							style={{
								height: 1,
								marginLeft: 92,
								backgroundColor: palette.border,
							}}
						/>
					)}
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							paddingVertical: 12,
							paddingHorizontal: 16,
						}}>
						<Text
							style={{
								width: 20,
								textAlign: "center",
								fontSize: 15,
								fontFamily: "Inter_600SemiBold",
								color: idx === 0 ? palette.warning : palette.muted,
							}}>
							{idx + 1}
						</Text>
						{agent.avatar_url ? (
							<Image
								source={{ uri: agent.avatar_url }}
								style={{ width: 40, height: 40, borderRadius: 20 }}
							/>
						) : (
							<View
								style={{
									width: 40,
									height: 40,
									borderRadius: 20,
									backgroundColor: palette.tint20,
									alignItems: "center",
									justifyContent: "center",
								}}>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.tint,
									}}>
									{(agent.firstname?.[0] ?? "?").toUpperCase()}
								</Text>
							</View>
						)}
						<Text
							numberOfLines={1}
							style={{
								flex: 1,
								fontSize: 16,
								lineHeight: 21,
								fontFamily: "Inter_500Medium",
								color: palette.text,
							}}>
							{agent.firstname ?? ""} {agent.lastname ?? ""}
						</Text>
						<Text style={{ fontSize: 15, color: palette.muted }}>
							<Text
								style={{
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{agent.count}
							</Text>{" "}
							contrat{agent.count > 1 ? "s" : ""}
						</Text>
					</View>
				</View>
			))}
		</View>
	);
};
