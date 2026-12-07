import React, { useRef, useState } from "react";
import { View, Pressable } from "react-native";
import Signature from "react-native-signature-canvas";
import { RotateCcw } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { PrimaryButton } from "@/components/FormKit";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

// La zone de dessin reste blanche quel que soit le thème : c'est le « papier »
const PAPER = "#FFFFFF";
const INK = "#111827";
const GUIDE = "#CBD5E1";

const SignatureCapture = ({ onSave }) => {
	const ref = useRef();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const [hasDrawn, setHasDrawn] = useState(false);

	const handleOK = (signature) => {
		onSave(signature);
	};

	const handleClear = () => {
		ref.current.clearSignature();
		setHasDrawn(false);
	};

	const handleConfirm = () => {
		ref.current.readSignature();
	};

	return (
		<View style={{ gap: 16 }}>
			{/* Papier : ligne de signature et consigne tant que rien n'est dessiné */}
			<View
				style={{
					height: 220,
					borderRadius: 12,
					overflow: "hidden",
					backgroundColor: PAPER,
					borderWidth: 1,
					borderColor: palette.border,
				}}>
				<Signature
					ref={ref}
					onOK={handleOK}
					onBegin={() => setHasDrawn(true)}
					style={{ flex: 1 }}
					webStyle={`
						.m-signature-pad--footer { display: none; }
						body { margin: 0; background: #ffffff; }
						.m-signature-pad { box-shadow: none; border: none; margin: 0; width: 100%; height: 100%; background: #ffffff; }
						.m-signature-pad--body { border: none; width: 100%; height: 100%; background: #ffffff; }
						canvas { background: #ffffff; }`}
					backgroundColor='#ffffff'
					penColor={INK}
					minWidth={1.5}
					maxWidth={3}
				/>
				<View
					pointerEvents='none'
					style={{
						position: "absolute",
						left: 24,
						right: 24,
						bottom: 48,
						flexDirection: "row",
						alignItems: "flex-end",
						gap: 8,
					}}>
					<Text
						style={{ fontSize: 20, lineHeight: 22, color: GUIDE }}>
						×
					</Text>
					<View
						style={{ flex: 1, height: 1, backgroundColor: GUIDE }}
					/>
				</View>
				{!hasDrawn && (
					<Text
						pointerEvents='none'
						style={{
							position: "absolute",
							left: 0,
							right: 0,
							top: 64,
							textAlign: "center",
							fontSize: 15,
							color: "#94A3B8",
						}}>
						Signez ici avec votre doigt
					</Text>
				)}
			</View>

			{/* Actions */}
			<View
				style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
				<Pressable
					onPress={handleClear}
					disabled={!hasDrawn}
					accessibilityRole='button'
					accessibilityLabel='Effacer la signature'
					style={({ pressed }) => ({
						height: 52,
						paddingHorizontal: 16,
						borderRadius: 12,
						flexDirection: "row",
						alignItems: "center",
						gap: 6,
						backgroundColor: palette.muted20,
						opacity: !hasDrawn ? 0.4 : pressed ? 0.6 : 1,
					})}>
					<RotateCcw size={18} color={palette.text} />
					<Text
						style={{
							fontSize: 16,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						Effacer
					</Text>
				</Pressable>
				<PrimaryButton
					palette={palette}
					label='Enregistrer'
					onPress={handleConfirm}
					disabled={!hasDrawn}
					style={{ flex: 1 }}
				/>
			</View>
		</View>
	);
};

export default SignatureCapture;
