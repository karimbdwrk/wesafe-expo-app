/**
 * Centre d'aide au style iOS, partagé par faq (candidat) et faqpro (entreprise).
 * Chaque écran fournit ses propres questions ; ce composant gère la recherche,
 * l'ouverture des réponses et le contact.
 */
import React, { useMemo, useState, useEffect } from "react";
import { View, ScrollView, Pressable, TextInput, Linking } from "react-native";
import Animated, {
	FadeIn,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { ChevronDown, Mail, Search, SearchX, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection, FieldNote } from "@/components/FormKit";

const SUPPORT_EMAIL = "contact@wesafeapp.fr";
const SPRING = { duration: 300, dampingRatio: 1 };

// Comparaison sans accents ni casse
const normalize = (str) =>
	(str || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Chevron qui pivote à l'ouverture (ressort, ou bascule directe si animations réduites). */
const Chevron = ({ palette, open }) => {
	const reduceMotion = useReducedMotion();
	const rotation = useSharedValue(open ? 180 : 0);
	useEffect(() => {
		rotation.value = reduceMotion
			? open
				? 180
				: 0
			: withSpring(open ? 180 : 0, SPRING);
	}, [open, reduceMotion]);
	const style = useAnimatedStyle(() => ({
		transform: [{ rotate: `${rotation.value}deg` }],
	}));
	return (
		<Animated.View style={style}>
			<ChevronDown size={18} color={palette.muted} />
		</Animated.View>
	);
};

/** Question dépliable : la réponse s'affiche sous la question, dans la même carte. */
const FAQRow = ({ palette, item, open, onToggle, last }) => (
	<View>
		<Pressable
			onPress={onToggle}
			accessibilityRole='button'
			accessibilityState={{ expanded: open }}
			accessibilityHint={
				open ? "Masque la réponse" : "Affiche la réponse"
			}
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
					paddingVertical: 12,
				}}>
				<Text
					style={{
						flex: 1,
						fontSize: 16,
						lineHeight: 22,
						fontFamily: open
							? "Inter_600SemiBold"
							: "Inter_500Medium",
						color: palette.text,
					}}>
					{item.question}
				</Text>
				<Chevron palette={palette} open={open} />
			</View>
		</Pressable>
		{open && (
			<Animated.View
				entering={FadeIn.duration(180)}
				style={{
					paddingHorizontal: 16,
					paddingBottom: 16,
					marginTop: -4,
				}}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 22,
						color: palette.muted,
					}}>
					{item.answer}
				</Text>
			</Animated.View>
		)}
		{!last && (
			<View
				style={{
					height: 1,
					marginLeft: 16,
					backgroundColor: palette.border,
				}}
			/>
		)}
	</View>
);

/** Champ de recherche façon iOS. */
const SearchField = ({ palette, value, onChangeText }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 8,
			height: 40,
			paddingHorizontal: 10,
			borderRadius: 10,
			backgroundColor: palette.muted20,
		}}>
		<Search size={17} color={palette.muted} />
		<TextInput
			value={value}
			onChangeText={onChangeText}
			placeholder='Rechercher une question'
			placeholderTextColor={palette.muted}
			autoCorrect={false}
			returnKeyType='search'
			accessibilityLabel='Rechercher une question'
			style={{
				flex: 1,
				paddingVertical: 0,
				fontSize: 16,
				fontFamily: "Inter_400Regular",
				color: palette.text,
			}}
		/>
		{value.length > 0 && (
			<Pressable
				onPress={() => onChangeText("")}
				hitSlop={12}
				accessibilityRole='button'
				accessibilityLabel='Effacer la recherche'
				style={({ pressed }) => ({
					width: 18,
					height: 18,
					borderRadius: 9,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.muted50,
					opacity: pressed ? 0.6 : 1,
				})}>
				<X size={11} color={palette.cardBackground} strokeWidth={3} />
			</Pressable>
		)}
	</View>
);

const FAQView = ({ palette, data, intro, contactNote }) => {
	const [query, setQuery] = useState("");
	const [expandedItems, setExpandedItems] = useState([]);

	const toggleItem = (id) => {
		setExpandedItems((prev) =>
			prev.includes(id)
				? prev.filter((item) => item !== id)
				: [...prev, id],
		);
	};

	// Filtre sur la question et la réponse ; les catégories vides disparaissent
	const sections = useMemo(() => {
		const q = normalize(query.trim());
		if (!q) return data;
		return data
			.map((cat) => ({
				...cat,
				questions: cat.questions.filter(
					(item) =>
						normalize(item.question).includes(q) ||
						normalize(item.answer).includes(q),
				),
			}))
			.filter((cat) => cat.questions.length > 0);
	}, [data, query]);

	const isSearching = query.trim().length > 0;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			keyboardShouldPersistTaps='handled'
			keyboardDismissMode='on-drag'
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: 48,
				gap: 28,
			}}>
			<View style={{ gap: 12 }}>
				<SearchField
					palette={palette}
					value={query}
					onChangeText={setQuery}
				/>
				{intro && !isSearching ? (
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							marginHorizontal: 4,
						}}>
						{intro}
					</Text>
				) : null}
			</View>

			{sections.length === 0 ? (
				<View style={{ alignItems: "center", paddingTop: 24, gap: 8 }}>
					<SearchX size={32} color={palette.muted} />
					<Text
						style={{
							fontSize: 17,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						Aucun résultat
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						Aucune question ne correspond à « {query.trim()} ».
					</Text>
				</View>
			) : (
				sections.map((cat) => (
					<FormSection
						key={cat.id}
						palette={palette}
						title={cat.category}>
						{cat.questions.map((item, i) => (
							<FAQRow
								key={item.id}
								palette={palette}
								item={item}
								// Pendant une recherche, les réponses trouvées sont ouvertes
								open={
									isSearching ||
									expandedItems.includes(item.id)
								}
								onToggle={() => toggleItem(item.id)}
								last={i === cat.questions.length - 1}
							/>
						))}
					</FormSection>
				))
			)}

			{/* Contact */}
			<FormSection
				palette={palette}
				title='Vous ne trouvez pas de réponse ?'
				footer={
					contactNote ? (
						<FieldNote palette={palette}>{contactNote}</FieldNote>
					) : null
				}>
				<Pressable
					onPress={() =>
						Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(
							() => {},
						)
					}
					accessibilityRole='link'
					accessibilityLabel={`Écrire à ${SUPPORT_EMAIL}`}
					style={({ pressed }) => ({
						backgroundColor: pressed
							? palette.muted20
							: "transparent",
					})}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							minHeight: 52,
							paddingHorizontal: 16,
							paddingVertical: 8,
						}}>
						<View
							style={{
								width: 30,
								height: 30,
								borderRadius: 8,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint20,
							}}>
							<Mail size={17} color={palette.tint} />
						</View>
						<View style={{ flex: 1 }}>
							<Text
								style={{
									fontSize: 16,
									lineHeight: 21,
									color: palette.text,
								}}>
								Écrire au support
							</Text>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								{SUPPORT_EMAIL}
							</Text>
						</View>
					</View>
				</Pressable>
			</FormSection>
		</ScrollView>
	);
};

export default FAQView;
