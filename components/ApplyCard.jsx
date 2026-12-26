import React, { useState, useEffect } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { createSupabaseClient } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { VIEW_APPLICATION } from "@/utils/activityEvents";

import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import { Text } from "@/components/ui/text";
import {
	Avatar,
	AvatarImage,
	AvatarFallbackText,
} from "@/components/ui/avatar";

import {
	Clock,
	MessageCircle,
	CheckCircle,
	XCircle,
	FileText,
	MapPin,
	Send,
	UserCheck,
	PenLine,
} from "lucide-react-native";

import { useTheme } from "@/context/ThemeContext";
import VerifiedBadge, { isVerifiedCompany } from "@/components/VerifiedBadge";
import Colors from "@/constants/Colors";

// Tableau des catégories
import { CATEGORY, getCategoryLabel } from "@/constants/categories";
import { formatSalary } from "@/constants/salary";

const STATUS_ORDER = [
	"applied",
	"selected",
	"contract_sent",
	"contract_signed_candidate",
	"contract_signed_pro",
];

const STATUS_CONFIG = {
	applied: {
		title: "Candidature envoyée",
		accent: "tint",
		icon: Send,
	},
	selected: {
		title: "Profil sélectionné",
		accent: "info",
		icon: UserCheck,
	},
	contract_sent: {
		title: "Contrat envoyé",
		accent: "warning",
		icon: FileText,
	},
	contract_signed_candidate: {
		title: "Contrat signé",
		accent: "success",
		icon: PenLine,
	},
	contract_signed_pro: {
		title: "Contrat finalisé",
		accent: "success",
		icon: CheckCircle,
		isFinal: true,
	},
	rejected: {
		title: "Candidature refusée",
		accent: "danger",
		icon: XCircle,
		isFinal: true,
	},
};

/** Progression dans le cycle de candidature : 5 segments, colorés jusqu'à l'étape en cours. */
const StatusProgress = ({ palette, status, accent }) => {
	const step = STATUS_ORDER.indexOf(status);
	if (step < 0) return null;
	return (
		<View
			accessible={false}
			style={{ flexDirection: "row", gap: 3, width: 64 }}>
			{STATUS_ORDER.map((s, i) => (
				<View
					key={s}
					style={{
						flex: 1,
						height: 4,
						borderRadius: 2,
						backgroundColor:
							i <= step ? palette[accent] : palette.muted20,
					}}
				/>
			))}
		</View>
	);
};

/** Squelette au format d'une carte de candidature. */
export const ApplyCardSkeleton = () => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	return (
		<View
			style={{
				backgroundColor: palette.cardBackground,
				borderRadius: 16,
				borderWidth: 1,
				borderColor: palette.border,
				padding: 16,
				gap: 14,
			}}>
			<Skeleton width='75%' height={18} />
			<View
				style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				<Skeleton width={32} height={32} radius={16} />
				<View style={{ flex: 1, gap: 6 }}>
					<Skeleton width='45%' height={14} />
					<Skeleton width='30%' height={12} />
				</View>
			</View>
			<View style={{ flexDirection: "row", gap: 6 }}>
				<Skeleton width={56} height={24} />
				<Skeleton width={48} height={24} />
				<Skeleton width={88} height={24} />
			</View>
			<View
				style={{
					flexDirection: "row",
					justifyContent: "space-between",
					paddingTop: 12,
					borderTopWidth: 1,
					borderTopColor: palette.border,
				}}>
				<Skeleton width={140} height={22} radius={11} />
				<Skeleton width={64} height={16} />
			</View>
		</View>
	);
};

const ApplyCard = ({
	id,
	name,
	title,
	category,
	company_id,
	isRefused,
	apply_id,
	application,
	status,
	contract_type,
	working_time,
	salary_hourly,
	salary_amount,
	salary_min,
	salary_max,
	salary_type,
	salary_monthly_fixed,
	salary_monthly_min,
	salary_monthly_max,
	salary_annual_fixed,
	salary_annual_min,
	salary_annual_max,
}) => {
	const router = useRouter();
	const { user, accessToken, role } = useAuth();
	const { trackActivity } = useDataContext();
	const { isDark } = useTheme();

	// États locaux pour les données real-time
	const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
	const [currentStatus, setCurrentStatus] = useState(status);
	const [candidateNotification, setCandidateNotification] = useState(
		application?.candidate_notification || false,
	);
	const [companyNotification, setCompanyNotification] = useState(
		application?.company_notification || false,
	);

	// Synchroniser avec les props si elles changent
	useEffect(() => {
		setCurrentStatus(status);
	}, [status, apply_id]);

	useEffect(() => {
		setCandidateNotification(Boolean(application?.candidate_notification));
		setCompanyNotification(Boolean(application?.company_notification));
	}, [
		application?.candidate_notification,
		application?.company_notification,
		apply_id,
	]);

	// Abonnement real-time pour les messages
	useEffect(() => {
		if (!user?.id || !apply_id || !accessToken) return;

		const loadUnreadMessagesCount = async () => {
			try {
				const supabase = createSupabaseClient(accessToken);
				const { count, error } = await supabase
					.from("messages")
					.select("*", { count: "exact", head: true })
					.eq("apply_id", apply_id)
					.neq("sender_id", user.id)
					.eq("is_read", false);

				if (!error) {
					setUnreadMessagesCount(count || 0);
				}
			} catch (error) {
				console.error("Error loading unread messages count:", error);
			}
		};

		loadUnreadMessagesCount();

		const supabase = createSupabaseClient(accessToken);
		const messagesChannel = supabase
			.channel(`messages-card-${apply_id}`)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "messages",
					filter: `apply_id=eq.${apply_id}`,
				},
				() => {
					loadUnreadMessagesCount();
				},
			)
			.subscribe();

		return () => {
			supabase.removeChannel(messagesChannel);
		};
	}, [user?.id, apply_id, accessToken]);

	// Obtenir la config du status actuel
	const statusConfig = STATUS_CONFIG[currentStatus] || {
		title: "En attente",
		action: "muted",
		icon: Clock,
	};

	// Déterminer si la carte doit être mise en évidence avec une bordure spéciale
	const hasNotification =
		(role === "candidat" && candidateNotification) ||
		(role === "pro" && companyNotification);

	const palette = isDark ? Colors.dark : Colors.light;
	const accent = statusConfig.accent || "muted";
	const StatusIcon = statusConfig.icon;

	// Interlocuteur : l'entreprise côté candidat, le candidat côté pro
	const partyName =
		role === "candidat"
			? application?.companies?.name
			: [
					application?.profiles?.firstname,
					application?.profiles?.lastname,
				]
					.filter(Boolean)
					.join(" ");
	const partyAvatar =
		role === "candidat"
			? application?.companies?.logo_url
			: application?.profiles?.avatar_url;
	const city = application?.jobs?.city;
	const postcode = application?.jobs?.postcode;

	const categoryShort =
		CATEGORY.find(
			(c) =>
				c.id === category ||
				c.acronym === category ||
				c.name === category,
		)?.acronym ?? getCategoryLabel(category);
	const contractLabel = contract_type
		? contract_type.length <= 4
			? contract_type.toUpperCase()
			: contract_type.charAt(0).toUpperCase() + contract_type.slice(1)
		: null;
	const metaTags = [
		categoryShort,
		contractLabel,
		working_time
			? working_time.toLowerCase().includes("part")
				? "Temps partiel"
				: "Temps plein"
			: null,
	].filter(Boolean);

	const salaryLabel = salary_type
		? formatSalary({
				salary_type,
				salary_hourly,
				salary_monthly_fixed,
				salary_annual_fixed,
				salary_monthly_min,
				salary_monthly_max,
				salary_annual_min,
				salary_annual_max,
			})
		: null;
	const hasSalary = !!salaryLabel && salaryLabel !== "Non spécifié";

	return (
		<PressableScale
			onPress={() => {
				trackActivity(VIEW_APPLICATION, { apply_id });
				router.push({
					pathname: "/application",
					params: {
						id,
						title,
						company_id,
						category,
						apply_id,
						name,
					},
				});
			}}
			pressedScale={0.98}
			accessibilityRole='button'
			accessibilityLabel={[
				hasNotification ? "Nouveau" : null,
				title,
				partyName,
				statusConfig.title,
				unreadMessagesCount > 0
					? `${unreadMessagesCount} message${unreadMessagesCount > 1 ? "s" : ""} non lu${unreadMessagesCount > 1 ? "s" : ""}`
					: null,
			]
				.filter(Boolean)
				.join(", ")}
			style={{
				backgroundColor: palette.cardBackground,
				borderRadius: 16,
				borderWidth: 1,
				borderColor: hasNotification ? palette.tint50 : palette.border,
				padding: 16,
				gap: 12,
			}}>
			{/* Titre + messages non lus */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "flex-start",
					gap: 10,
				}}>
				{hasNotification && (
					<View
						style={{
							width: 8,
							height: 8,
							borderRadius: 4,
							marginTop: 7,
							backgroundColor: palette.tint,
						}}
					/>
				)}
				<Text
					numberOfLines={2}
					style={{
						flex: 1,
						fontSize: 17,
						lineHeight: 22,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{unreadMessagesCount > 0 && (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 4,
							height: 22,
							paddingHorizontal: 8,
							borderRadius: 11,
							backgroundColor: palette.danger,
						}}>
						<MessageCircle size={12} color='#FFFFFF' />
						<Text
							style={{
								fontSize: 12,
								lineHeight: 16,
								fontFamily: "Inter_700Bold",
								color: "#FFFFFF",
							}}>
							{unreadMessagesCount > 99
								? "99+"
								: unreadMessagesCount}
						</Text>
					</View>
				)}
			</View>

			{/* Interlocuteur + lieu */}
			<View
				style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				<Avatar size='sm'>
					<AvatarFallbackText>{partyName || "?"}</AvatarFallbackText>
					{partyAvatar ? (
						<AvatarImage source={{ uri: partyAvatar }} />
					) : null}
				</Avatar>
				<View style={{ flex: 1 }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 4,
						}}>
						<Text
							numberOfLines={1}
							style={{
								flexShrink: 1,
								fontSize: 15,
								lineHeight: 20,
								fontFamily: "Inter_500Medium",
								color: palette.text,
							}}>
							{partyName ||
								(role === "candidat" ? "Entreprise" : "Candidat")}
						</Text>
						{role === "candidat" && (
							<VerifiedBadge
								palette={palette}
								verified={isVerifiedCompany(application?.companies)}
							/>
						)}
					</View>
					{city ? (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 4,
							}}>
							<MapPin size={12} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								{city}
								{postcode ? ` (${postcode})` : ""}
							</Text>
						</View>
					) : null}
				</View>
			</View>

			{/* Infos du poste : un seul style neutre */}
			{metaTags.length > 0 && (
				<View
					style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					{metaTags.map((tag) => (
						<View
							key={tag}
							style={{
								paddingHorizontal: 8,
								paddingVertical: 4,
								borderRadius: 6,
								backgroundColor: palette.muted20,
							}}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 16,
									fontFamily: "Inter_500Medium",
									color: palette.text,
								}}>
								{tag}
							</Text>
						</View>
					))}
				</View>
			)}

			{/* Pied : statut + progression, salaire */}
			<View
				style={{
					paddingTop: 12,
					borderTopWidth: 1,
					borderTopColor: palette.border,
					gap: 10,
				}}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
					}}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 5,
							flexShrink: 1,
							paddingHorizontal: 8,
							paddingVertical: 4,
							borderRadius: 999,
							backgroundColor: palette[`${accent}20`],
						}}>
						{StatusIcon && (
							<StatusIcon size={13} color={palette[accent]} />
						)}
						<Text
							numberOfLines={1}
							style={{
								flexShrink: 1,
								fontSize: 13,
								lineHeight: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette[accent],
							}}>
							{statusConfig.title}
						</Text>
					</View>
					<StatusProgress
						palette={palette}
						status={currentStatus}
						accent={accent}
					/>
				</View>
				{hasSalary && (
					<Text
						numberOfLines={1}
						style={{
							fontSize: 15,
							lineHeight: 20,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						{salaryLabel}
					</Text>
				)}
			</View>
		</PressableScale>
	);
};

export default ApplyCard;
