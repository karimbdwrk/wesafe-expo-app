/**
 * Toasts de l'app, au style des bannières iOS : carte arrondie, pastille d'icône
 * colorée, titre et description. ToastCard est réutilisée par la notification
 * in-app (NotificationToast) pour garder un seul langage visuel.
 */
import { useState } from "react";
import { View, useWindowDimensions } from "react-native";

import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import SwipeUpToDismiss from "@/components/SwipeUpToDismiss";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

// Couleur d'accent → fond de pastille (même teinte à ~15 % d'opacité)
const tintedBackground = (color, palette) =>
	typeof color === "string" && /^#[0-9A-Fa-f]{6}$/.test(color)
		? `${color}26`
		: palette.tint20;

/** Pastille ronde teintée avec l'icône dans la couleur d'accent (toasts, Toaster sonner). */
export const ToastIconTile = ({ icon: IconCmp, color }) => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const accent = color || palette.tint;
	return (
		<View
			style={{
				width: 36,
				height: 36,
				borderRadius: 18,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: tintedBackground(accent, palette),
			}}>
			<IconCmp size={19} color={accent} strokeWidth={2.25} />
		</View>
	);
};

/** Carte de toast partagée : pastille d'icône, titre, description, contenu à droite. */
export const ToastCard = ({
	icon: IconCmp,
	color,
	title,
	description,
	descriptionLines,
	trailing,
	nativeID,
}) => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { width: screenWidth } = useWindowDimensions();
	const accent = color || palette.tint;

	return (
		<View
			nativeID={nativeID}
			accessible
			accessibilityRole='alert'
			accessibilityLiveRegion='polite'
			accessibilityLabel={[title, description].filter(Boolean).join(". ")}
			style={{
				width: Math.min(screenWidth - 32, 440),
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingVertical: 12,
				paddingLeft: 12,
				paddingRight: 16,
				borderRadius: 16,
				backgroundColor: palette.cardBackground,
				borderWidth: 1,
				borderColor: palette.border,
				shadowColor: "#000000",
				shadowOffset: { width: 0, height: 8 },
				shadowOpacity: isDark ? 0.4 : 0.12,
				shadowRadius: 24,
				elevation: 8,
			}}>
			{IconCmp ? <ToastIconTile icon={IconCmp} color={accent} /> : null}
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					numberOfLines={2}
					style={{
						fontSize: 15,
						lineHeight: 20,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{description ? (
					<Text
						numberOfLines={descriptionLines}
						style={{
							fontSize: 14,
							lineHeight: 19,
							color: palette.muted,
						}}>
						{description}
					</Text>
				) : null}
			</View>
			{trailing}
		</View>
	);
};

/**
 * Toast gluestack (`toast.show({ render: ({ id }) => <CustomToast … /> })`).
 * Se ferme en le balayant vers le haut.
 */
const CustomToast = ({ id, icon, color, title, description }) => {
	const toast = useToast();
	const [hidden, setHidden] = useState(false);
	if (hidden) return null;
	return (
		<SwipeUpToDismiss
			onDismiss={() => {
				setHidden(true);
				// Le toast est rendu hors du ToastProvider : fermeture best effort
				try {
					toast?.close?.(id);
				} catch {}
			}}>
			<ToastCard
				nativeID={id}
				icon={icon}
				color={color}
				title={title}
				description={description}
				descriptionLines={3}
			/>
		</SwipeUpToDismiss>
	);
};

export default CustomToast;
