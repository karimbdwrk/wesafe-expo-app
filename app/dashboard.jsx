import React, { useState, useEffect, useCallback, useRef } from "react";
import {
	useRouter,
	useFocusEffect,
	Stack,
	useLocalSearchParams,
} from "expo-router";
import {
	ScrollView,
	Dimensions,
	Animated,
	View,
	Pressable,
} from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";

const SCREEN_HEIGHT = Dimensions.get("window").height;
import Constants from "expo-constants";

import { Text } from "@/components/ui/text";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
} from "@/components/ui/alert-dialog";

import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import {
	BadgeCheck,
	Briefcase,
	Pencil,
	Stamp,
	Signature,
	ChevronRight,
	FileText,
	Settings,
	LogOut,
	ScanLine,
	Users,
	BookUser,
	MessagesSquare,
	Zap,
	ShieldCheck,
	CheckCircle2,
	Circle,
	ChevronDown,
	MapPin,
	Hash,
	AlignLeft,
	AlertCircle,
	PauseCircle,
	Crown,
	X,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useImage } from "@/context/ImageContext";
import { useTheme } from "@/context/ThemeContext";
import { useNotifications } from "@/context/NotificationsContext";
import { createSupabaseClient } from "@/lib/supabase";
import Colors from "@/constants/Colors";

import LogoUploader from "@/components/LogoUploader";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import { OPEN_SUPPORT_CHAT, SIGN_OUT } from "@/utils/activityEvents";
import MessageThread from "@/components/MessageThread";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";

const { SUPERADMIN_ID } = Constants.expoConfig.extra;

// Formater le SIRET avec des espaces : 123 456 789 00013
const formatSiret = (value) => {
	if (!value) return value;
	const cleaned = value.toString().replace(/\s/g, "");
	const match = cleaned.match(/^(\d{0,3})(\d{0,3})(\d{0,3})(\d{0,5})$/);
	if (match) {
		return [match[1], match[2], match[3], match[4]].filter(Boolean).join(" ");
	}
	return value;
};

const COMPANY_STATUS = {
	pending: { label: "En attente", accent: "warning" },
	active: { label: "Vérifiée", accent: "success" },
	rejected: { label: "Refusée", accent: "danger" },
	suspended: { label: "Suspendue", accent: "muted" },
};

const PLANS = {
	premium: { label: "Premium", accent: "success" },
	standard_plus: { label: "Standard+", accent: "info" },
	standard: { label: "Standard", accent: "muted" },
};

/**
 * Statut d'un document de l'entreprise (KBIS, signature, tampon).
 * `feminine` accorde les libellés (« manquante », « validée »…).
 */
const documentStatus = (url, status, feminine = false) => {
	const e = feminine ? "e" : "";
	if (!url) return { label: `Manquant${e}`, accent: "danger" };
	if (status === "pending") return { label: "En attente", accent: "warning" };
	if (status === "verified") return { label: `Validé${e}`, accent: "success" };
	if (status === "rejected") return { label: `Refusé${e}`, accent: "danger" };
	return null;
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
 * sous-titre, détail coloré ou compteur, et chevron. Surlignage au toucher.
 */
const ListRow = ({
	palette,
	icon: IconCmp,
	accent = "tint",
	title,
	subtitle,
	detail,
	detailAccent,
	badge,
	onPress,
	last,
}) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={[
			title,
			subtitle,
			detail,
			badge ? `${badge} non lu${badge > 1 ? "s" : ""}` : null,
		]
			.filter(Boolean)
			.join(", ")}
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
			{badge > 0 ? (
				<View
					style={{
						minWidth: 22,
						height: 22,
						paddingHorizontal: 7,
						borderRadius: 11,
						backgroundColor: palette.danger,
						alignItems: "center",
						justifyContent: "center",
					}}>
					<Text
						style={{
							fontSize: 12,
							lineHeight: 16,
							fontFamily: "Inter_700Bold",
							color: "#FFFFFF",
						}}>
						{badge > 99 ? "99+" : badge}
					</Text>
				</View>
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

/** Bannière d'état (refus, suspension) : fond teinté, icône et message. */
const StatusBanner = ({ palette, icon: IconCmp, accent, title, children }) => (
	<View
		style={{
			flexDirection: "row",
			gap: 12,
			padding: 16,
			borderRadius: 12,
			backgroundColor: palette[`${accent}20`],
		}}>
		<IconCmp
			size={20}
			color={accent === "muted" ? palette.text : palette[accent]}
			style={{ marginTop: 1 }}
		/>
		<View style={{ flex: 1, gap: 4 }}>
			<Text
				style={{
					fontSize: 15,
					lineHeight: 20,
					fontFamily: "Inter_600SemiBold",
					color: accent === "muted" ? palette.text : palette[accent],
				}}>
				{title}
			</Text>
			{children ? (
				<Text
					style={{
						fontSize: 14,
						lineHeight: 20,
						color: accent === "muted" ? palette.muted : palette.text,
					}}>
					{children}
				</Text>
			) : null}
		</View>
	</View>
);

const CompletionTodoList = ({ company, router, isDark }) => {
	const palette = isDark ? Colors.dark : Colors.light;
	const updateParams = {
		companyName: company?.name,
		companySiret: company?.siret,
		companyDescription: company?.description,
	};
	const items = [
		{
			id: "logo",
			label: "Logo de l'entreprise",
			done: !!company?.logo_url,
			onPress: null,
		},
		{
			id: "name",
			label: "Nom de l'entreprise",
			done: !!company?.name,
			onPress: () =>
				router.push({
					pathname: "/updatecompany",
					params: updateParams,
				}),
		},
		{
			id: "description",
			label: "Description de l'entreprise",
			done: !!company?.description,
			onPress: () =>
				router.push({
					pathname: "/updatecompany",
					params: updateParams,
				}),
		},
		{
			id: "address",
			label: "Adresse complète",
			done: !!(company?.street && company?.postcode && company?.city),
			onPress: () =>
				router.push({
					pathname: "/updatecompany",
					params: updateParams,
				}),
		},
		{
			id: "siret",
			label: "Numéro SIRET",
			done: !!company?.siret,
			onPress: () =>
				router.push({
					pathname: "/updatecompany",
					params: updateParams,
				}),
		},
		{
			id: "legal_rep",
			label: "Représentant légal",
			done: !!(
				company?.legal_representative_firstname ||
				company?.legal_representative_lastname
			),
			onPress: () =>
				router.push({
					pathname: "/updatecompany",
					params: updateParams,
				}),
		},
		{
			id: "kbis",
			label: "Document KBIS",
			done: !!company?.kbis_url,
			onPress: () => router.push({ pathname: "/kbisdocumentverification" }),
		},
		{
			id: "signature",
			label: "Signature de l'entreprise",
			done: !!company?.signature_url,
			onPress: () =>
				router.push({
					pathname: "/signature",
					params: {
						signatureUrl: company?.signature_url,
						type: "companies",
					},
				}),
		},
		{
			id: "stamp",
			label: "Tampon de l'entreprise",
			done: !!company?.stamp_url,
			onPress: () =>
				router.push({
					pathname: "/stamp",
					params: { companyName: company?.name },
				}),
		},
	];

	const doneCount = items.filter((i) => i.done).length;
	const progressPercent = Math.round((doneCount / items.length) * 100);
	const allDone = doneCount === items.length;
	const accent = allDone ? "success" : "warning";
	const remaining = items.length - doneCount;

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
									? "Tout est prêt, votre entreprise est en cours de vérification"
									: `Encore ${remaining} étape${remaining > 1 ? "s" : ""} pour activer votre compte`}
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

const DashboardScreen = () => {
	const { signOut, user, hasSubscription, userCompany, accessToken } =
		useAuth();
	const { getById, trackActivity } = useDataContext();
	const { image } = useImage();
	const { isDark } = useTheme();
	const { refreshNotifications } = useNotifications();

	const router = useRouter();
	const toast = useToast();
	const { openSupport } = useLocalSearchParams();

	const [loading, setLoading] = useState(true);
	const [company, setCompany] = useState(null);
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

	const fetchNotifCount = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		try {
			const supabase = createSupabaseClient(accessToken);
			const { count, error } = await supabase
				.from("applications")
				.select("id", { count: "exact", head: true })
				.eq("company_id", user.id)
				.eq("company_notification", true);
			setNotifCount(error ? 0 : (count ?? 0));
		} catch (e) {
			setNotifCount(0);
		}
	}, [user?.id, accessToken]);

	const loadData = async () => {
		if (!user?.id) return;
		try {
			const data = await getById("companies", user.id, `*`);
			setCompany(data);
			await fetchNotifCount();
		} catch (e) {
			console.error("Erreur chargement dashboard:", e);
		} finally {
			setLoading(false);
		}
	};

	useFocusEffect(
		useCallback(() => {
			if (!user?.id) return;
			setLoading(true);
			loadData();
			fetchSupportUnreadCount();

			// Souscription Realtime : écoute la table notifications (même pattern que applicationspro)
			const supabase = createSupabaseClient(accessToken);
			const channel = supabase
				.channel(`dashboard-notif-${user?.id}`)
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
						table: "companies",
						filter: `id=eq.${user?.id}`,
					},
					(payload) => {
						setCompany((prev) => (prev ? { ...prev, ...payload.new } : prev));
					},
				)
				.subscribe();

			return () => {
				supabase.removeChannel(channel);
			};
		}, [user?.id, accessToken]),
	);

	const palette = isDark ? Colors.dark : Colors.light;
	const companyStatus = COMPANY_STATUS[company?.company_status];
	const isActive = company?.company_status === "active";
	const plan = PLANS[userCompany?.subscription_status] || PLANS.standard;
	const hasPaidPlan =
		userCompany?.subscription_status === "standard_plus" ||
		userCompany?.subscription_status === "premium";
	const legalRep = [
		company?.legal_representative_firstname,
		company?.legal_representative_lastname,
	]
		.filter(Boolean)
		.join(" ");
	const updateCompanyParams = {
		companyName: company?.name,
		companySiret: company?.siret,
		companyDescription: company?.description,
	};

	const openCredits = () => {
		if (isActive) {
			router.push("/buycredits");
		} else {
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={ShieldCheck}
						color={palette.muted}
						title='Compte non activé'
						description='Votre entreprise doit être active pour accéder aux crédits.'
					/>
				),
			});
		}
	};

	const kbisStatus = documentStatus(
		company?.kbis_url,
		company?.kbis_verification_status,
	);
	const signatureStatus = documentStatus(
		company?.signature_url,
		company?.signature_status,
		true,
	);
	const stampStatus = documentStatus(company?.stamp_url, company?.stamp_status);

	const infoLines = [
		(company?.street || company?.postcode || company?.city) && {
			key: "address",
			icon: MapPin,
			text:
				company?.street ||
				[company?.postcode, company?.city].filter(Boolean).join(" "),
			secondary: company?.street
				? [company?.postcode, company?.city].filter(Boolean).join(" ")
				: null,
		},
		company?.siret && {
			key: "siret",
			icon: Hash,
			text: formatSiret(company.siret),
			secondary: "SIRET",
		},
		company?.description && {
			key: "description",
			icon: AlignLeft,
			text: company.description,
		},
	].filter(Boolean);

	const subscriptionRows = [
		isActive && {
			key: "subscription",
			icon: Crown,
			accent: plan.accent === "muted" ? "tint" : plan.accent,
			title: "Abonnement",
			subtitle: "Offres, visibilité, fonctionnalités",
			detail: plan.label,
			detailAccent: plan.accent === "muted" ? null : plan.accent,
			onPress: () => router.push("/subscription"),
		},
		{
			key: "credits",
			icon: Zap,
			accent: "warning",
			title: "Crédits Last Minute",
			subtitle: "Pour publier une offre urgente",
			detail: `${company?.last_minute_credits ?? 0}`,
			detailAccent: "warning",
			onPress: openCredits,
		},
	].filter(Boolean);

	const documentRows = [
		{
			key: "kbis",
			icon: FileText,
			accent: "info",
			title: "Extrait KBIS",
			subtitle: company?.kbis_url ? null : "À télécharger pour la vérification",
			detail: kbisStatus?.label,
			detailAccent: kbisStatus?.accent,
			onPress: () =>
				router.push({
					pathname: "/kbisdocumentverification",
				}),
		},
		{
			key: "signature",
			icon: Signature,
			accent: "tint",
			title: "Signature",
			subtitle: company?.signature_url
				? null
				: "À créer pour signer les contrats",
			detail: signatureStatus?.label,
			detailAccent: signatureStatus?.accent,
			onPress: () =>
				router.push({
					pathname: "/signature",
					params: {
						signatureUrl: company?.signature_url,
						type: "companies",
					},
				}),
		},
		{
			key: "stamp",
			icon: Stamp,
			accent: "warning",
			title: "Tampon",
			subtitle: company?.stamp_url ? null : "Apposé sur vos contrats",
			detail: stampStatus?.label,
			detailAccent: stampStatus?.accent,
			onPress: () =>
				router.push({
					pathname: "/stamp",
					params: {
						companyName: company?.name,
					},
				}),
		},
	];

	const recruitmentRows = [
		{
			key: "offers",
			icon: Briefcase,
			accent: "tint",
			title: "Mes offres",
			subtitle: "Publiées, brouillons et archivées",
			onPress: () =>
				router.push({
					pathname: "/offers",
				}),
		},
		{
			key: "applications",
			icon: Users,
			accent: "success",
			title: "Mes candidatures",
			subtitle: "Sélectionnez et échangez avec les candidats",
			badge: notifCount,
			onPress: () =>
				router.push({
					pathname: "/applicationspro",
				}),
		},
		hasPaidPlan && {
			key: "contacts",
			icon: BookUser,
			accent: "info",
			title: "Mes contacts",
			subtitle: "Répertoire des profils enregistrés",
			onPress: () =>
				router.push({
					pathname: "/profilelist",
				}),
		},
	].filter(Boolean);

	const assistanceRows = [
		{
			key: "support",
			icon: MessagesSquare,
			accent: "tint",
			title: "Messagerie de support",
			subtitle: "Contacter l'équipe WeSafe",
			badge: supportUnreadCount,
			onPress: openSupportSheet,
		},
		{
			key: "settings",
			icon: Settings,
			accent: "muted",
			title: "Paramètres",
			subtitle: "Notifications, thème, compte",
			onPress: () => router.push("/settings"),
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
							onPress={() => router.push("/scanner")}
							hitSlop={10}
							accessibilityRole='button'
							accessibilityLabel='Scanner le QR code d’un candidat'
							style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
							<ScanLine size={24} color={palette.tint} />
						</Pressable>
					),
				}}
			/>
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<ScrollView
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: 48,
					}}
					showsVerticalScrollIndicator={false}>
					{loading && !company ? (
						<View style={{ gap: 28 }}>
							<View style={{ alignItems: "center", gap: 12 }}>
								<Skeleton width={120} height={120} radius={60} />
								<Skeleton width={180} height={24} radius={8} />
								<Skeleton width={90} height={20} radius={10} />
							</View>
							{[3, 2, 3, 3].map((count, g) => (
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
								<LogoUploader image={image} />
								<View style={{ alignItems: "center", gap: 8 }}>
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "center",
											gap: 6,
										}}>
										<Text
											accessibilityRole='header'
											style={{
												flexShrink: 1,
												fontSize: 26,
												lineHeight: 32,
												letterSpacing: -0.5,
												fontFamily: "Inter_700Bold",
												color: palette.text,
												textAlign: "center",
											}}>
											{company?.name}
										</Text>
										{hasPaidPlan && isActive && (
											<ShieldCheck
												size={20}
												color={palette.success}
												accessibilityLabel='Entreprise vérifiée'
											/>
										)}
									</View>
									{legalRep ? (
										<Text
											style={{
												fontSize: 14,
												lineHeight: 20,
												color: palette.muted,
												textAlign: "center",
											}}>
											Représentée par {legalRep}
										</Text>
									) : null}
									{companyStatus && (
										<StatusChip
											palette={palette}
											label={companyStatus.label}
											accent={companyStatus.accent}
											icon={isActive ? BadgeCheck : null}
										/>
									)}
								</View>
							</View>

							{/* === Bannières de statut === */}
							{company?.company_status === "rejected" && (
								<StatusBanner
									palette={palette}
									icon={AlertCircle}
									accent='danger'
									title='Votre entreprise a été refusée'>
									{company?.reject_message || null}
								</StatusBanner>
							)}
							{company?.company_status === "suspended" && (
								<StatusBanner
									palette={palette}
									icon={PauseCircle}
									accent='muted'
									title='Votre compte a été suspendu'>
									{company?.suspend_message ||
										"Contactez le support pour plus d'informations : support@wesafe.fr"}
								</StatusBanner>
							)}

							{/* === Complétion du profil === */}
							{!isActive && (
								<CompletionTodoList
									company={company}
									router={router}
									isDark={isDark}
								/>
							)}

							{/* === Entreprise === */}
							<View>
								<GroupLabel palette={palette}>Entreprise</GroupLabel>
								<View style={groupCard(palette)}>
									{infoLines.map((line) => (
										<InfoLine
											key={line.key}
											palette={palette}
											icon={line.icon}
											secondary={line.secondary}>
											{line.text}
										</InfoLine>
									))}
									<ListRow
										palette={palette}
										icon={Pencil}
										title="Modifier l'entreprise"
										subtitle='Nom, adresse, SIRET, représentant'
										onPress={() =>
											router.push({
												pathname: "/updatecompany",
												params: updateCompanyParams,
											})
										}
										last
									/>
								</View>
							</View>

							{/* === Abonnement et crédits === */}
							<View>
								<GroupLabel palette={palette}>Abonnement</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(subscriptionRows)}
								</View>
							</View>

							{/* === Documents === */}
							<View>
								<GroupLabel palette={palette}>Documents</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(documentRows)}
								</View>
							</View>

							{/* === Recrutement === */}
							<View>
								<GroupLabel palette={palette}>Recrutement</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(recruitmentRows)}
								</View>
							</View>

							{/* === Assistance === */}
							<View>
								<GroupLabel palette={palette}>Assistance</GroupLabel>
								<View style={groupCard(palette)}>
									{renderRows(assistanceRows)}
								</View>
							</View>

							{/* === Déconnexion === */}
							<Pressable
								onPress={() => setShowLogoutDialog(true)}
								accessibilityRole='button'
								style={({ pressed }) => ({
									borderRadius: 12,
									backgroundColor: pressed
										? palette.muted20
										: palette.cardBackground,
								})}>
								<View
									style={{
										height: 52,
										borderRadius: 12,
										borderWidth: 1,
										borderColor: palette.border,
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "center",
										gap: 8,
									}}>
									<LogOut size={18} color={palette.danger} />
									<Text
										style={{
											fontSize: 16,
											fontFamily: "Inter_600SemiBold",
											color: palette.danger,
										}}>
										Se déconnecter
									</Text>
								</View>
							</Pressable>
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
									Déconnexion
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

export default DashboardScreen;
