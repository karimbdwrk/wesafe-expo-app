/**
 * Feuille de choix d'une catégorie de formation, groupée par famille.
 * Modal native (feuille sur iOS, plein écran sur Android).
 * Choix multiple : passer `values` (codes) et `onToggle` au lieu de `value`
 * et `onSelect`.
 */
import React from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormSection, Hairline } from "@/components/FormKit";
import { TRAINING_FAMILIES } from "@/constants/trainingRequirements";

export default function TrainingCategorySheet({
	palette,
	visible,
	categories,
	value,
	onSelect,
	values,
	onToggle,
	title = "Catégorie",
	onClose,
}) {
	const insets = useSafeAreaInsets();
	const multiple = Array.isArray(values);
	return (
		<Modal
			visible={visible}
			animationType='slide'
			presentationStyle='pageSheet'
			onRequestClose={onClose}>
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						paddingHorizontal: 20,
						paddingTop: 20,
						paddingBottom: 12,
					}}>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 22,
							lineHeight: 28,
							letterSpacing: -0.3,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{title}
					</Text>
					<Pressable
						onPress={onClose}
						hitSlop={10}
						accessibilityRole='button'
						style={({ pressed }) => ({
							opacity: pressed ? 0.5 : 1,
						})}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette.tint,
							}}>
							{multiple ? "OK" : "Fermer"}
						</Text>
					</Pressable>
				</View>
				<ScrollView
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 8,
						paddingBottom: Math.max(insets.bottom, 16) + 16,
						gap: 24,
					}}>
					{TRAINING_FAMILIES.map((family) => {
						const items = categories.filter(
							(c) => c.family === family.code,
						);
						if (!items.length) return null;
						return (
							<FormSection
								key={family.code}
								palette={palette}
								title={family.label}>
								{items.map((category, i) => {
									const selected = multiple
										? values.includes(category.code)
										: category.code === value;
									return (
										<View key={category.code}>
											<Pressable
												onPress={() =>
													multiple
														? onToggle(category)
														: onSelect(category)
												}
												accessibilityRole={
													multiple
														? "checkbox"
														: "radio"
												}
												accessibilityState={
													multiple
														? { checked: selected }
														: { selected }
												}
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
														minHeight: 48,
														paddingHorizontal: 16,
													}}>
													<Text
														style={{
															flex: 1,
															fontSize: 16,
															lineHeight: 21,
															fontFamily: selected
																? "Inter_500Medium"
																: "Inter_400Regular",
															color: palette.text,
														}}>
														{category.label}
													</Text>
													{selected ? (
														<Check
															size={20}
															color={palette.tint}
															strokeWidth={2.5}
														/>
													) : null}
												</View>
											</Pressable>
											{i < items.length - 1 && (
												<Hairline palette={palette} />
											)}
										</View>
									);
								})}
							</FormSection>
						);
					})}
				</ScrollView>
			</View>
		</Modal>
	);
}
