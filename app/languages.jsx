import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import { FormSection, FieldNote, Hairline } from "@/components/FormKit";

import { Check } from "lucide-react-native";

import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const LANGUAGES = [
	{
		key: "fr",
		label: "Français",
		nativeLabel: "Français",
		flag: "🇫🇷",
		available: true,
	},
	{
		key: "en",
		label: "Anglais",
		nativeLabel: "English",
		flag: "🇬🇧",
		available: false,
	},
];

/** Ligne de langue façon Réglages iOS : drapeau, nom natif, nom en français, coche. */
const LanguageRow = ({ palette, lang, selected, onPress, last }) => {
	const disabled = !lang.available;
	return (
		<View>
			<Pressable
				onPress={onPress}
				disabled={disabled}
				accessibilityRole='radio'
				accessibilityState={{ checked: selected, disabled }}
				accessibilityLabel={`${lang.nativeLabel}${
					disabled ? ", bientôt disponible" : ""
				}`}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 60,
						paddingHorizontal: 16,
						paddingVertical: 10,
					}}>
					<Text
						style={{
							fontSize: 26,
							lineHeight: 32,
							opacity: disabled ? 0.5 : 1,
						}}>
						{lang.flag}
					</Text>
					<View style={{ flex: 1 }}>
						<Text
							style={{
								fontSize: 16,
								lineHeight: 21,
								fontFamily: selected
									? "Inter_500Medium"
									: "Inter_400Regular",
								color: disabled ? palette.muted : palette.text,
							}}>
							{lang.nativeLabel}
						</Text>
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								color: palette.muted,
							}}>
							{lang.label}
						</Text>
					</View>
					{disabled ? (
						<View
							style={{
								paddingHorizontal: 8,
								paddingVertical: 3,
								borderRadius: 999,
								backgroundColor: palette.muted20,
							}}>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									letterSpacing: 0.1,
									fontFamily: "Inter_600SemiBold",
									color: palette.muted,
								}}>
								Bientôt
							</Text>
						</View>
					) : selected ? (
						<Animated.View entering={ZoomIn.duration(180)}>
							<Check
								size={20}
								color={palette.tint}
								strokeWidth={2.5}
							/>
						</Animated.View>
					) : null}
				</View>
			</Pressable>
			{!last && <Hairline palette={palette} inset={16 + 32 + 12} />}
		</View>
	);
};

const LanguagesScreen = () => {
	const { isDark } = useTheme();
	const [selected, setSelected] = useState("fr");
	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 24,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
			}}>
			<Animated.View entering={FadeIn.duration(200)}>
				<FormSection
					palette={palette}
					title="Langue de l'application"
					footer={
						<FieldNote palette={palette}>
							D'autres langues arriveront prochainement. La langue
							change l'interface de l'application, pas le contenu
							des offres rédigées par les entreprises.
						</FieldNote>
					}>
					<View accessibilityRole='radiogroup'>
						{LANGUAGES.map((lang, index) => (
							<LanguageRow
								key={lang.key}
								palette={palette}
								lang={lang}
								selected={selected === lang.key}
								onPress={() =>
									lang.available && setSelected(lang.key)
								}
								last={index === LANGUAGES.length - 1}
							/>
						))}
					</View>
				</FormSection>
			</Animated.View>
		</ScrollView>
	);
};

export default LanguagesScreen;
