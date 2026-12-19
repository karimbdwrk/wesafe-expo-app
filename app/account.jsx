import React, {
	useState,
	useCallback,
	useLayoutEffect,
	useEffect,
	useRef,
	useMemo,
} from "react";
import {
	View,
	ScrollView,
	Pressable,
	Animated,
	Dimensions,
	Image,
} from "react-native";
import Svg, { Circle as SvgCircle } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { FadeIn } from "react-native-reanimated";
import Constants from "expo-constants";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import {
	useRouter,
	useFocusEffect,
	Stack,
	useLocalSearchParams,
} from "expo-router";
import SvgQRCode from "react-native-qrcode-svg";

import { Text } from "@/components/ui/text";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
} from "@/components/ui/alert-dialog";
import AvatarUploader from "@/components/AvatarUploader";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import {
	BookmarkCheck,
	Briefcase,
	User,
	FileText,
	Signature,
	Upload,
	ChevronRight,
	QrCode,
	X,
	Calendar,
	MapPin,
	Shield,
	Car,
	Languages,
	Ruler,
	Settings,
	Mail,
	Phone,
	CheckCircle2,
	Circle,
	ChevronDown,
	AlertCircle,
	PauseCircle,
	GraduationCap,
	Presentation,
	BadgeCheck,
	ShieldCheck,
	Lock,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { languages as LANGUAGES } from "@/constants/languages";
import { CATEGORY } from "@/constants/categories";
import { useNotifications } from "@/context/NotificationsContext";
import { useImage } from "@/context/ImageContext";
import { createSupabaseClient } from "@/lib/supabase";
import MessageThread from "@/components/MessageThread";
import { getProfileChecklist } from "@/utils/profileCompletion";
import {
	getTrainerCategoryStatus,
	getTrainerIdentity,
	trainerSpecialtyLeader,
} from "@/constants/trainingRequirements";
import {
	OPEN_SUPPORT_CHAT,
	SIGN_OUT,
	OPEN_QR_MODAL,
} from "@/utils/activityEvents";

const SCREEN_HEIGHT = Dimensions.get("window").height;

// Feuille QR code : taille du code et anneau du compte à rebours
const QR_SIZE = Math.min(Dimensions.get("window").width - 120, 240);
const RING_SIZE = 22;
const RING_STROKE = 2.5;
const RING_CIRC = 2 * Math.PI * ((RING_SIZE - RING_STROKE) / 2);
const AnimatedSvgCircle = Animated.createAnimatedComponent(SvgCircle);
// Couleurs fixes de la carte QR (toujours blanche pour les scanners)
const QR_INK = "#09090B";
const QR_INK_MUTED = "#71717A";
const { SUPERADMIN_ID } = Constants.expoConfig.extra;

const resolveLanguageNames = (raw) => {
	try {
		let codes = Array.isArray(raw) ? raw : JSON.parse(raw);
		if (!Array.isArray(codes)) codes = [codes];
		return codes
			.flatMap((item) =>
				typeof item === "string" && item.startsWith("[")
					? JSON.parse(item)
					: item,
			)
			.map(
				(code) =>
					LANGUAGES.find((l) => l.code === String(code))?.name ?? String(code),
			)
			.join(", ");
	} catch {
		return String(raw);
	}
};

const formatPhone = (phone) =>
	phone.startsWith("+33") && phone.length === 12
		? "+33 " +
			phone
				.slice(3)
				.replace(/(\d)(\d{2})(\d{2})(\d{2})(\d{2})/, "$1 $2 $3 $4 $5")
		: phone;

const formatLicenses = (raw) => {
	try {
		const v = Array.isArray(raw) ? raw : JSON.parse(raw);
		return Array.isArray(v) ? v.join(", ") : String(v);
	} catch {
		return String(raw);
	}
};

// Statut du profil → libellé + couleur d'accent (clé de token)
const PROFILE_STATUS = {
	pending: { label: "En attente", accent: "warning" },
	verified: { label: "Vérifié", accent: "success" },
	rejected: { label: "Refusé", accent: "danger" },
	suspended: { label: "Suspendu", accent: "muted" },
};

const SIGNATURE_STATUS = {
	verified: { label: "Validée", accent: "success" },
	pending: { label: "En attente", accent: "warning" },
	rejected: { label: "Refusée", accent: "danger" },
};

const StatusChip = ({ palette, label, accent, icon: IconCmp }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 4,
			paddingHorizontal: 8,
			paddingVertical: 4,
			borderRadius: 20,
			backgroundColor: palette[`${accent}20`],
		}}>
		{IconCmp && <IconCmp size={12} color={palette[accent]} />}
		<Text
			style={{
				fontSize: 12,
				lineHeight: 16,
				fontFamily: "Inter_600SemiBold",
				color: palette[accent],
			}}>
			{label}
		</Text>
	</View>
);

/** Titre de groupe en petites capitales, au-dessus d'une liste groupée. */
const GroupLabel = ({ palette, children }) => (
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
		{children}
	</Text>
);

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

/**
 * Ligne de liste groupée façon Réglages iOS : pastille d'icône, titre,
 * sous-titre, détail coloré optionnel et chevron. Surlignage au toucher.
 */
const ListRow = ({
	palette,
	icon: IconCmp,
	accent = "tint",
	title,
	subtitle,
	detail,
	detailAccent,
	onPress,
	last,
	disabled = false,
}) => (
	<Pressable
		onPress={onPress}
		disabled={disabled}
		accessibilityRole='button'
		accessibilityState={{ disabled }}
		accessibilityLabel={[title, subtitle, detail].filter(Boolean).join(", ")}
		style={({ pressed }) => ({
			backgroundColor:
				pressed && !disabled ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
				opacity: disabled ? 0.45 : 1,
			}}>
			<View
				style={{
					width: 32,
					height: 32,
					borderRadius: 8,
					backgroundColor: palette[`${accent}20`],
					alignItems: "center",
					justifyContent: "center",
				}}>
				<IconCmp size={17} color={palette[accent]} />
			</View>
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{title}
				</Text>
				{subtitle ? (
					<Text
						numberOfLines={1}
						style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
						{subtitle}
					</Text>
				) : null}
			</View>
			{detail ? (
				<Text
					style={{
						fontSize: 14,
						fontFamily: "Inter_500Medium",
						color: detailAccent ? palette[detailAccent] : palette.muted,
					}}>
					{detail}
				</Text>
			) : null}
			<ChevronRight size={18} color={palette.muted} />
		</View>
		{!last && (
			<View
				style={{ height: 1, marginLeft: 60, backgroundColor: palette.border }}
			/>
		)}
	</Pressable>
);

/** Ligne d'information en lecture seule (icône discrète + texte). */
const InfoLine = ({ palette, icon: IconCmp, children, secondary, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
			}}>
			<IconCmp size={18} color={palette.muted} style={{ marginTop: 1 }} />
			<View style={{ flex: 1, gap: 2 }}>
				<Text style={{ fontSize: 15, lineHeight: 20, color: palette.text }}>
					{children}
				</Text>
				{secondary ? (
					<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
						{secondary}
					</Text>
				) : null}
			</View>
		</View>
		{!last && (
			<View
				style={{ height: 1, marginLeft: 46, backgroundColor: palette.border }}
			/>
		)}
	</View>
);

const CandidateTodoList = ({ profile, router, isDark, hasProDoc }) => {
	const palette = isDark ? Colors.dark : Colors.light;
	// Critères partagés avec le bandeau de l'accueil (utils/profileCompletion)
	const items = getProfileChecklist(profile, hasProDoc).map((item) => ({
		...item,
		onPress: item.route ? () => router.push(item.route) : null,
	}));

	const doneCount = items.filter((i) => i.done).length;
	const progressPercent = Math.round((doneCount / items.length) * 100);
	const allDone = doneCount === items.length;
	const accent = allDone ? "success" : "warning";
	const remaining = items.filter((i) => !i.done);

	const [isOpen, setIsOpen] = useState(false);
	const animProgress = useRef(new Animated.Value(0)).current;

	useEffect(() => {
		Animated.timing(animProgress, {
			toValue: progressPercent,
			duration: 600,
			useNativeDriver: false,
		}).start();
	}, [progressPercent]);

	return (
		<View style={groupCard(palette)}>
			{/* En-tête : titre, progression, bouton d'ouverture */}
			<Pressable
				onPress={() => setIsOpen((v) => !v)}
				accessibilityRole='button'
				accessibilityState={{ expanded: isOpen }}
				accessibilityLabel={`Complétez votre profil, ${doneCount} sur ${items.length} complétés`}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				{/* Marges sur une View : le style en fonction du Pressable n'est
				    pas fiable avec NativeWind pour la mise en page */}
				<View style={{ padding: 16, gap: 12 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								style={{
									fontSize: 17,
									lineHeight: 22,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								Complétez votre profil
							</Text>
							<Text
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{allDone
									? "Tout est prêt, votre profil est en cours de vérification"
									: `Encore ${remaining.length} étape${remaining.length > 1 ? "s" : ""} pour activer votre compte`}
							</Text>
						</View>
						<Text
							style={{
								fontSize: 15,
								fontFamily: "Inter_700Bold",
								color: palette[accent],
							}}>
							{progressPercent}%
						</Text>
						<View
							style={{
								transform: [{ rotate: isOpen ? "180deg" : "0deg" }],
							}}>
							<ChevronDown size={18} color={palette.muted} />
						</View>
					</View>
					<View
						style={{
							height: 6,
							backgroundColor: palette[`${accent}20`],
							borderRadius: 3,
							overflow: "hidden",
						}}>
						<Animated.View
							style={{
								width: animProgress.interpolate({
									inputRange: [0, 100],
									outputRange: ["0%", "100%"],
								}),
								height: "100%",
								backgroundColor: palette[accent],
								borderRadius: 3,
							}}
						/>
					</View>
				</View>
			</Pressable>

			{/* Liste des étapes */}
			{isOpen && (
				<Reanimated.View entering={FadeIn.duration(200)}>
					<View style={{ height: 1, backgroundColor: palette.border }} />
					{items.map((item, index) => (
						<Pressable
							key={item.id}
							onPress={item.onPress}
							disabled={!item.onPress}
							accessibilityRole={item.onPress ? "button" : undefined}
							accessibilityState={{ checked: item.done }}
							style={({ pressed }) => ({
								backgroundColor: pressed ? palette.muted20 : "transparent",
							})}>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									paddingHorizontal: 16,
									paddingVertical: 12,
								}}>
								{item.done ? (
									<CheckCircle2 size={20} color={palette.success} />
								) : (
									<Circle size={20} color={palette.muted} />
								)}
								<Text
									style={{
										flex: 1,
										fontSize: 15,
										lineHeight: 20,
										color: item.done ? palette.muted : palette.text,
										textDecorationLine: item.done ? "line-through" : "none",
									}}>
									{item.label}
								</Text>
								{!item.done && item.onPress && (
									<ChevronRight size={18} color={palette.muted} />
								)}
							</View>
							{index < items.length - 1 && (
								<View
									style={{
										height: 1,
										marginLeft: 48,
										backgroundColor: palette.border,
									}}
								/>
							)}
						</Pressable>
					))}
				</Reanimated.View>
			)}
		</View>
	);
};

const AccountScreen = () => {
	const { user, signOut, accessToken, isTrainer, userTrainer } = useAuth();
	const { getById, trackActivity } = useDataContext();
	const { isDark } = useTheme();

	const bg = isDark ? Colors.dark.background : Colors.light.background;
	const cardBg = isDark
		? Colors.dark.cardBackground
		: Colors.light.cardBackground;
	const cardBorder = isDark ? Colors.dark.border : Colors.light.border;
	const textPrimary = isDark ? Colors.dark.text : Colors.light.text;
	const textSecondary = isDark ? Colors.dark.muted : Colors.light.muted;
	const tint = isDark ? Colors.dark.tint : Colors.light.tint;
	const { unreadCount, notifications, refreshNotifications } =
		useNotifications();
	const unreadMessagesCount =
		notifications?.filter((n) => n.type === "new_message" && !n.is_read)
			.length ?? 0;
	const { image } = useImage();
	const router = useRouter();
	const { openSupport, openQr: openQrParam } = useLocalSearchParams();

	const [loading, setLoading] = useState(true);
	const [profile, setProfile] = useState(null);
	const [showQRModal, setShowQRModal] = useState(false);
	const [showLogoutDialog, setShowLogoutDialog] = useState(false);
	const [notifCount, setNotifCount] = useState(0);
	const [showSupportSheet, setShowSupportSheet] = useState(false);
	const [supportConvId, setSupportConvId] = useState(null);
	const [supportUnreadCount, setSupportUnreadCount] = useState(0);

	const fetchSupportUnreadCount = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		try {
			const supabase = createSupabaseClient(accessToken);
			const { data: conv } = await supabase
				.from("support_conversations")
				.select("id")
				.eq("user_id", user.id)
				.single();
			if (!conv?.id) return;
			const { count } = await supabase
				.from("support_messages")
				.select("id", { count: "exact", head: true })
				.eq("conversation_id", conv.id)
				.neq("sender_id", user.id)
				.or("is_read.is.false,is_read.is.null");
			setSupportUnreadCount(count ?? 0);
		} catch (e) {
			setSupportUnreadCount(0);
		}
	}, [user?.id, accessToken]);

	useEffect(() => {
		if (openSupport === "true") {
			openSupportSheet();
		}
	}, [openSupport]);

	const openSupportSheet = async () => {
		if (!user?.id || !accessToken) return;
		setSupportUnreadCount(0);
		try {
			const supabase = createSupabaseClient(accessToken);
			const { data, error } = await supabase
				.from("support_conversations")
				.upsert({ user_id: user.id }, { onConflict: "user_id" })
				.select("id")
				.single();
			if (!error && data?.id) setSupportConvId(data.id);
			await supabase
				.from("notifications")
				.update({ is_read: true, read_at: new Date().toISOString() })
				.eq("recipient_id", user.id)
				.eq("type", "support_message")
				.eq("actor_id", SUPERADMIN_ID);
			await refreshNotifications();
		} catch (e) {
			console.error("Erreur support conv:", e);
		}
		trackActivity(OPEN_SUPPORT_CHAT);
		setShowSupportSheet(true);
	};
	const [hasSubmittedProDoc, setHasSubmittedProDoc] = useState(false);

	// Métiers du candidat, déclarés dans profiles.job_categories (ex: ["aps", "ssiap_1"]).
	const eligibleJobs = useMemo(() => {
		return (profile?.job_categories || [])
			.map((jobKey) => CATEGORY.find((c) => c.id === jobKey))
			.filter(Boolean);
	}, [profile?.job_categories]);

	const [qrToken, setQrToken] = useState(null);
	const [qrProgress, setQrProgress] = useState(1); // 1 = plein, 0 = vide
	const progressAnim = useRef(new Animated.Value(1)).current;
	const qrIntervalRef = useRef(null);
	const qrProgressRef = useRef(null);

	const generateQrToken = useCallback(async () => {
		if (!accessToken) return;
		try {
			const supabaseClient = createSupabaseClient(accessToken);
			const { data, error } =
				await supabaseClient.functions.invoke("generate-qr-token");
			if (error || !data?.success) {
				console.warn("[QR] erreur génération token:", error, data);
				return;
			}
			setQrToken(data.token);
			// Relancer la progress bar
			if (qrProgressRef.current) clearInterval(qrProgressRef.current);
			progressAnim.setValue(1);
			Animated.timing(progressAnim, {
				toValue: 0,
				duration: 30000,
				useNativeDriver: false,
			}).start();
		} catch (e) {
			console.warn("[QR] exception:", e);
		}
	}, [accessToken]);

	// QR code réservé aux profils vérifiés (sinon pas de jeton généré)
	const qrAvailable = profile?.profile_status === "verified";

	// Lancer/arrêter le renouvellement automatique selon l'état du modal
	useEffect(() => {
		if (showQRModal && qrAvailable) {
			generateQrToken();
			qrIntervalRef.current = setInterval(generateQrToken, 30000);
		} else {
			if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
			if (qrProgressRef.current) clearInterval(qrProgressRef.current);
			progressAnim.stopAnimation();
			progressAnim.setValue(1);
			setQrToken(null);
		}
		return () => {
			if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
			if (qrProgressRef.current) clearInterval(qrProgressRef.current);
		};
	}, [showQRModal, qrAvailable]);

	// Secondes restantes avant le prochain code (affichage seulement)
	const [qrSecondsLeft, setQrSecondsLeft] = useState(30);
	useEffect(() => {
		const id = progressAnim.addListener(({ value }) => {
			const secs = Math.max(0, Math.ceil(value * 30));
			setQrSecondsLeft((prev) => (prev === secs ? prev : secs));
		});
		return () => progressAnim.removeListener(id);
	}, []);
	const insets = useSafeAreaInsets();

	const fetchNotifCount = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		try {
			const supabase = createSupabaseClient(accessToken);
			const { count, error } = await supabase
				.from("applications")
				.select("id", { count: "exact", head: true })
				.eq("candidate_id", user.id)
				.eq("candidate_notification", true);
			setNotifCount(error ? 0 : (count ?? 0));
		} catch (e) {
			setNotifCount(0);
		}
	}, [user?.id, accessToken]);

	const loadAllData = async () => {
		if (!user?.id) return;
		try {
			const supabase = createSupabaseClient(accessToken);
			const [profileData, cnapsAny, diplomasAny, certsAny] = await Promise.all([
				getById("profiles", user.id, `*`),
				supabase
					.from("user_cnaps_cards")
					.select("id", { count: "exact", head: true })
					.eq("user_id", user.id)
					.in("status", ["pending", "verified"]),
				supabase
					.from("user_diplomas")
					.select("id", { count: "exact", head: true })
					.eq("user_id", user.id)
					.in("status", ["pending", "verified"]),
				supabase
					.from("user_certifications")
					.select("id", { count: "exact", head: true })
					.eq("user_id", user.id)
					.in("status", ["pending", "verified"]),
			]);
			setProfile(profileData);
			setHasSubmittedProDoc(
				(cnapsAny.count ?? 0) > 0 ||
					(diplomasAny.count ?? 0) > 0 ||
					(certsAny.count ?? 0) > 0,
			);
		} catch (error) {
			console.error("Erreur chargement account:", error);
		} finally {
			setLoading(false);
		}
	};

	useFocusEffect(
		useCallback(() => {
			setLoading(true);
			loadAllData();
			fetchNotifCount();
			fetchSupportUnreadCount();

			const supabase = createSupabaseClient(accessToken);
			const channel = supabase
				.channel(`account-notif-${user?.id}`)
				.on(
					"postgres_changes",
					{
						event: "INSERT",
						schema: "public",
						table: "notifications",
						filter: `recipient_id=eq.${user?.id}`,
					},
					(payload) => {
						fetchNotifCount();
						if (payload.new?.type === "support_message") {
							fetchSupportUnreadCount();
						}
					},
				)
				.on(
					"postgres_changes",
					{
						event: "INSERT",
						schema: "public",
						table: "support_messages",
					},
					(payload) => {
						if (payload.new?.sender_id !== user?.id) {
							fetchSupportUnreadCount();
						}
					},
				)
				.on(
					"postgres_changes",
					{
						event: "UPDATE",
						schema: "public",
						table: "profiles",
						filter: `id=eq.${user?.id}`,
					},
					(payload) => {
						setProfile((prev) => (prev ? { ...prev, ...payload.new } : prev));
					},
				)
				.subscribe();

			return () => {
				supabase.removeChannel(channel);
			};
		}, [user?.id, accessToken]),
	);

	useLayoutEffect(() => {
		// Ne rien faire ici, le header est défini dans _layout.jsx
	}, []);

	const palette = isDark ? Colors.dark : Colors.light;
	const qrUrl = qrToken ? `wesafe://profile?token=${qrToken}` : "";
	// Message de la feuille QR quand le profil n'est pas vérifié
	const qrLockedText =
		profile?.profile_status === "rejected"
			? "Votre profil n'a pas été validé. Corrigez les éléments demandés pour obtenir votre QR code."
			: profile?.profile_status === "suspended"
				? "Votre compte est suspendu. Contactez le support pour plus d'informations."
				: "Votre QR code sera disponible dès que votre profil aura été vérifié par l'équipe WeSafe. Complétez votre profil pour lancer la vérification.";

	const openQr = () => {
		setShowQRModal(true);
		trackActivity(OPEN_QR_MODAL);
	};

	// Raccourci « Mon QR code » (appui long sur l'icône de l'app)
	useEffect(() => {
		if (openQrParam === "true") openQr();
	}, [openQrParam]);

	const profileStatus = PROFILE_STATUS[profile?.profile_status];
	const signatureStatus = profile?.signature_url
		? SIGNATURE_STATUS[profile?.signature_status]
		: null;
	const documentsStatus =
		profile?.id_verification_status === "verified" &&
		profile?.social_security_verification_status === "verified"
			? { label: "Validés", accent: "success" }
			: profile?.id_verification_status === "pending" ||
				  profile?.social_security_verification_status === "pending"
				? { label: "En attente", accent: "warning" }
				: null;

	// Espace formateur : spécialités vérifiées et actions en attente
	// Une spécialité groupée (SST et MAC SST…) ne compte qu'une fois
	const trainerStatuses = (userTrainer?.trainer_category_status || [])
		.filter((s) => trainerSpecialtyLeader(s.category_code) === s.category_code)
		.map(getTrainerCategoryStatus);
	const trainerVerified = trainerStatuses.filter(
		(st) => st === "verified",
	).length;
	const trainerNeedsAction =
		isTrainer &&
		(!getTrainerIdentity(profile, userTrainer).status ||
			trainerStatuses.some((st) => st === "rejected" || st === "expired"));
	const trainerStatus = !isTrainer
		? null
		: trainerNeedsAction
			? { label: "À compléter", accent: "warning" }
			: trainerStatuses.includes("pending")
				? { label: "En cours", accent: "info" }
				: null;

	const age = profile?.birthday
		? Math.floor(
				(new Date() - new Date(profile.birthday)) /
					(365.25 * 24 * 60 * 60 * 1000),
			)
		: null;

	const infoLines = [
		profile?.gender && {
			key: "gender",
			icon: User,
			text:
				profile.gender === "male"
					? "Homme"
					: profile.gender === "female"
						? "Femme"
						: "Autre",
		},
		profile?.birthday && {
			key: "birthday",
			icon: Calendar,
			text: `${new Date(profile.birthday).toLocaleDateString("fr-FR")} · ${age} ans`,
		},
		(profile?.height || profile?.weight) && {
			key: "body",
			icon: Ruler,
			text: [
				profile?.height && `${profile.height} cm`,
				profile?.weight && `${profile.weight} kg`,
			]
				.filter(Boolean)
				.join(" · "),
		},
		(profile?.city || profile?.department || profile?.region) && {
			key: "location",
			icon: MapPin,
			text: [profile?.postcode, profile?.city].filter(Boolean).join(" "),
			secondary: [profile?.department, profile?.region]
				.filter(Boolean)
				.join(", "),
		},
		profile?.former_soldier && {
			key: "soldier",
			icon: Shield,
			text: "Ancien militaire",
		},
		profile?.driving_licenses &&
			profile.driving_licenses.length > 0 && {
				key: "licenses",
				icon: Car,
				text: `Permis ${formatLicenses(profile.driving_licenses)}`,
			},
		profile?.languages &&
			profile.languages.length > 0 && {
				key: "languages",
				icon: Languages,
				text: resolveLanguageNames(profile.languages),
			},
	].filter(Boolean);

	const profileRows = [
		{
			key: "info",
			icon: User,
			accent: "tint",
			title: "Informations personnelles",
			subtitle: "Identité, coordonnées, mensurations",
			onPress: () => router.push("/updateprofile"),
		},
		{
			key: "cv",
			icon: FileText,
			accent: "info",
			title: "CV",
			subtitle: "Expériences et parcours",
			onPress: () => router.push("/curriculumvitae"),
		},
		{
			key: "signature",
			icon: Signature,
			accent: "warning",
			title: "Signature",
			subtitle: profile?.signature_url
				? null
				: "À créer pour signer vos contrats",
			detail: signatureStatus?.label,
			detailAccent: signatureStatus?.accent,
			onPress: () => router.push("/signature"),
		},
		{
			key: "documents",
			icon: Upload,
			accent: "success",
			title: "Documents",
			subtitle: isTrainer
				? "Pièce d'identité (aussi pour l'Espace formateur) et sécurité sociale"
				: "Pièce d'identité et sécurité sociale",
			detail: documentsStatus?.label,
			detailAccent: documentsStatus?.accent,
			onPress: () => router.push("/documents"),
		},
		{
			key: "prodocs",
			icon: GraduationCap,
			accent: "tint",
			title: "Documents professionnels",
			subtitle: "Carte CNAPS, diplômes, certifications",
			onPress: () => router.push("/prodocs"),
		},
	];

	// Candidatures et formations : profil validé uniquement
	const awaitingValidation = !!profile && profile.profile_status !== "verified";

	const activityRows = [
		{
			key: "applications",
			icon: Briefcase,
			accent: "tint",
			title: "Candidatures",
			subtitle: "Suivez l'avancement de vos candidatures",
			detail:
				notifCount > 0
					? `${notifCount} nouveau${notifCount > 1 ? "x" : ""}`
					: null,
			detailAccent: "tint",
			onPress: () => router.push("/applications"),
			disabled: awaitingValidation,
		},
		{
			key: "wishlist",
			icon: BookmarkCheck,
			accent: "warning",
			title: "Favoris",
			subtitle: "Les offres que vous avez sauvegardées",
			onPress: () => router.push("/wishlist"),
		},
		{
			key: "trainings",
			icon: GraduationCap,
			accent: "success",
			title: "Mes formations",
			subtitle: "Vos inscriptions aux formations",
			onPress: () => router.push("/trainingbookings"),
		},
		{
			key: "trainer",
			icon: Presentation,
			accent: "info",
			title: "Espace formateur",
			subtitle: !isTrainer
				? "Vous formez aussi ? Rejoignez des centres"
				: trainerVerified
					? `${trainerVerified} spécialité${trainerVerified > 1 ? "s" : ""} vérifiée${trainerVerified > 1 ? "s" : ""}`
					: "Spécialités, documents et centres",
			detail: trainerStatus?.label,
			detailAccent: trainerStatus?.accent,
			onPress: () => router.push("/trainerspace"),
		},
	];

	const renderRows = (rows) =>
		// La clé est extraite de l'objet : React refuse une prop « key » passée par spread
		rows.map(({ key, ...row }, i) => (
			<ListRow
				key={key}
				palette={palette}
				{...row}
				last={i === rows.length - 1}
			/>
		));

	return (
		<>
			<Stack.Screen
				options={{
					headerStyle: { backgroundColor: palette.background },
					headerRight: () => (
						<Pressable
							onPress={openQr}
							hitSlop={10}
							accessibilityRole='button'
							accessibilityLabel='Afficher mon QR code'
							style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
							<QrCode size={24} color={palette.tint} />
						</Pressable>
					),
				}}
			/>

			{/* Feuille QR code : carte façon Wallet */}
			<Actionsheet
				isOpen={showQRModal}
				onClose={() => setShowQRModal(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						padding: 0,
						borderWidth: 0,
						backgroundColor: palette.background,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator
							style={{ backgroundColor: palette.border }}
						/>
					</ActionsheetDragIndicatorWrapper>

					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingBottom: Math.max(insets.bottom, 16) + 8,
							gap: 20,
						}}>
						{/* En-tête */}
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								paddingTop: 4,
							}}>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									accessibilityRole='header'
									style={{
										fontSize: 22,
										lineHeight: 28,
										letterSpacing: -0.3,
										fontFamily: "Inter_700Bold",
										color: palette.text,
									}}>
									Mon QR code
								</Text>
								<Text
									style={{
										fontSize: 15,
										lineHeight: 20,
										color: palette.muted,
									}}>
									À présenter au recruteur pour partager votre
									profil
								</Text>
							</View>
							<PressableScale
								onPress={() => setShowQRModal(false)}
								pressedScale={0.9}
								hitSlop={8}
								accessibilityRole='button'
								accessibilityLabel='Fermer'
								style={{
									width: 32,
									height: 32,
									borderRadius: 16,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.muted20,
									alignSelf: "flex-start",
								}}>
								<X size={18} color={palette.text} />
							</PressableScale>
						</View>

						{!qrAvailable ? (
							/* Profil pas encore vérifié : pas de QR code */
							<View
								accessible
								accessibilityLabel={`QR code indisponible. ${qrLockedText}`}
								style={{
									alignItems: "center",
									gap: 12,
									paddingVertical: 24,
									paddingHorizontal: 12,
								}}>
								<View
									style={{
										width: 64,
										height: 64,
										borderRadius: 32,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.muted20,
									}}>
									<Lock size={28} color={palette.muted} />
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
									QR code indisponible
								</Text>
								<Text
									style={{
										fontSize: 15,
										lineHeight: 21,
										color: palette.muted,
										textAlign: "center",
									}}>
									{qrLockedText}
								</Text>
								<PressableScale
									onPress={() => setShowQRModal(false)}
									accessibilityRole='button'
									style={{
										alignSelf: "stretch",
										marginTop: 8,
										height: 52,
										borderRadius: 12,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.tint,
									}}>
									<Text
										style={{
											fontSize: 17,
											fontFamily: "Inter_600SemiBold",
											color: "#FFFFFF",
										}}>
										Compris
									</Text>
								</PressableScale>
							</View>
						) : (
							<>
							{/* Carte : toujours blanche, encre sombre (lecture des scanners) */}
							<View
								style={{
									alignSelf: "center",
									width: QR_SIZE + 48,
									borderRadius: 24,
									backgroundColor: "#FFFFFF",
									borderWidth: isDark ? 0 : 1,
									borderColor: palette.border,
									shadowColor: "#000000",
									shadowOffset: { width: 0, height: 12 },
									shadowOpacity: isDark ? 0.5 : 0.1,
									shadowRadius: 28,
									elevation: 8,
									overflow: "hidden",
								}}>
								{/* Identité */}
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										paddingHorizontal: 20,
										paddingTop: 20,
									}}>
									{profile?.avatar_url ? (
										<Image
											source={{ uri: profile.avatar_url }}
											style={{
												width: 40,
												height: 40,
												borderRadius: 20,
											}}
										/>
									) : (
										<View
											style={{
												width: 40,
												height: 40,
												borderRadius: 20,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: "#F1F0FE",
											}}>
											<User
												size={20}
												color={Colors.light.tint}
											/>
										</View>
									)}
									<View style={{ flex: 1 }}>
										<Text
											numberOfLines={1}
											style={{
												fontSize: 16,
												lineHeight: 21,
												fontFamily: "Inter_600SemiBold",
												color: QR_INK,
											}}>
											{[profile?.firstname, profile?.lastname]
												.filter(Boolean)
												.join(" ") || "Mon profil"}
										</Text>
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 4,
											}}>
											{profile?.profile_status ===
												"verified" && (
												<BadgeCheck
													size={13}
													color={Colors.light.success}
												/>
											)}
											<Text
												style={{
													fontSize: 13,
													lineHeight: 18,
													color: QR_INK_MUTED,
												}}>
												{profile?.profile_status ===
												"verified"
													? "Profil vérifié · WeSafe"
													: "Candidat · WeSafe"}
											</Text>
										</View>
									</View>
								</View>

								{/* Code */}
								<View
									style={{
										alignItems: "center",
										justifyContent: "center",
										paddingVertical: 20,
									}}
									accessible
									accessibilityLabel='QR code de votre profil'>
									{qrUrl ? (
										<Reanimated.View
											key={qrToken}
											entering={FadeIn.duration(200)}>
											<SvgQRCode
												value={qrUrl}
												size={QR_SIZE}
												color={QR_INK}
												backgroundColor='#FFFFFF'
											/>
										</Reanimated.View>
									) : (
										<Skeleton
											width={QR_SIZE}
											height={QR_SIZE}
											radius={8}
										/>
									)}
								</View>

								{/* Compte à rebours */}
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "center",
										gap: 8,
										paddingVertical: 14,
										borderTopWidth: 1,
										borderTopColor: "#ECECEF",
									}}
									accessible
									accessibilityLiveRegion='none'
									accessibilityLabel={`Nouveau code dans ${qrSecondsLeft} secondes`}>
									<Svg
										width={RING_SIZE}
										height={RING_SIZE}
										style={{
											transform: [{ rotate: "-90deg" }],
										}}>
										<SvgCircle
											cx={RING_SIZE / 2}
											cy={RING_SIZE / 2}
											r={(RING_SIZE - RING_STROKE) / 2}
											stroke='#ECECEF'
											strokeWidth={RING_STROKE}
											fill='none'
										/>
										<AnimatedSvgCircle
											cx={RING_SIZE / 2}
											cy={RING_SIZE / 2}
											r={(RING_SIZE - RING_STROKE) / 2}
											stroke={Colors.light.tint}
											strokeWidth={RING_STROKE}
											strokeLinecap='round'
											fill='none'
											strokeDasharray={RING_CIRC}
											strokeDashoffset={progressAnim.interpolate(
												{
													inputRange: [0, 1],
													outputRange: [RING_CIRC, 0],
												},
											)}
										/>
									</Svg>
									<Text
										style={{
											fontSize: 14,
											lineHeight: 19,
											fontFamily: "Inter_500Medium",
											fontVariant: ["tabular-nums"],
											color: QR_INK_MUTED,
										}}>
										{qrUrl
											? `Nouveau code dans ${qrSecondsLeft} s`
											: "Génération du code…"}
									</Text>
								</View>
							</View>

							{/* Note de confidentialité */}
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 8,
									paddingHorizontal: 8,
								}}>
								<ShieldCheck size={16} color={palette.muted} />
								<Text
									style={{
										flex: 1,
										fontSize: 13,
										lineHeight: 18,
										color: palette.muted,
									}}>
									Le code change toutes les 30 secondes pour
									protéger votre profil.
								</Text>
							</View>
							</>
						)}
					</View>
				</ActionsheetContent>
			</Actionsheet>

			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<ScrollView
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: 48,
					}}>
					{loading && !profile ? (
						<View style={{ gap: 28 }}>
							<View style={{ alignItems: "center", gap: 12 }}>
								<Skeleton width={112} height={112} radius={56} />
								<Skeleton width={180} height={24} radius={8} />
								<Skeleton width={140} height={14} />
							</View>
							<Skeleton width='100%' height={64} radius={12} />
							{[3, 5, 2].map((count, g) => (
								<View
									key={g}
									style={{ ...groupCard(palette), padding: 16, gap: 20 }}>
									{Array.from({ length: count }).map((_, i) => (
										<View
											key={i}
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 12,
											}}>
											<Skeleton width={32} height={32} radius={8} />
											<View style={{ flex: 1, gap: 6 }}>
												<Skeleton width='55%' height={14} />
												<Skeleton width='40%' height={12} />
											</View>
										</View>
									))}
								</View>
							))}
						</View>
					) : (
						<Reanimated.View
							entering={FadeIn.duration(200)}
							style={{ gap: 28 }}>
							{/* === Identité === */}
							<View style={{ alignItems: "center", gap: 12 }}>
								<AvatarUploader image={image} />
								<View style={{ alignItems: "center", gap: 8 }}>
									<Text
										accessibilityRole='header'
										style={{
											fontSize: 26,
											lineHeight: 32,
											letterSpacing: -0.5,
											fontFamily: "Inter_700Bold",
											color: palette.text,
											textAlign: "center",
										}}>
										{[profile?.firstname, profile?.lastname]
											.filter(Boolean)
											.join(" ")}
									</Text>
									{profileStatus && (
										<StatusChip
											palette={palette}
											label={profileStatus.label}
											accent={profileStatus.accent}
											icon={
												profile?.profile_status === "verified"
													? BadgeCheck
													: null
											}
										/>
									)}
								</View>
								{(profile?.email || profile?.phone) && (
									<View style={{ alignItems: "center", gap: 4 }}>
										{profile?.email ? (
											<View
												style={{
													flexDirection: "row",
													alignItems: "center",
													gap: 6,
												}}>
												<Mail size={14} color={palette.muted} />
												<Text
													style={{
														fontSize: 14,
														lineHeight: 20,
														color: palette.muted,
													}}>
													{profile.email}
												</Text>
											</View>
										) : null}
										{profile?.phone ? (
											<View
												style={{
													flexDirection: "row",
													alignItems: "center",
													gap: 6,
												}}>
												<Phone size={14} color={palette.muted} />
												<Text
													style={{
														fontSize: 14,
														lineHeight: 20,
														color: palette.muted,
													}}>
													{formatPhone(profile.phone)}
												</Text>
											</View>
										) : null}
									</View>
								)}
								{eligibleJobs.length > 0 && (
									<View
										style={{
											flexDirection: "row",
											flexWrap: "wrap",
											justifyContent: "center",
											gap: 6,
											marginTop: 4,
										}}>
										{eligibleJobs.map((job) => (
											<StatusChip
												key={job.id}
												palette={palette}
												label={job.acronym}
												accent='tint'
											/>
										))}
									</View>
								)}
							</View>

							{/* === Bannières de statut === */}
							{profile?.profile_status === "rejected" && (
								<View
									style={{
										flexDirection: "row",
										gap: 12,
										padding: 16,
										borderRadius: 12,
										backgroundColor: palette.danger20,
									}}>
									<AlertCircle
										size={20}
										color={palette.danger}
										style={{ marginTop: 1 }}
									/>
									<View style={{ flex: 1, gap: 4 }}>
										<Text
											style={{
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_600SemiBold",
												color: palette.danger,
											}}>
											Votre profil a été refusé
										</Text>
										{profile?.reject_message ? (
											<Text
												style={{
													fontSize: 14,
													lineHeight: 20,
													color: palette.text,
												}}>
												{profile.reject_message}
											</Text>
										) : null}
									</View>
								</View>
							)}
							{profile?.profile_status === "suspended" && (
								<View
									style={{
										flexDirection: "row",
										gap: 12,
										padding: 16,
										borderRadius: 12,
										backgroundColor: palette.muted20,
									}}>
									<PauseCircle
										size={20}
										color={palette.text}
										style={{ marginTop: 1 }}
									/>
									<View style={{ flex: 1, gap: 4 }}>
										<Text
											style={{
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_600SemiBold",
												color: palette.text,
											}}>
											Votre compte a été suspendu
										</Text>
										<Text
											style={{
												fontSize: 14,
												lineHeight: 20,
												color: palette.muted,
											}}>
											{profile?.suspend_message ||
												"Contactez le support pour plus d'informations : support@wesafe.fr"}
										</Text>
									</View>
								</View>
							)}

							{/* === Complétion du profil === */}
							{profile?.profile_status !== "verified" && (
								<CandidateTodoList
									profile={profile}
									router={router}
									isDark={isDark}
									hasProDoc={hasSubmittedProDoc}
								/>
							)}

							{/* === QR code === */}
							<PressableScale
								onPress={openQr}
								accessibilityRole='button'
								accessibilityLabel='Afficher mon QR code'
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 14,
									padding: 16,
									borderRadius: 12,
									backgroundColor: palette.tint,
								}}>
								<View
									style={{
										width: 40,
										height: 40,
										borderRadius: 10,
										backgroundColor: "#FFFFFF33",
										alignItems: "center",
										justifyContent: "center",
									}}>
									<QrCode size={22} color='#FFFFFF' />
								</View>
								<View style={{ flex: 1, gap: 2 }}>
									<Text
										style={{
											fontSize: 16,
											lineHeight: 21,
											fontFamily: "Inter_600SemiBold",
											color: "#FFFFFF",
										}}>
										Mon QR code
									</Text>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: "#FFFFFFCC",
										}}>
										À présenter au recruteur sur place
									</Text>
								</View>
								<ChevronRight size={20} color='#FFFFFF' />
							</PressableScale>

							{/* === Mes informations === */}
							{infoLines.length > 0 && (
								<View>
									<GroupLabel palette={palette}>Mes informations</GroupLabel>
									<View style={groupCard(palette)}>
										{infoLines.map((line, i) => (
											<InfoLine
												key={line.key}
												palette={palette}
												icon={line.icon}
												secondary={line.secondary}
												last={i === infoLines.length - 1}>
												{line.text}
											</InfoLine>
										))}
									</View>
									{profile?.qualifications &&
										profile.qualifications.length > 0 && (
											<View
												style={{
													flexDirection: "row",
													flexWrap: "wrap",
													gap: 6,
													marginTop: 12,
												}}>
												{profile.qualifications.map((qual, index) => (
													<StatusChip
														key={index}
														palette={palette}
														label={qual}
														accent='muted'
													/>
												))}
											</View>
										)}
								</View>
							)}

							{/* === Mon profil === */}
							<View>
								<GroupLabel palette={palette}>Mon profil</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(profileRows)}
								</View>
							</View>

							{/* === Activité === */}
							<View>
								<GroupLabel palette={palette}>Activité</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(activityRows)}
								</View>
								{awaitingValidation ? (
									<Text
										style={{
											marginTop: 8,
											marginHorizontal: 4,
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										Candidatures et formations sont disponibles dès que votre
										profil est validé.
									</Text>
								) : null}
							</View>

							{/* === Application === */}
							<View>
								<GroupLabel palette={palette}>Application</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows([
										{
											key: "settings",
											icon: Settings,
											accent: "muted",
											title: "Paramètres",
											subtitle: "Notifications, thème, compte",
											onPress: () => router.push("/settings"),
										},
									])}
								</View>
							</View>

							{/* === Déconnexion === */}
							{/* Ligne groupée façon Réglages iOS : libellé rouge centré.
							    Mise en page sur des View (le style en fonction du
							    Pressable ne sert qu'au surlignage). */}
							<View style={groupCard(palette)}>
								<Pressable
									onPress={() => setShowLogoutDialog(true)}
									accessibilityRole='button'
									accessibilityHint='Demande une confirmation'
									style={({ pressed }) => ({
										backgroundColor: pressed
											? palette.muted20
											: "transparent",
									})}>
									<View
										style={{
											minHeight: 52,
											paddingHorizontal: 16,
											alignItems: "center",
											justifyContent: "center",
										}}>
										<Text
											style={{
												fontSize: 17,
												lineHeight: 22,
												fontFamily: "Inter_500Medium",
												color: palette.danger,
											}}>
											Se déconnecter
										</Text>
									</View>
								</Pressable>
							</View>
						</Reanimated.View>
					)}
				</ScrollView>

				{/* Confirmation de déconnexion */}
				<AlertDialog
					isOpen={showLogoutDialog}
					onClose={() => setShowLogoutDialog(false)}>
					<AlertDialogBackdrop />
					<AlertDialogContent
						style={{
							backgroundColor: palette.cardBackground,
							borderRadius: 20,
							borderWidth: 1,
							borderColor: palette.border,
							padding: 24,
						}}>
						<View style={{ alignItems: "center", gap: 8 }}>
							<Text
								style={{
									fontSize: 20,
									lineHeight: 24,
									letterSpacing: -0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
									textAlign: "center",
								}}>
								Se déconnecter ?
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								Vous devrez saisir à nouveau vos identifiants pour accéder à
								votre compte.
							</Text>
						</View>
						<View style={{ flexDirection: "row", gap: 12, marginTop: 24 }}>
							<PressableScale
								onPress={() => setShowLogoutDialog(false)}
								accessibilityRole='button'
								style={{
									flex: 1,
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
							<PressableScale
								onPress={() => {
									setShowLogoutDialog(false);
									trackActivity(SIGN_OUT);
									signOut();
								}}
								accessibilityRole='button'
								style={{
									flex: 1,
									height: 48,
									borderRadius: 12,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.danger,
								}}>
								<Text
									style={{
										fontSize: 16,
										fontFamily: "Inter_600SemiBold",
										color: "#FFFFFF",
									}}>
									Se déconnecter
								</Text>
							</PressableScale>
						</View>
					</AlertDialogContent>
				</AlertDialog>
			</View>

			{/* Feuille de messagerie support */}
			<Actionsheet
				isOpen={showSupportSheet}
				onClose={() => {
					setShowSupportSheet(false);
					setSupportUnreadCount(0);
				}}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						padding: 0,
						borderWidth: 0,
						backgroundColor: palette.background,
					}}>
					<View style={{ height: SCREEN_HEIGHT * 0.85, width: "100%" }}>
						<ActionsheetDragIndicatorWrapper>
							<ActionsheetDragIndicator
								style={{ backgroundColor: palette.border }}
							/>
						</ActionsheetDragIndicatorWrapper>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								paddingHorizontal: 20,
								paddingVertical: 12,
								borderBottomWidth: 1,
								borderBottomColor: palette.border,
							}}>
							<View style={{ gap: 2 }}>
								<Text
									style={{
										fontSize: 17,
										lineHeight: 22,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									Support WeSafe
								</Text>
								<Text
									style={{
										fontSize: 13,
										lineHeight: 18,
										color: palette.muted,
									}}>
									Réponse généralement sous quelques heures
								</Text>
							</View>
							<PressableScale
								onPress={() => {
									setShowSupportSheet(false);
									setSupportUnreadCount(0);
								}}
								pressedScale={0.9}
								hitSlop={8}
								accessibilityRole='button'
								accessibilityLabel='Fermer'
								style={{
									width: 32,
									height: 32,
									borderRadius: 16,
									backgroundColor: palette.muted20,
									justifyContent: "center",
									alignItems: "center",
								}}>
								<X size={18} color={palette.text} />
							</PressableScale>
						</View>
						{showSupportSheet && supportConvId && SUPERADMIN_ID && (
							<MessageThread
								applyId={supportConvId}
								receiverId={SUPERADMIN_ID}
								otherPartyName='Support WeSafe'
								handleOwnKeyboard={true}
							/>
						)}
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</>
	);
};

export default AccountScreen;
