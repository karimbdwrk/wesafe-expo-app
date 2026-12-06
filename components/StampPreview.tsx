import { useEffect, useMemo, useState } from "react";
import { Alert, TouchableOpacity, View, useWindowDimensions } from "react-native";
import Slider from "@react-native-community/slider";
import {
	Canvas,
	ColorMatrix,
	Fill,
	Image as SkiaImage,
	useImage,
} from "@shopify/react-native-skia";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RotateCcw } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import Colors from "@/constants/Colors";
import { useTheme } from "@/context/ThemeContext";
import {
	STAMP_THRESHOLD_MAX,
	STAMP_THRESHOLD_MIN,
	buildStampMatrix,
	clampThreshold,
} from "@/lib/stampMatrix";
import { computeAutoThreshold, stampToBW, type StampOutput } from "@/lib/stampToBW";

interface StampPreviewProps {
	uri: string;
	/** Seuil initial (0–1). Si absent : seuil automatique équivalent à l'ancien traitement. */
	initialThreshold?: number;
	output?: StampOutput;
	onConfirm: (result: string, threshold: number) => void | Promise<void>;
	onCancel?: () => void;
}

const HORIZONTAL_PADDING = 20;

const StampPreview = ({
	uri,
	initialThreshold,
	output = "uri",
	onConfirm,
	onCancel,
}: StampPreviewProps) => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const { width: screenWidth } = useWindowDimensions();

	const image = useImage(uri);
	const [autoThreshold, setAutoThreshold] = useState<number | null>(null);
	const [threshold, setThreshold] = useState<number | null>(
		initialThreshold !== undefined ? clampThreshold(initialThreshold) : null,
	);
	const [processing, setProcessing] = useState(false);

	// Seuil automatique calculé une fois l'image chargée
	useEffect(() => {
		if (!image) return;
		const auto = clampThreshold(computeAutoThreshold(image));
		setAutoThreshold(auto);
		setThreshold((current) => current ?? auto);
	}, [image]);

	const matrix = useMemo(
		() => (threshold === null ? null : buildStampMatrix(threshold)),
		[threshold],
	);

	const canvasWidth = screenWidth - HORIZONTAL_PADDING * 2;
	const canvasHeight = image
		? Math.min(canvasWidth * (image.height() / image.width()), canvasWidth * 1.2)
		: canvasWidth;

	const handleConfirm = async () => {
		if (threshold === null || processing) return;
		setProcessing(true);
		try {
			const result = await stampToBW(uri, { threshold, output });
			await onConfirm(result, threshold);
		} catch (error) {
			console.error("Erreur traitement tampon :", error);
			Alert.alert("Erreur", "Échec du traitement du tampon");
		} finally {
			setProcessing(false);
		}
	};

	const ready = image !== null && matrix !== null;

	return (
		<Box
			style={{
				flex: 1,
				backgroundColor: palette.background,
				paddingTop: insets.top + 16,
				paddingBottom: insets.bottom + 20,
				paddingHorizontal: HORIZONTAL_PADDING,
			}}>
			<VStack space='lg' style={{ flex: 1 }}>
				<VStack space='xs'>
					<Heading size='xl' style={{ color: palette.text }}>
						Ajuster le tampon
					</Heading>
					<Text size='sm' style={{ color: palette.muted }}>
						Réglez le seuil pour que l'encre soit bien noire et le fond
						totalement effacé.
					</Text>
				</VStack>

				<View
					style={{
						width: canvasWidth,
						height: canvasHeight,
						borderRadius: 12,
						overflow: "hidden",
						borderWidth: 1,
						borderColor: palette.border,
						backgroundColor: "#FFFFFF",
						justifyContent: "center",
						alignItems: "center",
					}}>
					{ready ? (
						<Canvas style={{ width: canvasWidth, height: canvasHeight }}>
							<Fill color='white' />
							<SkiaImage
								image={image}
								x={0}
								y={0}
								width={canvasWidth}
								height={canvasHeight}
								fit='contain'>
								<ColorMatrix matrix={matrix} />
							</SkiaImage>
						</Canvas>
					) : (
						<ButtonSpinner color={palette.tint} />
					)}
				</View>

				<VStack space='sm'>
					<HStack style={{ alignItems: "center", justifyContent: "space-between" }}>
						<Text size='sm' style={{ color: palette.text, fontWeight: "600" }}>
							Seuil : {threshold === null ? "–" : `${Math.round(threshold * 100)} %`}
						</Text>
						{autoThreshold !== null && threshold !== autoThreshold && (
							<TouchableOpacity
								onPress={() => setThreshold(autoThreshold)}
								disabled={processing}
								style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
								<RotateCcw size={14} color={palette.tint} />
								<Text size='sm' style={{ color: palette.tint, fontWeight: "600" }}>
									Auto
								</Text>
							</TouchableOpacity>
						)}
					</HStack>
					<Slider
						minimumValue={STAMP_THRESHOLD_MIN}
						maximumValue={STAMP_THRESHOLD_MAX}
						step={0.01}
						value={threshold ?? STAMP_THRESHOLD_MIN}
						onValueChange={setThreshold}
						disabled={!ready || processing}
						minimumTrackTintColor={palette.tint}
						maximumTrackTintColor={palette.border}
						thumbTintColor={palette.tint}
					/>
					<HStack style={{ justifyContent: "space-between" }}>
						<Text size='xs' style={{ color: palette.muted }}>
							Plus d'encre effacée
						</Text>
						<Text size='xs' style={{ color: palette.muted }}>
							Plus d'encre conservée
						</Text>
					</HStack>
				</VStack>

				<View style={{ flex: 1 }} />

				<HStack space='md'>
					{onCancel && (
						<Button
							variant='outline'
							size='lg'
							onPress={onCancel}
							isDisabled={processing}
							style={{ flex: 1, borderRadius: 8, borderColor: palette.border }}>
							<ButtonText style={{ color: palette.text }}>Annuler</ButtonText>
						</Button>
					)}
					<Button
						size='lg'
						onPress={handleConfirm}
						isDisabled={!ready || processing}
						style={{ flex: 1, borderRadius: 8, backgroundColor: palette.tint }}>
						{processing && <ButtonSpinner color='#ffffff' />}
						<ButtonText style={{ color: "#ffffff" }}>
							{processing ? "Traitement..." : "Valider"}
						</ButtonText>
					</Button>
				</HStack>
			</VStack>
		</Box>
	);
};

export default StampPreview;
