/**
 * Briques des parcours en étapes (inscription candidat / entreprise) :
 * en-tête avec progression à ressort, conteneur d'étape en fondu, barre
 * d'action fixe (Retour + action principale).
 */
import React, { useEffect } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
	FadeIn,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { ChevronLeft } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { PrimaryButton } from "@/components/FormKit";
import PressableScale from "@/components/PressableScale";
import { useKeyboardVisible } from "@/components/KeyboardAwareScrollView";

const SPRING = { duration: 400, dampingRatio: 1 };

/** « Étape 2 sur 4 », titre, sous-titre et jauge de progression. */
export const StepHeader = ({ palette, step, total, title, subtitle }) => {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(step / total);

	useEffect(() => {
		progress.value = reduceMotion
			? withTiming(step / total, { duration: 200 })
			: withSpring(step / total, SPRING);
	}, [step, total, reduceMotion]);

	const barStyle = useAnimatedStyle(() => ({
		transform: [{ scaleX: progress.value }],
	}));

	return (
		<View style={{ gap: 12 }}>
			<View
				accessibilityRole='progressbar'
				accessibilityLabel={`Étape ${step} sur ${total}`}
				accessibilityValue={{ min: 0, max: total, now: step }}
				style={{
					height: 4,
					borderRadius: 2,
					overflow: "hidden",
					backgroundColor: palette.muted20,
				}}>
				<Animated.View
					style={[
						{
							height: 4,
							width: "100%",
							borderRadius: 2,
							backgroundColor: palette.tint,
							transformOrigin: "left",
						},
						barStyle,
					]}
				/>
			</View>
			<View style={{ gap: 6 }}>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						letterSpacing: 0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.tint,
					}}>
					Étape {step} sur {total}
				</Text>
				<Text
					accessibilityRole='header'
					style={{
						fontSize: 28,
						lineHeight: 33,
						letterSpacing: -0.6,
						fontFamily: "Inter_700Bold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{subtitle ? (
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
						}}>
						{subtitle}
					</Text>
				) : null}
			</View>
		</View>
	);
};

/** Contenu d'une étape : fondu court à chaque changement d'étape. */
export const StepBody = ({ step, children }) => (
	<Animated.View
		key={step}
		entering={FadeIn.duration(200)}
		style={{ gap: 28 }}>
		{children}
	</Animated.View>
);

/** Barre d'action fixe : note (ce qui manque), Retour, action principale. */
export const StepFooter = ({ palette, note, onBack, ...buttonProps }) => {
	const insets = useSafeAreaInsets();
	const keyboardVisible = useKeyboardVisible();
	return (
		<View
			style={{
				paddingHorizontal: 20,
				paddingTop: 12,
				paddingBottom: keyboardVisible
					? 12
					: Math.max(insets.bottom, 16),
				gap: 8,
				backgroundColor: palette.background,
				borderTopWidth: 1,
				borderTopColor: palette.border,
			}}>
			{note ? (
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
						textAlign: "center",
					}}>
					{note}
				</Text>
			) : null}
			<View style={{ flexDirection: "row", gap: 12 }}>
				{onBack ? (
					<PressableScale
						onPress={onBack}
						accessibilityRole='button'
						accessibilityLabel='Étape précédente'
						style={{
							width: 52,
							height: 52,
							borderRadius: 12,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.cardBackground,
							borderWidth: 1,
							borderColor: palette.border,
						}}>
						<ChevronLeft size={22} color={palette.text} />
					</PressableScale>
				) : null}
				<PrimaryButton
					palette={palette}
					{...buttonProps}
					style={{ flex: 1 }}
				/>
			</View>
		</View>
	);
};
