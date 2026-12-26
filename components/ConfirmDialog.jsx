import React from "react";
import { View } from "react-native";

import { Text } from "@/components/ui/text";
import { Modal, ModalBackdrop, ModalContent } from "@/components/ui/modal";
import PressableScale from "@/components/PressableScale";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

/**
 * Fenêtre de confirmation de l'app : pastille d'icône, titre, message,
 * boutons Annuler / Confirmer. À préférer à Alert.alert (rendu natif Android).
 *
 * accent : token de couleur de Colors (« tint », « danger », « success »…),
 * utilisé pour la pastille et le bouton de confirmation.
 * stacked : boutons l'un sur l'autre, confirmation en haut (déconnexion).
 * cancelLabel null : pas de bouton d'annulation (action obligatoire).
 */
export default function ConfirmDialog({
	isOpen,
	onClose,
	icon: IconCmp,
	accent = "tint",
	title,
	message,
	confirmLabel,
	cancelLabel = "Annuler",
	onConfirm,
	stacked = false,
}) {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const confirmButton = (
		<PressableScale
			onPress={onConfirm}
			accessibilityRole='button'
			style={{
				flex: stacked ? undefined : 1,
				height: 48,
				borderRadius: 12,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: palette[accent],
			}}>
			<Text
				numberOfLines={1}
				style={{
					fontSize: 16,
					fontFamily: "Inter_600SemiBold",
					color: "#FFFFFF",
				}}>
				{confirmLabel}
			</Text>
		</PressableScale>
	);

	return (
		<Modal isOpen={isOpen} onClose={onClose}>
			<ModalBackdrop />
			<ModalContent
				style={{
					maxWidth: 400,
					backgroundColor: palette.cardBackground,
					borderRadius: 20,
					borderWidth: 1,
					borderColor: palette.border,
					padding: 24,
				}}>
				<View style={{ alignItems: "center", gap: 8 }}>
					{IconCmp && (
						<View
							style={{
								width: 56,
								height: 56,
								borderRadius: 28,
								backgroundColor: palette[`${accent}20`],
								alignItems: "center",
								justifyContent: "center",
								marginBottom: 8,
							}}>
							<IconCmp size={26} color={palette[accent]} />
						</View>
					)}
					<Text
						style={{
							fontSize: 20,
							lineHeight: 24,
							letterSpacing: -0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
							textAlign: "center",
						}}>
						{title}
					</Text>
					{!!message && (
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							{message}
						</Text>
					)}
				</View>
				<View
					style={{
						flexDirection: stacked ? "column" : "row",
						gap: 12,
						marginTop: 24,
					}}>
					{stacked ? confirmButton : null}
					{cancelLabel === null ? null : (
					<PressableScale
						onPress={onClose}
						accessibilityRole='button'
						style={{
							flex: stacked ? undefined : 1,
							height: 48,
							borderRadius: 12,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.muted20,
						}}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							{cancelLabel}
						</Text>
					</PressableScale>
					)}
					{stacked ? null : confirmButton}
				</View>
			</ModalContent>
		</Modal>
	);
}
