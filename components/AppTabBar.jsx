/**
 * Barre d'onglets façon iOS : fond de carte, filet supérieur, icône + libellé,
 * teinte violette sur l'onglet actif. Côté pro, le bouton de publication est
 * intégré au centre de la barre (au lieu de flotter par-dessus).
 * `hiddenRoutes` masque des onglets selon le rôle (ex. centre de formation) ;
 * avec un seul onglet restant, la barre n'est pas affichée.
 */
import React from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Plus } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const BAR_HEIGHT = 50;

/** Un onglet : petit rebond de l'icône à la sélection. */
const TabItem = ({
	palette,
	route,
	options,
	focused,
	onPress,
	onLongPress,
}) => {
	const reduceMotion = useReducedMotion();
	const scale = useSharedValue(1);
	const iconStyle = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));
	// Couleur active propre à l'onglet (ex. orange Last Minute), sinon violet
	const color = focused
		? options.tabBarActiveTintColor || palette.tint
		: palette.muted;
	const label = options.title ?? route.name;

	return (
		<Pressable
			onPress={() => {
				if (!focused && !reduceMotion) {
					scale.value = withSequence(
						withSpring(0.86, { duration: 120, dampingRatio: 1 }),
						withSpring(1, { duration: 320, dampingRatio: 0.6 }),
					);
				}
				onPress();
			}}
			onLongPress={onLongPress}
			accessibilityRole='tab'
			accessibilityState={{ selected: focused }}
			accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
			style={{
				flex: 1,
				alignItems: "center",
				justifyContent: "center",
				gap: 3,
				height: BAR_HEIGHT,
			}}>
			<Animated.View style={iconStyle}>
				{options.tabBarIcon?.({
					focused,
					color,
					size: 24,
				})}
			</Animated.View>
			<Text
				numberOfLines={1}
				maxFontSizeMultiplier={1.3}
				style={{
					fontSize: 11,
					lineHeight: 13,
					letterSpacing: 0.1,
					fontFamily: focused
						? "Inter_600SemiBold"
						: "Inter_500Medium",
					color,
				}}>
				{label}
			</Text>
		</Pressable>
	);
};

/** Bouton central (publication d'offre côté pro). */
const CenterAction = ({ palette, enabled, onPress, label }) => (
	<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
		<PressableScale
			onPress={onPress}
			pressedScale={0.9}
			accessibilityRole='button'
			accessibilityLabel={label}
			accessibilityState={{ disabled: !enabled }}
			style={{
				width: 52,
				height: 40,
				borderRadius: 14,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: enabled ? palette.tint : palette.muted50,
			}}>
			<Plus size={24} color='#FFFFFF' strokeWidth={2.5} />
		</PressableScale>
	</View>
);

export default function AppTabBar({
	state,
	descriptors,
	// expo-router 58 : `emitter` + `navigateToTab(route.key)` ;
	// anciennes versions de react-navigation : `navigation`
	emitter,
	navigateToTab,
	navigation,
	centerAction,
	hiddenRoutes = [],
}) {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();

	const visibleRoutes = state.routes.filter(
		(route) => !hiddenRoutes.includes(route.name),
	);
	// Un seul onglet et pas d'action centrale : la barre n'apporte rien
	if (visibleRoutes.length <= 1 && !centerAction) return null;

	const items = state.routes.flatMap((route, index) => {
		if (hiddenRoutes.includes(route.name)) return [];
		const { options } = descriptors[route.key];
		const focused = state.index === index;

		// Comportement standard des onglets (tabPress → navigation, sauf si annulé)
		const events = emitter ?? navigation;
		const onPress = () => {
			const event = events?.emit({
				type: "tabPress",
				target: route.key,
				canPreventDefault: true,
			});
			if (!focused && !event?.defaultPrevented) {
				if (navigateToTab) navigateToTab(route.key);
				else navigation?.navigate(route.name, route.params);
			}
		};
		const onLongPress = () =>
			events?.emit({ type: "tabLongPress", target: route.key });

		return (
			<TabItem
				key={route.key}
				palette={palette}
				route={route}
				options={options}
				focused={focused}
				onPress={onPress}
				onLongPress={onLongPress}
			/>
		);
	});

	// Bouton central inséré entre les deux moitiés des onglets
	if (centerAction) {
		items.splice(
			Math.ceil(items.length / 2),
			0,
			<CenterAction
				key='center-action'
				palette={palette}
				{...centerAction}
			/>,
		);
	}

	return (
		<View
			accessibilityRole='tablist'
			style={{
				flexDirection: "row",
				paddingHorizontal: 8,
				paddingBottom:
					Platform.OS === "ios"
						? insets.bottom
						: Math.max(insets.bottom, 8),
				backgroundColor: palette.cardBackground,
				borderTopWidth: 1,
				borderTopColor: palette.border,
			}}>
			{items}
		</View>
	);
}
