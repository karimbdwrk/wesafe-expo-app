import { useState, useRef, useEffect } from "react";
import {
	View,
	Pressable,
	StyleSheet,
	Linking,
	ActivityIndicator,
	useWindowDimensions,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
	FadeIn,
	FadeOut,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { PrimaryButton } from "@/components/FormKit";
import {
	X,
	Camera,
	CircleAlert,
	Flashlight,
	FlashlightOff,
	ScanQrCode,
	Settings,
} from "lucide-react-native";

import { createSupabaseClient } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { SCAN_QR_CODE } from "@/utils/activityEvents";

// L'interface caméra reste sombre quel que soit le thème (comme l'app Appareil photo)
const OVERLAY_COLOR = "rgba(0,0,0,0.6)";
const GLASS = "rgba(0,0,0,0.45)";
const HOLE_RADIUS = 28;
const CORNER_LENGTH = 34;
const CORNER_STROKE = 5;
const SPRING = { duration: 300, dampingRatio: 1 };

/** Voile sombre plein écran percé d'un carré arrondi (règle even-odd). */
const ViewfinderMask = ({ width, height, size, top }) => {
	const left = (width - size) / 2;
	const r = HOLE_RADIUS;
	const hole = [
		`M${left + r},${top}`,
		`H${left + size - r}`,
		`A${r},${r} 0 0 1 ${left + size},${top + r}`,
		`V${top + size - r}`,
		`A${r},${r} 0 0 1 ${left + size - r},${top + size}`,
		`H${left + r}`,
		`A${r},${r} 0 0 1 ${left},${top + size - r}`,
		`V${top + r}`,
		`A${r},${r} 0 0 1 ${left + r},${top}`,
		"Z",
	].join(" ");
	return (
		// Le SVG remplit tout son conteneur et le voile déborde largement :
		// sur Android bord à bord, l'écran est plus haut que la fenêtre mesurée.
		<Svg
			width='100%'
			height='100%'
			style={StyleSheet.absoluteFill}
			pointerEvents='none'>
			<Path
				d={`M-${height},-${height} H${width + height} V${height * 3} H-${height} Z ${hole}`}
				fill={OVERLAY_COLOR}
				fillRule='evenodd'
			/>
		</Svg>
	);
};

/** Quatre coins arrondis du viseur, colorés selon l'état du scan. */
const ViewfinderCorners = ({ size, color }) => {
	const s = CORNER_STROKE / 2;
	const r = HOLE_RADIUS;
	const L = CORNER_LENGTH;
	const e = size - s;
	const corners = [
		`M${s},${r + L} V${r} A${r - s},${r - s} 0 0 1 ${r},${s} H${r + L}`,
		`M${size - r - L},${s} H${size - r} A${r - s},${r - s} 0 0 1 ${e},${r} V${r + L}`,
		`M${e},${size - r - L} V${size - r} A${r - s},${r - s} 0 0 1 ${size - r},${e} H${size - r - L}`,
		`M${r + L},${e} H${r} A${r - s},${r - s} 0 0 1 ${s},${size - r} V${size - r - L}`,
	];
	return (
		<Svg width={size} height={size}>
			{corners.map((d, i) => (
				<Path
					key={i}
					d={d}
					stroke={color}
					strokeWidth={CORNER_STROKE}
					strokeLinecap='round'
					fill='none'
				/>
			))}
		</Svg>
	);
};

/** Bouton rond translucide sur la caméra. */
const GlassButton = ({ onPress, label, children, active }) => (
	<PressableScale
		onPress={onPress}
		pressedScale={0.9}
		hitSlop={8}
		accessibilityRole='button'
		accessibilityLabel={label}
		accessibilityState={
			active !== undefined ? { selected: active } : undefined
		}
		style={{
			width: 44,
			height: 44,
			borderRadius: 22,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: active ? "#FFFFFF" : GLASS,
		}}>
		{children}
	</PressableScale>
);

/** Pastille d'état sous le viseur. */
const StatusPill = ({ children, tone, onPress, label }) => (
	<Animated.View
		entering={FadeIn.duration(180)}
		exiting={FadeOut.duration(150)}>
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			accessibilityRole={onPress ? "button" : "text"}
			accessibilityLabel={label}
			accessibilityLiveRegion='polite'
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 8,
				maxWidth: 320,
				paddingHorizontal: 16,
				paddingVertical: 10,
				borderRadius: 20,
				backgroundColor: tone || GLASS,
			}}>
			{children}
		</Pressable>
	</Animated.View>
);

const ScannerScreen = () => {
	const router = useRouter();
	const { accessToken } = useAuth();
	const { trackActivity } = useDataContext();
	const { top: topInset, bottom: bottomInset } = useSafeAreaInsets();
	const { height: screenHeight } = useWindowDimensions();
	const [permission, requestPermission] = useCameraPermissions();
	const [scanned, setScanned] = useState(false);
	const [errorMsg, setErrorMsg] = useState(null);

	const FRAME = 260;
	// Position verticale exacte du trou dans l'overlay
	const holeTop = (screenHeight - FRAME) / 2;

	useEffect(() => {
		if (!permission) return;
		if (!permission.granted) requestPermission();
	}, [permission]);

	useEffect(() => {
		setScanned(false);
	}, []);

	const handleBarCodeScanned = async ({ data }) => {
		if (scanned) return;
		setScanned(true);
		trackActivity(SCAN_QR_CODE);

		console.log("[Scanner] QR data scannée :", data);

		if (data.startsWith("wesafe://profile?token=")) {
			const token = data.split("wesafe://profile?token=")[1];
			console.log("[Scanner] Token extrait :", token);

			try {
				const supabaseClient = createSupabaseClient(accessToken);
				const { data: result, error } =
					await supabaseClient.functions.invoke("verify-qr-token", {
						body: { token },
					});

				if (error) {
					console.warn("[Scanner] Erreur edge function :", error);
					setErrorMsg("Une erreur est survenue. Veuillez réessayer.");
					setTimeout(() => setScanned(false), 1500);
					return;
				}

				if (result?.success) {
					console.log("[Scanner] Profile ID :", result.profile?.id);
					router.replace({
						pathname: "/profile",
						params: { profile_id: result.profile?.id },
					});
				} else if (result?.expired) {
					setErrorMsg(
						"Ce QR code a expiré. Demandez un nouveau code.",
					);
					setTimeout(() => setScanned(false), 1500);
				} else {
					setErrorMsg("QR code invalide.");
					setTimeout(() => setScanned(false), 1500);
				}
			} catch (err) {
				console.warn("[Scanner] Exception verify-qr-token :", err);
				setErrorMsg("Une erreur est survenue. Veuillez réessayer.");
				setTimeout(() => setScanned(false), 1500);
			}
		} else if (data.startsWith("supabaseapp://profile/")) {
			const id = data.split("supabaseapp://profile/")[1];
			console.log("[Scanner] Ancien format — profile_id :", id);
			router.replace({
				pathname: `/profile`,
				params: { profile_id: id },
			});
		} else {
			console.warn("[Scanner] QR non reconnu :", data);
			setErrorMsg("QR code non reconnu.");
			setTimeout(() => setScanned(false), 1500);
		}
	};

	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { width: screenWidth } = useWindowDimensions();
	const reduceMotion = useReducedMotion();
	const [torchOn, setTorchOn] = useState(false);

	// État visuel : vérification en cours dès qu'un code est lu, erreur si message
	const isVerifying = scanned && !errorMsg;
	const cornerColor = errorMsg
		? palette.danger
		: isVerifying
			? palette.tint
			: "#FFFFFF";

	// Le viseur se resserre légèrement quand un code est détecté
	const frameScale = useSharedValue(1);
	useEffect(() => {
		if (reduceMotion) return;
		frameScale.value = withSpring(isVerifying ? 0.94 : 1, SPRING);
	}, [isVerifying, reduceMotion]);
	const frameStyle = useAnimatedStyle(() => ({
		transform: [{ scale: frameScale.value }],
	}));

	// Le message d'erreur s'efface seul après quelques secondes
	useEffect(() => {
		if (!errorMsg) return;
		const timer = setTimeout(() => setErrorMsg(null), 4000);
		return () => clearTimeout(timer);
	}, [errorMsg]);

	/* ── Permission non encore chargée ── */
	if (!permission) {
		return <View style={{ flex: 1, backgroundColor: "#000000" }} />;
	}

	/* ── Permission refusée ── */
	if (!permission.granted) {
		const canAsk = permission.canAskAgain !== false;
		return (
			<View
				style={{
					flex: 1,
					backgroundColor: palette.background,
					paddingHorizontal: 32,
					paddingTop: topInset,
					paddingBottom: Math.max(bottomInset, 16),
				}}>
				<View
					style={{
						flex: 1,
						alignItems: "center",
						justifyContent: "center",
					}}>
					<View
						style={{
							width: 72,
							height: 72,
							borderRadius: 36,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.tint20,
						}}>
						<Camera size={32} color={palette.tint} />
					</View>
					<Text
						accessibilityRole='header'
						style={{
							marginTop: 16,
							fontSize: 22,
							lineHeight: 28,
							letterSpacing: -0.3,
							fontFamily: "Inter_700Bold",
							color: palette.text,
							textAlign: "center",
						}}>
						Accès à la caméra
					</Text>
					<Text
						style={{
							marginTop: 6,
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						{canAsk
							? "La caméra sert uniquement à scanner le QR code d'un candidat pour ouvrir son profil."
							: "L'accès à la caméra a été refusé. Autorisez-le dans les réglages pour scanner les QR codes des candidats."}
					</Text>
				</View>
				<View style={{ gap: 12 }}>
					<PrimaryButton
						palette={palette}
						label={
							canAsk ? "Autoriser l'accès" : "Ouvrir les réglages"
						}
						onPress={
							canAsk
								? requestPermission
								: () => Linking.openSettings().catch(() => {})
						}
					/>
					<Pressable
						onPress={() => router.back()}
						accessibilityRole='button'
						style={({ pressed }) => ({
							height: 48,
							alignItems: "center",
							justifyContent: "center",
							opacity: pressed ? 0.5 : 1,
						})}>
						<Text
							style={{
								fontSize: 17,
								fontFamily: "Inter_500Medium",
								color: palette.tint,
							}}>
							Plus tard
						</Text>
					</Pressable>
				</View>
			</View>
		);
	}

	/* ── Scanner ── */
	return (
		<View style={{ flex: 1, backgroundColor: "#000000" }}>
			<CameraView
				style={StyleSheet.absoluteFill}
				facing='back'
				enableTorch={torchOn}
				barCodeScannerSettings={{ barCodeTypes: ["qr"] }}
				onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
			/>

			{/* Voile sombre percé d'un carré arrondi */}
			<ViewfinderMask
				width={screenWidth}
				height={screenHeight}
				size={FRAME}
				top={holeTop}
			/>

			{/* Coins du viseur */}
			<Animated.View
				pointerEvents='none'
				style={[
					{
						position: "absolute",
						top: holeTop,
						left: (screenWidth - FRAME) / 2,
						width: FRAME,
						height: FRAME,
					},
					frameStyle,
				]}>
				<ViewfinderCorners size={FRAME} color={cornerColor} />
			</Animated.View>

			{/* Barre du haut : fermer, titre, lampe */}
			<View
				style={{
					position: "absolute",
					top: topInset + 8,
					left: 0,
					right: 0,
					paddingHorizontal: 16,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
				}}>
				<GlassButton
					onPress={() => router.back()}
					label='Fermer le scanner'>
					<X size={22} color='#FFFFFF' />
				</GlassButton>
				<Text
					accessibilityRole='header'
					style={{
						fontSize: 17,
						fontFamily: "Inter_600SemiBold",
						color: "#FFFFFF",
					}}>
					Scanner un profil
				</Text>
				<GlassButton
					onPress={() => setTorchOn((v) => !v)}
					label={torchOn ? "Éteindre la lampe" : "Allumer la lampe"}
					active={torchOn}>
					{torchOn ? (
						<Flashlight size={20} color='#000000' />
					) : (
						<FlashlightOff size={20} color='#FFFFFF' />
					)}
				</GlassButton>
			</View>

			{/* Consigne et état sous le viseur */}
			<View
				style={{
					position: "absolute",
					top: holeTop + FRAME + 28,
					left: 24,
					right: 24,
					alignItems: "center",
				}}>
				{errorMsg ? (
					<StatusPill
						key='error'
						tone={palette.danger}
						onPress={() => setErrorMsg(null)}
						label={`${errorMsg} Touchez pour fermer.`}>
						<CircleAlert size={18} color='#FFFFFF' />
						<Text
							style={{
								flexShrink: 1,
								fontSize: 15,
								lineHeight: 20,
								fontFamily: "Inter_500Medium",
								color: "#FFFFFF",
							}}>
							{errorMsg}
						</Text>
					</StatusPill>
				) : isVerifying ? (
					<StatusPill key='verifying' label='Vérification du QR code'>
						<ActivityIndicator size='small' color='#FFFFFF' />
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_500Medium",
								color: "#FFFFFF",
							}}>
							Vérification…
						</Text>
					</StatusPill>
				) : (
					<StatusPill
						key='hint'
						label='Placez le QR code du candidat dans le cadre'>
						<ScanQrCode size={18} color='#FFFFFF' />
						<Text
							style={{
								flexShrink: 1,
								fontSize: 15,
								fontFamily: "Inter_500Medium",
								color: "#FFFFFF",
							}}>
							Placez le QR code dans le cadre
						</Text>
					</StatusPill>
				)}
			</View>

			{/* Rappel en bas */}
			<Text
				style={{
					position: "absolute",
					bottom: bottomInset + 24,
					left: 32,
					right: 32,
					textAlign: "center",
					fontSize: 13,
					lineHeight: 18,
					color: "rgba(255,255,255,0.7)",
				}}>
				Le code s'affiche dans l'espace du candidat et se renouvelle
				toutes les 30 secondes.
			</Text>
		</View>
	);
};

export default ScannerScreen;
