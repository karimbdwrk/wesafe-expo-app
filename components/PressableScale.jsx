/**
 * PressableScale
 * Pressable avec retour immédiat au toucher : léger rétrécissement à ressort
 * (interruptible), sans effet si « Réduire les animations » est activé.
 * L'action part au relâcher (onPress) ; glisser hors de l'élément annule.
 */
import { Pressable } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING = { duration: 250, dampingRatio: 1 };

export default function PressableScale({
	children,
	style,
	pressedScale = 0.97,
	onPressIn,
	onPressOut,
	...props
}) {
	const scale = useSharedValue(1);
	const reduceMotion = useReducedMotion();
	const animatedStyle = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));

	return (
		<AnimatedPressable
			{...props}
			style={[style, animatedStyle]}
			onPressIn={(e) => {
				if (!reduceMotion) scale.value = withSpring(pressedScale, SPRING);
				onPressIn?.(e);
			}}
			onPressOut={(e) => {
				scale.value = withSpring(1, SPRING);
				onPressOut?.(e);
			}}>
			{children}
		</AnimatedPressable>
	);
}
