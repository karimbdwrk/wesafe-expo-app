/**
 * CropPreview
 * Affiche une image avec un cadre 4:3 fixe.
 * L'utilisateur peut déplacer (1 doigt) et zoomer (2 doigts / pinch).
 * "Utiliser" rogne l'image selon la position/zoom choisis.
 * "Reprendre" appelle onCancel.
 *
 * initialCropWidth (optionnel) : largeur, en pixels de l'image, de la zone à
 * afficher dans le cadre à l'ouverture (centrée). Permet de retrouver
 * exactement le cadrage vu dans l'aperçu caméra.
 *
 * Le zoom minimum est celui où l'image couvre tout le cadre, et l'image est
 * recalée au relâcher : le recadrage respecte toujours le ratio du cadre.
 *
 * allowZoomOut : on peut aussi dézoomer jusqu'à voir toute l'image dans le
 * cadre (tampon) ; le recadrage garde alors seulement la partie de l'image
 * visible dans le cadre (ratio libre).
 */
import { useEffect, useRef, useState } from "react";
import {
	Animated,
	PanResponder,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import { X, RotateCw } from "lucide-react-native";
import { Button, ButtonText } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Box } from "@/components/ui/box";

const BUTTON_BAR_H = 116; // padding(20) + button(52) + paddingBottom(40) + 4
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

export default function CropPreview({
	uri,
	naturalWidth,
	naturalHeight,
	screenWidth,
	tint,
	frameRatio = 4 / 3,
	initialCropWidth,
	allowZoomOut = false,
	onConfirm,
	onCancel,
	onClose,
}) {
	const [containerH, setContainerH] = useState(0);
	const [rotatedUri, setRotatedUri] = useState(uri);
	const [rotatedNW, setRotatedNW] = useState(naturalWidth);
	const [rotatedNH, setRotatedNH] = useState(naturalHeight);
	const [rotating, setRotating] = useState(false);

	const FRAME_W = Math.round(screenWidth * 0.88);
	const FRAME_H = Math.round(FRAME_W / frameRatio);

	// Animated values
	const pan = useRef(new Animated.ValueXY()).current;
	const scale = useRef(new Animated.Value(1)).current;
	const rotateAnim = useRef(new Animated.Value(0)).current;
	const opacityAnim = useRef(new Animated.Value(1)).current;

	// Refs to read current values synchronously
	const panVal = useRef({ x: 0, y: 0 });
	const scaleVal = useRef(1);

	// Pinch tracking
	const pinchRef = useRef({ startDist: null, startScale: 1 });

	// Géométrie courante, lue par le PanResponder (créé une seule fois)
	const geomRef = useRef({ imgW: 0, imgH: 0, minZoom: MIN_ZOOM });

	// Zoom minimum : image qui couvre le cadre, ou (allowZoomOut) image entière dans le cadre
	const minZoomOf = (nw, nh) => {
		if (!allowZoomOut || !nw || !nh) return MIN_ZOOM;
		const cover = Math.max(FRAME_W / nw, FRAME_H / nh);
		const contain = Math.min(FRAME_W / nw, FRAME_H / nh);
		return contain / cover;
	};

	// Zoom initial : retrouve le cadrage de l'aperçu caméra si fourni
	const getInitialZoom = (nw, nh) => {
		if (!initialCropWidth || !nw || !nh) return 1;
		const coverScale = Math.max(FRAME_W / nw, FRAME_H / nh);
		const zoom = FRAME_W / initialCropWidth / coverScale;
		return Math.max(minZoomOf(nw, nh), Math.min(MAX_ZOOM, zoom));
	};

	useEffect(() => {
		setRotatedUri(uri);
		setRotatedNW(naturalWidth);
		setRotatedNH(naturalHeight);
		const zoom = getInitialZoom(naturalWidth, naturalHeight);
		pan.setValue({ x: 0, y: 0 });
		pan.flattenOffset();
		panVal.current = { x: 0, y: 0 };
		scale.setValue(zoom);
		scaleVal.current = zoom;
	}, [uri]);

	// Recale l'image pour que le cadre reste entièrement couvert
	const clampPanToFrame = () => {
		const { imgW, imgH } = geomRef.current;
		const z = scaleVal.current;
		// Image plus grande que le cadre : le cadre reste couvert ; plus petite
		// (dézoom du tampon) : l'image reste dans le cadre
		const maxX = Math.abs(imgW * z - FRAME_W) / 2;
		const maxY = Math.abs(imgH * z - FRAME_H) / 2;
		const { x, y } = panVal.current;
		const cx = Math.max(-maxX, Math.min(maxX, x));
		const cy = Math.max(-maxY, Math.min(maxY, y));
		if (cx !== x || cy !== y) {
			Animated.spring(pan, {
				toValue: { x: cx, y: cy },
				useNativeDriver: false,
				bounciness: 0,
			}).start();
		}
	};

	useEffect(() => {
		const pl = pan.addListener((v) => {
			panVal.current = v;
		});
		const sl = scale.addListener((v) => {
			scaleVal.current = v.value;
		});
		return () => {
			pan.removeListener(pl);
			scale.removeListener(sl);
		};
	}, []);

	const getDistance = (t0, t1) => {
		const dx = t0.pageX - t1.pageX;
		const dy = t0.pageY - t1.pageY;
		return Math.sqrt(dx * dx + dy * dy);
	};

	const panResponder = useRef(
		PanResponder.create({
			onStartShouldSetPanResponder: () => true,
			onMoveShouldSetPanResponder: () => true,
			onPanResponderGrant: () => {
				pan.extractOffset();
				pinchRef.current = {
					startDist: null,
					startScale: scaleVal.current,
				};
			},
			onPanResponderMove: (evt, gs) => {
				const touches = evt.nativeEvent.touches;
				if (touches.length >= 2) {
					const d = getDistance(touches[0], touches[1]);
					if (pinchRef.current.startDist === null) {
						pinchRef.current.startDist = d;
						pinchRef.current.startScale = scaleVal.current;
					}
					const ratio = d / pinchRef.current.startDist;
					scale.setValue(
						Math.max(
							geomRef.current.minZoom,
							Math.min(MAX_ZOOM, pinchRef.current.startScale * ratio),
						),
					);
				} else {
					pinchRef.current.startDist = null;
					pan.setValue({ x: gs.dx, y: gs.dy });
				}
			},
			onPanResponderRelease: () => {
				pan.flattenOffset();
				clampPanToFrame();
			},
			onPanResponderTerminate: () => {
				pan.flattenOffset();
				clampPanToFrame();
			},
		}),
	).current;

	const handleRotate = async () => {
		if (rotating) return;
		setRotating(true);
		// 1. Lancer l'animation visuelle et le traitement en parallèle
		Animated.timing(rotateAnim, {
			toValue: 1,
			duration: 350,
			useNativeDriver: true,
		}).start();
		try {
			const result = await ImageManipulator.manipulateAsync(
				rotatedUri,
				[{ rotate: 90 }],
				{ compress: 1, format: ImageManipulator.SaveFormat.JPEG },
			);
			// 2. Attendre la fin de l'animation visuelle
			await new Promise((resolve) => setTimeout(resolve, 360));
			// 3. Fade out rapide pour masquer le swap
			await new Promise((resolve) =>
				Animated.timing(opacityAnim, {
					toValue: 0,
					duration: 80,
					useNativeDriver: true,
				}).start(resolve),
			);
			// 4. Swap instantané (image invisible)
			rotateAnim.setValue(0);
			setRotatedUri(result.uri);
			setRotatedNW(result.width);
			setRotatedNH(result.height);
			pan.setValue({ x: 0, y: 0 });
			pan.flattenOffset();
			panVal.current = { x: 0, y: 0 };
			scale.setValue(1);
			scaleVal.current = 1;
			// 5. Laisser React re-render puis fade in
			await new Promise((resolve) => setTimeout(resolve, 50));
			Animated.timing(opacityAnim, {
				toValue: 1,
				duration: 180,
				useNativeDriver: true,
			}).start();
		} catch (e) {
			console.error("CropPreview rotate error:", e);
			rotateAnim.setValue(0);
			opacityAnim.setValue(1);
		} finally {
			setRotating(false);
		}
	};

	const handleConfirm = async () => {
		if (!containerH || !rotatedNW || !rotatedNH) return;
		// s0 = scale initiale qui couvre le cadre
		const s0 = Math.max(FRAME_W / rotatedNW, FRAME_H / rotatedNH);
		const totalScale = s0 * scaleVal.current;
		// Centre du cadre en coordonnées image
		const centerX = rotatedNW / 2 - panVal.current.x / totalScale;
		const centerY = rotatedNH / 2 - panVal.current.y / totalScale;
		if (allowZoomOut) {
			// Partie de l'image visible dans le cadre (ratio libre si l'image est plus petite)
			const halfW = FRAME_W / totalScale / 2;
			const halfH = FRAME_H / totalScale / 2;
			const left = Math.max(0, Math.round(centerX - halfW));
			const top = Math.max(0, Math.round(centerY - halfH));
			const right = Math.min(rotatedNW, Math.round(centerX + halfW));
			const bottom = Math.min(rotatedNH, Math.round(centerY + halfH));
			try {
				const result = await ImageManipulator.manipulateAsync(
					rotatedUri,
					[
						{
							crop: {
								originX: left,
								originY: top,
								width: Math.max(1, right - left),
								height: Math.max(1, bottom - top),
							},
						},
					],
					{ compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
				);
				onConfirm(result);
			} catch (e) {
				console.error("CropPreview confirm error:", e);
			}
			return;
		}
		// Dimensions de la zone cropée en pixels image
		let cropW = FRAME_W / totalScale;
		let cropH = FRAME_H / totalScale;
		// Si la zone dépasse l'image, on la réduit en gardant le ratio du cadre
		const fit = Math.min(1, rotatedNW / cropW, rotatedNH / cropH);
		cropW *= fit;
		cropH *= fit;
		// Centre du cadre en coordonnées image
		const cx = rotatedNW / 2 - panVal.current.x / totalScale;
		const cy = rotatedNH / 2 - panVal.current.y / totalScale;
		// Origine du crop (clampée)
		const originX = Math.round(
			Math.max(0, Math.min(rotatedNW - cropW, cx - cropW / 2)),
		);
		const originY = Math.round(
			Math.max(0, Math.min(rotatedNH - cropH, cy - cropH / 2)),
		);
		const safeCropW = Math.round(Math.min(cropW, rotatedNW - originX));
		const safeCropH = Math.round(Math.min(cropH, rotatedNH - originY));
		try {
			const result = await ImageManipulator.manipulateAsync(
				rotatedUri,
				[
					{
						crop: {
							originX,
							originY,
							width: safeCropW,
							height: safeCropH,
						},
					},
				],
				{ compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
			);
			onConfirm(result);
		} catch (e) {
			console.error("CropPreview confirm error:", e);
		}
	};

	// s0 : scale initiale minimum pour couvrir le cadre
	const s0 =
		rotatedNW > 0 && rotatedNH > 0
			? Math.max(FRAME_W / rotatedNW, FRAME_H / rotatedNH)
			: 1;
	const imgW = rotatedNW * s0;
	const imgH = rotatedNH * s0;
	geomRef.current = { imgW, imgH, minZoom: minZoomOf(rotatedNW, rotatedNH) };
	const frameTop = containerH > 0 ? (containerH - FRAME_H) / 2 : 0;

	return (
		<View
			style={{ flex: 1, backgroundColor: "#000" }}
			onLayout={(e) => setContainerH(e.nativeEvent.layout.height)}>
			{containerH > 0 && (
				<>
					{/* Image animée */}
					<Animated.Image
						source={{ uri: rotatedUri }}
						style={{
							position: "absolute",
							width: imgW,
							height: imgH,
							left: (screenWidth - imgW) / 2,
							top: (containerH - imgH) / 2,
							opacity: opacityAnim,
							transform: [
								{ translateX: pan.x },
								{ translateY: pan.y },
								{ scale },
								{
									rotate: rotateAnim.interpolate({
										inputRange: [0, 1],
										outputRange: ["0deg", "90deg"],
									}),
								},
							],
						}}
						resizeMode='cover'
					/>

					{/* Masque sombre avec fenêtre 4:3 */}
					<View style={StyleSheet.absoluteFill} pointerEvents='none'>
						<View
							style={{
								height: frameTop,
								backgroundColor: "rgba(0,0,0,0.55)",
							}}
						/>
						<View style={{ flexDirection: "row", height: FRAME_H }}>
							<View
								style={{
									flex: 1,
									backgroundColor: "rgba(0,0,0,0.55)",
								}}
							/>
							<View
								style={{
									width: FRAME_W,
									height: FRAME_H,
									borderWidth: 2,
									borderColor: "rgba(255,255,255,0.9)",
									borderRadius: 10,
								}}
							/>
							<View
								style={{
									flex: 1,
									backgroundColor: "rgba(0,0,0,0.55)",
								}}
							/>
						</View>
						<View
							style={{
								flex: 1,
								backgroundColor: "rgba(0,0,0,0.55)",
							}}>
							<Box
								style={{
									alignItems: "center",
									paddingTop: 10,
								}}>
								<Text
									style={{
										color: "rgba(255,255,255,0.7)",
										fontSize: 12,
										textAlign: "center",
									}}>
									Déplacez et zoomez pour ajuster le recadrage
								</Text>
							</Box>
						</View>
					</View>

					{/* Bouton fermer */}
					<TouchableOpacity
						onPress={onClose}
						style={{
							position: "absolute",
							top: 56,
							right: 16,
							zIndex: 20,
							backgroundColor: "rgba(0,0,0,0.5)",
							borderRadius: 20,
							padding: 8,
						}}>
						<X size={22} color='#fff' />
					</TouchableOpacity>

					{/* Bouton rotation */}
					<TouchableOpacity
						onPress={handleRotate}
						disabled={rotating}
						style={{
							position: "absolute",
							top: 56,
							left: 16,
							zIndex: 20,
							backgroundColor: "rgba(0,0,0,0.5)",
							borderRadius: 20,
							padding: 8,
							opacity: rotating ? 0.4 : 1,
						}}>
						<RotateCw size={22} color='#fff' />
					</TouchableOpacity>

					{/* Couche geste (hors barre boutons) */}
					<View
						style={{
							...StyleSheet.absoluteFillObject,
							bottom: BUTTON_BAR_H,
						}}
						{...panResponder.panHandlers}
					/>

					{/* Barre de boutons */}
					<View
						style={{
							position: "absolute",
							bottom: 0,
							left: 0,
							right: 0,
							height: BUTTON_BAR_H,
							flexDirection: "row",
							gap: 12,
							paddingHorizontal: 20,
							paddingTop: 20,
							paddingBottom: 40,
							backgroundColor: "rgba(0,0,0,0.7)",
						}}>
						<Button
							onPress={onCancel}
							variant='outline'
							style={{
								flex: 1,
								borderRadius: 12,
								height: 52,
								borderColor: "#fff",
							}}>
							<ButtonText
								style={{ color: "#fff", fontWeight: "600" }}>
								Reprendre
							</ButtonText>
						</Button>
						<Button
							onPress={handleConfirm}
							style={{
								flex: 1,
								borderRadius: 12,
								height: 52,
								backgroundColor: tint,
							}}>
							<ButtonText
								style={{ color: "#fff", fontWeight: "700" }}>
								Utiliser
							</ButtonText>
						</Button>
					</View>
				</>
			)}
		</View>
	);
}
