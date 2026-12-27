/**
 * Balayer vers le haut pour fermer un toast ou une bannière (même geste que la
 * notification in-app, components/NotificationToast.jsx) : suivi 1:1 vers le
 * haut, résistance vers le bas, élan pris en compte ; sinon retour en place
 * sans rebond.
 */
import React from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";

const SPRING = { duration: 350, dampingRatio: 1 };
const DISMISS_DISTANCE = -40;

// Projection d'élan (formule Apple, décélération 0.998)
const project = (velocity) => {
	"worklet";
	return ((velocity / 1000) * 0.998) / (1 - 0.998);
};

// Résistance progressive vers le bas
const rubberband = (overshoot, dimension = 200, constant = 0.55) => {
	"worklet";
	return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
};

export default function SwipeUpToDismiss({ onDismiss, children, style }) {
	const translateY = useSharedValue(0);
	const opacity = useSharedValue(1);

	const dismiss = () => onDismiss?.();

	const pan = Gesture.Pan()
		.activeOffsetY([-8, 8])
		.onUpdate((e) => {
			translateY.value = e.translationY < 0 ? e.translationY : rubberband(e.translationY);
		})
		.onEnd((e) => {
			if (translateY.value + project(e.velocityY) < DISMISS_DISTANCE) {
				opacity.value = withTiming(0, { duration: 180 });
				translateY.value = withTiming(-200, { duration: 200 }, (finished) => {
					if (finished) runOnJS(dismiss)();
				});
			} else {
				translateY.value = withSpring(0, { ...SPRING, velocity: e.velocityY });
			}
		});

	const animatedStyle = useAnimatedStyle(() => ({
		opacity: opacity.value,
		transform: [{ translateY: translateY.value }],
	}));

	return (
		<GestureDetector gesture={pan}>
			<Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
		</GestureDetector>
	);
}
