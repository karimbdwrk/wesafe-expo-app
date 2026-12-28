import React, { useState, useRef, useEffect } from "react";
import {
	View,
	ScrollView,
	Platform,
	Pressable,
	Dimensions,
	KeyboardAvoidingView,
	Keyboard,
	TextInput,
	ActivityIndicator,
} from "react-native";
import DateTimePicker, {
	DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, {
	Easing as REasing,
	FadeIn,
	FadeInLeft,
	FadeInRight,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";

import { Text } from "@/components/ui/text";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import {
	FormSection,
	FormRow,
	RowInput,
	PickerRow,
	FieldNote,
	PrimaryButton,
	SheetHeader,
	Hairline,
} from "@/components/FormKit";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
} from "@/components/ui/alert-dialog";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
} from "@/components/ui/actionsheet";

import {
	ChevronLeft,
	MapPin,
	Plus,
	Trash2,
	Clock,
	Check,
	CheckCircle,
	AlertCircle,
	Info,
	Search,
	FileSignature,
	FilePen,
	Send,
} from "lucide-react-native";

import { createSupabaseClient } from "@/lib/supabase";
import { regions } from "@/constants/regions";
import { departements } from "@/constants/departements";
import { sendRecruitmentStatusEmail } from "@/utils/sendRecruitmentStatusEmail";

import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

// ─── Constants ─────────────────────────────────────────────────────────────────

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// 5 étapes de saisie, puis le récapitulatif
const STEPS = [
	{
		id: 1,
		title: "Le contrat",
		hint: "Choisissez le type de contrat et ses dates.",
	},
	{
		id: 2,
		title: "Le poste",
		hint: "L'intitulé, le lieu de travail et les missions confiées.",
	},
	{
		id: 3,
		title: "Horaires",
		hint: "Le volume d'heures et, si vous le connaissez, le planning.",
	},
	{
		id: 4,
		title: "Rémunération",
		hint: "Le salaire brut, les conditions de travail et les primes.",
	},
	{
		id: 5,
		title: "Équipement et clauses",
		hint: "Facultatif : l'équipement fourni et vos clauses particulières.",
	},
	{
		id: 6,
		title: "Récapitulatif",
		hint: "Relisez le contrat avant de le générer.",
	},
];
const FORM_STEPS = STEPS.length - 1;
const RECAP_STEP = STEPS.length;

// Montant en euros, sans décimales : « 1 896 € »
const formatEuros = (value) =>
	`${Math.round(value).toLocaleString("fr-FR")} €`;

// Estimation du salaire brut : taux horaire × volume horaire
const grossEstimate = (hourlyRate, hours) => {
	const rate = parseFloat(String(hourlyRate ?? "").replace(",", "."));
	const total = parseFloat(String(hours ?? "").replace(",", "."));
	if (!(rate > 0) || !(total > 0)) return null;
	return rate * total;
};

const CONTRACT_TYPES = [
	{ value: "CDI", label: "CDI" },
	{ value: "CDD", label: "CDD" },
	{ value: "CDD Vacations", label: "Vacations" },
];

const WEEK_DAYS = [
	"Lundi",
	"Mardi",
	"Mercredi",
	"Jeudi",
	"Vendredi",
	"Samedi",
	"Dimanche",
];

const BONUS_FIELDS = [
	{ key: "meal_bonus", label: "Prime panier repas (€)" },
	{ key: "transport_bonus", label: "Indemnité transport (€)" },
	{ key: "night_bonus", label: "Prime nuit (€)" },
	{ key: "sunday_bonus", label: "Prime dimanche (€)" },
	{ key: "holiday_bonus", label: "Prime jour férié (€)" },
];

const CONDITION_FIELDS = [
	{ key: "is_night", label: "Travail de nuit" },
	{ key: "is_sunday", label: "Travail le dimanche" },
	{ key: "is_holiday", label: "Travail les jours fériés" },
];

const LOCATION_TYPES = [
	{ value: "single", label: "Adresse unique" },
	{ value: "multiple", label: "Plusieurs adresses" },
	{ value: "zone", label: "Zone / Région" },
];

const CDD_REASON_CODES = [
	{ value: "remplacement", label: "Remplacement d'un salarié" },
	{
		value: "accroissement_temporaire",
		label: "Accroissement temporaire d'activité",
	},
	{ value: "evenementiel", label: "Événementiel" },
	{ value: "saisonnier", label: "Emploi saisonnier" },
];

// ─── Utility helpers ────────────────────────────────────────────────────────────

const formatDate = (date) => date?.toLocaleDateString("fr-FR") ?? "";

const formatTime = (date) => {
	const h = String(date.getHours()).padStart(2, "0");
	const m = String(date.getMinutes()).padStart(2, "0");
	return `${h}:${m}`;
};

const formatDateISO = (d) => (d ? d.toISOString().split("T")[0] : null);

const isoToDate = (iso) => (iso ? new Date(iso) : null);

const toFloatOrNull = (v) => (v ? parseFloat(v) : null);

const numToStr = (v) => (v != null ? String(v) : "");

const scheduleRecapLabel = (formData) => {
	if (formData.contract_type !== "CDD Vacations" && !formData.schedule_known)
		return "Non communiqué";
	if (formData.contract_type === "CDI")
		return (
			Object.entries(formData.week_schedule)
				.filter(([, v]) => v.enabled)
				.map(
					([d, v]) =>
						`${d.slice(0, 3)}${v.start ? ` ${v.start}→${v.end}` : ""}`,
				)
				.join(", ") || "Aucun jour"
		);
	return formData.vacations.length
		? `${formData.vacations.length} vacation(s)`
		: "Aucune vacation";
};

// ─── Sub-components ─────────────────────────────────────────────────────────────

/** Date longue pour les lignes de formulaire : « lundi 3 mars 2026 ». */
const longDate = (date) =>
	date
		? date.toLocaleDateString("fr-FR", {
				weekday: "short",
				day: "numeric",
				month: "long",
				year: "numeric",
			})
		: "";

/** Segment de la barre de progression : se remplit de gauche à droite (ease-out). */
const ProgressSegment = ({ palette, filled }) => {
	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(filled ? 1 : 0);
	useEffect(() => {
		const target = filled ? 1 : 0;
		progress.value = reduceMotion
			? target
			: withTiming(target, {
					duration: 450,
					easing: REasing.out(REasing.cubic),
				});
	}, [filled, reduceMotion]);
	const fillStyle = useAnimatedStyle(() => ({
		width: `${progress.value * 100}%`,
	}));
	return (
		<View
			style={{
				flex: 1,
				height: 4,
				borderRadius: 2,
				overflow: "hidden",
				backgroundColor: palette.muted20,
			}}>
			<Reanimated.View
				style={[
					{
						height: "100%",
						borderRadius: 2,
						backgroundColor: palette.tint,
					},
					fillStyle,
				]}
			/>
		</View>
	);
};

/** Contrôle segmenté iOS (type de contrat, type de lieu). */
const Segmented = ({ palette, options, value, onChange }) => (
	<View
		accessibilityRole='tablist'
		style={{
			flexDirection: "row",
			padding: 2,
			borderRadius: 9,
			backgroundColor: palette.muted20,
		}}>
		{options.map((opt) => {
			const active = value === opt.value;
			return (
				<PressableScale
					key={opt.value}
					onPress={() => onChange(opt.value)}
					pressedScale={0.97}
					accessibilityRole='tab'
					accessibilityState={{ selected: active }}
					style={{
						flex: 1,
						height: 34,
						borderRadius: 7,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: active
							? palette.cardBackground
							: "transparent",
						borderWidth: active ? 1 : 0,
						borderColor: palette.border,
					}}>
					<Text
						numberOfLines={1}
						style={{
							fontSize: 14,
							fontFamily: active
								? "Inter_600SemiBold"
								: "Inter_500Medium",
							color: active ? palette.text : palette.muted,
						}}>
						{opt.label}
					</Text>
				</PressableScale>
			);
		})}
	</View>
);

/**
 * Interrupteur façon iOS : rond blanc, piste grise éteinte, violette allumée.
 * Le rond est fixé en blanc, sinon Android le teinte avec la couleur d'accent
 * du système (bleu) par-dessus la piste violette.
 */
const ThemedSwitch = ({ palette, value, onValueChange, label }) => (
	<Switch
		value={value}
		onValueChange={onValueChange}
		accessibilityLabel={label}
		trackColor={{ false: palette.muted50, true: palette.tint }}
		thumbColor='#FFFFFF'
		ios_backgroundColor={palette.muted50}
	/>
);

/** Ligne libellé + interrupteur. */
const SwitchRow = ({
	palette,
	label,
	subtitle,
	value,
	onValueChange,
	last,
}) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
				paddingVertical: subtitle ? 10 : 0,
			}}>
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						color: palette.text,
					}}>
					{label}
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
			<ThemedSwitch
				palette={palette}
				value={value}
				onValueChange={onValueChange}
				label={label}
			/>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

/** Zone de texte multiligne sans bordure, dans une carte groupée. */
const MultilineInput = ({ palette, minHeight = 110, ...props }) => (
	<TextInput
		multiline
		textAlignVertical='top'
		autoCapitalize='sentences'
		placeholderTextColor={palette.muted}
		style={{
			minHeight,
			paddingHorizontal: 16,
			paddingTop: 14,
			paddingBottom: 14,
			fontSize: 16,
			lineHeight: 22,
			fontFamily: "Inter_400Regular",
			color: palette.text,
		}}
		{...props}
	/>
);

/** Unité affichée à droite d'un champ numérique (€/h, h, €). */
const Unit = ({ palette, children }) => (
	<Text style={{ fontSize: 16, lineHeight: 21, color: palette.muted }}>
		{children}
	</Text>
);

/** Pastille d'heure cliquable (« 08:00 » ou « Début »). */
const TimeChip = ({ palette, value, placeholder, onPress }) => (
	<PressableScale
		onPress={onPress}
		pressedScale={0.95}
		accessibilityRole='button'
		accessibilityLabel={`${placeholder} : ${value || "non renseignée"}`}
		style={{
			minWidth: 76,
			height: 34,
			paddingHorizontal: 12,
			borderRadius: 8,
			backgroundColor: value ? palette.tint20 : palette.muted20,
			alignItems: "center",
			justifyContent: "center",
		}}>
		<Text
			style={{
				fontSize: 15,
				fontFamily: value ? "Inter_600SemiBold" : "Inter_500Medium",
				color: value ? palette.tint : palette.muted,
				fontVariant: ["tabular-nums"],
			}}>
			{value || placeholder}
		</Text>
	</PressableScale>
);

/** Plage horaire : début → fin. */
const TimeRangePicker = ({
	palette,
	startValue,
	endValue,
	onStartPress,
	onEndPress,
}) => (
	<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
		<Clock size={15} color={palette.muted} />
		<TimeChip
			palette={palette}
			value={startValue}
			placeholder='Début'
			onPress={onStartPress}
		/>
		<Text style={{ fontSize: 15, color: palette.muted }}>→</Text>
		<TimeChip
			palette={palette}
			value={endValue}
			placeholder='Fin'
			onPress={onEndPress}
		/>
	</View>
);

/** Ligne d'action « + Ajouter … » en bas d'une carte groupée. */
const AddRow = ({ palette, label, onPress }) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
				minHeight: 52,
				paddingHorizontal: 16,
			}}>
			<Plus size={20} color={palette.tint} />
			<Text
				style={{
					fontSize: 16,
					fontFamily: "Inter_500Medium",
					color: palette.tint,
				}}>
				{label}
			</Text>
		</View>
	</Pressable>
);

/** Champ de recherche d'adresse (loupe + saisie). */
const SearchInput = ({ palette, trailing, ...props }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 10,
			paddingHorizontal: 16,
		}}>
		<Search size={17} color={palette.muted} />
		<RowInput palette={palette} autoCorrect={false} {...props} />
		{trailing}
	</View>
);

/** Suggestions d'adresses, en lignes dans la carte. */
const AddressSuggestionList = ({ palette, results, onSelect, renderBadge }) => {
	if (!results?.length) return null;
	return (
		<View>
			{results.map((item, idx) => (
				<View key={idx}>
					<Hairline palette={palette} />
					<Pressable
						onPress={() => onSelect(item)}
						accessibilityRole='button'
						accessibilityLabel={item.label}
						style={({ pressed }) => ({
							backgroundColor: pressed
								? palette.muted20
								: "transparent",
						})}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
								paddingHorizontal: 16,
								paddingVertical: 12,
							}}>
							{renderBadge ? (
								renderBadge(item)
							) : (
								<MapPin size={16} color={palette.muted} />
							)}
							<Text
								style={{
									flex: 1,
									fontSize: 15,
									lineHeight: 20,
									color: palette.text,
								}}>
								{item.label}
							</Text>
						</View>
					</Pressable>
				</View>
			))}
		</View>
	);
};

/** Adresse retenue (coche verte), affichée sous le champ de recherche. */
const SelectedAddressRow = ({ palette, address, accent = "success" }) => {
	if (!address) return null;
	return (
		<View>
			<Hairline palette={palette} />
			<View
				accessibilityLiveRegion='polite'
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 10,
					paddingHorizontal: 16,
					paddingVertical: 12,
				}}>
				<CheckCircle size={17} color={palette[accent]} />
				<Text
					style={{
						flex: 1,
						fontSize: 15,
						lineHeight: 20,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{address.label}
				</Text>
			</View>
		</View>
	);
};

/** Badge DÉP / RÉG devant une suggestion de zone. */
const ZoneBadge = ({ palette, type }) => (
	<View
		style={{
			minWidth: 38,
			paddingHorizontal: 6,
			height: 22,
			borderRadius: 6,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: type === "reg" ? palette.info20 : palette.tint20,
		}}>
		<Text
			style={{
				fontSize: 11,
				fontFamily: "Inter_700Bold",
				color: type === "reg" ? palette.info : palette.tint,
			}}>
			{type === "reg" ? "RÉG" : "DÉP"}
		</Text>
	</View>
);

/** Ligne de récapitulatif : libellé à gauche, valeur à droite (ou en dessous si stacked). */
const InfoRow = ({ palette, label, value, stacked, last }) => (
	<View>
		<View
			style={{
				flexDirection: stacked ? "column" : "row",
				alignItems: stacked ? "stretch" : "flex-start",
				gap: stacked ? 4 : 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
			}}>
			<Text
				style={{
					width: stacked ? undefined : 128,
					fontSize: stacked ? 13 : 16,
					lineHeight: stacked ? 18 : 21,
					color: palette.muted,
				}}>
				{label}
			</Text>
			<Text
				style={{
					flex: stacked ? undefined : 1,
					textAlign: stacked ? "left" : "right",
					fontSize: stacked ? 15 : 16,
					lineHeight: stacked ? 22 : 21,
					fontFamily: stacked
						? "Inter_400Regular"
						: "Inter_500Medium",
					color: palette.text,
				}}>
				{value}
			</Text>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

/** Section de récapitulatif : n'affiche que les lignes renseignées. */
const SummarySection = ({ palette, title, rows, action, emptyLabel }) => {
	const filled = rows.filter((r) => r.value);
	if (!filled.length && !action) return null;
	return (
		<FormSection palette={palette} title={title} action={action}>
			{!filled.length && (
				<Text
					style={{
						paddingHorizontal: 16,
						paddingVertical: 12,
						fontSize: 16,
						lineHeight: 21,
						color: palette.muted,
					}}>
					{emptyLabel || "Rien de renseigné"}
				</Text>
			)}
			{filled.map((r, i) => (
				<InfoRow
					key={r.label}
					palette={palette}
					label={r.label}
					value={r.value}
					stacked={r.stacked}
					last={i === filled.length - 1}
				/>
			))}
		</FormSection>
	);
};

// Unified date/time picker actionsheet
// pickerState shape: { mode: 'date'|'time', title: string, value: Date, onConfirm: (date) => void }
const PickerActionsheet = ({
	palette,
	isDark,
	pickerState,
	onClose,
	onChange,
	onConfirm,
}) => (
	<Actionsheet isOpen={pickerState !== null} onClose={onClose}>
		<ActionsheetBackdrop />
		<ActionsheetContent
			style={{
				backgroundColor: palette.background,
				paddingHorizontal: 0,
				paddingBottom: 0,
			}}>
			<ActionsheetDragIndicatorWrapper>
				<ActionsheetDragIndicator />
			</ActionsheetDragIndicatorWrapper>
			<SheetHeader palette={palette} title={pickerState?.title} />
			<DateTimePicker
				value={pickerState?.value || new Date()}
				mode={pickerState?.mode || "date"}
				display='spinner'
				locale='fr-FR'
				is24Hour
				minuteInterval={pickerState?.mode === "time" ? 5 : undefined}
				onChange={onChange}
				themeVariant={isDark ? "dark" : "light"}
				textColor={palette.text}
				style={{ width: "100%" }}
			/>
			<View
				style={{
					width: "100%",
					paddingHorizontal: 20,
					paddingTop: 12,
					paddingBottom: 32,
				}}>
				<PrimaryButton
					palette={palette}
					label='Valider'
					onPress={onConfirm}
				/>
			</View>
		</ActionsheetContent>
	</Actionsheet>
);

// CDD reason-code selector actionsheet
const ReasonCodeSheet = ({ palette, isOpen, onClose, value, onChange }) => (
	<Actionsheet isOpen={isOpen} onClose={onClose}>
		<ActionsheetBackdrop />
		<ActionsheetContent
			style={{
				backgroundColor: palette.background,
				paddingHorizontal: 0,
				paddingBottom: 0,
			}}>
			<ActionsheetDragIndicatorWrapper>
				<ActionsheetDragIndicator />
			</ActionsheetDragIndicatorWrapper>
			<SheetHeader palette={palette} title='Motif de recours' />
			<View
				style={{
					width: "100%",
					paddingHorizontal: 20,
					paddingBottom: 40,
				}}>
				<FormSection palette={palette}>
					{CDD_REASON_CODES.map(({ value: v, label }, idx) => {
						const selected = value === v;
						return (
							<Pressable
								key={v}
								onPress={() => onChange(v)}
								accessibilityRole='radio'
								accessibilityState={{ selected }}
								style={({ pressed }) => ({
									backgroundColor: pressed
										? palette.muted20
										: "transparent",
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
									{selected && (
										<Check
											size={20}
											color={palette.tint}
											strokeWidth={2.5}
										/>
									)}
								</View>
								{idx < CDD_REASON_CODES.length - 1 && (
									<Hairline palette={palette} />
								)}
							</Pressable>
						);
					})}
				</FormSection>
			</View>
		</ActionsheetContent>
	</Actionsheet>
);

/** Option de la fenêtre finale (brouillon / publication). */
const DialogOption = ({
	palette,
	icon: IconCmp,
	accent,
	title,
	description,
	onPress,
}) => (
	<PressableScale
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={`${title}. ${description}`}
		style={{
			flexDirection: "row",
			alignItems: "flex-start",
			gap: 12,
			padding: 14,
			borderRadius: 12,
			borderWidth: 1,
			borderColor: accent === "tint" ? palette.tint50 : palette.border,
			backgroundColor:
				accent === "tint" ? palette.tint20 : palette.background,
		}}>
		<View
			style={{
				width: 32,
				height: 32,
				borderRadius: 8,
				backgroundColor:
					accent === "tint" ? palette.tint : palette.muted20,
				alignItems: "center",
				justifyContent: "center",
			}}>
			<IconCmp
				size={17}
				color={accent === "tint" ? "#FFFFFF" : palette.text}
			/>
		</View>
		<View style={{ flex: 1, gap: 2 }}>
			<Text
				style={{
					fontSize: 16,
					lineHeight: 21,
					fontFamily: "Inter_600SemiBold",
					color: accent === "tint" ? palette.tint : palette.text,
				}}>
				{title}
			</Text>
			<Text
				style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
				{description}
			</Text>
		</View>
	</PressableScale>
);

// Final-step confirm dialog — draft vs publish
const ConfirmDialog = ({
	palette,
	isOpen,
	onClose,
	existingStatus,
	applicantFirstName,
	applicantLastName,
	jobTitle,
	onDraft,
	onPublish,
}) => (
	<AlertDialog isOpen={isOpen} onClose={onClose}>
		<AlertDialogBackdrop />
		<AlertDialogContent
			style={{
				backgroundColor: palette.cardBackground,
				borderRadius: 20,
				borderWidth: 1,
				borderColor: palette.border,
				padding: 24,
				margin: 20,
			}}>
			<View style={{ alignItems: "center", gap: 8 }}>
				<View
					style={{
						width: 56,
						height: 56,
						borderRadius: 28,
						backgroundColor: palette.tint20,
						alignItems: "center",
						justifyContent: "center",
						marginBottom: 4,
					}}>
					<FileSignature size={26} color={palette.tint} />
				</View>
				<Text
					style={{
						fontSize: 20,
						lineHeight: 25,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
						textAlign: "center",
					}}>
					{existingStatus === "published"
						? "Enregistrer les modifications ?"
						: "Générer le contrat ?"}
				</Text>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
					}}>
					Contrat de{" "}
					<Text
						style={{
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						{applicantFirstName} {applicantLastName}
					</Text>
					{jobTitle ? (
						<>
							{" "}
							pour le poste{" "}
							<Text
								style={{
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{jobTitle}
							</Text>
						</>
					) : null}
					.
				</Text>
			</View>

			<View style={{ gap: 10, marginTop: 20 }}>
				<DialogOption
					palette={palette}
					icon={Send}
					accent='tint'
					title={
						existingStatus === "published"
							? "Enregistrer les modifications"
							: "Publier et envoyer"
					}
					description={
						existingStatus === "published"
							? "Le contrat est déjà publié : le candidat verra les modifications immédiatement."
							: "Le candidat reçoit le contrat pour signature. Action irréversible."
					}
					onPress={onPublish}
				/>
				{existingStatus !== "published" && (
					<DialogOption
						palette={palette}
						icon={FilePen}
						title='Enregistrer en brouillon'
						description='À compléter plus tard. Le candidat ne peut pas encore le signer.'
						onPress={onDraft}
					/>
				)}
			</View>

			<PressableScale
				onPress={onClose}
				accessibilityRole='button'
				style={{
					marginTop: 12,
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
					Annuler
				</Text>
			</PressableScale>
		</AlertDialogContent>
	</AlertDialog>
);

// ─── Main Component ─────────────────────────────────────────────────────────────

const ContractGenerationScreen = () => {
	const { application_id } = useLocalSearchParams();
	const { isDark } = useTheme();
	const scheme = isDark ? "dark" : "light";
	const {
		background: bg,
		cardBackground: cardBg,
		border,
		text: textPrimary,
		muted,
		tint,
		success,
		danger,
	} = Colors[scheme];

	const router = useRouter();
	const toast = useToast();
	const { accessToken } = useAuth();
	const { getById, updateApplicationStatus } = useDataContext();

	// ─── Application state ──────────────────────────────────────────────────────

	const [applicationData, setApplicationData] = useState(null);
	const [existingContractId, setExistingContractId] = useState(null);
	const [existingContractStatus, setExistingContractStatus] = useState(null);

	// ─── UI state ───────────────────────────────────────────────────────────────

	const [currentStep, setCurrentStep] = useState(1);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [showConfirmDialog, setShowConfirmDialog] = useState(false);
	const [showReasonCodeSheet, setShowReasonCodeSheet] = useState(false);

	// Unified picker state — replaces 6 separate picker/temp-date state vars
	const [pickerState, setPickerState] = useState(null);

	// ─── Address autocomplete state ─────────────────────────────────────────────

	const [singleAddr, setSingleAddr] = useState({
		query: "",
		results: [],
		selected: null,
	});
	// Each entry: { query, results, selected }
	const [multiAddresses, setMultiAddresses] = useState([
		{ query: "", results: [], selected: null },
	]);
	const [zoneAddr, setZoneAddr] = useState({
		query: "",
		results: [],
		selected: null,
	});

	// ─── Animations ─────────────────────────────────────────────────────────────

	const scrollViewRefs = useRef([]);
	const currentStepRef = useRef(currentStep);
	// Sections repérées pour y faire défiler l'écran en cas d'erreur
	const sectionRefs = useRef({});
	// Sens du dernier changement d'étape : 1 en avant, -1 en arrière
	const stepDirection = useRef(0);
	// Étape ouverte depuis « Modifier » du récapitulatif
	const [returnToRecap, setReturnToRecap] = useState(false);
	const reduceMotion = useReducedMotion();

	// ─── Form state ─────────────────────────────────────────────────────────────

	const [formData, setFormData] = useState({
		// Step 1
		contract_type: "",
		cdd_reason_code: "",
		contract_reason: "",
		start_date: null,
		end_date: null,
		total_hours: "",
		schedule_known: false,
		week_schedule: {
			Lundi: { enabled: false, start: "", end: "" },
			Mardi: { enabled: false, start: "", end: "" },
			Mercredi: { enabled: false, start: "", end: "" },
			Jeudi: { enabled: false, start: "", end: "" },
			Vendredi: { enabled: false, start: "", end: "" },
			Samedi: { enabled: false, start: "", end: "" },
			Dimanche: { enabled: false, start: "", end: "" },
		},
		vacations: [],
		// Step 2
		work_location_name: "",
		work_location: "",
		work_location_type: "single",
		work_locations: [""],
		job_title: "",
		job_description: "",
		// Step 3
		hourly_rate: "",
		meal_bonus: "",
		transport_bonus: "",
		night_bonus: "",
		sunday_bonus: "",
		holiday_bonus: "",
		overtime_rate: "",
		is_night: false,
		is_sunday: false,
		is_holiday: false,
		// Step 4
		equipment_provided: false,
		equipment_details: "",
		trial_period: "",
		custom_clauses: "",
	});

	// ─── Effects ─────────────────────────────────────────────────────────────────

	useEffect(() => {
		currentStepRef.current = currentStep;
	}, [currentStep]);

	// Autoscroll to keep focused input above keyboard
	useEffect(() => {
		const event =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const sub = Keyboard.addListener(event, (e) => {
			const focused = TextInput.State.currentlyFocusedInput?.();
			if (!focused) return;
			const scrollRef =
				scrollViewRefs.current[currentStepRef.current - 1];
			if (!scrollRef) return;
			focused.measureInWindow((x, y, width, height) => {
				const windowHeight = Dimensions.get("window").height;
				const visibleHeight = windowHeight - e.endCoordinates.height;
				const targetScrollOffset = y + height / 2 - visibleHeight / 2;
				if (targetScrollOffset > 0)
					scrollRef.scrollTo({
						y: targetScrollOffset,
						animated: true,
					});
			});
		});
		return () => sub.remove();
	}, []);

	// Fetch application + existing contract, then pre-fill form
	useEffect(() => {
		if (!application_id) return;

		const parseVacations = (raw) => {
			let arr = raw;
			if (typeof raw === "string") {
				try {
					arr = JSON.parse(raw);
				} catch {
					return [];
				}
			}
			if (!arr || !Array.isArray(arr)) return [];
			return arr.map((v) => ({
				date: v.date ? new Date(v.date) : null,
				start_time: v.start_time || "",
				end_time: v.end_time || "",
			}));
		};

		const fetchApplicationData = async () => {
			try {
				const supabase = createSupabaseClient(accessToken);
				const data = await getById(
					"applications",
					application_id,
					"*,jobs(*), profiles(*), companies(*)",
				);
				setApplicationData(data);

				const { data: existingContract } = await supabase
					.from("contracts")
					.select("*")
					.eq("apply_id", application_id)
					.in("status", ["draft", "published"])
					.order("created_at", { ascending: false })
					.limit(1)
					.maybeSingle();

				if (existingContract) {
					setExistingContractId(existingContract.id);
					setExistingContractStatus(existingContract.status);
					const ct = existingContract;
					const schedule = ct.schedule || {};
					const wLocType = ct.work_location_type || "single";
					const wLocs =
						wLocType === "multiple"
							? (() => {
									try {
										return (
											JSON.parse(ct.work_location) || [""]
										);
									} catch {
										return [""];
									}
								})()
							: [""];

					setFormData((prev) => ({
						...prev,
						contract_type: ct.contract_type || "",
						cdd_reason_code: ct.cdd_reason_code || "",
						contract_reason: ct.contract_reason || "",
						start_date: isoToDate(ct.start_date),
						end_date: isoToDate(ct.end_date),
						total_hours: numToStr(ct.total_hours),
						schedule_known:
							ct.contract_type === "CDD Vacations"
								? true
								: (schedule.schedule_known ?? false),
						week_schedule:
							schedule.week_schedule ?? prev.week_schedule,
						vacations: parseVacations(schedule.vacations),
						work_location:
							wLocType !== "multiple"
								? ct.work_location || ""
								: "",
						work_location_name: ct.work_location_name || "",
						work_location_type: wLocType,
						work_locations: wLocs,
						job_title: ct.job_title || "",
						job_description: ct.job_description || "",
						hourly_rate: numToStr(ct.hourly_rate),
						meal_bonus: numToStr(ct.meal_bonus),
						transport_bonus: numToStr(ct.transport_bonus),
						night_bonus: numToStr(ct.night_bonus),
						sunday_bonus: numToStr(ct.sunday_bonus),
						holiday_bonus: numToStr(ct.holiday_bonus),
						overtime_rate: numToStr(ct.overtime_rate),
						is_night: ct.is_night ?? false,
						is_sunday: ct.is_sunday ?? false,
						is_holiday: ct.is_holiday ?? false,
						equipment_provided: ct.equipment_provided ?? false,
						equipment_details: ct.equipment_details || "",
						trial_period: ct.trial_period || "",
						custom_clauses: ct.custom_clauses || "",
					}));

					// If the job has date_mode=vacations, force the type and
					// fill vacations from the job when the contract has none yet
					const job = data?.jobs;
					if (job?.date_mode === "vacations") {
						const jobVacations = parseVacations(job.vacations);
						if (jobVacations.length > 0) {
							setFormData((prev) => ({
								...prev,
								contract_type: "CDD Vacations",
								schedule_known: true,
								vacations:
									prev.vacations.length > 0
										? prev.vacations
										: jobVacations,
							}));
						}
					}
					return;
				}

				const job = data?.jobs;
				if (!job) return;

				const mapContractType = (v) => {
					if (!v) return "";
					const normalized = v.trim();
					if (normalized.toUpperCase() === "CDI") return "CDI";
					if (normalized.toUpperCase() === "CDD") return "CDD";
					if (normalized === "CDD Vacations") return "CDD Vacations";
					return "";
				};

				const vacations = parseVacations(job.vacations);
				const isVacationsMode =
					job.date_mode === "vacations" && vacations.length > 0;
				const mappedType = isVacationsMode
					? "CDD Vacations"
					: mapContractType(job.contract_type);
				setFormData((prev) => ({
					...prev,
					contract_type: mappedType || prev.contract_type,
					start_date: isoToDate(job.start_date) ?? prev.start_date,
					end_date: isoToDate(job.end_date) ?? prev.end_date,
					job_title: job.title || prev.job_title,
					hourly_rate: job.salary_hourly
						? String(job.salary_hourly)
						: prev.hourly_rate,
					...(vacations.length > 0 && {
						schedule_known: true,
						vacations,
					}),
					...(mappedType === "CDD Vacations" && {
						schedule_known: true,
					}),
				}));
			} catch (err) {
				console.error("[ContractGen] Erreur fetch application :", err);
			}
		};

		fetchApplicationData();
	}, [application_id]);

	// ─── Form helpers ────────────────────────────────────────────────────────────

	const updateField = (field, value) =>
		setFormData((prev) => ({ ...prev, [field]: value }));

	const updateWeekDay = (day, field, value) =>
		setFormData((prev) => ({
			...prev,
			week_schedule: {
				...prev.week_schedule,
				[day]: { ...prev.week_schedule[day], [field]: value },
			},
		}));

	const addVacation = () =>
		setFormData((prev) => ({
			...prev,
			vacations: [
				...prev.vacations,
				{ date: null, start_time: "", end_time: "" },
			],
		}));

	const removeVacation = (index) =>
		setFormData((prev) => ({
			...prev,
			vacations: prev.vacations.filter((_, i) => i !== index),
		}));

	const updateVacation = (index, field, value) =>
		setFormData((prev) => {
			const updated = [...prev.vacations];
			updated[index] = { ...updated[index], [field]: value };
			return { ...prev, vacations: updated };
		});

	// ─── Address helpers ─────────────────────────────────────────────────────────

	const searchAddress = async (query, callback) => {
		if (!query || query.length < 3) {
			callback([]);
			return;
		}
		try {
			const res = await fetch(
				`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=5`,
			);
			const data = await res.json();
			callback(
				(data.features || []).map((item) => ({
					label: item.properties.label,
					city: item.properties.city,
					postcode: item.properties.postcode,
					street: item.properties.name,
				})),
			);
		} catch {
			callback([]);
		}
	};

	const searchZone = (query) => {
		if (!query || query.length < 3) {
			setZoneAddr((p) => ({ ...p, results: [] }));
			return;
		}
		const q = query.toLowerCase();
		const depMatches = departements
			.filter(
				(d) =>
					d.nom.toLowerCase().includes(q) ||
					d.code.toLowerCase().includes(q),
			)
			.slice(0, 5)
			.map((d) => ({ label: `${d.nom} (${d.code})`, type: "dep" }));
		const regMatches = regions
			.filter((r) => r.nom.toLowerCase().includes(q))
			.slice(0, 5)
			.map((r) => ({ label: `Région ${r.nom}`, type: "reg" }));
		setZoneAddr((p) => ({
			...p,
			results: [...depMatches, ...regMatches].slice(0, 5),
		}));
	};

	const resetAddressState = () => {
		setSingleAddr({ query: "", results: [], selected: null });
		setMultiAddresses([{ query: "", results: [], selected: null }]);
		setZoneAddr({ query: "", results: [], selected: null });
	};

	const updateMultiAddress = (i, patch) =>
		setMultiAddresses((prev) => {
			const updated = [...prev];
			updated[i] = { ...updated[i], ...patch };
			return updated;
		});

	const handleMultiAddressQuery = (i, v) => {
		updateMultiAddress(i, { query: v, selected: null });
		const ul = [...formData.work_locations];
		ul[i] = v;
		updateField("work_locations", ul);
		searchAddress(v, (results) => updateMultiAddress(i, { results }));
	};

	const handleMultiAddressSelect = (i, item) => {
		updateMultiAddress(i, { query: "", results: [], selected: item });
		const ul = [...formData.work_locations];
		ul[i] = item.label;
		updateField("work_locations", ul);
	};

	const addMultiAddress = () => {
		setMultiAddresses((prev) => [
			...prev,
			{ query: "", results: [], selected: null },
		]);
		updateField("work_locations", [...formData.work_locations, ""]);
	};

	const removeMultiAddress = (i) => {
		setMultiAddresses((prev) => prev.filter((_, idx) => idx !== i));
		updateField(
			"work_locations",
			formData.work_locations.filter((_, idx) => idx !== i),
		);
	};

	// ─── Picker helpers ──────────────────────────────────────────────────────────

	const openPicker = (mode, title, value, onConfirm) => {
		// Android : le sélecteur est une boîte de dialogue native. Monté dans
		// l'Actionsheet, il se rouvrait à chaque rendu tant que la feuille restait
		// ouverte. On l'ouvre donc une seule fois via l'API impérative ;
		// « OK » valide directement, « Annuler » ferme sans rien changer.
		if (Platform.OS === "android") {
			DateTimePickerAndroid.open({
				value: value || new Date(),
				mode,
				is24Hour: true,
				onChange: (event, date) => {
					if (event.type === "set" && date) onConfirm(date);
				},
			});
			return;
		}
		setPickerState({ mode, title, value: value || new Date(), onConfirm });
	};

	const handlePickerChange = (_, date) => {
		if (date) setPickerState((p) => (p ? { ...p, value: date } : null));
	};

	const handlePickerConfirm = () => {
		if (pickerState) {
			pickerState.onConfirm(pickerState.value);
			setPickerState(null);
		}
	};

	// ─── Navigation helpers ──────────────────────────────────────────────────────

	const showError = (message) =>
		toast.show({
			placement: "top",
			render: ({ id }) => (
				<CustomToast
					id={id}
					icon={AlertCircle}
					color={danger}
					title={message}
				/>
			),
		});

	// Changement d'étape : l'étape entre du côté où l'on va (glissé court + fondu)
	const goToStep = (step) => {
		if (step === currentStep) return;
		stepDirection.current = step > currentStep ? 1 : -1;
		Keyboard.dismiss();
		if (step === RECAP_STEP) setReturnToRecap(false);
		setCurrentStep(step);
	};

	const goToPreviousStep = () => {
		if (currentStep > 1) goToStep(currentStep - 1);
	};

	// « Modifier » dans le récapitulatif
	const editStep = (step) => {
		goToStep(step);
		setReturnToRecap(true);
	};

	// Fait défiler l'étape affichée jusqu'à la section en erreur
	const revealSection = (key) => {
		const scroller = scrollViewRefs.current[currentStep - 1];
		if (!scroller) return;
		const node = key ? sectionRefs.current[key] : null;
		if (!node) {
			scroller.scrollTo({ y: 0, animated: true });
			return;
		}
		node.measureLayout(
			scroller,
			(x, y) =>
				scroller.scrollTo({ y: Math.max(0, y - 12), animated: true }),
			() => scroller.scrollTo({ y: 0, animated: true }),
		);
	};

	// Repère de section : `sectionRef={sectionRef("lieu")}`
	const sectionRef = (key) => (node) => {
		sectionRefs.current[key] = node;
	};

	// Vérifie une étape ; en erreur : message + défilement jusqu'à la section
	const validateStep = (step = currentStep, reveal = step === currentStep) => {
		const fail = (key, message) => {
			showError(message);
			if (reveal) revealSection(key);
			return false;
		};
		switch (step) {
			case 1:
				if (!formData.contract_type)
					return fail("type", "Veuillez choisir un type de contrat");
				if (
					formData.contract_type !== "CDD Vacations" &&
					!formData.start_date
				)
					return fail("dates", "Veuillez saisir une date de début");
				if (formData.contract_type === "CDD" && !formData.end_date)
					return fail(
						"dates",
						"La date de fin est obligatoire pour un CDD",
					);
				if (
					["CDD", "CDD Vacations"].includes(formData.contract_type) &&
					!formData.cdd_reason_code
				)
					return fail(
						"motif",
						"Le motif de recours est obligatoire pour un CDD",
					);
				break;
			case 2:
				if (!formData.job_title.trim())
					return fail("poste", "Veuillez saisir l'intitulé du poste");
				if (formData.work_location_type === "multiple") {
					if (
						formData.work_locations.length === 0 ||
						formData.work_locations.every((a) => !a.trim())
					)
						return fail(
							"lieu",
							"Veuillez saisir au moins une adresse",
						);
				} else if (!formData.work_location.trim())
					return fail("lieu", "Veuillez saisir le lieu de travail");
				if (!formData.job_description?.trim())
					return fail(
						"missions",
						"La description des missions est obligatoire",
					);
				break;
			case 3:
				if (!formData.total_hours || formData.total_hours.trim() === "")
					return fail("heures", "Le nombre d'heures est obligatoire");
				break;
			case 4:
				if (!formData.hourly_rate)
					return fail("salaire", "Veuillez saisir le taux horaire");
				break;
			default:
				break;
		}
		return true;
	};

	// Valide les étapes `from` à 5 ; à la première en erreur, on l'ouvre
	const validateFrom = (from) => {
		for (let step = from; step <= FORM_STEPS; step++) {
			if (!validateStep(step)) {
				if (step !== currentStep) goToStep(step);
				return false;
			}
		}
		return true;
	};

	const handleNextStep = () => {
		Keyboard.dismiss();
		// Récapitulatif : tout est revérifié avant la confirmation
		if (currentStep === RECAP_STEP) {
			if (validateFrom(1)) setShowConfirmDialog(true);
			return;
		}
		// Étape ouverte depuis « Modifier » : retour direct au récapitulatif
		if (returnToRecap) {
			if (validateFrom(currentStep)) goToStep(RECAP_STEP);
			return;
		}
		if (validateStep()) goToStep(currentStep + 1);
	};

	// Entrée d'une étape : glissé court + fondu (ease-out), du côté où l'on va ;
	// simple fondu si « Réduire les animations » est activé
	const stepEntering =
		stepDirection.current === 0
			? undefined
			: reduceMotion
				? FadeIn.duration(200)
				: (stepDirection.current > 0 ? FadeInRight : FadeInLeft)
						.duration(320)
						.easing(REasing.out(REasing.cubic));

	// ─── Submit ──────────────────────────────────────────────────────────────────

	const handleSubmit = async (status = "draft") => {
		setIsSubmitting(true);
		try {
			const supabase = createSupabaseClient(accessToken);

			const payload = {
				contract_type: formData.contract_type,
				cdd_reason_code: formData.cdd_reason_code || null,
				contract_reason: formData.contract_reason || null,
				start_date: formatDateISO(formData.start_date),
				end_date: formatDateISO(formData.end_date),
				total_hours: toFloatOrNull(formData.total_hours),
				schedule: {
					schedule_known: formData.schedule_known,
					week_schedule: formData.week_schedule,
					vacations: formData.vacations,
				},
				work_location:
					formData.work_location_type === "multiple"
						? JSON.stringify(
								formData.work_locations.filter((a) => a.trim()),
							)
						: formData.work_location,
				work_location_type: formData.work_location_type,
				work_location_name: formData.work_location_name || null,
				job_title: formData.job_title,
				job_description: formData.job_description || null,
				hourly_rate: toFloatOrNull(formData.hourly_rate),
				overtime_rate: toFloatOrNull(formData.overtime_rate),
				meal_bonus: toFloatOrNull(formData.meal_bonus),
				transport_bonus: toFloatOrNull(formData.transport_bonus),
				night_bonus: toFloatOrNull(formData.night_bonus),
				sunday_bonus: toFloatOrNull(formData.sunday_bonus),
				holiday_bonus: toFloatOrNull(formData.holiday_bonus),
				is_night: formData.is_night,
				is_sunday: formData.is_sunday,
				is_holiday: formData.is_holiday,
				equipment_provided: formData.equipment_provided,
				equipment_details: formData.equipment_details || null,
				trial_period: formData.trial_period || null,
				custom_clauses: formData.custom_clauses || null,
				status,
			};

			const snapshots = {
				company_snapshot: applicationData?.companies ?? null,
				candidate_snapshot: applicationData?.profiles ?? null,
			};

			let error;
			if (existingContractId) {
				({ error } = await supabase
					.from("contracts")
					.update({ ...payload, ...snapshots })
					.eq("id", existingContractId));
			} else {
				({ error } = await supabase.from("contracts").insert({
					...payload,
					...snapshots,
					apply_id: application_id,
					job_id: applicationData?.jobs?.id ?? null,
					company_id: applicationData?.companies?.id ?? null,
					candidate_id: applicationData?.profiles?.id ?? null,
					generated_at: new Date().toISOString(),
					isSigned: false,
					isProSigned: false,
				}));
			}

			if (error) throw error;

			if (
				status === "published" &&
				existingContractStatus !== "published"
			) {
				await updateApplicationStatus(
					application_id,
					"contract_sent",
					"company",
				);
				try {
					const candidate = applicationData?.profiles;
					const company = applicationData?.companies;
					const job = applicationData?.jobs;
					if (candidate?.email) {
						await sendRecruitmentStatusEmail(
							candidate.email,
							candidate.firstname,
							company?.name ?? "",
							"contract_sent",
							job?.title ?? "",
							"candidate",
							accessToken,
						);
					}
				} catch (emailErr) {
					console.error(
						"[ContractGen] Erreur email candidat :",
						emailErr,
					);
				}
			}

			toast.show({
				placement: "top",
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={success}
						title={
							status === "published"
								? "Contrat publié avec succès"
								: "Brouillon enregistré"
						}
					/>
				),
			});
			router.back();
		} catch (err) {
			console.error("[ContractGen] Erreur insert :", err);
			showError("Erreur lors de l'enregistrement du contrat");
		} finally {
			setIsSubmitting(false);
		}
	};

	// ─── Rendu ───────────────────────────────────────────────────────────────────

	const palette = Colors[scheme];
	const insets = useSafeAreaInsets();
	const FOOTER_SPACE = 120;

	// Shared scroll view props for each step panel
	const stepScrollProps = (idx) => ({
		ref: (ref) => (scrollViewRefs.current[idx] = ref),
		style: { flex: 1 },
		contentContainerStyle: {
			paddingHorizontal: 20,
			paddingTop: 20,
			paddingBottom: FOOTER_SPACE,
			gap: 24,
		},
		keyboardShouldPersistTaps: "handled",
		showsVerticalScrollIndicator: false,
	});

	const isCDDLike = ["CDD", "CDD Vacations"].includes(formData.contract_type);
	const reasonLabel = formData.cdd_reason_code
		? CDD_REASON_CODES.find((r) => r.value === formData.cdd_reason_code)
				?.label
		: null;

	// Libellé du volume horaire : mensuel pour un CDI ou une mission d'au moins 1 mois
	const isMonthlyHours =
		formData.contract_type === "CDI" ||
		(formData.start_date &&
			formData.end_date &&
			formData.end_date >=
				new Date(
					new Date(formData.start_date).setMonth(
						new Date(formData.start_date).getMonth() + 1,
					),
				));

	const estimate = grossEstimate(formData.hourly_rate, formData.total_hours);

	// Lien « Modifier » d'une section du récapitulatif
	const recapEdit = (step) => ({
		label: "Modifier",
		accessibilityLabel: `Modifier : ${STEPS[step - 1].title}`,
		onPress: () => editStep(step),
	});

	// ─── Step renderers ──────────────────────────────────────────────────────────

	const renderStep1 = () => (
		<ScrollView {...stepScrollProps(0)}>
			{/* Type de contrat */}
			<FormSection
				palette={palette}
				sectionRef={sectionRef("type")}
				title='Type de contrat *'
				footer={
					formData.contract_type === "CDD" ? (
						<FieldNote palette={palette} icon={Info}>
							Le CDD classique est réservé aux missions d'au moins
							1 mois. Pour une mission courte ou ponctuelle,
							choisissez Vacations.
						</FieldNote>
					) : formData.contract_type === "CDD Vacations" ? (
						<FieldNote palette={palette}>
							Une ou plusieurs vacations datées, avec leurs
							horaires.
						</FieldNote>
					) : null
				}>
				<View style={{ padding: 12 }}>
					<Segmented
						palette={palette}
						options={CONTRACT_TYPES}
						value={formData.contract_type}
						onChange={(v) => {
							updateField("contract_type", v);
							if (v === "CDD Vacations")
								updateField("schedule_known", true);
						}}
					/>
				</View>
			</FormSection>

			{/* Motif de recours (CDD only) */}
			{(formData.contract_type === "CDD" ||
				formData.contract_type === "CDD Vacations" ||
				formData.contract_type === "Intérim") && (
				<FormSection
					palette={palette}
					sectionRef={sectionRef("motif")}
					title='Motif de recours'>
					<PickerRow
						palette={palette}
						label='Motif'
						required={isCDDLike}
						value={reasonLabel}
						placeholder='Choisir'
						onPress={() => setShowReasonCodeSheet(true)}
					/>
					<MultilineInput
						palette={palette}
						minHeight={80}
						placeholder='Précisions (facultatif) : ex. remplacement de M. Dupont en congé maladie'
						value={formData.contract_reason}
						onChangeText={(v) => updateField("contract_reason", v)}
					/>
				</FormSection>
			)}

			{/* Dates (pas pour les vacations) */}
			{formData.contract_type !== "CDD Vacations" && (
				<FormSection
					palette={palette}
					sectionRef={sectionRef("dates")}
					title='Dates'>
					<PickerRow
						palette={palette}
						label='Début'
						required
						value={longDate(formData.start_date)}
						placeholder='Choisir'
						last={formData.contract_type === "CDI"}
						onPress={() =>
							openPicker(
								"date",
								"Date de début",
								formData.start_date,
								(date) => updateField("start_date", date),
							)
						}
					/>
					{formData.contract_type !== "CDI" && (
						<PickerRow
							palette={palette}
							label='Fin'
							required={isCDDLike}
							value={longDate(formData.end_date)}
							placeholder='Choisir'
							last
							onPress={() =>
								openPicker(
									"date",
									"Date de fin",
									formData.end_date,
									(date) => updateField("end_date", date),
								)
							}
						/>
					)}
				</FormSection>
			)}

			{/* Période d'essai */}
			<FormSection palette={palette} title="Période d'essai">
				<FormRow palette={palette} label='Durée' last>
					<RowInput
						palette={palette}
						placeholder='1 mois renouvelable une fois'
						value={formData.trial_period}
						onChangeText={(v) => updateField("trial_period", v)}
					/>
				</FormRow>
			</FormSection>
		</ScrollView>
	);

	// Address sub-renderers (called from renderStep2)

	const renderSingleAddress = () => (
		<>
			<SearchInput
				palette={palette}
				placeholder='Rechercher une adresse'
				value={singleAddr.query}
				onChangeText={(v) => {
					setSingleAddr((p) => ({
						...p,
						query: v,
						selected: null,
					}));
					updateField("work_location", v);
					searchAddress(v, (results) =>
						setSingleAddr((p) => ({ ...p, results })),
					);
				}}
			/>
			<AddressSuggestionList
				palette={palette}
				results={singleAddr.results}
				onSelect={(item) => {
					setSingleAddr({ query: "", results: [], selected: item });
					updateField("work_location", item.label);
				}}
			/>
			<SelectedAddressRow
				palette={palette}
				address={singleAddr.selected}
			/>
		</>
	);

	const renderMultiAddress = () => (
		<>
			{multiAddresses.map((addr, i) => (
				<View key={i}>
					{i > 0 && <Hairline palette={palette} />}
					<SearchInput
						palette={palette}
						placeholder={`Adresse ${i + 1}`}
						value={addr.query}
						onChangeText={(v) => handleMultiAddressQuery(i, v)}
						trailing={
							multiAddresses.length > 1 ? (
								<Pressable
									onPress={() => removeMultiAddress(i)}
									hitSlop={10}
									accessibilityRole='button'
									accessibilityLabel={`Supprimer l'adresse ${i + 1}`}
									style={({ pressed }) => ({
										opacity: pressed ? 0.5 : 1,
									})}>
									<Trash2 size={18} color={palette.danger} />
								</Pressable>
							) : null
						}
					/>
					<AddressSuggestionList
						palette={palette}
						results={addr.results}
						onSelect={(item) => handleMultiAddressSelect(i, item)}
					/>
					<SelectedAddressRow
						palette={palette}
						address={addr.selected}
					/>
				</View>
			))}
			<Hairline palette={palette} />
			<AddRow
				palette={palette}
				label='Ajouter une adresse'
				onPress={addMultiAddress}
			/>
		</>
	);

	const renderZoneAddress = () => (
		<>
			<SearchInput
				palette={palette}
				placeholder='Département ou région'
				value={zoneAddr.query}
				onChangeText={(v) => {
					setZoneAddr((p) => ({
						...p,
						query: v,
						selected: null,
					}));
					updateField("work_location", v);
					searchZone(v);
				}}
			/>
			<AddressSuggestionList
				palette={palette}
				results={zoneAddr.results}
				renderBadge={(item) => (
					<ZoneBadge palette={palette} type={item.type} />
				)}
				onSelect={(item) => {
					setZoneAddr({
						query: "",
						results: [],
						selected: item,
					});
					updateField("work_location", item.label);
				}}
			/>
			<SelectedAddressRow palette={palette} address={zoneAddr.selected} />
		</>
	);

	const renderStep2 = () => (
		<ScrollView {...stepScrollProps(1)}>
			<FormSection
				palette={palette}
				sectionRef={sectionRef("poste")}
				title='Poste *'>
				<FormRow palette={palette} label='Intitulé' required last>
					<RowInput
						palette={palette}
						placeholder='Agent de sécurité SSIAP 1'
						value={formData.job_title}
						onChangeText={(v) => updateField("job_title", v)}
					/>
				</FormRow>
			</FormSection>

			<FormSection
				palette={palette}
				sectionRef={sectionRef("lieu")}
				title='Lieu de travail *'
				footer={
					<FieldNote palette={palette}>
						Tapez au moins 3 caractères puis choisissez une
						suggestion.
					</FieldNote>
				}>
				<View style={{ padding: 12 }}>
					<Segmented
						palette={palette}
						options={LOCATION_TYPES.map((t) => ({
							value: t.value,
							label:
								t.value === "single"
									? "Adresse"
									: t.value === "multiple"
										? "Plusieurs"
										: "Zone",
						}))}
						value={formData.work_location_type}
						onChange={(v) => {
							updateField("work_location_type", v);
							updateField("work_location", "");
							updateField("work_locations", [""]);
							updateField("work_location_name", "");
							resetAddressState();
						}}
					/>
				</View>
				<Hairline palette={palette} inset={0} />
				<FormRow palette={palette} label='Nom du lieu'>
					<RowInput
						palette={palette}
						placeholder='Facultatif : Centre Qwartz…'
						value={formData.work_location_name}
						onChangeText={(v) =>
							updateField("work_location_name", v)
						}
					/>
				</FormRow>
				{formData.work_location_type === "single" &&
					renderSingleAddress()}
				{formData.work_location_type === "multiple" &&
					renderMultiAddress()}
				{formData.work_location_type === "zone" && renderZoneAddress()}
			</FormSection>

			<FormSection
				palette={palette}
				sectionRef={sectionRef("missions")}
				title='Description des missions *'>
				<MultilineInput
					palette={palette}
					minHeight={140}
					placeholder='Détaillez les missions et responsabilités du poste…'
					value={formData.job_description}
					onChangeText={(v) => updateField("job_description", v)}
				/>
			</FormSection>
		</ScrollView>
	);

	const renderStep3 = () => (
		<ScrollView {...stepScrollProps(2)}>
			{/* Volume horaire */}
			<FormSection
				palette={palette}
				sectionRef={sectionRef("heures")}
				title='Volume horaire *'
				footer={
					<FieldNote palette={palette}>
						{isMonthlyHours
							? "Temps plein : 151,67 h par mois."
							: "Nombre total d'heures sur la durée du contrat."}
					</FieldNote>
				}>
				<FormRow
					palette={palette}
					label={isMonthlyHours ? "Heures / mois" : "Heures au total"}
					required
					last>
					<RowInput
						palette={palette}
						placeholder='151.67'
						value={formData.total_hours}
						onChangeText={(v) => updateField("total_hours", v)}
						keyboardType='decimal-pad'
					/>
					<Unit palette={palette}>h</Unit>
				</FormRow>
			</FormSection>

			{/* Planning */}
			<FormSection
				palette={palette}
				title={
					formData.contract_type === "CDD Vacations"
						? "Vacations"
						: "Planning"
				}>
				{formData.contract_type !== "CDD Vacations" && (
					<SwitchRow
						palette={palette}
						label='Planning connu'
						subtitle='Jours et horaires de travail'
						value={formData.schedule_known}
						onValueChange={(v) => updateField("schedule_known", v)}
						last={
							!(
								formData.schedule_known &&
								formData.contract_type === "CDI"
							)
						}
					/>
				)}

				{/* CDI – weekly schedule */}
				{formData.schedule_known &&
					formData.contract_type === "CDI" &&
					WEEK_DAYS.map((day, idx) => {
						const d = formData.week_schedule[day];
						return (
							<View key={day}>
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										minHeight: 52,
										paddingHorizontal: 16,
										paddingVertical: d.enabled ? 8 : 0,
										flexWrap: "wrap",
									}}>
									<Text
										style={{
											width: 92,
											fontSize: 16,
											lineHeight: 21,
											color: d.enabled
												? palette.text
												: palette.muted,
										}}>
										{day}
									</Text>
									<View style={{ flex: 1 }}>
										{d.enabled && (
											<TimeRangePicker
												palette={palette}
												startValue={d.start}
												endValue={d.end}
												onStartPress={() =>
													openPicker(
														"time",
														"Heure de début",
														new Date(
															new Date().setHours(
																8,
																0,
																0,
																0,
															),
														),
														(time) =>
															updateWeekDay(
																day,
																"start",
																formatTime(
																	time,
																),
															),
													)
												}
												onEndPress={() =>
													openPicker(
														"time",
														"Heure de fin",
														new Date(
															new Date().setHours(
																18,
																0,
																0,
																0,
															),
														),
														(time) =>
															updateWeekDay(
																day,
																"end",
																formatTime(
																	time,
																),
															),
													)
												}
											/>
										)}
									</View>
									<ThemedSwitch
										palette={palette}
										label={day}
										value={d.enabled}
										onValueChange={(v) =>
											updateWeekDay(day, "enabled", v)
										}
									/>
								</View>
								{idx < WEEK_DAYS.length - 1 && (
									<Hairline palette={palette} />
								)}
							</View>
						);
					})}

				{/* CDD Vacations only – vacations */}
				{formData.contract_type === "CDD Vacations" && (
					<>
						{formData.vacations.map((vacation, index) => (
							<View key={index}>
								<View
									style={{
										paddingHorizontal: 16,
										paddingVertical: 12,
										gap: 10,
									}}>
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "space-between",
										}}>
										<Text
											style={{
												fontSize: 13,
												lineHeight: 18,
												letterSpacing: 0.2,
												fontFamily: "Inter_600SemiBold",
												color: palette.muted,
												textTransform: "uppercase",
											}}>
											Vacation {index + 1}
										</Text>
										<Pressable
											onPress={() =>
												removeVacation(index)
											}
											hitSlop={10}
											accessibilityRole='button'
											accessibilityLabel={`Supprimer la vacation ${index + 1}`}
											style={({ pressed }) => ({
												opacity: pressed ? 0.5 : 1,
											})}>
											<Trash2
												size={18}
												color={palette.danger}
											/>
										</Pressable>
									</View>
									<PressableScale
										onPress={() =>
											openPicker(
												"date",
												"Date de la vacation",
												vacation.date,
												(date) =>
													updateVacation(
														index,
														"date",
														date,
													),
											)
										}
										pressedScale={0.98}
										accessibilityRole='button'
										accessibilityLabel={`Date : ${vacation.date ? longDate(vacation.date) : "non renseignée"}`}
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 8,
											height: 40,
											paddingHorizontal: 12,
											borderRadius: 8,
											backgroundColor: vacation.date
												? palette.tint20
												: palette.muted20,
										}}>
										<Text
											style={{
												fontSize: 15,
												fontFamily: vacation.date
													? "Inter_600SemiBold"
													: "Inter_500Medium",
												color: vacation.date
													? palette.tint
													: palette.muted,
											}}>
											{vacation.date
												? longDate(vacation.date)
												: "Choisir la date"}
										</Text>
									</PressableScale>
									<TimeRangePicker
										palette={palette}
										startValue={vacation.start_time}
										endValue={vacation.end_time}
										onStartPress={() =>
											openPicker(
												"time",
												"Heure de début",
												new Date(
													new Date().setHours(
														8,
														0,
														0,
														0,
													),
												),
												(time) =>
													updateVacation(
														index,
														"start_time",
														formatTime(time),
													),
											)
										}
										onEndPress={() =>
											openPicker(
												"time",
												"Heure de fin",
												new Date(
													new Date().setHours(
														18,
														0,
														0,
														0,
													),
												),
												(time) =>
													updateVacation(
														index,
														"end_time",
														formatTime(time),
													),
											)
										}
									/>
								</View>
								<Hairline palette={palette} />
							</View>
						))}
						<AddRow
							palette={palette}
							label='Ajouter une vacation'
							onPress={addVacation}
						/>
					</>
				)}
			</FormSection>
		</ScrollView>
	);

	const renderStep4 = () => (
		<ScrollView {...stepScrollProps(3)}>
			<FormSection
				palette={palette}
				sectionRef={sectionRef("salaire")}
				title='Salaire brut'
				footer={
					estimate ? (
						<FieldNote palette={palette} icon={Info}>
							Environ {formatEuros(estimate)} brut
							{isMonthlyHours ? " par mois" : " au total"} (taux
							horaire × {formData.total_hours} h), hors heures
							supplémentaires et primes.
						</FieldNote>
					) : null
				}>
				<FormRow palette={palette} label='Taux horaire' required>
					<RowInput
						palette={palette}
						placeholder='12.50'
						value={formData.hourly_rate}
						onChangeText={(v) => updateField("hourly_rate", v)}
						keyboardType='decimal-pad'
					/>
					<Unit palette={palette}>€/h</Unit>
				</FormRow>
				<FormRow palette={palette} label='Heures supp.' last>
					<RowInput
						palette={palette}
						placeholder='15.63'
						value={formData.overtime_rate}
						onChangeText={(v) => updateField("overtime_rate", v)}
						keyboardType='decimal-pad'
					/>
					<Unit palette={palette}>€/h</Unit>
				</FormRow>
			</FormSection>

			<FormSection palette={palette} title='Conditions particulières'>
				{CONDITION_FIELDS.map(({ key, label }, idx) => (
					<SwitchRow
						key={key}
						palette={palette}
						label={label}
						value={formData[key]}
						onValueChange={(v) => updateField(key, v)}
						last={idx === CONDITION_FIELDS.length - 1}
					/>
				))}
			</FormSection>

			<FormSection
				palette={palette}
				title='Primes'
				footer={
					<FieldNote palette={palette}>
						Laissez vide si non applicable.
					</FieldNote>
				}>
				{BONUS_FIELDS.map(({ key, label }, idx) => (
					<FormRow
						key={key}
						palette={palette}
						label={label.replace(" (€)", "")}
						last={idx === BONUS_FIELDS.length - 1}>
						<RowInput
							palette={palette}
							placeholder='0.00'
							value={formData[key]}
							onChangeText={(v) => updateField(key, v)}
							keyboardType='decimal-pad'
						/>
						<Unit palette={palette}>€</Unit>
					</FormRow>
				))}
			</FormSection>
		</ScrollView>
	);

	const renderStep5 = () => (
		<ScrollView {...stepScrollProps(4)}>
			<FormSection palette={palette} title='Équipement'>
				<SwitchRow
					palette={palette}
					label="Fourni par l'employeur"
					value={formData.equipment_provided}
					onValueChange={(v) => updateField("equipment_provided", v)}
					last={!formData.equipment_provided}
				/>
				{formData.equipment_provided && (
					<MultilineInput
						palette={palette}
						minHeight={88}
						placeholder="Tenue de sécurité, radio, badge d'accès…"
						value={formData.equipment_details}
						onChangeText={(v) =>
							updateField("equipment_details", v)
						}
					/>
				)}
			</FormSection>

			<FormSection palette={palette} title='Clauses particulières'>
				<MultilineInput
					palette={palette}
					minHeight={140}
					placeholder='Ajoutez ici toute clause spécifique à ce contrat…'
					value={formData.custom_clauses}
					onChangeText={(v) => updateField("custom_clauses", v)}
				/>
			</FormSection>
		</ScrollView>
	);

	const renderStep6 = () => {
		const scheduleValue = scheduleRecapLabel(formData);

		const locationValue =
			formData.work_location_type === "multiple"
				? formData.work_locations.filter((a) => a.trim()).join(", ") ||
					null
				: formData.work_location || null;

		const candidateName = [
			applicationData?.profiles?.firstname,
			applicationData?.profiles?.lastname,
		]
			.filter(Boolean)
			.join(" ");

		return (
			<ScrollView
				ref={(ref) => (scrollViewRefs.current[5] = ref)}
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: FOOTER_SPACE,
					gap: 24,
				}}
				showsVerticalScrollIndicator={false}>
				{/* En-tête : qui, quel poste, quel contrat */}
				<View
					style={{
						alignItems: "center",
						gap: 6,
						padding: 20,
						borderRadius: 12,
						backgroundColor: palette.cardBackground,
						borderWidth: 1,
						borderColor: palette.border,
					}}>
					<View
						style={{
							width: 48,
							height: 48,
							borderRadius: 24,
							backgroundColor: palette.tint20,
							alignItems: "center",
							justifyContent: "center",
							marginBottom: 4,
						}}>
						<FileSignature size={22} color={palette.tint} />
					</View>
					<Text
						style={{
							fontSize: 20,
							lineHeight: 25,
							letterSpacing: -0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
							textAlign: "center",
						}}>
						{formData.job_title || "Contrat"}
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						{[
							formData.contract_type === "CDD Vacations"
								? "CDD Vacations"
								: formData.contract_type,
							candidateName,
						]
							.filter(Boolean)
							.join(" · ")}
					</Text>
				</View>

				<SummarySection
					palette={palette}
					title='Le contrat'
					action={recapEdit(1)}
					rows={[
						{ label: "Type", value: formData.contract_type },
						{ label: "Motif", value: reasonLabel ?? null },
						{
							label: "Précisions",
							value: formData.contract_reason || null,
							stacked: true,
						},
						{
							label: "Début",
							value: formData.start_date
								? formatDate(formData.start_date)
								: null,
						},
						{
							label: "Fin",
							value: formData.end_date
								? formatDate(formData.end_date)
								: null,
						},
						{
							label: "Période d'essai",
							value: formData.trial_period || null,
						},
					]}
				/>

				<SummarySection
					palette={palette}
					title='Le poste'
					action={recapEdit(2)}
					rows={[
						{ label: "Intitulé", value: formData.job_title },
						{
							label: "Nom du lieu",
							value: formData.work_location_name || null,
						},
						{ label: "Lieu", value: locationValue },
						{
							label: "Missions",
							value: formData.job_description,
							stacked: true,
						},
					]}
				/>

				<SummarySection
					palette={palette}
					title='Horaires'
					action={recapEdit(3)}
					rows={[
						{
							label: isMonthlyHours
								? "Heures / mois"
								: "Heures totales",
							value: formData.total_hours
								? `${formData.total_hours} h`
								: null,
						},
						{ label: "Planning", value: scheduleValue },
					]}
				/>

				<SummarySection
					palette={palette}
					title='Rémunération'
					action={recapEdit(4)}
					rows={[
						{
							label: "Taux horaire",
							value: formData.hourly_rate
								? `${formData.hourly_rate} €/h`
								: null,
						},
						{
							label: isMonthlyHours
								? "Estimation / mois"
								: "Estimation totale",
							value: estimate
								? `≈ ${formatEuros(estimate)} brut`
								: null,
						},
						{
							label: "Heures supp.",
							value: formData.overtime_rate
								? `${formData.overtime_rate} €/h`
								: null,
						},
						{
							label: "Prime panier",
							value: formData.meal_bonus
								? `${formData.meal_bonus} €`
								: null,
						},
						{
							label: "Transport",
							value: formData.transport_bonus
								? `${formData.transport_bonus} €`
								: null,
						},
						{
							label: "Prime nuit",
							value: formData.night_bonus
								? `${formData.night_bonus} €`
								: null,
						},
						{
							label: "Prime dimanche",
							value: formData.sunday_bonus
								? `${formData.sunday_bonus} €`
								: null,
						},
						{
							label: "Prime férié",
							value: formData.holiday_bonus
								? `${formData.holiday_bonus} €`
								: null,
						},
						{
							label: "Travail de nuit",
							value: formData.is_night ? "Oui" : null,
						},
						{
							label: "Travail dimanche",
							value: formData.is_sunday ? "Oui" : null,
						},
						{
							label: "Jours fériés",
							value: formData.is_holiday ? "Oui" : null,
						},
					]}
				/>

				<SummarySection
					palette={palette}
					title='Équipement et clauses'
					action={recapEdit(5)}
					rows={[
						{
							label: "Équipement fourni",
							value: formData.equipment_provided ? "Oui" : "Non",
						},
						{
							label: "Détail de l'équipement",
							value: formData.equipment_details || null,
							stacked: true,
						},
						{
							label: "Clauses particulières",
							value: formData.custom_clauses || null,
							stacked: true,
						},
					]}
				/>
			</ScrollView>
		);
	};

	// ─── Render ──────────────────────────────────────────────────────────────────

	return (
		<>
			<KeyboardAvoidingView
				behavior='height'
				style={{ flex: 1 }}
				keyboardVerticalOffset={80}>
				<View style={{ flex: 1, backgroundColor: palette.background }}>
					{/* Progression : étape courante + segments */}
					<View
						style={{
							paddingTop: 12,
							paddingHorizontal: 20,
							paddingBottom: 14,
							gap: 10,
							backgroundColor: palette.background,
							borderBottomWidth: 1,
							borderBottomColor: palette.border,
						}}>
						<View style={{ gap: 2 }}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									letterSpacing: 0.1,
									fontFamily: "Inter_500Medium",
									color: palette.muted,
								}}>
								{currentStep === RECAP_STEP
									? "Dernière vérification"
									: `Étape ${currentStep} sur ${FORM_STEPS}`}
							</Text>
							<Text
								accessibilityRole='header'
								style={{
									fontSize: 22,
									lineHeight: 28,
									letterSpacing: -0.4,
									fontFamily: "Inter_700Bold",
									color: palette.text,
								}}>
								{STEPS[currentStep - 1].title}
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
								}}>
								{STEPS[currentStep - 1].hint}
							</Text>
						</View>
						<View
							accessibilityRole='progressbar'
							accessibilityValue={{
								min: 1,
								max: FORM_STEPS,
								now: currentStep,
							}}
							style={{ flexDirection: "row", gap: 6 }}>
							{STEPS.slice(0, FORM_STEPS).map((step) => (
								<ProgressSegment
									key={step.id}
									palette={palette}
									filled={step.id <= currentStep}
								/>
							))}
						</View>
					</View>

					{/* Étape courante : entre du côté où l'on va */}
					<View style={{ flex: 1, overflow: "hidden" }}>
						<Reanimated.View
							key={`step-${currentStep}`}
							entering={stepEntering}
							style={{ flex: 1 }}>
							{[
								renderStep1,
								renderStep2,
								renderStep3,
								renderStep4,
								renderStep5,
								renderStep6,
							][currentStep - 1]()}
						</Reanimated.View>
					</View>
				</View>
			</KeyboardAvoidingView>

			{/* Barre d'actions : Retour / Continuer / Générer */}
			<View
				style={{
					flexDirection: "row",
					gap: 12,
					paddingHorizontal: 20,
					paddingTop: 12,
					paddingBottom: Math.max(insets.bottom, 16) + 8,
					backgroundColor: palette.background,
					borderTopWidth: 1,
					borderTopColor: palette.border,
				}}>
				{currentStep > 1 && (
					<PressableScale
						onPress={goToPreviousStep}
						accessibilityRole='button'
						accessibilityLabel='Étape précédente'
						style={{
							width: 50,
							height: 50,
							borderRadius: 12,
							backgroundColor: palette.muted20,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<ChevronLeft size={22} color={palette.text} />
					</PressableScale>
				)}
				<PressableScale
					onPress={handleNextStep}
					disabled={isSubmitting}
					accessibilityRole='button'
					accessibilityState={{
						disabled: isSubmitting,
						busy: isSubmitting,
					}}
					style={{
						flex: 1,
						height: 50,
						borderRadius: 12,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 6,
						backgroundColor: palette.tint,
						opacity: isSubmitting ? 0.6 : 1,
					}}>
					{isSubmitting ? (
						<ActivityIndicator color='#FFFFFF' />
					) : null}
					<Text
						style={{
							fontSize: 17,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						{currentStep !== RECAP_STEP
							? returnToRecap
								? "Revenir au récapitulatif"
								: currentStep === FORM_STEPS
									? "Voir le récapitulatif"
									: "Continuer"
							: isSubmitting
								? "Enregistrement…"
								: existingContractStatus === "published"
									? "Enregistrer les modifications"
									: "Générer le contrat"}
					</Text>
				</PressableScale>
			</View>

			{/* Confirm dialog */}
			<ConfirmDialog
				palette={palette}
				isOpen={showConfirmDialog}
				onClose={() => setShowConfirmDialog(false)}
				existingStatus={existingContractStatus}
				applicantFirstName={applicationData?.profiles?.firstname}
				applicantLastName={applicationData?.profiles?.lastname}
				jobTitle={formData.job_title}
				onDraft={() => {
					setShowConfirmDialog(false);
					handleSubmit("draft");
				}}
				onPublish={() => {
					setShowConfirmDialog(false);
					handleSubmit("published");
				}}
			/>

			{/* CDD reason code selector */}
			<ReasonCodeSheet
				palette={palette}
				isOpen={showReasonCodeSheet}
				onClose={() => setShowReasonCodeSheet(false)}
				value={formData.cdd_reason_code}
				onChange={(v) => {
					updateField("cdd_reason_code", v);
					setShowReasonCodeSheet(false);
				}}
			/>

			{/* Unified date/time picker */}
			<PickerActionsheet
				palette={palette}
				isDark={isDark}
				pickerState={pickerState}
				onClose={() => setPickerState(null)}
				onChange={handlePickerChange}
				onConfirm={handlePickerConfirm}
			/>
		</>
	);
};

// Génération du contrat : données personnelles du candidat
export default withSensitiveGate(ContractGenerationScreen, {
	title: "Contrat protégé",
	message:
		"Le contrat contient des informations personnelles du candidat. Déverrouillez pour continuer.",
	prompt: "Afficher le contrat",
});
