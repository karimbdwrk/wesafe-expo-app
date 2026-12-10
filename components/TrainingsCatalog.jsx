/**
 * Catalogue des formations (côté candidat) : recherche, filtre par catégorie,
 * formations ayant au moins une session ouverte, par date de session.
 * Affiché dans l'onglet « Formations » et dans l'écran /trainings
 * (liens du site, filtre de catégorie passé en paramètre).
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	RefreshControl,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import { ChevronDown, GraduationCap, Search, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import TrainingCard from "@/components/TrainingCard";
import TrainingCategorySheet from "@/components/TrainingCategorySheet";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { fetchPublicTrainings } from "@/utils/publicTrainings";

const normalize = (v = "") =>
	v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function TrainingsCatalog({
	initialCategory = null,
	inTab = false,
}) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { categories, byCode } = useTrainingCategories(accessToken);

	const [trainings, setTrainings] = useState([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [query, setQuery] = useState("");
	const [categoryCode, setCategoryCode] = useState(initialCategory);
	const [sheetOpen, setSheetOpen] = useState(false);

	const load = useCallback(async () => {
		if (!accessToken) return;
		try {
			setError(false);
			setTrainings(
				await fetchPublicTrainings(accessToken, { categoryCode }),
			);
		} catch (e) {
			console.error("Catalogue des formations :", e);
			setError(true);
		} finally {
			setLoading(false);
		}
	}, [accessToken, categoryCode]);

	useEffect(() => {
		setLoading(true);
		load();
	}, [load]);

	const visible = useMemo(() => {
		const q = normalize(query.trim());
		if (!q) return trainings;
		return trainings.filter((t) =>
			normalize(
				[
					t.title,
					t.training_centers?.name,
					t.city,
					t.training_centers?.city,
					byCode[t.category_code]?.label,
				].join(" "),
			).includes(q),
		);
	}, [trainings, query, byCode]);

	const category = byCode[categoryCode];

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			{/* Recherche + filtre */}
			<View
				style={{
					paddingHorizontal: 20,
					paddingTop: 12,
					paddingBottom: 8,
					gap: 10,
				}}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
						height: 44,
						paddingHorizontal: 12,
						borderRadius: 10,
						backgroundColor: palette.muted20,
					}}>
					<Search size={18} color={palette.muted} />
					<TextInput
						value={query}
						onChangeText={setQuery}
						placeholder='Formation, centre, ville'
						placeholderTextColor={palette.muted}
						returnKeyType='search'
						autoCorrect={false}
						accessibilityLabel='Rechercher une formation'
						style={{
							flex: 1,
							fontSize: 16,
							fontFamily: "Inter_400Regular",
							color: palette.text,
						}}
					/>
					{query ? (
						<Pressable
							onPress={() => setQuery("")}
							hitSlop={10}
							accessibilityRole='button'
							accessibilityLabel='Effacer la recherche'>
							<X size={18} color={palette.muted} />
						</Pressable>
					) : null}
				</View>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<Pressable
						onPress={() => setSheetOpen(true)}
						accessibilityRole='button'
						accessibilityLabel={`Catégorie : ${category?.label || "toutes"}`}
						style={({ pressed }) => ({
							opacity: pressed ? 0.6 : 1,
							flexShrink: 1,
						})}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 4,
								height: 32,
								paddingHorizontal: 12,
								borderRadius: 999,
								backgroundColor: category
									? palette.tint20
									: palette.muted20,
							}}>
							<Text
								numberOfLines={1}
								style={{
									flexShrink: 1,
									fontSize: 14,
									fontFamily: "Inter_500Medium",
									color: category
										? palette.tint
										: palette.text,
								}}>
								{category?.label || "Toutes les catégories"}
							</Text>
							<ChevronDown
								size={16}
								color={category ? palette.tint : palette.muted}
							/>
						</View>
					</Pressable>
					{category ? (
						<Pressable
							onPress={() => setCategoryCode(null)}
							accessibilityRole='button'
							accessibilityLabel='Retirer le filtre de catégorie'
							style={({ pressed }) => ({
								opacity: pressed ? 0.6 : 1,
							})}>
							<View
								style={{
									width: 32,
									height: 32,
									borderRadius: 16,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.muted20,
								}}>
								<X size={16} color={palette.muted} />
							</View>
						</Pressable>
					) : null}
				</View>
			</View>

			<ScrollView
				keyboardShouldPersistTaps='handled'
				keyboardDismissMode='on-drag'
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 8,
					// Dans un onglet, la barre du bas gère déjà la zone sûre
					paddingBottom: inTab ? 24 : Math.max(insets.bottom, 16) + 24,
					gap: 12,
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
				{loading ? (
					<ActivityIndicator
						color={palette.tint}
						style={{ marginTop: 48 }}
					/>
				) : error ? (
					<Text
						style={{
							marginTop: 48,
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						Impossible de charger les formations. Tirez pour
						réessayer.
					</Text>
				) : !visible.length ? (
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{
							alignItems: "center",
							gap: 10,
							paddingTop: 48,
						}}>
						<View
							style={{
								width: 56,
								height: 56,
								borderRadius: 28,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.muted20,
							}}>
							<GraduationCap size={26} color={palette.muted} />
						</View>
						<Text
							style={{
								fontSize: 17,
								lineHeight: 22,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
								textAlign: "center",
							}}>
							Aucune formation disponible
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
								paddingHorizontal: 24,
							}}>
							{query || category
								? "Essayez une autre recherche ou une autre catégorie."
								: "Les centres publient régulièrement de nouvelles sessions : revenez bientôt."}
						</Text>
					</Animated.View>
				) : (
					visible.map((t) => (
						<Animated.View
							key={t.id}
							entering={FadeIn.duration(200)}>
							<TrainingCard
								palette={palette}
								training={t}
								categoryLabel={
									byCode[t.category_code]?.label || ""
								}
								onPress={() =>
									router.push({
										pathname: "/training",
										params: { id: t.id },
									})
								}
							/>
						</Animated.View>
					))
				)}
			</ScrollView>

			<TrainingCategorySheet
				palette={palette}
				visible={sheetOpen}
				categories={categories}
				value={categoryCode}
				onSelect={(c) => {
					setCategoryCode(c.code);
					setSheetOpen(false);
				}}
				onClose={() => setSheetOpen(false)}
			/>
		</View>
	);
}
