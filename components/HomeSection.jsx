/**
 * Briques communes aux sections de l'accueil candidat :
 * en-tête de section (avec « Tout voir »), état vide et squelettes.
 * Typographie et espacements alignés sur le skill wesafe-design.
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	cancelAnimation,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { ChevronRight } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const usePalette = () => {
	const { isDark } = useTheme();
	return isDark ? Colors.dark : Colors.light;
};

/**
 * En-tête de section : pastille d'icône colorée (accent = clé de token : "tint", "warning"…),
 * titre, action « Tout voir › » à droite et ligne de contexte optionnelle.
 */
export const SectionHeader = ({
	title,
	icon: IconCmp,
	accent = "tint",
	subtitle,
	actionLabel = "Tout voir",
	onAction,
}) => {
	const palette = usePalette();
	return (
		<View style={{ gap: 4 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				{IconCmp && (
					<View
						style={{
							width: 30,
							height: 30,
							borderRadius: 8,
							backgroundColor: palette[`${accent}20`],
							alignItems: "center",
							justifyContent: "center",
						}}>
						<IconCmp size={16} color={palette[accent]} />
					</View>
				)}
				<Text
					accessibilityRole='header'
					style={{
						flex: 1,
						fontSize: 20,
						lineHeight: 24,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{onAction && (
					<PressableScale
						onPress={onAction}
						hitSlop={10}
						accessibilityRole='button'
						accessibilityLabel={`${actionLabel} : ${title}`}
						style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_500Medium",
								color: palette.tint,
							}}>
							{actionLabel}
						</Text>
						<ChevronRight size={16} color={palette.tint} />
					</PressableScale>
				)}
			</View>
			{subtitle ? (
				<Text
					numberOfLines={1}
					style={{
						fontSize: 13,
						lineHeight: 18,
						letterSpacing: 0.1,
						color: palette.muted,
						marginLeft: IconCmp ? 40 : 0,
					}}>
					{subtitle}
				</Text>
			) : null}
		</View>
	);
};

/** État vide en une ligne discrète, avec action optionnelle. */
export const SectionEmpty = ({ children, actionLabel, onAction }) => {
	const palette = usePalette();
	return (
		<View style={{ gap: 6, paddingVertical: 4 }}>
			<Text
				style={{
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
				}}>
				{children}
			</Text>
			{onAction && (
				<PressableScale
					onPress={onAction}
					hitSlop={10}
					accessibilityRole='button'
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 2,
						alignSelf: "flex-start",
					}}>
					<Text
						style={{
							fontSize: 15,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{actionLabel}
					</Text>
					<ChevronRight size={16} color={palette.tint} />
				</PressableScale>
			)}
		</View>
	);
};

/** Bloc de squelette qui pulse doucement (statique si « Réduire les animations »). */
export const Skeleton = ({ width, height, radius = 6, style }) => {
	const palette = usePalette();
	const reduceMotion = useReducedMotion();
	const opacity = useSharedValue(1);

	useEffect(() => {
		if (reduceMotion) return;
		opacity.value = withRepeat(withTiming(0.45, { duration: 700 }), -1, true);
		return () => cancelAnimation(opacity);
	}, [reduceMotion]);

	const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

	return (
		<Animated.View
			style={[
				{
					width,
					height,
					borderRadius: radius,
					backgroundColor: palette.muted20,
				},
				style,
				animatedStyle,
			]}
		/>
	);
};

/** Squelette au format d'une carte d'offre. */
export const JobCardSkeleton = () => {
	const palette = usePalette();
	return (
		<View
			style={{
				borderRadius: 12,
				backgroundColor: palette.cardBackground,
				borderWidth: 1,
				borderColor: palette.border,
				padding: 16,
				gap: 12,
			}}>
			<Skeleton width='60%' height={18} />
			<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
				<Skeleton width={40} height={40} radius={20} />
				<View style={{ flex: 1, gap: 6 }}>
					<Skeleton width='50%' height={14} />
					<Skeleton width='35%' height={12} />
				</View>
			</View>
			<View style={{ flexDirection: "row", gap: 8 }}>
				<Skeleton width={72} height={20} radius={10} />
				<Skeleton width={56} height={20} radius={10} />
				<Skeleton width={64} height={20} radius={10} />
			</View>
		</View>
	);
};
