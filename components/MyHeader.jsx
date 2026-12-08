import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import {
	Avatar,
	AvatarImage,
	AvatarFallbackText,
} from "@/components/ui/avatar";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

/** Hauteur de la barre (hors zone de sécurité), comme une barre de navigation iOS. */
const BAR_HEIGHT = 52;

const usePalette = () => {
	const { isDark } = useTheme();
	return isDark ? Colors.dark : Colors.light;
};

/** Pastille de compteur (titre ou icône). */
const CountBadge = ({ palette, count, max = 99, small }) => (
	<View
		style={{
			minWidth: small ? 18 : 20,
			height: small ? 18 : 20,
			paddingHorizontal: small ? 5 : 6,
			borderRadius: small ? 9 : 10,
			backgroundColor: small ? palette.danger : palette.tint,
			alignItems: "center",
			justifyContent: "center",
		}}>
		<Text
			allowFontScaling={false}
			style={{
				fontSize: 11,
				lineHeight: 14,
				fontFamily: "Inter_700Bold",
				color: "#FFFFFF",
			}}>
			{count > max ? `${max}+` : count}
		</Text>
	</View>
);

/**
 * Bouton d'icône rond pour la droite de la barre (notifications, infos…).
 * Compteur optionnel en haut à droite.
 */
export const HeaderIconButton = ({ icon: IconCmp, onPress, label, badge }) => {
	const palette = usePalette();
	return (
		<Pressable
			onPress={onPress}
			hitSlop={6}
			accessibilityRole='button'
			accessibilityLabel={
				badge > 0
					? `${label}, ${badge} non lue${badge > 1 ? "s" : ""}`
					: label
			}
			style={({ pressed }) => ({
				width: 36,
				height: 36,
				borderRadius: 18,
				backgroundColor: pressed ? palette.muted50 : palette.muted20,
			})}>
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
				}}>
				<IconCmp size={18} color={palette.text} />
			</View>
			{badge > 0 && (
				<View style={{ position: "absolute", top: -4, right: -6 }}>
					<CountBadge palette={palette} count={badge} max={9} small />
				</View>
			)}
		</Pressable>
	);
};

/**
 * Avatar cliquable (compte candidat / dashboard pro) avec un indicateur d'état :
 * - `alert` : pastille « ! » (à compléter, refusé, suspendu) ;
 * - `dot` : petit point de statut (disponibilité, abonnement).
 */
export const HeaderAvatar = ({ name, uri, onPress, label, indicator }) => {
	const palette = usePalette();
	return (
		<Pressable
			onPress={onPress}
			hitSlop={6}
			accessibilityRole='button'
			accessibilityLabel={[label, indicator?.label]
				.filter(Boolean)
				.join(", ")}
			style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
			<Avatar size='sm'>
				<AvatarFallbackText>{name || "?"}</AvatarFallbackText>
				{uri ? <AvatarImage source={{ uri }} /> : null}
			</Avatar>
			{indicator?.type === "alert" && (
				<View
					style={{
						position: "absolute",
						top: -4,
						left: -4,
						width: 16,
						height: 16,
						borderRadius: 8,
						borderWidth: 1.5,
						borderColor: palette.background,
						backgroundColor: palette[indicator.accent],
						alignItems: "center",
						justifyContent: "center",
					}}>
					<Text
						allowFontScaling={false}
						style={{
							fontSize: 10,
							lineHeight: 12,
							fontFamily: "Inter_700Bold",
							color: "#FFFFFF",
						}}>
						!
					</Text>
				</View>
			)}
			{indicator?.type === "dot" && (
				<View
					style={{
						position: "absolute",
						right: -1,
						bottom: -1,
						width: 11,
						height: 11,
						borderRadius: 6,
						borderWidth: 2,
						borderColor: palette.background,
						backgroundColor: palette[indicator.accent],
					}}
				/>
			)}
		</Pressable>
	);
};

/** Bouton retour : chevron violet, cible de 44 pt. */
const BackButton = ({ palette, onPress }) => (
	<Pressable
		onPress={onPress}
		hitSlop={8}
		accessibilityRole='button'
		accessibilityLabel='Retour'
		style={({ pressed }) => ({ opacity: pressed ? 0.4 : 1 })}>
		<View
			style={{
				width: 44,
				height: 44,
				marginLeft: -12,
				alignItems: "center",
				justifyContent: "center",
			}}>
			<ChevronLeft size={28} color={palette.tint} strokeWidth={2.25} />
		</View>
	</Pressable>
);

/**
 * En-tête commun à toutes les piles de navigation.
 * Formes possibles :
 * - logo centré (onglets) ;
 * - titre seul, tronqué s'il est trop long ;
 * - titre + compteur (`titleBadge`, ex. notifications non lues) ;
 * - titre précédé d'une icône (`titleIcon`, ex. Last Minute) ;
 * avec, en option, un bouton retour (`showBack`), des actions à droite
 * (`headerRight`) et une couleur de fond (`headerStyle.backgroundColor`).
 */
export default function MyHeader({
	title,
	logo,
	headerRight,
	showBack,
	titleBadge,
	titleIcon,
	headerStyle,
}) {
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const palette = usePalette();
	// Largeur minimale commune aux deux côtés : le titre reste centré sur l'écran
	// même si le côté droit (actions) est plus large que le côté gauche (retour).
	// Les côtés prennent la largeur de leur contenu (jamais rétrécis), sinon un
	// libellé comme « Tout lire » serait mesuré dans 44 pt et passerait à la ligne.
	const [leftWidth, setLeftWidth] = useState(0);
	const [rightWidth, setRightWidth] = useState(0);
	const sideWidth = Math.max(44, leftWidth, rightWidth);

	const titleText = title ? (
		<Text
			numberOfLines={1}
			maxFontSizeMultiplier={1.3}
			style={[styles.title, { color: palette.text, flexShrink: 1 }]}>
			{title}
		</Text>
	) : null;

	return (
		<View
			style={{
				paddingTop: insets.top,
				backgroundColor:
					headerStyle?.backgroundColor ?? palette.background,
				borderBottomWidth: StyleSheet.hairlineWidth,
				borderBottomColor: palette.border,
			}}>
			<View style={styles.bar}>
				{/* Gauche */}
				<View style={[styles.side, { minWidth: sideWidth }]}>
					<View
						style={styles.sideContent}
						onLayout={(e) =>
							setLeftWidth(Math.ceil(e.nativeEvent.layout.width))
						}>
						{showBack && (
							<BackButton
								palette={palette}
								onPress={() => router.back()}
							/>
						)}
					</View>
				</View>

				{/* Centre — entre deux côtés de même largeur, donc centré sur l'écran */}
				<View
					style={styles.center}
					pointerEvents='none'
					accessible
					accessibilityRole='header'
					accessibilityLabel={
						logo
							? "WeSafe"
							: titleBadge > 0
								? `${title}, ${titleBadge} non lue${titleBadge > 1 ? "s" : ""}`
								: title
					}>
					{logo ? (
						logo
					) : (
						<View style={styles.titleRow}>
							{titleIcon}
							{titleText}
							{titleBadge > 0 && (
								<CountBadge
									palette={palette}
									count={titleBadge}
								/>
							)}
						</View>
					)}
				</View>

				{/* Droite */}
				<View style={[styles.side, styles.right, { minWidth: sideWidth }]}>
					<View
						style={[styles.sideContent, { gap: 12 }]}
						onLayout={(e) =>
							setRightWidth(Math.ceil(e.nativeEvent.layout.width))
						}>
						{headerRight ? headerRight() : null}
					</View>
				</View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		height: BAR_HEIGHT,
		paddingHorizontal: 16,
		flexDirection: "row",
		alignItems: "center",
	},
	side: {
		height: "100%",
		flexShrink: 0,
		flexDirection: "row",
		alignItems: "center",
	},
	sideContent: {
		flexShrink: 0,
		flexDirection: "row",
		alignItems: "center",
	},
	right: {
		justifyContent: "flex-end",
	},
	center: {
		flex: 1,
		height: "100%",
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 8,
	},
	titleRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		maxWidth: "100%",
	},
	title: {
		textAlign: "center",
		fontSize: 17,
		lineHeight: 22,
		letterSpacing: -0.2,
		fontFamily: "Inter_600SemiBold",
	},
});
