import React, { useEffect } from "react";
import { View, TextInput, Pressable } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
	Easing,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { ChevronLeft, Eye, EyeOff } from "lucide-react-native";

import PressableScale from "@/components/PressableScale";
import { Text } from "@/components/ui/text";
import LogoTitle from "@/assets/icons/Logo";

/** Logotype « WeSafe Recruitment » (aux couleurs du thème). */
export const Wordmark = ({ palette, width = 120 }) => (
	<Svg
		viewBox='0 0 266.25 77.95'
		width={width}
		height={(width * 77.95) / 266.25}
		accessibilityLabel='WeSafe Recruitment'>
		<Path
			fill={palette.text}
			d='M35.15,20.26l-9.08,32.91h-11.6L0,1.05h12.93l8.38,33.82L29.97,1.05h10.76l8.59,33.82L57.78,1.05h12.37l-14.53,52.12h-11.6l-8.87-32.91Z'
		/>
		<Path
			fill={palette.text}
			d='M73.58,1.05h30.18v10.97h-17.75v9.57h15.93v9.99h-15.93v10.62h18.31v10.97h-30.74V1.05Z'
		/>
		<Path
			fill={palette.text}
			d='M135.27,12.86c-2.24-1.61-5.24-2.8-7.96-2.8-3.56,0-5.31,1.4-5.31,3.49,0,2.59,2.59,4.33,7.34,8.66,8.38,7.55,11.11,11.95,11.11,17.4,0,9.01-8.1,14.39-18.31,14.39-4.68,0-10.69-1.33-14.67-3.63l4.33-9.57c3.28,1.82,6.5,3.14,10.27,3.14,3.56,0,5.73-1.89,5.73-4.12,0-2.65-2.52-5.03-7.48-9.5-8.38-7.27-11.32-10.62-11.32-16.77,0-6.99,5.59-13.56,18.03-13.56,4.12,0,8.87,1.4,12.65,3.35l-4.4,9.5Z'
		/>
		<Path
			fill={palette.text}
			d='M178.6,45.42h-20.82l-2.79,7.76h-12.93L162.25,1.05h12.3l20.19,52.12h-13.35l-2.79-7.76ZM175.1,35.63l-6.85-19.07-6.92,19.07h13.77Z'
		/>
		<Path
			fill={palette.text}
			d='M198.16,1.05h31.79v10.97h-19.35v11.11h16.98v10.97h-16.98v19.07h-12.44V1.05Z'
		/>
		<Path
			fill={palette.text}
			d='M235.13,1.05h30.18v10.97h-17.75v9.57h15.93v9.99h-15.93v10.62h18.31v10.97h-30.74V1.05Z'
		/>
		<Path
			fill={palette.muted}
			d='M110.38,57.75h4.67c3.96,0,6.19,2.12,6.19,5.51s-2.26,5.59-5.4,6.3l5.93,7.76h-3.57l-5.77-7.53h-.24l-.81,7.53h-3.07l2.07-19.57ZM113.16,60.58l-.68,6.5h1.68c2.47,0,3.99-1.57,3.99-3.67,0-1.52-.94-2.83-3.25-2.83h-1.73Z'
		/>
		<Path
			fill={palette.muted}
			d='M125.48,57.75h10.07l-.29,2.7h-7l-.55,5.33h6.37l-.29,2.65h-6.37l-.66,6.19h7.21l-.29,2.7h-10.28l2.07-19.57Z'
		/>
		<Path
			fill={palette.muted}
			d='M152.23,61.34c-1.23-.84-2.68-1.39-4.64-1.39-4.51,0-8.18,3.49-8.18,7.9,0,3.83,2.91,7.27,7.24,7.27,1.36,0,2.75-.37,4.28-1.26l1.18,2.46c-1.94,1.23-3.93,1.63-5.74,1.63-5.82,0-10.05-4.46-10.05-9.89,0-6.22,5.01-10.94,11.31-10.94,2.31,0,4.28.6,6.16,1.94l-1.55,2.28Z'
		/>
		<Path
			fill={palette.muted}
			d='M156.16,57.75h4.67c3.96,0,6.19,2.12,6.19,5.51s-2.26,5.59-5.4,6.3l5.93,7.76h-3.57l-5.77-7.53h-.24l-.81,7.53h-3.07l2.07-19.57ZM158.94,60.58l-.68,6.5h1.68c2.47,0,3.99-1.57,3.99-3.67,0-1.52-.94-2.83-3.25-2.83h-1.73Z'
		/>
		<Path
			fill={palette.muted}
			d='M175.7,77.95c-4.72,0-7.4-3.31-6.87-8.47l1.26-11.72h3.07l-1.31,12.38c-.34,3.33,1.63,5.01,3.93,5.01,2.07,0,4.22-1.6,4.56-4.91l1.34-12.49h3.07l-1.26,11.8c-.6,5.59-3.33,8.39-7.79,8.39Z'
		/>
		<Path
			fill={palette.muted}
			d='M187.42,57.75h3.09l-2.1,19.57h-3.07l2.07-19.57Z'
		/>
		<Path
			fill={palette.muted}
			d='M195.26,60.5h-3.44l.29-2.75h10.02l-.29,2.75h-3.49l-1.78,16.81h-3.07l1.76-16.81Z'
		/>
		<Path
			fill={palette.muted}
			d='M205.62,57.75h3.07l3.23,14.01,4.3-14.01h3.07l2.99,19.57h-3.12l-1.97-13.82-4.41,13.82h-2.36l-3.36-13.95-3.38,13.95h-3.17l5.11-19.57Z'
		/>
		<Path
			fill={palette.muted}
			d='M225.73,57.75h10.07l-.29,2.7h-7l-.55,5.33h6.37l-.29,2.65h-6.37l-.66,6.19h7.21l-.29,2.7h-10.28l2.07-19.57Z'
		/>
		<Path
			fill={palette.muted}
			d='M240.97,62.86l-1.55,14.45h-3.07l2.07-19.57h3.1l8.52,14.37,1.52-14.37h3.1l-2.07,19.57h-3.02l-8.6-14.45Z'
		/>
		<Path
			fill={palette.muted}
			d='M259.38,60.5h-3.44l.29-2.75h10.02l-.29,2.75h-3.49l-1.78,16.81h-3.07l1.76-16.81Z'
		/>
	</Svg>
);

/** Bouton « Retour » en haut à gauche, façon barre de navigation iOS. */
export const BackButton = ({ palette, onPress }) => (
	<Pressable
		onPress={onPress}
		hitSlop={12}
		accessibilityRole='button'
		accessibilityLabel='Retour'
		style={({ pressed }) => ({
			opacity: pressed ? 0.5 : 1,
			alignSelf: "flex-start",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 2,
				paddingVertical: 10,
				marginLeft: -6,
			}}>
			<ChevronLeft size={24} color={palette.tint} />
			<Text
				style={{
					fontSize: 17,
					fontFamily: "Inter_500Medium",
					color: palette.tint,
				}}>
				Retour
			</Text>
		</View>
	</Pressable>
);

/** En-tête d'écran d'authentification : logo, logotype, titre et sous-titre. */
export const AuthHeader = ({ palette, isDark, title, subtitle }) => (
	<View style={{ alignItems: "center", paddingTop: 16, paddingBottom: 32 }}>
		<LogoTitle colorScheme={isDark ? "dark" : "light"} size={64} />
		<View style={{ marginTop: 12 }}>
			<Wordmark palette={palette} width={112} />
		</View>
		<Text
			accessibilityRole='header'
			style={{
				marginTop: 28,
				fontSize: 30,
				lineHeight: 34,
				letterSpacing: -0.6,
				fontFamily: "Inter_700Bold",
				color: palette.text,
				textAlign: "center",
			}}>
			{title}
		</Text>
		{subtitle ? (
			<Text
				style={{
					marginTop: 6,
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
					textAlign: "center",
				}}>
				{subtitle}
			</Text>
		) : null}
	</View>
);

/** Carte groupée qui contient les champs. */
export const fieldGroup = (palette, error) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: error ? palette.danger : palette.border,
	overflow: "hidden",
});

/**
 * Champ d'une carte groupée : libellé discret au-dessus de la saisie,
 * bouton afficher/masquer pour les mots de passe, séparateur fin.
 */
export const AuthField = ({
	palette,
	label,
	inputRef,
	secure,
	revealed,
	onToggleReveal,
	editable = true,
	last,
	...inputProps
}) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 8,
				paddingHorizontal: 16,
				paddingTop: 10,
				opacity: editable ? 1 : 0.6,
			}}>
			<View style={{ flex: 1 }}>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						letterSpacing: 0.1,
						fontFamily: "Inter_500Medium",
						color: palette.muted,
					}}>
					{label}
				</Text>
				<TextInput
					ref={inputRef}
					editable={editable}
					secureTextEntry={secure && !revealed}
					placeholderTextColor={palette.muted50}
					accessibilityLabel={label}
					style={{
						paddingTop: 2,
						paddingBottom: 12,
						fontSize: 17,
						fontFamily: "Inter_400Regular",
						color: palette.text,
					}}
					{...inputProps}
				/>
			</View>
			{secure && (
				<Pressable
					onPress={onToggleReveal}
					hitSlop={10}
					accessibilityRole='button'
					accessibilityLabel={
						revealed
							? "Masquer le mot de passe"
							: "Afficher le mot de passe"
					}
					style={({ pressed }) => ({
						opacity: pressed ? 0.5 : 1,
						padding: 4,
					})}>
					{revealed ? (
						<EyeOff size={20} color={palette.muted} />
					) : (
						<Eye size={20} color={palette.muted} />
					)}
				</Pressable>
			)}
		</View>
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

/** Message sous un groupe de champs (aide ou erreur). */
export const FieldHint = ({ palette, tone, children }) => (
	<Text
		accessibilityLiveRegion={tone === "danger" ? "polite" : "none"}
		style={{
			marginTop: 8,
			marginHorizontal: 16,
			fontSize: 13,
			lineHeight: 18,
			color: tone === "danger" ? palette.danger : palette.muted,
		}}>
		{children}
	</Text>
);

/** Bandeau d'état (succès, erreur) avec titre et message. */
export const AuthNotice = ({
	palette,
	tone,
	icon: IconCmp,
	title,
	children,
}) => (
	<View
		accessibilityLiveRegion='polite'
		style={{
			flexDirection: "row",
			gap: 12,
			padding: 16,
			borderRadius: 12,
			backgroundColor: palette[`${tone}20`],
		}}>
		{IconCmp && (
			<IconCmp size={20} color={palette[tone]} style={{ marginTop: 1 }} />
		)}
		<View style={{ flex: 1, gap: 4 }}>
			<Text
				style={{
					fontSize: 15,
					lineHeight: 20,
					fontFamily: "Inter_600SemiBold",
					color: palette[tone],
				}}>
				{title}
			</Text>
			<Text style={{ fontSize: 14, lineHeight: 20, color: palette.text }}>
				{children}
			</Text>
		</View>
	</View>
);

/** Lien texte (« Mot de passe oublié ? », « Modifier l'e-mail »). */
export const TextLink = ({ palette, label, onPress, disabled, style }) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		hitSlop={10}
		accessibilityRole='button'
		style={[{ opacity: disabled ? 0.5 : 1 }, style]}>
		<Text
			style={{
				fontSize: 15,
				fontFamily: "Inter_600SemiBold",
				color: palette.tint,
			}}>
			{label}
		</Text>
	</PressableScale>
);

/** Pied d'écran : question + lien vers l'autre écran (connexion / inscription). */
export const AuthFooter = ({ palette, question, actionLabel, onPress }) => (
	<View
		style={{
			flexDirection: "row",
			justifyContent: "center",
			alignItems: "center",
			flexWrap: "wrap",
			gap: 4,
			paddingTop: 24,
		}}>
		<Text style={{ fontSize: 15, lineHeight: 21, color: palette.muted }}>
			{question}
		</Text>
		<TextLink palette={palette} label={actionLabel} onPress={onPress} />
	</View>
);

/** Indicateur d'étapes : segments qui se remplissent en douceur. */
const StepSegment = ({ palette, filled }) => {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(filled ? 1 : 0);
	useEffect(() => {
		progress.value = reduceMotion
			? filled
				? 1
				: 0
			: withTiming(filled ? 1 : 0, {
					duration: 450,
					easing: Easing.out(Easing.cubic),
				});
	}, [filled, reduceMotion]);
	const fillStyle = useAnimatedStyle(() => ({
		width: `${progress.value * 100}%`,
	}));
	return (
		<View
			style={{
				flex: 1,
				height: 4,
				borderRadius: 2,
				overflow: "hidden",
				backgroundColor: palette.muted20,
			}}>
			<Animated.View
				style={[
					{
						height: "100%",
						borderRadius: 2,
						backgroundColor: palette.tint,
					},
					fillStyle,
				]}
			/>
		</View>
	);
};

export const StepIndicator = ({ palette, step, total, label }) => (
	<View
		accessible
		accessibilityLabel={`Étape ${step} sur ${total}, ${label}`}
		style={{ gap: 8, marginBottom: 12 }}>
		<View style={{ flexDirection: "row", gap: 6 }}>
			{Array.from({ length: total }).map((_, i) => (
				<StepSegment key={i} palette={palette} filled={i < step} />
			))}
		</View>
		<Text
			style={{
				fontSize: 13,
				lineHeight: 18,
				letterSpacing: 0.2,
				fontFamily: "Inter_600SemiBold",
				color: palette.muted,
				textTransform: "uppercase",
			}}>
			Étape {step} sur {total} · {label}
		</Text>
	</View>
);
