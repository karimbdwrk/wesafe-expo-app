/**
 * Avatar du candidat dans l'en-tête : ouvre un petit menu sous l'avatar,
 * « Mon compte » (profil, documents, candidatures, formations) ou
 * « Espace formateur » (spécialités, documents, centres).
 */
import React, { useRef, useState } from "react";
import { Modal, Pressable, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { ChevronRight, Presentation, UserRound } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { HeaderAvatar } from "@/components/MyHeader";
import { Hairline } from "@/components/FormKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { trainerSummary } from "@/utils/trainerSummary";

const MENU_WIDTH = 280;

const MenuItem = ({ palette, icon: IconCmp, tone, title, subtitle, badge, onPress }) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='menuitem'
		accessibilityLabel={[title, badge?.label, subtitle].filter(Boolean).join(", ")}
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 14,
				paddingVertical: 12,
			}}>
			<View
				style={{
					width: 36,
					height: 36,
					borderRadius: 10,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette[`${tone}20`],
				}}>
				<IconCmp size={18} color={palette[tone]} />
			</View>
			<View style={{ flex: 1 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				<Text
					numberOfLines={1}
					style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
					{badge?.label || subtitle}
				</Text>
			</View>
			{badge ? (
				<View
					style={{
						width: 8,
						height: 8,
						borderRadius: 4,
						backgroundColor: palette[badge.accent],
					}}
				/>
			) : (
				<ChevronRight size={16} color={palette.muted} />
			)}
		</View>
	</Pressable>
);

export default function AccountMenu({ name, uri, indicator }) {
	const router = useRouter();
	const { isDark } = useTheme();
	const { userProfile, isTrainer, userTrainer } = useAuth();
	const palette = isDark ? Colors.dark : Colors.light;
	const { width: screenWidth } = useWindowDimensions();
	const anchorRef = useRef(null);
	const [anchor, setAnchor] = useState(null);

	const open = () =>
		anchorRef.current?.measureInWindow((x, y, w, h) =>
			setAnchor({ top: y + h + 8, right: Math.max(12, screenWidth - (x + w)) }),
		);
	const close = () => setAnchor(null);
	const go = (route) => {
		close();
		router.push(route);
	};

	// Alerte du profil (à compléter, refusé…) : rappelée sur « Mon compte »
	const accountBadge =
		indicator?.type === "alert" ? { label: indicator.label, accent: indicator.accent } : null;

	const trainer = trainerSummary(isTrainer, userProfile, userTrainer);

	return (
		<>
			<View ref={anchorRef} collapsable={false}>
				<HeaderAvatar
					name={name}
					uri={uri}
					label='Menu du compte'
					indicator={indicator}
					onPress={open}
				/>
			</View>
			<Modal
				visible={!!anchor}
				transparent
				animationType='none'
				statusBarTranslucent
				onRequestClose={close}>
				<Pressable
					style={{ flex: 1 }}
					onPress={close}
					accessibilityRole='button'
					accessibilityLabel='Fermer le menu'>
					{anchor && (
						<Animated.View
							entering={FadeIn.duration(160).easing(Easing.out(Easing.cubic))}
							accessibilityRole='menu'
							style={{
								position: "absolute",
								top: anchor.top,
								right: anchor.right,
								width: Math.min(MENU_WIDTH, screenWidth - 24),
								borderRadius: 16,
								borderCurve: "continuous",
								overflow: "hidden",
								backgroundColor: palette.cardBackground,
								borderWidth: 1,
								borderColor: palette.border,
								shadowColor: "#000000",
								shadowOffset: { width: 0, height: 8 },
								shadowOpacity: isDark ? 0.4 : 0.12,
								shadowRadius: 24,
								elevation: 8,
							}}>
							{/* Un appui dans le menu ne le ferme pas */}
							<Pressable onPress={() => {}} accessible={false}>
								<MenuItem
									palette={palette}
									icon={UserRound}
									tone='tint'
									title='Mon compte'
									subtitle='Profil, documents, candidatures, formations'
									badge={accountBadge}
									onPress={() => go("/account")}
								/>
								<Hairline palette={palette} inset={14 + 36 + 12} />
								<MenuItem
									palette={palette}
									icon={Presentation}
									tone='info'
									title='Espace formateur'
									subtitle={trainer.text}
									badge={trainer.status}
									onPress={() => go("/trainerspace")}
								/>
							</Pressable>
						</Animated.View>
					)}
				</Pressable>
			</Modal>
		</>
	);
}
