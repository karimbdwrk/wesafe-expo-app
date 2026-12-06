import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, ChevronRight } from "lucide-react-native";

import PressableScale from "@/components/PressableScale";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const usePalette = () => {
	const { isDark } = useTheme();
	return isDark ? Colors.dark : Colors.light;
};

/** Hauteur réservée en bas de liste quand la barre de pagination est affichée. */
export const PAGINATION_SPACE = 96;

/** Ligne de résumé au-dessus d'une liste (« 12 candidatures »). */
export const ListSummary = ({ children }) => {
	const palette = usePalette();
	return (
		<Text
			style={{
				fontSize: 13,
				lineHeight: 18,
				letterSpacing: 0.2,
				fontFamily: "Inter_600SemiBold",
				color: palette.muted,
				textTransform: "uppercase",
				marginLeft: 4,
			}}>
			{children}
		</Text>
	);
};

/** État vide centré : pastille d'icône, titre, explication et action optionnelle. */
export const ListEmpty = ({
	icon: IconCmp,
	title,
	children,
	actionLabel,
	onAction,
}) => {
	const palette = usePalette();
	return (
		<View
			style={{
				alignItems: "center",
				gap: 8,
				paddingVertical: 64,
				paddingHorizontal: 24,
			}}>
			<View
				style={{
					width: 64,
					height: 64,
					borderRadius: 32,
					backgroundColor: palette.tint20,
					alignItems: "center",
					justifyContent: "center",
					marginBottom: 8,
				}}>
				<IconCmp size={28} color={palette.tint} />
			</View>
			<Text
				accessibilityRole='header'
				style={{
					fontSize: 20,
					lineHeight: 25,
					letterSpacing: -0.2,
					fontFamily: "Inter_600SemiBold",
					color: palette.text,
					textAlign: "center",
				}}>
				{title}
			</Text>
			{children ? (
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
					}}>
					{children}
				</Text>
			) : null}
			{onAction && (
				<PressableScale
					onPress={onAction}
					accessibilityRole='button'
					style={{
						marginTop: 12,
						height: 44,
						paddingHorizontal: 20,
						borderRadius: 22,
						backgroundColor: palette.tint,
						alignItems: "center",
						justifyContent: "center",
					}}>
					<Text
						style={{
							fontSize: 15,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						{actionLabel}
					</Text>
				</PressableScale>
			)}
		</View>
	);
};

const PageButton = ({ palette, icon: IconCmp, disabled, onPress, label }) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		pressedScale={0.92}
		hitSlop={6}
		accessibilityRole='button'
		accessibilityLabel={label}
		accessibilityState={{ disabled }}
		style={{
			width: 44,
			height: 44,
			borderRadius: 22,
			backgroundColor: palette.muted20,
			alignItems: "center",
			justifyContent: "center",
			opacity: disabled ? 0.35 : 1,
		}}>
		<IconCmp size={20} color={palette.text} />
	</PressableScale>
);

/** Barre de pagination flottante en bas d'écran. */
export const PaginationBar = ({ page, totalPages, onPrev, onNext }) => {
	const palette = usePalette();
	const insets = useSafeAreaInsets();
	return (
		<View
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				bottom: 0,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "space-between",
				paddingHorizontal: 20,
				paddingTop: 12,
				paddingBottom: Math.max(insets.bottom, 16),
				backgroundColor: palette.cardBackground,
				borderTopWidth: 1,
				borderTopColor: palette.border,
			}}>
			<PageButton
				palette={palette}
				icon={ChevronLeft}
				disabled={page <= 1}
				onPress={onPrev}
				label='Page précédente'
			/>
			<Text
				accessibilityLiveRegion='polite'
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: palette.text,
				}}>
				Page {page}
				<Text
					style={{
						fontFamily: "Inter_400Regular",
						color: palette.muted,
					}}>
					{" "}
					sur {totalPages}
				</Text>
			</Text>
			<PageButton
				palette={palette}
				icon={ChevronRight}
				disabled={page >= totalPages}
				onPress={onNext}
				label='Page suivante'
			/>
		</View>
	);
};
