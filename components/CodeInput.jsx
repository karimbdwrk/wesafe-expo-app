import React, {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { Platform, StyleSheet, TextInput, View } from "react-native";
import Animated, {
	cancelAnimation,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";

import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const SETTLE = { duration: 260, dampingRatio: 1 };

/**
 * Saisie d'un code à N chiffres, façon iOS : un seul champ texte invisible
 * posé sur les cases. Effacer, coller et le remplissage automatique du code
 * (SMS / email) se comportent comme dans un champ normal, sans saut de focus
 * entre les cases. Les cases ne font qu'afficher la valeur.
 *
 * status : null | "error" | "success"
 */
const CodeInput = forwardRef(function CodeInput(
	{ value, onChange, onComplete, length = 6, status = null, autoFocus = true },
	ref,
) {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();
	const inputRef = useRef(null);
	const [focused, setFocused] = useState(false);

	useImperativeHandle(ref, () => ({
		focus: () => inputRef.current?.focus(),
		blur: () => inputRef.current?.blur(),
	}));

	// Secousse horizontale à l'erreur (couleur seule si animations réduites)
	const shakeX = useSharedValue(0);
	useEffect(() => {
		if (status !== "error" || reduceMotion) return;
		shakeX.value = withSequence(
			withTiming(-8, { duration: 45 }),
			withTiming(8, { duration: 70 }),
			withTiming(-5, { duration: 60 }),
			withTiming(5, { duration: 55 }),
			withSpring(0, SETTLE),
		);
	}, [status, reduceMotion]);
	const rowStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: shakeX.value }],
	}));

	const handleChange = (text) => {
		const digits = text.replace(/\D/g, "").slice(0, length);
		if (digits === value) return;
		onChange(digits);
		if (digits.length === length) onComplete?.(digits);
	};

	const activeIndex = Math.min(value.length, length - 1);

	return (
		<Animated.View style={[styles.row, rowStyle]}>
			{Array.from({ length }).map((_, index) => (
				<Cell
					key={index}
					digit={value[index] ?? ""}
					active={focused && index === activeIndex}
					showCaret={focused && index === value.length}
					status={status}
					palette={palette}
					reduceMotion={reduceMotion}
				/>
			))}
			<TextInput
				ref={inputRef}
				value={value}
				onChangeText={handleChange}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				// Curseur toujours en fin de saisie : on efface toujours le dernier chiffre
				selection={{ start: value.length, end: value.length }}
				maxLength={length}
				keyboardType='number-pad'
				textContentType='oneTimeCode'
				autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
				autoFocus={autoFocus}
				caretHidden
				selectionColor='transparent'
				accessibilityLabel={`Code à ${length} chiffres`}
				style={styles.hiddenInput}
			/>
		</Animated.View>
	);
});

function Cell({ digit, active, showCaret, status, palette, reduceMotion }) {
	// Petit appui visuel quand un chiffre arrive, puis retour au repos par ressort
	const scale = useSharedValue(1);
	const prevDigit = useRef(digit);
	useEffect(() => {
		if (digit && !prevDigit.current && !reduceMotion) {
			scale.value = withSequence(
				withTiming(1.08, { duration: 70 }),
				withSpring(1, SETTLE),
			);
		}
		prevDigit.current = digit;
	}, [digit, reduceMotion]);
	const cellStyle = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));

	// Curseur clignotant dans la case vide en cours (fixe si animations réduites)
	const caret = useSharedValue(1);
	useEffect(() => {
		if (!showCaret || reduceMotion) {
			cancelAnimation(caret);
			caret.value = 1;
			return;
		}
		caret.value = withRepeat(
			withSequence(
				withTiming(1, { duration: 0 }),
				withTiming(1, { duration: 500 }),
				withTiming(0, { duration: 0 }),
				withTiming(0, { duration: 500 }),
			),
			-1,
		);
		return () => cancelAnimation(caret);
	}, [showCaret, reduceMotion]);
	const caretStyle = useAnimatedStyle(() => ({ opacity: caret.value }));

	const borderColor =
		status === "error"
			? palette.danger
			: status === "success"
				? palette.success
				: active || digit
					? palette.tint
					: palette.border;

	return (
		<Animated.View
			importantForAccessibility='no-hide-descendants'
			accessibilityElementsHidden
			style={[
				styles.cell,
				{
					borderColor,
					borderWidth: active || status ? 2 : 1,
					backgroundColor: palette.background,
				},
				cellStyle,
			]}>
			{digit ? (
				<Animated.Text style={[styles.digit, { color: palette.text }]}>
					{digit}
				</Animated.Text>
			) : showCaret ? (
				<Animated.View
					style={[styles.caret, { backgroundColor: palette.tint }, caretStyle]}
				/>
			) : null}
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		justifyContent: "center",
		gap: 8,
		width: "100%",
	},
	cell: {
		flex: 1,
		maxWidth: 48,
		height: 56,
		borderRadius: 12,
		alignItems: "center",
		justifyContent: "center",
	},
	digit: {
		fontSize: 24,
		fontFamily: "Inter_600SemiBold",
		letterSpacing: -0.3,
	},
	caret: {
		width: 2,
		height: 26,
		borderRadius: 1,
	},
	// Champ réel, invisible, posé sur les cases : il reçoit les appuis,
	// le clavier, le collage et le remplissage automatique.
	hiddenInput: {
		...StyleSheet.absoluteFillObject,
		color: "transparent",
		opacity: 0.015,
		fontSize: 1,
	},
});

export default CodeInput;
