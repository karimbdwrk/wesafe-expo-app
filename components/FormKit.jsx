/**
 * Briques de formulaire au style iOS (sections groupées, lignes libellé/valeur,
 * sélecteurs, feuilles). Définies hors des écrans pour que les TextInput ne
 * soient pas recréés à chaque rendu (sinon perte du focus clavier).
 * Utilisées par updateprofile et curriculumvitae.
 */
import React, { useRef } from "react";
import { View, Pressable, TextInput, ActivityIndicator } from "react-native";
import { ChevronRight, Check } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useKeyboardAware } from "@/components/KeyboardAwareScrollView";

export const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

export const Hairline = ({ palette, inset = 16 }) => (
	<View
		style={{ height: 1, marginLeft: inset, backgroundColor: palette.border }}
	/>
);

/** Section : titre en petites capitales, carte groupée, note de bas optionnelle.
 * `sectionRef` : repère pour faire défiler jusqu'à la section (erreur de saisie).
 * `action` : lien à droite du titre ({ label, onPress, accessibilityLabel }). */
const sectionTitleStyle = (palette) => ({
	fontSize: 13,
	lineHeight: 18,
	letterSpacing: 0.2,
	fontFamily: "Inter_600SemiBold",
	color: palette.muted,
	textTransform: "uppercase",
});

export const FormSection = ({
	palette,
	title,
	footer,
	children,
	sectionRef,
	action,
}) => (
	<View ref={sectionRef} collapsable={sectionRef ? false : undefined}>
		{action ? (
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					marginLeft: 4,
					marginBottom: 8,
				}}>
				<Text accessibilityRole='header' style={sectionTitleStyle(palette)}>
					{title}
				</Text>
				<PressableScale
					onPress={action.onPress}
					hitSlop={10}
					accessibilityRole='button'
					accessibilityLabel={action.accessibilityLabel || action.label}>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 20,
							fontFamily: "Inter_500Medium",
							color: palette.tint,
						}}>
						{action.label}
					</Text>
				</PressableScale>
			</View>
		) : title ? (
			<Text
				accessibilityRole='header'
				style={{
					...sectionTitleStyle(palette),
					marginLeft: 4,
					marginBottom: 8,
				}}>
				{title}
			</Text>
		) : null}
		<View style={groupCard(palette)}>{children}</View>
		{footer ? (
			<View style={{ marginTop: 8, marginHorizontal: 4 }}>
				{/* Un texte nu dans une View fait planter React Native */}
				{typeof footer === "string" ? (
					<FieldNote palette={palette}>{footer}</FieldNote>
				) : (
					footer
				)}
			</View>
		) : null}
	</View>
);

/** Ligne libellé à gauche / contenu à droite. */
export const FormRow = ({
	palette,
	label,
	required,
	children,
	rowRef,
	last,
	error,
	minHeight = 52,
}) => (
	<View ref={rowRef}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight,
				paddingHorizontal: 16,
			}}>
			<Text
				style={{
					width: 112,
					fontSize: 16,
					lineHeight: 21,
					color: error ? palette.danger : palette.text,
				}}>
				{label}
				{required ? <Text style={{ color: palette.danger }}> *</Text> : null}
			</Text>
			<View
				style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
				{children}
			</View>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

/**
 * Champ texte sans bordure, aligné à gauche dans la colonne valeur.
 * Dans un KeyboardAwareScrollView, défile au-dessus du clavier au focus.
 */
export const RowInput = ({
	palette,
	inputRef,
	style,
	onFocus,
	onContentSizeChange,
	...props
}) => {
	const keyboardAware = useKeyboardAware();
	// Champ multiligne : sa hauteur suivie pendant la frappe (le bas du texte
	// ne doit pas passer sous le clavier)
	const lastHeight = useRef(0);
	return (
		<TextInput
			ref={inputRef}
			placeholderTextColor={palette.muted}
			style={[
				{
					flex: 1,
					paddingVertical: 14,
					fontSize: 16,
					fontFamily: "Inter_400Regular",
					color: palette.text,
				},
				style,
			]}
			onFocus={(e) => {
				keyboardAware?.onInputFocus();
				onFocus?.(e);
			}}
			onContentSizeChange={(e) => {
				const h = e.nativeEvent.contentSize.height;
				// Le champ grandit (nouvelle ligne) : garder son bas visible
				if (props.multiline && h > lastHeight.current && lastHeight.current) {
					keyboardAware?.onInputFocus();
				}
				lastHeight.current = h;
				onContentSizeChange?.(e);
			}}
			{...props}
		/>
	);
};

/** Ligne qui ouvre un sélecteur (valeur + chevron). */
export const PickerRow = ({
	palette,
	label,
	value,
	placeholder,
	onPress,
	last,
	error,
	required,
}) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={`${label} : ${value || placeholder}`}
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
			}}>
			<Text
				style={{
					width: 112,
					fontSize: 16,
					lineHeight: 21,
					color: error ? palette.danger : palette.text,
				}}>
				{label}
				{required ? <Text style={{ color: palette.danger }}> *</Text> : null}
			</Text>
			<Text
				numberOfLines={1}
				style={{
					flex: 1,
					fontSize: 16,
					lineHeight: 21,
					color: value ? palette.text : palette.muted,
				}}>
				{value || placeholder}
			</Text>
			<ChevronRight size={18} color={palette.muted} />
		</View>
		{!last && <Hairline palette={palette} />}
	</Pressable>
);

/** Note sous un champ (aide, succès, erreur). */
export const FieldNote = ({
	palette,
	tone = "muted",
	icon: IconCmp,
	children,
}) => (
	<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
		{IconCmp && <IconCmp size={14} color={palette[tone]} />}
		<Text
			style={{ flex: 1, fontSize: 13, lineHeight: 18, color: palette[tone] }}>
			{children}
		</Text>
	</View>
);

/** Bouton principal. */
export const PrimaryButton = ({
	palette,
	label,
	onPress,
	disabled,
	loading,
	height = 52,
	style,
}) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled || loading}
		accessibilityRole='button'
		accessibilityState={{ disabled: disabled || loading, busy: loading }}
		style={[
			{
				height,
				borderRadius: 12,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: 8,
				paddingHorizontal: 16,
				backgroundColor: palette.tint,
				opacity: disabled ? 0.5 : 1,
			},
			style,
		]}>
		{loading && <ActivityIndicator size='small' color='#FFFFFF' />}
		<Text
			style={{
				fontSize: height > 44 ? 17 : 15,
				fontFamily: "Inter_600SemiBold",
				color: "#FFFFFF",
			}}>
			{label}
		</Text>
	</PressableScale>
);

/** En-tête de feuille : titre + action « Tout effacer ». */
export const SheetHeader = ({
	palette,
	title,
	onClear,
	actionLabel,
	onAction,
}) => (
	<View
		style={{
			width: "100%",
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			paddingHorizontal: 20,
			paddingTop: 8,
			paddingBottom: 16,
		}}>
		<Text
			style={{
				fontSize: 22,
				lineHeight: 28,
				letterSpacing: -0.3,
				fontFamily: "Inter_700Bold",
				color: palette.text,
			}}>
			{title}
		</Text>
		{onClear && (
			<Pressable
				onPress={onClear}
				hitSlop={10}
				accessibilityRole='button'
				style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
				<Text
					style={{
						fontSize: 15,
						fontFamily: "Inter_500Medium",
						color: palette.danger,
					}}>
					Tout effacer
				</Text>
			</Pressable>
		)}
		{!onClear && onAction && (
			<Pressable
				onPress={onAction}
				hitSlop={10}
				accessibilityRole='button'
				style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
				<Text
					style={{
						fontSize: 15,
						fontFamily: "Inter_500Medium",
						color: palette.tint,
					}}>
					{actionLabel}
				</Text>
			</Pressable>
		)}
	</View>
);

/** Ligne de choix multiple (coche à droite). */
export const CheckRow = ({
	palette,
	badge,
	label,
	selected,
	onPress,
	last,
}) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='checkbox'
		accessibilityState={{ checked: selected }}
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
			}}>
			<View
				style={{
					minWidth: 36,
					paddingHorizontal: 6,
					height: 24,
					borderRadius: 6,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: selected ? palette.tint20 : palette.muted20,
				}}>
				<Text
					style={{
						fontSize: 12,
						fontFamily: "Inter_700Bold",
						color: selected ? palette.tint : palette.muted,
					}}>
					{badge}
				</Text>
			</View>
			<Text
				style={{
					flex: 1,
					fontSize: 16,
					lineHeight: 21,
					fontFamily: selected ? "Inter_500Medium" : "Inter_400Regular",
					color: palette.text,
				}}>
				{label}
			</Text>
			{selected && <Check size={20} color={palette.tint} strokeWidth={2.5} />}
		</View>
		{!last && <Hairline palette={palette} inset={64} />}
	</Pressable>
);

/** Ligne de choix unique (coche à droite). */
export const RadioRow = ({ palette, label, selected, onPress, last }) => (
	<View>
		<Pressable
			onPress={onPress}
			accessibilityRole='radio'
			accessibilityState={{ selected }}
			style={({ pressed }) => ({
				backgroundColor: pressed ? palette.muted20 : "transparent",
			})}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					minHeight: 52,
					paddingHorizontal: 16,
				}}>
				<Text
					style={{
						flex: 1,
						fontSize: 16,
						lineHeight: 21,
						fontFamily: selected
							? "Inter_500Medium"
							: "Inter_400Regular",
						color: palette.text,
					}}>
					{label}
				</Text>
				{selected ? (
					<Check size={20} color={palette.tint} strokeWidth={2.5} />
				) : null}
			</View>
		</Pressable>
		{!last && <Hairline palette={palette} />}
	</View>
);
