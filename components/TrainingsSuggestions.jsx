/**
 * Section « Formations » de l'accueil candidat :
 * - recyclages à prévoir (carte CNAPS, SSIAP, SST… qui expire bientôt) ;
 * - carrousel des prochaines sessions, celles près de chez le candidat d'abord ;
 * - état vide qui renvoie au catalogue (la section reste toujours visible) ;
 * - candidat débutant : carte « Démarrer dans la sécurité » (APS, SSIAP 1, SST)
 *   et formations d'entrée dans le métier en tête du carrousel.
 */
import React, { useCallback, useMemo, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	ChevronRight,
	GraduationCap,
	RefreshCw,
	Sprout,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import {
	SectionEmpty,
	SectionHeader,
	Skeleton,
} from "@/components/HomeSection";
import TrainingCard from "@/components/TrainingCard";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { fetchPublicTrainings } from "@/utils/publicTrainings";
import {
	departmentName,
	fetchRenewalAlerts,
	getCandidateArea,
	sortByProximity,
} from "@/utils/candidateTrainings";
import { BEGINNER_TRAINING_CATEGORIES } from "@/utils/profileCompletion";
import { Hairline } from "@/components/FormKit";

const MAX_CARDS = 6;
const MAX_ALERTS = 2;
// Marge horizontale de l'accueil : le carrousel déborde jusqu'aux bords
const PAGE_PADDING = 20;

const TRAININGS_TAB = "/tabs/(tabs)/tab4";

const formatDate = (d) =>
	d.toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

/** Bandeau « Recyclage à prévoir » : ouvre le catalogue filtré (aussi dans « Mes formations »). */
export const RenewalBanner = ({
	palette,
	alert,
	categoryLabel,
	sessionsCount,
	onPress,
}) => {
	const accent = alert.expired ? palette.danger : palette.warning;
	const when = alert.expired
		? `a expiré le ${formatDate(alert.expiresAt)}`
		: `expire le ${formatDate(alert.expiresAt)}`;
	const plural = sessionsCount > 1 ? "s" : "";
	const action = (
		sessionsCount > 0
			? [
					`${sessionsCount} formation${plural}`,
					categoryLabel,
					`disponible${plural}`,
				]
			: ["Trouver une formation", categoryLabel]
	)
		.filter(Boolean)
		.join(" ");

	return (
		<PressableScale
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={`Votre ${alert.noun} ${alert.label} ${when}. ${action}`}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					padding: 14,
					borderRadius: 12,
					borderCurve: "continuous",
					backgroundColor: alert.expired ? palette.danger20 : palette.warning20,
				}}>
				<View
					style={{
						width: 36,
						height: 36,
						borderRadius: 18,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: accent,
					}}>
					<RefreshCw size={18} color='#FFFFFF' strokeWidth={2.25} />
				</View>
				<View style={{ flex: 1, gap: 2 }}>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 20,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						Votre {alert.noun} {alert.label} {when}
					</Text>
					<Text
						numberOfLines={1}
						style={{
							fontSize: 14,
							lineHeight: 19,
							color: palette.muted,
						}}>
						{action}
					</Text>
				</View>
				<ChevronRight size={18} color={palette.muted} />
			</View>
		</PressableScale>
	);
};

/** Débutant : les trois formations pour entrer dans le métier. */
const BeginnerCard = ({ palette, trainings, onOpenCategory }) => (
	<View
		style={{
			borderRadius: 12,
			borderCurve: "continuous",
			backgroundColor: palette.success20,
			overflow: "hidden",
		}}>
		<View style={{ flexDirection: "row", gap: 12, padding: 14 }}>
			<View
				style={{
					width: 36,
					height: 36,
					borderRadius: 18,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.success,
				}}>
				<Sprout size={18} color='#FFFFFF' strokeWidth={2.25} />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 20,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					Démarrer dans la sécurité
				</Text>
				<Text style={{ fontSize: 14, lineHeight: 19, color: palette.muted }}>
					Ces formations vous permettent d'obtenir votre carte professionnelle
					et de postuler aux offres.
				</Text>
			</View>
		</View>
		{BEGINNER_TRAINING_CATEGORIES.map((c) => {
			const count = trainings.filter((t) => t.category_code === c.code).length;
			return (
				<View key={c.code}>
					<Hairline palette={palette} inset={14} />
					<PressableScale
						onPress={() => onOpenCategory(c.code)}
						accessibilityRole='button'
						accessibilityLabel={c.label}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								minHeight: 48,
								paddingHorizontal: 14,
							}}>
							<Text
								style={{
									flex: 1,
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_500Medium",
									color: palette.text,
								}}>
								{c.label}
							</Text>
							<Text style={{ fontSize: 14, color: palette.muted }}>
								{count > 0
									? `${count} session${count > 1 ? "s" : ""}`
									: "Voir"}
							</Text>
							<ChevronRight size={18} color={palette.muted} />
						</View>
					</PressableScale>
				</View>
			);
		})}
	</View>
);

export default function TrainingsSuggestions() {
	const router = useRouter();
	const { accessToken, user, userProfile } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { width } = useWindowDimensions();
	const { byCode } = useTrainingCategories(accessToken);

	const [trainings, setTrainings] = useState([]);
	const [alerts, setAlerts] = useState([]);
	const [loading, setLoading] = useState(true);

	const area = useMemo(
		() => getCandidateArea(userProfile),
		[
			userProfile?.department_code,
			userProfile?.region_code,
			userProfile?.postcode,
		],
	);

	useFocusEffect(
		useCallback(() => {
			if (!accessToken) return;
			let active = true;
			Promise.all([
				fetchPublicTrainings(accessToken).catch((e) => {
					console.warn("Formations de l'accueil :", e);
					return [];
				}),
				fetchRenewalAlerts(accessToken, user?.id).catch((e) => {
					console.warn("Recyclages de l'accueil :", e);
					return [];
				}),
			]).then(([list, renewals]) => {
				if (!active) return;
				setTrainings(list);
				setAlerts(renewals.slice(0, MAX_ALERTS));
				setLoading(false);
			});
			return () => {
				active = false;
			};
		}, [accessToken, user?.id]),
	);

	const isBeginner = !!userProfile?.is_beginner;
	const ranked = useMemo(() => {
		const sorted = sortByProximity(trainings, area);
		if (!isBeginner) return sorted.slice(0, MAX_CARDS);
		// Débutant : formations d'entrée dans le métier d'abord (tri stable)
		const entry = new Set(BEGINNER_TRAINING_CATEGORIES.map((c) => c.code));
		return [
			...sorted.filter((t) => entry.has(t.category_code)),
			...sorted.filter((t) => !entry.has(t.category_code)),
		].slice(0, MAX_CARDS);
	}, [trainings, area, isBeginner]);
	const nearby = ranked.length > 0 && ranked[0].proximity === 0;
	const subtitle =
		nearby && area.department
			? `Près de chez vous · ${departmentName(area.department) || area.department}`
			: "Prochaines sessions des centres partenaires";

	const cardWidth = Math.min(width - PAGE_PADDING * 2 - 36, 340);

	const openTraining = (id) =>
		router.push({ pathname: "/training", params: { id } });

	return (
		<View style={{ gap: 12, width: "100%" }}>
			<SectionHeader
				title='Formations'
				icon={GraduationCap}
				subtitle={loading ? null : subtitle}
				onAction={() => router.navigate(TRAININGS_TAB)}
			/>

			{isBeginner ? (
				<Animated.View entering={FadeIn.duration(200)}>
					<BeginnerCard
						palette={palette}
						trainings={trainings}
						onOpenCategory={(category) =>
							router.push({ pathname: "/trainings", params: { category } })
						}
					/>
				</Animated.View>
			) : null}

			{alerts.map((a) => (
				<Animated.View key={a.key} entering={FadeIn.duration(200)}>
					<RenewalBanner
						palette={palette}
						alert={a}
						categoryLabel={byCode[a.categoryCode]?.label}
						sessionsCount={
							trainings.filter((t) => t.category_code === a.categoryCode).length
						}
						onPress={() =>
							router.push({
								pathname: "/trainings",
								params: { category: a.categoryCode },
							})
						}
					/>
				</Animated.View>
			))}

			{loading ? (
				<Skeleton width='100%' height={150} radius={12} />
			) : ranked.length === 0 ? (
				<SectionEmpty
					actionLabel='Voir le catalogue'
					onAction={() => router.navigate(TRAININGS_TAB)}>
					SSIAP, SST, APS, recyclages… Retrouvez les formations des centres
					partenaires et réservez votre place.
				</SectionEmpty>
			) : (
				<Animated.View entering={FadeIn.duration(200)}>
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						decelerationRate='fast'
						snapToInterval={cardWidth + 12}
						snapToAlignment='start'
						style={{ marginHorizontal: -PAGE_PADDING }}
						contentContainerStyle={{
							paddingHorizontal: PAGE_PADDING,
							gap: 12,
						}}>
						{ranked.map((t) => (
							<View key={t.id} style={{ width: cardWidth }}>
								<TrainingCard
									fill
									palette={palette}
									training={t}
									categoryLabel={byCode[t.category_code]?.label || ""}
									onPress={() => openTraining(t.id)}
								/>
							</View>
						))}
					</ScrollView>
				</Animated.View>
			)}
		</View>
	);
}
