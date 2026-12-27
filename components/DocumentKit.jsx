/**
 * Briques communes aux écrans de pièces justificatives (identité, sécurité
 * sociale, hub « Mes documents ») : statut, lignes de choix, emplacement photo,
 * vue caméra avec cadre guide, barre d'action fixe.
 */
import React from "react";
import {
	Image,
	Platform,
	Pressable,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import { CameraView } from "expo-camera";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	AlertCircle,
	Camera,
	Check,
	ChevronRight,
	Clock,
	FilePlus,
	Images,
	ShieldCheck,
	X,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { Hairline, PrimaryButton } from "@/components/FormKit";
import { useKeyboardVisible } from "@/components/KeyboardAwareScrollView";

// Voile de la caméra (l'interface caméra reste sombre quel que soit le thème)
const CAMERA_OVERLAY = "rgba(0,0,0,0.58)";
const GLASS = "rgba(0,0,0,0.45)";

/** Présentation de chaque statut de vérification. */
export const DOC_STATUS = {
	verified: { tone: "success", icon: ShieldCheck, label: "Vérifié" },
	pending: { tone: "warning", icon: Clock, label: "En attente" },
	rejected: { tone: "danger", icon: AlertCircle, label: "Refusé" },
	// Documents datés (centres de formation, formateurs)
	expired: { tone: "danger", icon: AlertCircle, label: "Expiré" },
	// Dossier commencé mais pièces manquantes (spécialités formateur)
	incomplete: { tone: "tint", icon: FilePlus, label: "À compléter" },
};

/** Textes du bandeau avec le motif du refus saisi par l'équipe, s'il y en a un. */
export const withRejectionReason = (texts, status, reason) =>
	status === "rejected" && reason
		? {
				...texts,
				rejected: { ...texts.rejected, description: `Motif : ${reason}\n${texts.rejected.description}` },
			}
		: texts;

/** Bandeau de statut : pastille colorée, titre et explication. */
export const DocumentStatusHero = ({ palette, status, texts }) => {
	// Statut inconnu → présenté comme « en attente » (comme avant)
	const key = DOC_STATUS[status] ? status : "pending";
	const config = DOC_STATUS[key];
	const copy = texts[key];
	const StatusIcon = config.icon;
	return (
		<View
			accessible
			accessibilityLabel={`${copy.title}. ${copy.description}`}
			style={{ alignItems: "center", paddingHorizontal: 12 }}>
			<View
				style={{
					width: 64,
					height: 64,
					borderRadius: 32,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette[`${config.tone}20`],
				}}>
				<StatusIcon size={30} color={palette[config.tone]} />
			</View>
			<Text
				style={{
					marginTop: 14,
					fontSize: 22,
					lineHeight: 28,
					letterSpacing: -0.3,
					fontFamily: "Inter_700Bold",
					color: palette.text,
					textAlign: "center",
				}}>
				{copy.title}
			</Text>
			<Text
				style={{
					marginTop: 6,
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
					textAlign: "center",
				}}>
				{copy.description}
			</Text>
		</View>
	);
};

/** Pastille de statut compacte (hub « Mes documents »). */
export const DocumentStatusChip = ({ palette, status }) => {
	const config = DOC_STATUS[status];
	const tone = config ? config.tone : "muted";
	const label = config ? config.label : "À ajouter";
	return (
		<View
			style={{
				// Ne jamais se laisser comprimer par le titre de la ligne
				flexShrink: 0,
				paddingHorizontal: 8,
				paddingVertical: 3,
				borderRadius: 999,
				backgroundColor: palette[`${tone}20`],
			}}>
			<Text
				numberOfLines={1}
				style={{
					fontSize: 12,
					lineHeight: 16,
					// Android sous-estime la largeur d'un texte en police
					// personnalisée avec letterSpacing : le dernier mot passait
					// à la ligne et disparaissait (« À » au lieu de « À ajouter »).
					letterSpacing: Platform.OS === "ios" ? 0.1 : 0,
					fontFamily: "Inter_600SemiBold",
					color: palette[tone],
				}}>
				{label}
			</Text>
		</View>
	);
};

/** Ligne libellé / valeur en lecture seule. */
export const InfoRow = ({ palette, label, value, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 48,
				paddingHorizontal: 16,
				paddingVertical: 10,
			}}>
			<Text style={{ fontSize: 16, lineHeight: 21, color: palette.text }}>
				{label}
			</Text>
			<Text
				numberOfLines={2}
				style={{
					flex: 1,
					textAlign: "right",
					fontSize: 16,
					lineHeight: 21,
					color: palette.muted,
				}}>
				{value}
			</Text>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

/** Ligne de choix : pastille d'icône, titre, sous-titre, contenu à droite (chevron par défaut). */
export const ChoiceRow = ({
	palette,
	icon: IconCmp,
	tone = "tint",
	title,
	subtitle,
	onPress,
	trailing,
	last,
	disabled = false,
}) => (
	<View>
		<Pressable
			onPress={onPress}
			disabled={disabled}
			accessibilityRole='button'
			accessibilityState={{ disabled }}
			accessibilityLabel={[title, subtitle].filter(Boolean).join(", ")}
			style={({ pressed }) => ({
				backgroundColor:
					pressed && !disabled ? palette.muted20 : "transparent",
			})}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					minHeight: 60,
					paddingHorizontal: 16,
					paddingVertical: 10,
					opacity: disabled ? 0.45 : 1,
				}}>
				<View
					style={{
						width: 36,
						height: 36,
						borderRadius: 8,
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
							color: palette.text,
						}}>
						{title}
					</Text>
					{subtitle ? (
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								color: palette.muted,
							}}>
							{subtitle}
						</Text>
					) : null}
				</View>
				{trailing !== undefined ? (
					trailing
				) : (
					<ChevronRight size={18} color={palette.muted} />
				)}
			</View>
		</Pressable>
		{!last && <Hairline palette={palette} inset={16 + 36 + 12} />}
	</View>
);

/** Petit bouton secondaire (pastille grise) ou principal (violet). */
const SlotButton = ({ palette, icon: IconCmp, label, onPress, primary }) => (
	<PressableScale
		onPress={onPress}
		accessibilityRole='button'
		style={{
			flex: 1,
			height: 44,
			borderRadius: 8,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: 8,
			backgroundColor: primary ? palette.tint : palette.muted20,
		}}>
		<IconCmp size={17} color={primary ? "#FFFFFF" : palette.text} />
		<Text
			style={{
				fontSize: 15,
				fontFamily: "Inter_600SemiBold",
				color: primary ? "#FFFFFF" : palette.text,
			}}>
			{label}
		</Text>
	</PressableScale>
);

/**
 * Emplacement d'une photo de document : aperçu (avec bouton retirer) ou zone
 * vide en pointillés, puis boutons Photothèque / Appareil photo.
 */
export const DocumentSlot = ({
	palette,
	label,
	image,
	onPick,
	onCamera,
	onRemove,
	aspectRatio = 4 / 3,
	placeholder,
}) => (
	<View style={{ padding: 12, gap: 12 }}>
		{image ? (
			<View
				style={{
					borderRadius: 8,
					overflow: "hidden",
					backgroundColor: palette.muted20,
				}}>
				<Image
					source={{ uri: image.uri }}
					accessibilityLabel={label}
					resizeMode='cover'
					style={{ width: "100%", aspectRatio }}
				/>
				<PressableScale
					onPress={onRemove}
					pressedScale={0.9}
					hitSlop={8}
					accessibilityRole='button'
					accessibilityLabel={`Retirer : ${label}`}
					style={{
						position: "absolute",
						top: 8,
						right: 8,
						width: 32,
						height: 32,
						borderRadius: 16,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: GLASS,
					}}>
					<X size={18} color='#FFFFFF' />
				</PressableScale>
			</View>
		) : (
			<View
				style={{
					aspectRatio: Math.max(aspectRatio, 16 / 9),
					borderRadius: 8,
					borderWidth: 1.5,
					borderStyle: "dashed",
					borderColor: palette.border,
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
				}}>
				{placeholder ? (
					placeholder
				) : (
					<>
						<Camera size={24} color={palette.muted} />
						<Text
							style={{
								fontSize: 14,
								lineHeight: 19,
								color: palette.muted,
							}}>
							Aucune photo pour le moment
						</Text>
					</>
				)}
			</View>
		)}
		<View style={{ flexDirection: "row", gap: 8 }}>
			<SlotButton
				palette={palette}
				icon={Images}
				label='Photothèque'
				onPress={onPick}
			/>
			<SlotButton
				palette={palette}
				icon={Camera}
				label={image ? "Reprendre" : "Appareil photo"}
				onPress={onCamera}
				primary={!image}
			/>
		</View>
	</View>
);

/** Barre grise d'un schéma de document. */
const Bar = ({ palette, width, height = 5, strong }) => (
	<View
		style={{
			width,
			height,
			borderRadius: height / 2,
			backgroundColor: strong ? palette.muted50 : palette.muted20,
		}}
	/>
);

/** Schémas carte Vitale (puce, photo, numéro) et attestation (page portrait). */
const HealthIllustration = ({ palette, variant, caption }) => {
	const isCard = variant === "vitale";
	return (
		<View style={{ alignItems: "center", gap: 10 }}>
			{isCard ? (
				<View
					style={{
						width: 150,
						aspectRatio: 1.586,
						borderRadius: 8,
						borderWidth: 1.5,
						borderColor: palette.muted50,
						padding: 10,
						justifyContent: "space-between",
					}}>
					<View
						style={{
							flexDirection: "row",
							justifyContent: "space-between",
							alignItems: "flex-start",
						}}>
						{/* Puce */}
						<View
							style={{
								width: 22,
								height: 17,
								marginTop: 10,
								borderRadius: 4,
								borderWidth: 1.5,
								borderColor: palette.muted50,
								backgroundColor: palette.muted20,
							}}
						/>
						{/* Photo */}
						<View
							style={{
								width: 26,
								height: 32,
								borderRadius: 4,
								backgroundColor: palette.muted20,
							}}
						/>
					</View>
					<View style={{ gap: 5 }}>
						<Bar palette={palette} width='75%' height={4} strong />
						<Bar palette={palette} width='50%' />
					</View>
				</View>
			) : (
				<View
					style={{
						width: 84,
						aspectRatio: 0.707,
						borderRadius: 4,
						borderWidth: 1.5,
						borderColor: palette.muted50,
						padding: 8,
						gap: 5,
					}}>
					<View
						style={{
							flexDirection: "row",
							justifyContent: "space-between",
							marginBottom: 4,
						}}>
						<View
							style={{
								width: 16,
								height: 16,
								borderRadius: 3,
								backgroundColor: palette.muted50,
							}}
						/>
						<Bar palette={palette} width='45%' height={4} />
					</View>
					<Bar palette={palette} width='80%' height={4} strong />
					<Bar palette={palette} width='100%' height={3} />
					<Bar palette={palette} width='90%' height={3} />
					<Bar palette={palette} width='100%' height={3} />
					<Bar palette={palette} width='60%' height={3} />
				</View>
			)}
			{caption ? (
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
						textAlign: "center",
					}}>
					{caption}
				</Text>
			) : null}
		</View>
	);
};

/**
 * Schéma du document attendu (recto, verso ou page du passeport), affiché dans
 * l'emplacement vide pour montrer quelle face photographier.
 */
export const DocIllustration = ({ palette, variant, caption }) => {
	if (variant === "vitale" || variant === "certificate") {
		return (
			<HealthIllustration
				palette={palette}
				variant={variant}
				caption={caption}
			/>
		);
	}
	const isPassport = variant === "passport";
	const showPhoto = variant !== "id_back";
	const mrzLines = variant === "id_back" ? 3 : isPassport ? 2 : 0;
	return (
		<View style={{ alignItems: "center", gap: 10 }}>
			<View
				style={{
					width: 150,
					aspectRatio: isPassport ? 1.42 : 1.586,
					borderRadius: isPassport ? 6 : 8,
					borderWidth: 1.5,
					borderColor: palette.muted50,
					padding: 10,
					justifyContent: "space-between",
				}}>
				<View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
					{showPhoto && (
						<View
							style={{
								width: 34,
								borderRadius: 4,
								backgroundColor: palette.muted20,
								alignItems: "center",
								justifyContent: "flex-end",
								overflow: "hidden",
							}}>
							{/* Silhouette */}
							<View
								style={{
									width: 12,
									height: 12,
									borderRadius: 6,
									backgroundColor: palette.muted50,
									marginBottom: 2,
								}}
							/>
							<View
								style={{
									width: 24,
									height: 10,
									borderTopLeftRadius: 12,
									borderTopRightRadius: 12,
									backgroundColor: palette.muted50,
								}}
							/>
						</View>
					)}
					<View style={{ flex: 1, gap: 6, paddingTop: 2 }}>
						<Bar palette={palette} width='70%' strong />
						<Bar palette={palette} width='90%' />
						<Bar palette={palette} width='55%' />
						{variant !== "id_back" && (
							<Bar palette={palette} width='80%' />
						)}
					</View>
				</View>
				{mrzLines > 0 && (
					<View style={{ gap: 4, marginTop: 6 }}>
						{Array.from({ length: mrzLines }).map((_, i) => (
							<Bar
								key={i}
								palette={palette}
								width='100%'
								height={3}
								strong
							/>
						))}
					</View>
				)}
			</View>
			{caption ? (
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
						textAlign: "center",
					}}>
					{caption}
				</Text>
			) : null}
		</View>
	);
};

/** Section numérotée : pastille d'étape (coche une fois complétée), titre, carte. */
export const StepSection = ({
	palette,
	step,
	title,
	done,
	footer,
	children,
}) => (
	<View>
		<View
			accessible
			accessibilityRole='header'
			accessibilityLabel={`Étape ${step} : ${title}${done ? ", terminée" : ""}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 8,
				marginLeft: 4,
				marginBottom: 8,
			}}>
			<View
				style={{
					width: 20,
					height: 20,
					borderRadius: 10,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: done ? palette.success : palette.muted20,
				}}>
				{done ? (
					<Check size={12} color='#FFFFFF' strokeWidth={3} />
				) : (
					<Text
						style={{
							fontSize: 11,
							lineHeight: 14,
							fontFamily: "Inter_700Bold",
							color: palette.muted,
						}}>
						{step}
					</Text>
				)}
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
				{title}
			</Text>
		</View>
		<View
			style={{
				backgroundColor: palette.cardBackground,
				borderRadius: 12,
				borderWidth: 1,
				borderColor: palette.border,
				overflow: "hidden",
			}}>
			{children}
		</View>
		{footer ? (
			<View style={{ marginTop: 8, marginHorizontal: 4 }}>{footer}</View>
		) : null}
	</View>
);

/** Contrôle segmenté façon iOS : pastille qui glisse avec un ressort. */
export const SegmentedControl = ({ palette, options, value, onChange }) => {
	const [width, setWidth] = React.useState(0);
	const index = Math.max(
		0,
		options.findIndex((o) => o.key === value),
	);
	const segmentWidth = width > 0 ? (width - 4) / options.length : 0;
	const x = useSharedValue(0);

	const placed = React.useRef(false);

	React.useEffect(() => {
		if (!segmentWidth) return;
		const target = index * segmentWidth;
		// Première mesure : position directe, sans glissement
		if (!placed.current) {
			placed.current = true;
			x.value = target;
			return;
		}
		x.value = withSpring(target, { duration: 350, dampingRatio: 1 });
	}, [index, segmentWidth]);

	const thumbStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: x.value }],
	}));

	return (
		<View
			accessibilityRole='tablist'
			onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
			style={{
				flexDirection: "row",
				padding: 2,
				borderRadius: 10,
				backgroundColor: palette.muted20,
			}}>
			{segmentWidth > 0 && (
				<Animated.View
					style={[
						{
							position: "absolute",
							top: 2,
							bottom: 2,
							left: 2,
							width: segmentWidth,
							borderRadius: 8,
							backgroundColor: palette.cardBackground,
							shadowColor: "#000000",
							shadowOffset: { width: 0, height: 2 },
							shadowOpacity: 0.12,
							shadowRadius: 6,
							elevation: 2,
						},
						thumbStyle,
					]}
				/>
			)}
			{options.map((option) => {
				const selected = option.key === value;
				return (
					<Pressable
						key={option.key}
						onPress={() => !selected && onChange(option.key)}
						accessibilityRole='tab'
						accessibilityState={{ selected }}
						style={{
							flex: 1,
							height: 36,
							alignItems: "center",
							justifyContent: "center",
							paddingHorizontal: 4,
						}}>
						<Text
							numberOfLines={1}
							adjustsFontSizeToFit
							minimumFontScale={0.85}
							style={{
								fontSize: 13,
								fontFamily: selected
									? "Inter_600SemiBold"
									: "Inter_500Medium",
								color: palette.text,
							}}>
							{option.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
};

/** Barre fixe en bas d'écran : note optionnelle + bouton principal. */
export const BottomActionBar = ({ palette, note, ...buttonProps }) => {
	const insets = useSafeAreaInsets();
	const keyboardVisible = useKeyboardVisible();
	return (
		<View
			style={{
				paddingHorizontal: 20,
				paddingTop: 12,
				paddingBottom: keyboardVisible
					? 12
					: Math.max(insets.bottom, 16),
				gap: 8,
				backgroundColor: palette.background,
				borderTopWidth: 1,
				borderTopColor: palette.border,
			}}>
			{note ? (
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
						textAlign: "center",
					}}>
					{note}
				</Text>
			) : null}
			<PrimaryButton palette={palette} {...buttonProps} />
		</View>
	);
};

/** Vue caméra plein écran : cadre guide au ratio du document, consigne, déclencheur. */
export const DocumentCameraView = ({
	cameraRef,
	facing,
	frameRatio = 4 / 3,
	hint,
	onCapture,
	onClose,
}) => {
	const insets = useSafeAreaInsets();
	const { width: screenWidth } = useWindowDimensions();
	const frameWidth = Math.round(screenWidth * 0.9);
	const frameHeight = Math.round(frameWidth / frameRatio);

	return (
		<View style={{ flex: 1, backgroundColor: "#000000" }}>
			<View style={{ flex: 1 }}>
				{/* Position absolue (comme le scanner) : en flex, l'aperçu iOS ne
				    prenait que le haut de l'écran */}
				<CameraView
					ref={cameraRef}
					style={StyleSheet.absoluteFill}
					facing={facing}
				/>
				<View
					pointerEvents='none'
					style={{
						position: "absolute",
						top: 0,
						left: 0,
						right: 0,
						bottom: 0,
						zIndex: 5,
					}}>
					<View
						style={{ flex: 1, backgroundColor: CAMERA_OVERLAY }}
					/>
					<View style={{ flexDirection: "row", height: frameHeight }}>
						<View
							style={{ flex: 1, backgroundColor: CAMERA_OVERLAY }}
						/>
						<View
							style={{
								width: frameWidth,
								height: frameHeight,
								borderWidth: 2,
								borderColor: "rgba(255,255,255,0.9)",
								borderRadius: 14,
							}}
						/>
						<View
							style={{ flex: 1, backgroundColor: CAMERA_OVERLAY }}
						/>
					</View>
					<View
						style={{
							flex: 1,
							alignItems: "center",
							paddingTop: 16,
							paddingHorizontal: 24,
							backgroundColor: CAMERA_OVERLAY,
						}}>
						<View
							style={{
								paddingHorizontal: 14,
								paddingVertical: 8,
								borderRadius: 18,
								backgroundColor: GLASS,
							}}>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_500Medium",
									color: "#FFFFFF",
									textAlign: "center",
								}}>
								{hint}
							</Text>
						</View>
					</View>
				</View>

				<PressableScale
					onPress={onClose}
					pressedScale={0.9}
					hitSlop={8}
					accessibilityRole='button'
					accessibilityLabel='Fermer la caméra'
					style={{
						position: "absolute",
						top: insets.top + 8,
						left: 16,
						zIndex: 10,
						width: 44,
						height: 44,
						borderRadius: 22,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: GLASS,
					}}>
					<X size={22} color='#FFFFFF' />
				</PressableScale>
			</View>

			{/* Déclencheur façon Appareil photo */}
			<View
				style={{
					alignItems: "center",
					paddingTop: 20,
					paddingBottom: Math.max(insets.bottom, 16) + 12,
					backgroundColor: "#000000",
				}}>
				<PressableScale
					onPress={onCapture}
					pressedScale={0.92}
					accessibilityRole='button'
					accessibilityLabel='Prendre la photo'
					style={{
						width: 76,
						height: 76,
						borderRadius: 38,
						borderWidth: 4,
						borderColor: "#FFFFFF",
						alignItems: "center",
						justifyContent: "center",
					}}>
					<View
						style={{
							width: 62,
							height: 62,
							borderRadius: 31,
							backgroundColor: "#FFFFFF",
						}}
					/>
				</PressableScale>
			</View>
		</View>
	);
};

/** Écran de demande d'accès à la caméra. */
export const CameraPermissionView = ({
	palette,
	message,
	onRequest,
	onClose,
}) => (
	<View
		style={{
			flex: 1,
			justifyContent: "center",
			alignItems: "center",
			paddingHorizontal: 32,
			gap: 16,
			backgroundColor: palette.background,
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
			style={{
				fontSize: 15,
				lineHeight: 21,
				color: palette.muted,
				textAlign: "center",
			}}>
			{message}
		</Text>
		<PrimaryButton
			palette={palette}
			label='Autoriser la caméra'
			onPress={onRequest}
			style={{ alignSelf: "stretch" }}
		/>
		<Pressable
			onPress={onClose}
			accessibilityRole='button'
			style={({ pressed }) => ({
				height: 44,
				justifyContent: "center",
				opacity: pressed ? 0.5 : 1,
			})}>
			<Text
				style={{
					fontSize: 17,
					fontFamily: "Inter_500Medium",
					color: palette.tint,
				}}>
				Annuler
			</Text>
		</Pressable>
	</View>
);
