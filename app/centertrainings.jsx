/**
 * Catalogue du centre (« Mes formations ») : formations publiées, brouillons
 * et archivées, avec leur visibilité réelle et leurs prochaines sessions.
 */
import React, { useCallback, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import { BookOpen, CalendarDays, Plus } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { PrimaryButton } from "@/components/FormKit";
import { SegmentedControl } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	formatPrice,
	formatSessionDates,
	getTrainingVisibility,
	getUpcomingSessions,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";

const FILTERS = [
	{ key: "published", label: "Publiées" },
	{ key: "draft", label: "Brouillons" },
	{ key: "archived", label: "Archivées" },
];

const EMPTY = {
	published: "Aucune formation publiée.",
	draft: "Aucun brouillon.",
	archived: "Aucune formation archivée.",
};

const TrainingCard = ({
	palette,
	training,
	visibility,
	categoryLabel,
	onPress,
}) => {
	const vis = getTrainingVisibility(training, visibility);
	const upcoming = getUpcomingSessions(training.training_sessions);
	const next = upcoming[0];
	return (
		<PressableScale onPress={onPress} accessibilityRole='button'>
			<View
				style={{
					borderRadius: 12,
					borderCurve: "continuous",
					padding: 16,
					gap: 10,
					backgroundColor: palette.cardBackground,
					borderWidth: 1,
					borderColor: palette.border,
				}}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "flex-start",
						gap: 12,
					}}>
					<View style={{ flex: 1, gap: 2 }}>
						<Text
							numberOfLines={1}
							style={{
								fontSize: 12,
								lineHeight: 16,
								letterSpacing: 0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.tint,
							}}>
							{categoryLabel}
						</Text>
						<Text
							numberOfLines={2}
							style={{
								fontSize: 17,
								lineHeight: 22,
								letterSpacing: -0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							{training.title}
						</Text>
					</View>
					<View
						style={{
							paddingHorizontal: 8,
							paddingVertical: 3,
							borderRadius: 999,
							backgroundColor: palette[`${vis.tone}20`],
						}}>
						<Text
							style={{
								fontSize: 12,
								lineHeight: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette[vis.tone],
							}}>
							{vis.label}
						</Text>
					</View>
				</View>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 6,
					}}>
					<CalendarDays size={14} color={palette.muted} />
					<Text
						numberOfLines={1}
						style={{
							flex: 1,
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
							fontVariant: ["tabular-nums"],
						}}>
						{next
							? `${formatSessionDates(next.start_date, next.end_date)} · ${next.seats_taken}/${next.capacity} places${
									upcoming.length > 1
										? ` · +${upcoming.length - 1}`
										: ""
								}`
							: "Aucune session à venir"}
					</Text>
					{training.price_cents != null ? (
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								fontFamily: "Inter_500Medium",
								color: palette.text,
							}}>
							{formatPrice(training.price_cents)}
						</Text>
					) : null}
				</View>
				{vis.tone === "warning" ? (
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.warning,
						}}>
						{vis.message}
					</Text>
				) : null}
			</View>
		</PressableScale>
	);
};

export default function CenterTrainings() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [trainings, setTrainings] = useState([]);
	const [visibility, setVisibility] = useState({});
	const [filter, setFilter] = useState("published");
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const firstLoad = useRef(true);

	const load = useCallback(async () => {
		if (!accessToken || !user?.id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const [listRes, visRes] = await Promise.all([
				supabase
					.from("trainings")
					.select(
						"id, title, category_code, status, price_cents, updated_at, training_sessions(id, start_date, end_date, capacity, seats_taken, status)",
					)
					.eq("center_id", user.id)
					.order("updated_at", { ascending: false }),
				supabase.rpc("center_training_visibility"),
			]);
			if (listRes.error) throw listRes.error;
			if (visRes.error) console.warn("Visibilité :", visRes.error);
			const list = listRes.data || [];
			setTrainings(list);
			setVisibility(
				Object.fromEntries(
					(visRes.data || []).map((v) => [v.training_id, v]),
				),
			);
			// Premier chargement : ouvrir l'onglet qui a du contenu
			if (firstLoad.current) {
				firstLoad.current = false;
				if (
					!list.some((t) => t.status === "published") &&
					list.some((t) => t.status === "draft")
				)
					setFilter("draft");
			}
		} catch (e) {
			console.error("Catalogue du centre :", e);
			toast.error("Impossible de charger vos formations");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const visible = trainings.filter((t) => t.status === filter);
	const create = () => router.push("/trainingform");

	return (
		<>
			<Stack.Screen
				options={{
					headerRight: () => (
						<Pressable
							onPress={create}
							hitSlop={10}
							accessibilityRole='button'
							accessibilityLabel='Nouvelle formation'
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
					gap: 16,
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
				{trainings.length ? (
					<SegmentedControl
						palette={palette}
						options={FILTERS.map((f) => {
							const n = trainings.filter(
								(t) => t.status === f.key,
							).length;
							return {
								...f,
								label: n ? `${f.label} (${n})` : f.label,
							};
						})}
						value={filter}
						onChange={setFilter}
					/>
				) : null}

				{loaded && !trainings.length ? (
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{
							alignItems: "center",
							gap: 12,
							paddingTop: 48,
						}}>
						<View
							style={{
								width: 64,
								height: 64,
								borderRadius: 32,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint20,
							}}>
							<BookOpen size={28} color={palette.tint} />
						</View>
						<Text
							style={{
								fontSize: 20,
								lineHeight: 25,
								letterSpacing: -0.2,
								fontFamily: "Inter_700Bold",
								color: palette.text,
								textAlign: "center",
							}}>
							Créez votre première formation
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
								paddingHorizontal: 16,
							}}>
							Préparez-la en brouillon, ajoutez vos sessions, puis
							publiez-la dès que votre centre est vérifié.
						</Text>
						<PrimaryButton
							palette={palette}
							label='Nouvelle formation'
							onPress={create}
							style={{ alignSelf: "stretch", marginTop: 8 }}
						/>
					</Animated.View>
				) : null}

				{trainings.length > 0 && !visible.length ? (
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
							paddingTop: 32,
						}}>
						{EMPTY[filter]}
					</Text>
				) : null}

				{visible.map((t) => (
					<Animated.View key={t.id} entering={FadeIn.duration(200)}>
						<TrainingCard
							palette={palette}
							training={t}
							visibility={visibility[t.id]}
							categoryLabel={
								byCode[t.category_code]?.label ||
								t.category_code
							}
							onPress={() =>
								router.push({
									pathname: "/centertraining",
									params: { id: t.id },
								})
							}
						/>
					</Animated.View>
				))}
			</ScrollView>
		</>
	);
}
