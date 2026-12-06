import React, { useState, useEffect, useRef } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	View,
	Pressable,
	TextInput,
	ActivityIndicator,
	useWindowDimensions,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";

import {
	CheckCircle,
	AlertCircle,
	ChevronRight,
	MapPin,
	Check,
	X,
	Search,
	ShieldCheck,
} from "lucide-react-native";

import { useDataContext } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

import { Text } from "@/components/ui/text";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
	ActionsheetScrollView,
} from "@/components/ui/actionsheet";
import { DRIVING_LICENSES } from "@/constants/drivinglicences";
import { languages as LANGUAGES } from "@/constants/languages";
import { regions } from "@/constants/regions";
import { sendPhoneOtp, verifyPhoneOtp } from "@/services/twilioApi";

const GENDER_OPTIONS = [
	{ label: "Homme", value: "male" },
	{ label: "Femme", value: "female" },
	{ label: "Autre", value: "other" },
];

const DL_GROUP_LABELS = {
	moto: "Moto",
	vehicule_leger: "Véhicule léger",
	poids_lourd: "Poids lourd",
	transport_personnes: "Transport de personnes",
};

// --- Briques de formulaire (définies hors du composant pour ne pas
// recréer les TextInput à chaque rendu, ce qui ferait perdre le focus) ---

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

const Hairline = ({ palette, inset = 16 }) => (
	<View
		style={{ height: 1, marginLeft: inset, backgroundColor: palette.border }}
	/>
);

/** Section : titre en petites capitales, carte groupée, note de bas optionnelle. */
const FormSection = ({ palette, title, footer, children }) => (
	<View>
		{title ? (
			<Text
				accessibilityRole='header'
				style={{
					fontSize: 13,
					lineHeight: 18,
					letterSpacing: 0.2,
					fontFamily: "Inter_600SemiBold",
					color: palette.muted,
					textTransform: "uppercase",
					marginLeft: 4,
					marginBottom: 8,
				}}>
				{title}
			</Text>
		) : null}
		<View style={groupCard(palette)}>{children}</View>
		{footer ? (
			<View style={{ marginTop: 8, marginHorizontal: 4 }}>{footer}</View>
		) : null}
	</View>
);

/** Ligne libellé à gauche / contenu à droite. */
const FormRow = ({
	palette,
	label,
	required,
	children,
	rowRef,
	last,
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
					color: palette.text,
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

/** Champ texte sans bordure, aligné à gauche dans la colonne valeur. */
const RowInput = ({ palette, inputRef, style, ...props }) => (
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
		{...props}
	/>
);

/** Ligne qui ouvre un sélecteur (valeur + chevron). */
const PickerRow = ({ palette, label, value, placeholder, onPress, last }) => (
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
					color: palette.text,
				}}>
				{label}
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
const FieldNote = ({ palette, tone = "muted", icon: IconCmp, children }) => (
	<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
		{IconCmp && <IconCmp size={14} color={palette[tone]} />}
		<Text
			style={{ flex: 1, fontSize: 13, lineHeight: 18, color: palette[tone] }}>
			{children}
		</Text>
	</View>
);

/** Bouton principal. */
const PrimaryButton = ({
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
const SheetHeader = ({ palette, title, onClear }) => (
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
	</View>
);

/** Ligne de choix multiple (coche à droite). */
const CheckRow = ({ palette, badge, label, selected, onPress, last }) => (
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

const UpdateProfile = () => {
	const router = useRouter();
	const { user } = useAuth();
	const { update, getById, getAll, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const { height: screenHeight } = useWindowDimensions();
	const bg = isDark ? Colors.dark.background : Colors.light.background;
	const cardBg = isDark
		? Colors.dark.cardBackground
		: Colors.light.cardBackground;
	const cardBorder = isDark ? Colors.dark.border : Colors.light.border;
	const textPrimary = isDark ? Colors.dark.text : Colors.light.text;
	const textSecondary = isDark ? Colors.dark.muted : Colors.light.muted;
	const tint = isDark ? Colors.dark.tint : Colors.light.tint;
	const toast = useToast();

	const [firstname, setFirstname] = useState("");
	const [lastname, setLastname] = useState("");
	const [gender, setGender] = useState("");
	const [birthday, setBirthday] = useState(new Date());
	const [showDatePicker, setShowDatePicker] = useState(false);
	const [street, setStreet] = useState("");
	const [postcode, setPostcode] = useState("");
	const [city, setCity] = useState("");
	const [department, setDepartment] = useState("");
	const [region, setRegion] = useState("");
	const [departmentCode, setDepartmentCode] = useState("");
	const [regionCode, setRegionCode] = useState("");
	const [latitude, setLatitude] = useState(null);
	const [longitude, setLongitude] = useState(null);
	const [addrQuery, setAddrQuery] = useState("");
	const [addrResults, setAddrResults] = useState([]);
	const [addrSelected, setAddrSelected] = useState(null);
	const [addrLoading, setAddrLoading] = useState(false);
	const [formerSoldier, setFormerSoldier] = useState(false);
	const [drivingLicenses, setDrivingLicenses] = useState([]);
	const [languages, setLanguages] = useState([]);
	const [showDrivingLicenseSheet, setShowDrivingLicenseSheet] = useState(false);
	const [showLanguageSheet, setShowLanguageSheet] = useState(false);
	const [height, setHeight] = useState("");
	const [weight, setWeight] = useState("");
	const [phone, setPhone] = useState("");
	const [phoneChecking, setPhoneChecking] = useState(false);
	const [phoneStatus, setPhoneStatus] = useState(null); // null | 'available' | 'taken'
	const [otpSending, setOtpSending] = useState(false);
	const [otpSent, setOtpSent] = useState(false);
	const [otpInput, setOtpInput] = useState("");
	const [otpVerifying, setOtpVerifying] = useState(false);
	const [phoneVerified, setPhoneVerified] = useState(false);
	const [otpError, setOtpError] = useState(null); // null | 'wrong_code' | 'expired' | 'server'
	const [resendCooldown, setResendCooldown] = useState(0); // secondes restantes avant de pouvoir renvoyer
	const resendTimerRef = useRef(null);
	const scrollViewRef = useRef(null);
	const firstnameRef = useRef(null);
	const lastnameRef = useRef(null);
	const phoneRef = useRef(null);
	const addrRef = useRef(null);
	const heightRef = useRef(null);
	const weightRef = useRef(null);

	const scrollToInput = (inputRef, offset = 120) => {
		if (inputRef.current && scrollViewRef.current) {
			setTimeout(() => {
				inputRef.current.measureLayout(
					scrollViewRef.current,
					(x, y) => {
						scrollViewRef.current.scrollTo({
							y: y - offset,
							animated: true,
						});
					},
					() => {},
				);
			}, 100);
		}
	};
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		loadProfile();
	}, []);

	const loadProfile = async () => {
		try {
			const profile = await getById("profiles", user.id, "*");
			if (profile) {
				setFirstname(profile.firstname || "");
				setLastname(profile.lastname || "");
				setGender(profile.gender || "");
				setBirthday(profile.birthday ? new Date(profile.birthday) : new Date());
				setStreet(profile.street || "");
				setPostcode(profile.postcode || "");
				setCity(profile.city || "");
				setDepartment(profile.department || "");
				setRegion(profile.region || "");
				setDepartmentCode(profile.department_code || "");
				setRegionCode(profile.region_code || "");
				setLatitude(profile.latitude || null);
				setLongitude(profile.longitude || null);
				if (profile.city || profile.street) {
					const label = [
						profile.street,
						[profile.postcode, profile.city].filter(Boolean).join(" "),
					]
						.filter(Boolean)
						.join(", ");
					const synth = {
						label,
						street: profile.street || "",
						city: profile.city || "",
						postcode: profile.postcode || "",
						latitude: profile.latitude || null,
						longitude: profile.longitude || null,
						department_code: profile.department_code || "",
						department: profile.department || "",
						region: profile.region || "",
						region_code: profile.region_code || "",
					};
					setAddrSelected(synth);
					setAddrQuery(label);
				}
				setFormerSoldier(profile.former_soldier || false);
				setDrivingLicenses(
					(() => {
						const raw = profile.driving_licenses || "";
						try {
							return JSON.parse(raw);
						} catch {
							return raw
								? raw
										.split(",")
										.map((s) => s.trim())
										.filter(Boolean)
								: [];
						}
					})(),
				);
				setLanguages(
					(() => {
						const raw = profile.languages || "";
						try {
							return JSON.parse(raw);
						} catch {
							return raw
								? raw
										.split(",")
										.map((s) => s.trim())
										.filter(Boolean)
								: [];
						}
					})(),
				);
				setHeight(profile.height?.toString() || "");
				setWeight(profile.weight?.toString() || "");
				// Afficher le numéro formaté XX XX XX XX XX
				const raw = profile.phone || "";
				const digits = raw.startsWith("+33")
					? "0" + raw.slice(3)
					: raw.replace(/\D/g, "");
				setPhone(digits.replace(/(\d{2})(?=\d)/g, "$1 ").trim());
			}
		} catch (error) {
			console.error("Error loading profile:", error);
		} finally {
			setLoading(false);
		}
	};

	const searchAddress = async (query) => {
		if (!query || query.length < 3) {
			setAddrResults([]);
			return;
		}
		setAddrLoading(true);
		try {
			const res = await fetch(
				`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=6`,
			);
			const data = await res.json();
			const results = (data.features || []).map((item) => {
				const ctx = (item.properties.context || "").split(", ");
				const regionName = ctx[2] || "";
				const regionCode =
					regions.find((r) => r.nom === regionName)?.code || "";
				return {
					label: item.properties.label,
					street: item.properties.name,
					city: item.properties.city,
					postcode: item.properties.postcode,
					latitude: item.geometry?.coordinates?.[1] ?? null,
					longitude: item.geometry?.coordinates?.[0] ?? null,
					department_code: ctx[0] || "",
					department: ctx[1] || "",
					region: regionName,
					region_code: regionCode,
				};
			});
			setAddrResults(results);
		} catch {
			setAddrResults([]);
		} finally {
			setAddrLoading(false);
		}
	};

	const handleAddrSelect = (item) => {
		setAddrSelected(item);
		setAddrQuery(item.label);
		setAddrResults([]);
		setStreet(item.street);
		setCity(item.city);
		setPostcode(item.postcode);
		setDepartment(item.department);
		setRegion(item.region);
		setDepartmentCode(item.department_code);
		setRegionCode(item.region_code);
		setLatitude(item.latitude);
		setLongitude(item.longitude);
	};

	const handleUpdateProfile = async () => {
		if (!firstname || !lastname) {
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Champs obligatoires'
						description='Veuillez remplir votre prénom et nom.'
					/>
				),
			});
			return;
		}

		setIsSubmitting(true);
		try {
			await update("profiles", user.id, {
				firstname,
				lastname,
				gender,
				birthday: birthday.toISOString().split("T")[0],
				street,
				postcode,
				city,
				department,
				region,
				department_code: departmentCode,
				region_code: regionCode,
				latitude,
				longitude,
				former_soldier: formerSoldier,
				driving_licenses: drivingLicenses.length
					? JSON.stringify(drivingLicenses)
					: null,
				languages: languages.length ? JSON.stringify(languages) : null,
				height: height ? parseFloat(height) : null,
				weight: weight ? parseFloat(weight) : null,
				phone: phone
					? `+33${phone.replace(/\s/g, "").replace(/^0/, "")}`
					: null,
				phone_status: phone ? (phoneVerified ? "verified" : "pending") : null,
			});

			toast.show({
				placement: "top",
				duration: 5000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={isDark ? Colors.dark.success : Colors.light.success}
						title='Profil mis à jour !'
						description='Les informations ont été enregistrées avec succès.'
					/>
				),
			});
			trackActivity("update_profile");
			setTimeout(() => router.back(), 1500);
		} catch (error) {
			console.error("error update profile", error);
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Erreur'
						description='Impossible de mettre à jour le profil.'
					/>
				),
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleSendOtp = async () => {
		const digits = phone.replace(/\s/g, "");
		if (!/^0[67]\d{8}$/.test(digits)) return;
		const e164 = `+33${digits.slice(1)}`;
		setOtpSending(true);
		setOtpError(null);
		try {
			const res = await sendPhoneOtp(e164, user.id);
			if (res?.success) {
				setOtpSent(true);
				setOtpInput("");
				setOtpError(null);
				// Démarrer le cooldown 60s
				setResendCooldown(60);
				if (resendTimerRef.current) clearInterval(resendTimerRef.current);
				resendTimerRef.current = setInterval(() => {
					setResendCooldown((prev) => {
						if (prev <= 1) {
							clearInterval(resendTimerRef.current);
							return 0;
						}
						return prev - 1;
					});
				}, 1000);
			} else {
				console.warn("[send-otp] erreur serveur :", res?.error, res?.detail);
				setOtpError("server");
			}
		} catch (err) {
			console.warn("[send-otp] exception :", err?.message || err);
			setOtpError("server");
		} finally {
			setOtpSending(false);
		}
	};

	const handleVerifyOtp = async () => {
		const digits = phone.replace(/\s/g, "");
		if (!/^0[67]\d{8}$/.test(digits) || otpInput.length < 4) return;
		const e164 = `+33${digits.slice(1)}`;
		setOtpVerifying(true);
		setOtpError(null);
		try {
			const res = await verifyPhoneOtp(e164, otpInput.trim(), user.id);
			if (res?.success) {
				setPhoneVerified(true);
				setOtpSent(false);
				setOtpError(null);
			} else if (res?.expired) {
				setOtpError("expired");
				setOtpInput("");
			} else {
				// code incorrect
				setOtpError("wrong_code");
				console.warn(
					"[verify-otp] échec :",
					res?.error,
					res?.detail,
					"status:",
					res?.status,
				);
			}
		} catch (err) {
			console.warn("[verify-otp] exception :", err?.message || err);
			setOtpError("server");
		} finally {
			setOtpVerifying(false);
		}
	};

	const handlePhoneChange = (text) => {
		// Garder seulement les chiffres
		let digits = text.replace(/\D/g, "");
		// Auto-préfixer 0 si premier chiffre est 6 ou 7
		if (digits.length === 1 && (digits[0] === "6" || digits[0] === "7")) {
			digits = "0" + digits;
		}
		// Limiter à 10 chiffres
		digits = digits.slice(0, 10);
		// Formater XX XX XX XX XX
		const formatted = digits.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
		setPhone(formatted);
		// Reset status si le numéro change
		setPhoneStatus(null);
		setPhoneChecking(false);
		setOtpSent(false);
		setOtpInput("");
		setPhoneVerified(false);
		setOtpError(null);

		// Vérification unicité dès que 10 chiffres valides
		if (digits.length === 10 && /^0[67]\d{8}$/.test(digits)) {
			const e164 = `+33${digits.slice(1)}`;
			const encoded = encodeURIComponent(e164);
			setPhoneChecking(true);
			getAll("profiles", "id", `&phone=eq.${encoded}&id=neq.${user.id}`, 1, 1)
				.then(({ data }) => {
					console.warn(
						"[phone check] query pour",
						e164,
						"→ résultat brut :",
						data,
					);
					if (data?.length > 0) {
						console.warn(
							`[phone check] ❌ Numéro ${e164} déjà utilisé par profil id=${data[0].id}`,
						);
						setPhoneStatus("taken");
					} else {
						console.warn(`[phone check] ✅ Numéro ${e164} disponible`);
						setPhoneStatus("available");
					}
				})
				.catch((err) => {
					console.warn("[phone check] erreur requête :", err?.message || err);
				})
				.finally(() => {
					setPhoneChecking(false);
				});
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const footerHeight = 52 + 12 + Math.max(insets.bottom, 16);

	const phoneDigits = phone.replace(/\s/g, "");
	const phonePrefixError =
		!!phoneDigits && !/^0[67]/.test(phoneDigits) && phoneDigits.length >= 2;

	const languageNames = languages
		.map((code) => LANGUAGES.find((l) => l.code === code)?.name || code)
		.join(", ");

	const groupedLicenses = Object.entries(DRIVING_LICENSES).reduce(
		(acc, [key, dl]) => {
			if (!acc[dl.category]) acc[dl.category] = [];
			acc[dl.category].push({ key, ...dl });
			return acc;
		},
		{},
	);

	const toggleIn = (setter, value) =>
		setter((prev) =>
			prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
		);

	if (loading) {
		return (
			<View
				style={{
					flex: 1,
					backgroundColor: palette.background,
					padding: 20,
					gap: 28,
				}}>
				{[3, 1, 2, 5].map((count, g) => (
					<View key={g} style={{ gap: 8 }}>
						<Skeleton width={100} height={12} />
						<View style={{ ...groupCard(palette), padding: 16, gap: 22 }}>
							{Array.from({ length: count }).map((_, i) => (
								<View key={i} style={{ flexDirection: "row", gap: 16 }}>
									<Skeleton width={90} height={16} />
									<Skeleton width='45%' height={16} />
								</View>
							))}
						</View>
					</View>
				))}
			</View>
		);
	}

	// Pied de la section Téléphone : statut, envoi et saisie du code SMS
	const phoneFooter = phoneChecking ? (
		<FieldNote palette={palette}>Vérification du numéro…</FieldNote>
	) : phoneVerified ? (
		<FieldNote palette={palette} tone='success' icon={CheckCircle}>
			Numéro vérifié
		</FieldNote>
	) : phoneStatus === "taken" ? (
		<FieldNote palette={palette} tone='danger' icon={AlertCircle}>
			Ce numéro est déjà utilisé par un autre compte
		</FieldNote>
	) : phonePrefixError ? (
		<FieldNote palette={palette} tone='danger' icon={AlertCircle}>
			Le numéro doit commencer par 06 ou 07
		</FieldNote>
	) : phoneStatus === "available" && !otpSent ? (
		<FieldNote palette={palette} tone='success' icon={Check}>
			Numéro disponible, confirmez-le par SMS
		</FieldNote>
	) : phoneStatus === "available" && otpSent ? (
		<View style={{ gap: 6 }}>
			{otpError === "wrong_code" ? (
				<FieldNote palette={palette} tone='danger' icon={AlertCircle}>
					Code incorrect, vérifiez votre SMS
				</FieldNote>
			) : otpError === "expired" ? (
				<FieldNote palette={palette} tone='warning' icon={AlertCircle}>
					Code expiré, demandez-en un nouveau
				</FieldNote>
			) : otpError === "server" ? (
				<FieldNote palette={palette} tone='danger' icon={AlertCircle}>
					Erreur serveur, réessayez
				</FieldNote>
			) : (
				<FieldNote palette={palette}>Code envoyé par SMS au {phone}</FieldNote>
			)}
			<Pressable
				onPress={handleSendOtp}
				disabled={otpSending || resendCooldown > 0}
				hitSlop={8}
				accessibilityRole='button'
				style={({ pressed }) => ({
					alignSelf: "flex-start",
					opacity: pressed ? 0.5 : 1,
				})}>
				<Text
					style={{
						fontSize: 13,
						fontFamily: "Inter_500Medium",
						color: resendCooldown > 0 ? palette.muted : palette.tint,
					}}>
					{resendCooldown > 0
						? `Renvoyer le code dans ${resendCooldown} s`
						: "Renvoyer le code"}
				</Text>
			</Pressable>
		</View>
	) : otpError === "server" ? (
		<FieldNote palette={palette} tone='danger' icon={AlertCircle}>
			Erreur serveur, réessayez
		</FieldNote>
	) : (
		<FieldNote palette={palette}>
			Utilisé par les recruteurs pour vous contacter.
		</FieldNote>
	);

	return (
		<>
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<KeyboardAvoidingView
					behavior={Platform.OS === "ios" ? "padding" : undefined}
					style={{ flex: 1 }}>
					<ScrollView
						ref={scrollViewRef}
						style={{ flex: 1 }}
						keyboardShouldPersistTaps='handled'
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingTop: 16,
							paddingBottom: footerHeight + 24,
						}}>
						<Animated.View entering={FadeIn.duration(200)} style={{ gap: 28 }}>
							{/* === Identité === */}
							<FormSection palette={palette} title='Identité'>
								<FormRow
									palette={palette}
									label='Prénom'
									required
									rowRef={firstnameRef}>
									<RowInput
										palette={palette}
										placeholder='Votre prénom'
										value={firstname}
										onChangeText={setFirstname}
										onFocus={() => scrollToInput(firstnameRef)}
										autoCapitalize='words'
										textContentType='givenName'
										returnKeyType='next'
									/>
								</FormRow>
								<FormRow
									palette={palette}
									label='Nom'
									required
									rowRef={lastnameRef}>
									<RowInput
										palette={palette}
										placeholder='Votre nom'
										value={lastname}
										onChangeText={setLastname}
										onFocus={() => scrollToInput(lastnameRef)}
										autoCapitalize='words'
										textContentType='familyName'
									/>
								</FormRow>
								<FormRow palette={palette} label='Genre'>
									<View
										style={{
											flex: 1,
											flexDirection: "row",
											padding: 2,
											borderRadius: 9,
											backgroundColor: palette.muted20,
										}}>
										{GENDER_OPTIONS.map((opt) => {
											const selected = gender === opt.value;
											return (
												<Pressable
													key={opt.value}
													onPress={() => setGender(opt.value)}
													accessibilityRole='radio'
													accessibilityState={{ selected }}
													style={{
														flex: 1,
														height: 32,
														borderRadius: 7,
														alignItems: "center",
														justifyContent: "center",
														backgroundColor: selected
															? palette.cardBackground
															: "transparent",
														borderWidth: selected ? 1 : 0,
														borderColor: palette.border,
													}}>
													<Text
														style={{
															fontSize: 14,
															fontFamily: selected
																? "Inter_600SemiBold"
																: "Inter_500Medium",
															color: selected ? palette.text : palette.muted,
														}}>
														{opt.label}
													</Text>
												</Pressable>
											);
										})}
									</View>
								</FormRow>
								<PickerRow
									palette={palette}
									label='Naissance'
									value={birthday.toLocaleDateString("fr-FR", {
										day: "numeric",
										month: "long",
										year: "numeric",
									})}
									onPress={() => setShowDatePicker(true)}
									last
								/>
							</FormSection>

							{/* === Téléphone === */}
							<FormSection
								palette={palette}
								title='Téléphone'
								footer={phoneFooter}>
								<FormRow
									palette={palette}
									label='Mobile'
									rowRef={phoneRef}
									last={!(phoneStatus === "available" && !phoneVerified)}>
									<Text style={{ fontSize: 16, color: palette.muted }}>
										+33
									</Text>
									<RowInput
										palette={palette}
										keyboardType='phone-pad'
										textContentType='telephoneNumber'
										placeholder='06 12 34 56 78'
										value={phone}
										onChangeText={handlePhoneChange}
										onFocus={() => scrollToInput(phoneRef)}
										maxLength={14}
										style={{
											color:
												phoneStatus === "taken" || phonePrefixError
													? palette.danger
													: palette.text,
										}}
									/>
									{phoneChecking ? (
										<ActivityIndicator size='small' color={palette.muted} />
									) : phoneVerified ? (
										<ShieldCheck size={20} color={palette.success} />
									) : phoneStatus === "taken" || phonePrefixError ? (
										<AlertCircle size={20} color={palette.danger} />
									) : null}
								</FormRow>

								{/* Vérification par SMS */}
								{phoneStatus === "available" && !phoneVerified && (
									<Animated.View
										entering={FadeIn.duration(200)}
										style={{ padding: 12 }}>
										{!otpSent ? (
											<PrimaryButton
												palette={palette}
												label={
													otpSending
														? "Envoi en cours…"
														: "Recevoir un code par SMS"
												}
												loading={otpSending}
												onPress={handleSendOtp}
												height={44}
											/>
										) : (
											<View style={{ flexDirection: "row", gap: 8 }}>
												<TextInput
													keyboardType='number-pad'
													textContentType='oneTimeCode'
													autoComplete='sms-otp'
													placeholder='Code reçu'
													placeholderTextColor={palette.muted}
													value={otpInput}
													onChangeText={(v) => {
														setOtpInput(v);
														setOtpError(null);
													}}
													maxLength={6}
													style={{
														flex: 1,
														height: 44,
														paddingHorizontal: 14,
														borderRadius: 10,
														backgroundColor: palette.muted20,
														fontSize: 18,
														letterSpacing: 6,
														fontFamily: "Inter_600SemiBold",
														color: palette.text,
														borderWidth: otpError === "wrong_code" ? 1 : 0,
														borderColor: palette.danger,
													}}
												/>
												<PrimaryButton
													palette={palette}
													label='Vérifier'
													loading={otpVerifying}
													disabled={otpInput.length < 4}
													onPress={handleVerifyOtp}
													height={44}
												/>
											</View>
										)}
									</Animated.View>
								)}
							</FormSection>

							{/* === Adresse === */}
							<FormSection
								palette={palette}
								title='Adresse'
								footer={
									addrSelected &&
									(addrSelected.department || addrSelected.region) ? (
										<FieldNote palette={palette} icon={MapPin}>
											{[addrSelected.department, addrSelected.region]
												.filter(Boolean)
												.join(" · ")}
										</FieldNote>
									) : (
										<FieldNote palette={palette}>
											Sert à vous proposer des offres près de chez vous.
										</FieldNote>
									)
								}>
								<View ref={addrRef}>
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 10,
											paddingHorizontal: 16,
										}}>
										{addrSelected ? (
											<CheckCircle size={18} color={palette.success} />
										) : (
											<Search size={18} color={palette.muted} />
										)}
										<RowInput
											palette={palette}
											placeholder='Numéro et rue, ville…'
											value={addrQuery}
											onChangeText={(v) => {
												setAddrQuery(v);
												setAddrSelected(null);
												searchAddress(v);
											}}
											onFocus={() => scrollToInput(addrRef)}
											textContentType='fullStreetAddress'
										/>
										{addrLoading ? (
											<ActivityIndicator size='small' color={palette.muted} />
										) : addrQuery ? (
											<Pressable
												onPress={() => {
													setAddrQuery("");
													setAddrSelected(null);
													setAddrResults([]);
												}}
												hitSlop={10}
												accessibilityRole='button'
												accessibilityLabel="Effacer l'adresse">
												<X size={16} color={palette.muted} />
											</Pressable>
										) : null}
									</View>
								</View>
								{addrResults.length > 0 && !addrSelected && (
									<View>
										{addrResults.map((item, i) => (
											<Pressable
												key={i}
												onPress={() => handleAddrSelect(item)}
												accessibilityRole='button'
												style={({ pressed }) => ({
													backgroundColor: pressed
														? palette.muted20
														: "transparent",
												})}>
												<Hairline palette={palette} inset={i === 0 ? 0 : 44} />
												<View
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: 10,
														paddingHorizontal: 16,
														paddingVertical: 12,
													}}>
													<MapPin size={18} color={palette.muted} />
													<View style={{ flex: 1, gap: 1 }}>
														<Text
															style={{
																fontSize: 15,
																lineHeight: 20,
																fontFamily: "Inter_500Medium",
																color: palette.text,
															}}>
															{item.street}
														</Text>
														<Text
															style={{
																fontSize: 13,
																lineHeight: 18,
																color: palette.muted,
															}}>
															{item.postcode} {item.city}
														</Text>
													</View>
												</View>
											</Pressable>
										))}
									</View>
								)}
							</FormSection>

							{/* === Profil === */}
							<FormSection palette={palette} title='Profil'>
								<FormRow
									palette={palette}
									label='Ancien militaire'
									minHeight={56}>
									<View style={{ flex: 1 }} />
									<Switch
										value={formerSoldier}
										onValueChange={setFormerSoldier}
									/>
								</FormRow>
								<PickerRow
									palette={palette}
									label='Permis'
									value={drivingLicenses.join(", ")}
									placeholder='Aucun'
									onPress={() => setShowDrivingLicenseSheet(true)}
								/>
								<PickerRow
									palette={palette}
									label='Langues'
									value={languageNames}
									placeholder='Aucune'
									onPress={() => setShowLanguageSheet(true)}
								/>
								<FormRow palette={palette} label='Taille' rowRef={heightRef}>
									<RowInput
										palette={palette}
										placeholder='175'
										value={height}
										onChangeText={setHeight}
										onFocus={() => scrollToInput(heightRef)}
										keyboardType='numeric'
										maxLength={3}
									/>
									<Text style={{ fontSize: 16, color: palette.muted }}>cm</Text>
								</FormRow>
								<FormRow
									palette={palette}
									label='Poids'
									rowRef={weightRef}
									last>
									<RowInput
										palette={palette}
										placeholder='70'
										value={weight}
										onChangeText={setWeight}
										onFocus={() => scrollToInput(weightRef)}
										keyboardType='numeric'
										maxLength={3}
									/>
									<Text style={{ fontSize: 16, color: palette.muted }}>kg</Text>
								</FormRow>
							</FormSection>
						</Animated.View>
					</ScrollView>
				</KeyboardAvoidingView>

				{/* Bouton fixe bas de page */}
				<View
					style={{
						position: "absolute",
						bottom: 0,
						left: 0,
						right: 0,
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: Math.max(insets.bottom, 16),
						backgroundColor: palette.background,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					<PrimaryButton
						palette={palette}
						label={isSubmitting ? "Enregistrement…" : "Enregistrer"}
						loading={isSubmitting}
						onPress={handleUpdateProfile}
					/>
				</View>
			</View>

			{/* Feuille — Date de naissance (iOS) */}
			{Platform.OS === "ios" && (
				<Actionsheet
					isOpen={showDatePicker}
					onClose={() => setShowDatePicker(false)}>
					<ActionsheetBackdrop />
					<ActionsheetContent
						style={{
							paddingBottom: 32,
							paddingHorizontal: 0,
							backgroundColor: palette.cardBackground,
						}}>
						<ActionsheetDragIndicatorWrapper>
							<ActionsheetDragIndicator />
						</ActionsheetDragIndicatorWrapper>
						<SheetHeader palette={palette} title='Date de naissance' />
						<DateTimePicker
							value={birthday}
							mode='date'
							display='spinner'
							locale='fr-FR'
							maximumDate={new Date()}
							minimumDate={new Date(1920, 0, 1)}
							onChange={(_, d) => {
								if (d) setBirthday(d);
							}}
							style={{ width: "100%" }}
							textColor={palette.text}
						/>
						<View
							style={{ width: "100%", paddingHorizontal: 20, marginTop: 8 }}>
							<PrimaryButton
								palette={palette}
								label='Valider'
								onPress={() => setShowDatePicker(false)}
							/>
						</View>
					</ActionsheetContent>
				</Actionsheet>
			)}

			{/* Android : sélecteur natif */}
			{Platform.OS === "android" && showDatePicker && (
				<DateTimePicker
					value={birthday}
					mode='date'
					display='calendar'
					maximumDate={new Date()}
					minimumDate={new Date(1920, 0, 1)}
					onChange={(_, d) => {
						setShowDatePicker(false);
						if (d) setBirthday(d);
					}}
				/>
			)}

			{/* Feuille — Permis de conduire */}
			<Actionsheet
				isOpen={showDrivingLicenseSheet}
				onClose={() => setShowDrivingLicenseSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Permis de conduire'
						onClear={
							drivingLicenses.length > 0 ? () => setDrivingLicenses([]) : null
						}
					/>
					<ActionsheetScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%", height: screenHeight * 0.5 }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 16,
							gap: 24,
						}}>
						{Object.entries(groupedLicenses).map(([groupKey, items]) => (
							<FormSection
								key={groupKey}
								palette={palette}
								title={DL_GROUP_LABELS[groupKey] || groupKey}>
								{items.map((dl, i) => (
									<CheckRow
										key={dl.key}
										palette={palette}
										badge={dl.acronym}
										label={dl.name}
										selected={drivingLicenses.includes(dl.acronym)}
										onPress={() => toggleIn(setDrivingLicenses, dl.acronym)}
										last={i === items.length - 1}
									/>
								))}
							</FormSection>
						))}
					</ActionsheetScrollView>
					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: 32,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						<PrimaryButton
							palette={palette}
							label={
								drivingLicenses.length > 0
									? `Valider (${drivingLicenses.length})`
									: "Valider"
							}
							onPress={() => setShowDrivingLicenseSheet(false)}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>

			{/* Feuille — Langues */}
			<Actionsheet
				isOpen={showLanguageSheet}
				onClose={() => setShowLanguageSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Langues parlées'
						onClear={languages.length > 0 ? () => setLanguages([]) : null}
					/>
					<ActionsheetScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%", height: screenHeight * 0.5 }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 16,
						}}>
						<FormSection palette={palette}>
							{LANGUAGES.map((lang, i) => (
								<CheckRow
									key={lang.code}
									palette={palette}
									badge={lang.code}
									label={lang.name}
									selected={languages.includes(lang.code)}
									onPress={() => toggleIn(setLanguages, lang.code)}
									last={i === LANGUAGES.length - 1}
								/>
							))}
						</FormSection>
					</ActionsheetScrollView>
					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: 32,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						<PrimaryButton
							palette={palette}
							label={
								languages.length > 0
									? `Valider (${languages.length})`
									: "Valider"
							}
							onPress={() => setShowLanguageSheet(false)}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</>
	);
};

export default UpdateProfile;
