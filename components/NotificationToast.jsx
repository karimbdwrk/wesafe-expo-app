/**
 * Bannière de notification in-app (temps réel), façon notification iOS :
 * descend du haut avec un ressort, se ferme en la balayant vers le haut
 * (avec élan), s'ouvre d'un toucher. Rendue hors du SafeAreaProvider,
 * d'où l'usage des marges initiales de la fenêtre.
 */
import React from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	FadeOut,
	SlideInUp,
	runOnJS,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { initialWindowMetrics } from "react-native-safe-area-context";
import {
	Bell,
	Briefcase,
	FileText,
	MessageCircleMore,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { ToastCard } from "@/components/CustomToast";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const SPRING = { duration: 350, dampingRatio: 1 };
const DISMISS_DISTANCE = -60;

// Projection d'élan (formule Apple, décélération 0.998)
const project = (velocity) => {
	"worklet";
	return ((velocity / 1000) * 0.998) / (1 - 0.998);
};

// Résistance progressive au-delà de la position de repos (vers le bas)
const rubberband = (overshoot, dimension = 200, constant = 0.55) => {
	"worklet";
	return (
		(overshoot * dimension * constant) /
		(dimension + constant * Math.abs(overshoot))
	);
};

const getNotificationIcon = (type) => {
	switch (type) {
		case "application":
		case "application_selected":
		case "application_rejected":
		case "job_offer":
			return Briefcase;
		case "contract_sent":
		case "contract_signed_candidate":
		case "contract_signed_pro":
			return FileText;
		case "message":
		case "new_message":
			return MessageCircleMore;
		default:
			return Bell;
	}
};

const getNotificationColor = (type, palette) => {
	switch (type) {
		case "application_selected":
		case "contract_signed_pro":
			return palette.success;
		case "application_rejected":
			return palette.danger;
		default:
			return palette.tint;
	}
};

const NotificationToast = ({ notification, onPress, onDismiss }) => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();
	const topInset = initialWindowMetrics?.insets?.top ?? 44;

	const translateY = useSharedValue(0);

	const handlePress = () => {
		try {
			onPress?.();
		} catch (error) {
			console.error("Error in toast onPress:", error);
		}
	};

	const handleDismiss = () => onDismiss?.();

	// Balayage vertical : suivi 1:1 vers le haut, résistance vers le bas
	const pan = Gesture.Pan()
		.activeOffsetY([-8, 8])
		.onUpdate((e) => {
			translateY.value =
				e.translationY < 0
					? e.translationY
					: rubberband(e.translationY);
		})
		.onEnd((e) => {
			const projected = translateY.value + project(e.velocityY);
			if (projected < DISMISS_DISTANCE) {
				translateY.value = withTiming(
					-(topInset + 160),
					{ duration: 200 },
					(finished) => {
						if (finished) runOnJS(handleDismiss)();
					},
				);
			} else {
				translateY.value = withSpring(0, {
					...SPRING,
					velocity: e.velocityY,
				});
			}
		});

	const tap = Gesture.Tap().onEnd((_e, success) => {
		if (success) runOnJS(handlePress)();
	});

	const gesture = Gesture.Exclusive(pan, tap);

	const animatedStyle = useAnimatedStyle(() => ({
		transform: [{ translateY: translateY.value }],
	}));

	const IconComponent = getNotificationIcon(notification.type);
	const accentColor = getNotificationColor(notification.type, palette);

	return (
		<Animated.View
			pointerEvents='box-none'
			entering={
				reduceMotion
					? undefined
					: SlideInUp.springify().damping(20).stiffness(220)
			}
			exiting={FadeOut.duration(180)}
			style={{
				position: "absolute",
				top: topInset + 8,
				left: 0,
				right: 0,
				alignItems: "center",
				zIndex: 9999,
				elevation: 9999,
			}}>
			<GestureDetector gesture={gesture}>
				<Animated.View
					style={animatedStyle}
					accessibilityRole='button'
					accessibilityHint='Ouvre la notification. Balayez vers le haut pour la fermer.'>
					<ToastCard
						icon={IconComponent}
						color={accentColor}
						title={notification.title}
						description={notification.body}
						descriptionLines={2}
						trailing={
							<View
								style={{
									alignSelf: "flex-start",
									paddingTop: 2,
								}}>
								<Text
									style={{
										fontSize: 12,
										color: palette.muted,
									}}>
									maintenant
								</Text>
							</View>
						}
					/>
				</Animated.View>
			</GestureDetector>
		</Animated.View>
	);
};

export default NotificationToast;
