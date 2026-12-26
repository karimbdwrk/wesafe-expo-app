import React, { useState, useCallback, useMemo } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	useRouter,
	Stack,
	useFocusEffect,
} from "expo-router";
import { Text } from "@/components/ui/text";
import {
	Bell,
	Briefcase,
	CheckCheck,
	CreditCard,
	FileCheck,
	FileSignature,
	Gift,
	GraduationCap,
	MessageCircle,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import {
	MARK_ALL_NOTIFICATIONS_READ,
	VIEW_NOTIFICATION,
} from "@/utils/activityEvents";
import { useNotifications } from "@/context/NotificationsContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { Skeleton } from "@/components/HomeSection";
import {
	getTrainingNotificationRoute,
	isTrainingNotification,
} from "@/utils/trainingNotifications";

const ROW_ICON = 36;
const ROW_PADDING = 16;
const ROW_GAP = 12;

/**
 * Icône + couleur d'accent (clé de token) selon le type de notification,
 * avec repli sur entity_type quand le type n'est pas reconnu.
 */
const getNotificationVisual = (notification) => {
	const type = notification.type || "";
	const entity = notification.entity_type || "";

	if (type === "application_selected" || type === "mission_confirmed")
		return { icon: Briefcase, accent: "success" };
	if (type === "application_rejected")
		return { icon: Briefcase, accent: "danger" };
	if (type.startsWith("contract_"))
		return { icon: FileSignature, accent: "warning" };
	if (
		type === "message" ||
		type === "new_message" ||
		type === "support_message" ||
		type === "training_booking_message" ||
		entity === "message"
	)
		return { icon: MessageCircle, accent: "info" };
	if (
		type === "document_status_update" ||
		type === "kbis_status_update" ||
		type === "document_created"
	)
		return { icon: FileCheck, accent: "success" };
	// Crédits Last Minute offerts
	if (type === "credits_gifted") return { icon: Gift, accent: "success" };
	// Relance d'un dossier d'inscription incomplet
	if (type === "onboarding_reminder")
		return { icon: FileCheck, accent: "warning" };
	// Formation : décisions de vérification, expirations, invitations
	if (
		type === "trainer_invitation" ||
		type === "training_booking_created" ||
		type === "trainer_job_application"
	)
		return { icon: GraduationCap, accent: "tint" };
	if (
		type === "training_booking_update" ||
		type === "trainer_job_application_update"
	) {
		const status = notification.metadata?.status;
		// Suivi du règlement d'une inscription (payé, financé…)
		if (notification.metadata?.kind === "payment") {
			const payment = notification.metadata?.payment_status;
			if (payment === "paid" || payment === "funded")
				return { icon: GraduationCap, accent: "success" };
			if (payment === "funding_refused")
				return { icon: GraduationCap, accent: "danger" };
			return { icon: GraduationCap, accent: "warning" };
		}
		if (status === "confirmed" || status === "selected")
			return { icon: GraduationCap, accent: "success" };
		if (status === "rejected") return { icon: GraduationCap, accent: "danger" };
		return { icon: GraduationCap, accent: "muted" };
	}
	if (
		type === "training_document_review" ||
		type === "trainer_category_review" ||
		type === "training_center_review" ||
		type === "training_document_expiring" ||
		type === "training_recycling"
	) {
		const status = notification.metadata?.status;
		if (
			type === "training_document_expiring" ||
			type === "training_recycling" ||
			status === "expired"
		)
			return { icon: GraduationCap, accent: "warning" };
		if (status === "rejected" || status === "suspended")
			return { icon: GraduationCap, accent: "danger" };
		return { icon: GraduationCap, accent: "success" };
	}
	if (type.includes("payment") || type.includes("credit"))
		return { icon: CreditCard, accent: "tint" };
	if (
		type.startsWith("application") ||
		type === "job_offer" ||
		entity === "application" ||
		entity === "job"
	)
		return { icon: Briefcase, accent: "tint" };
	return { icon: Bell, accent: "muted" };
};

/** Regroupe les notifications par période : Aujourd'hui, Hier, Cette semaine, Plus ancien. */
const groupByPeriod = (items) => {
	const startOfToday = new Date();
	startOfToday.setHours(0, 0, 0, 0);
	const today = startOfToday.getTime();
	const yesterday = today - 24 * 60 * 60 * 1000;
	const weekAgo = today - 6 * 24 * 60 * 60 * 1000;

	const groups = [
		{ key: "today", title: "Aujourd'hui", items: [] },
		{ key: "yesterday", title: "Hier", items: [] },
		{ key: "week", title: "Cette semaine", items: [] },
		{ key: "older", title: "Plus ancien", items: [] },
	];
	items.forEach((n) => {
		const t = new Date(n.created_at).getTime();
		if (t >= today) groups[0].items.push(n);
		else if (t >= yesterday) groups[1].items.push(n);
		else if (t >= weekAgo) groups[2].items.push(n);
		else groups[3].items.push(n);
	});
	return groups.filter((g) => g.items.length > 0);
};

const Notifications = () => {
	const { user, role } = useAuth();
	const { update, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const {
		notifications,
		unreadCount,
		markNotificationAsRead,
		markAllAsRead,
		refreshNotifications,
	} = useNotifications();

	const [localLoading, setLocalLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);

	const router = useRouter();

	useFocusEffect(
		useCallback(() => {
			setLocalLoading(true);
			refreshNotifications().finally(() => setLocalLoading(false));
		}, []),
	);

	const handleMarkAllAsRead = async () => {
		trackActivity(MARK_ALL_NOTIFICATIONS_READ);
		const unreadNotifications = notifications.filter((n) => !n.is_read);
		if (unreadNotifications.length === 0) return;

		try {
			// Un seul appel RPC ; le contexte met à jour la liste et le badge immédiatement
			const ok = await markAllAsRead();
			if (ok) return;

			// Repli si la RPC échoue : mise à jour notification par notification
			await Promise.all(
				unreadNotifications.map((notification) =>
					update("notifications", notification.id, {
						is_read: true,
						read_at: new Date().toISOString(),
					}),
				),
			);
			await refreshNotifications();
		} catch (error) {
			console.error("Error marking all as read:", error);
		}
	};

	const handleNotificationPress = async (notification) => {
		console.log("Notification pressed:", notification);
		trackActivity(VIEW_NOTIFICATION, {
			type: notification.type,
			notification_id: notification.id,
		});

		// Marquer la notification comme lue
		if (!notification.is_read) {
			try {
				await update("notifications", notification.id, {
					is_read: true,
					read_at: new Date().toISOString(),
				});
				// Recharger les notifications pour mettre à jour l'affichage
				markNotificationAsRead();
				// loadNotifications();
			} catch (error) {
				console.error("Error marking notification as read:", error);
			}
		}

		// Navigation selon le type de notification
		if (
			notification.type === "new_message" &&
			notification.metadata?.apply_id
		) {
			// Rediriger vers la page de candidature
			router.push({
				pathname: "/application",
				params: {
					apply_id: notification.metadata.apply_id,
					id: user.id,
					// title: notification.title || "Candidature",
				},
			});
		} else if (
			notification.entity_type === "message" &&
			notification.entity_id
		) {
			// Notification de message groupé - entity_id contient l'apply_id
			router.replace({
				pathname: "/application",
				params: {
					apply_id: notification.entity_id,
					id: user.id,
					openMessaging: "true",
					// title: notification.title || "Candidature",
				},
			});
		} else if (
			notification.entity_type === "application" &&
			notification.entity_id
		) {
			router.replace({
				pathname: "/application",
				params: {
					apply_id: notification.entity_id,
					id: user.id,
					// title: notification.title || "Candidature",
				},
			});
		} else if (
			notification.type === "job_offer" &&
			notification.entity_id
		) {
			router.replace({
				pathname: "/job",
				params: { id: notification.entity_id },
			});
		} else if (notification.type === "support_message") {
			const target =
				role === "candidat"
					? "/account"
					: role === "center"
						? "/trainingcenter"
						: "/dashboard";
			router.replace({
				pathname: target,
				params: { openSupport: "true" },
			});
		} else if (notification.type === "document_status_update") {
			const docScreens = {
				signature_review: "/signature",
				stamp_review: "/stamp",
				social_security_review: "/socialsecuritydocumentverification",
				identity_review: "/iddocumentverification",
			};
			const target = docScreens[notification.entity_type] ?? "/prodocs";
			router.push({ pathname: target });
		} else if (notification.type === "kbis_status_update") {
			router.push({ pathname: "/kbisdocumentverification" });
		} else if (
			notification.type === "credits_gifted" ||
			notification.metadata?.go === "credits"
		) {
			// Crédits Last Minute offerts par l'équipe : solde et historique
			router.push({ pathname: "/buycredits" });
		} else if (
			notification.type === "onboarding_reminder" &&
			notification.metadata?.screen
		) {
			// Relance d'un dossier incomplet : écran où compléter (migration 20270119090000)
			router.push({ pathname: `/${notification.metadata.screen}` });
		} else if (isTrainingNotification(notification)) {
			router.push(getTrainingNotificationRoute(notification));
		}
	};

	const formatDate = (dateString) => {
		const date = new Date(dateString);
		const now = new Date();
		const diff = now - date;
		const hours = Math.floor(diff / (1000 * 60 * 60));

		if (hours < 1) {
			const minutes = Math.floor(diff / (1000 * 60));
			if (minutes < 2) {
				return "À l'instant";
			}
			return `Il y a ${minutes} min`;
		} else if (hours < 24) {
			return `Il y a ${hours}h`;
		} else {
			const days = Math.floor(hours / 24);
			return `Il y a ${days}j`;
		}
	};

	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		try {
			await refreshNotifications();
		} finally {
			setRefreshing(false);
		}
	}, [refreshNotifications]);

	const groups = useMemo(
		() => groupByPeriod(notifications || []),
		[notifications],
	);

	const groupCardStyle = {
		backgroundColor: palette.cardBackground,
		borderRadius: 12,
		borderWidth: 1,
		borderColor: palette.border,
		overflow: "hidden",
	};

	const sectionTitleStyle = {
		fontSize: 13,
		lineHeight: 18,
		letterSpacing: 0.2,
		fontFamily: "Inter_600SemiBold",
		color: palette.muted,
		textTransform: "uppercase",
		marginLeft: 4,
		marginBottom: 8,
	};

	const renderRow = (notification, index, total) => {
		const unread = !notification.is_read;
		const { icon: IconCmp, accent } = getNotificationVisual(notification);
		const time = formatDate(notification.created_at);
		const details = [notification.body, notification.message]
			.filter(Boolean)
			.join("\n");

		return (
			<Pressable
				key={notification.id}
				onPress={() => handleNotificationPress(notification)}
				accessibilityRole='button'
				accessibilityLabel={`${unread ? "Non lue. " : ""}${
					notification.title || "Notification"
				}. ${details} ${time}`}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "flex-start",
						gap: ROW_GAP,
						paddingHorizontal: ROW_PADDING,
						paddingVertical: 14,
					}}>
					<View
						style={{
							width: ROW_ICON,
							height: ROW_ICON,
							borderRadius: 10,
							backgroundColor: palette[`${accent}20`],
							alignItems: "center",
							justifyContent: "center",
						}}>
						<IconCmp size={18} color={palette[accent]} />
					</View>

					<View style={{ flex: 1, gap: 2 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
							}}>
							<Text
								numberOfLines={2}
								style={{
									flex: 1,
									fontSize: 15,
									lineHeight: 20,
									fontFamily: unread
										? "Inter_600SemiBold"
										: "Inter_500Medium",
									color: palette.text,
								}}>
								{notification.title}
							</Text>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									letterSpacing: 0.1,
									color: unread ? palette.tint : palette.muted,
									fontFamily: unread
										? "Inter_500Medium"
										: "Inter_400Regular",
								}}>
								{time}
							</Text>
							{unread && (
								<View
									style={{
										width: 8,
										height: 8,
										borderRadius: 4,
										backgroundColor: palette.tint,
									}}
								/>
							)}
						</View>
						{details ? (
							<Text
								numberOfLines={3}
								style={{
									fontSize: 14,
									lineHeight: 20,
									color: palette.muted,
								}}>
								{details}
							</Text>
						) : null}
					</View>
				</View>
				{index < total - 1 && (
					<View
						style={{
							height: 1,
							marginLeft: ROW_PADDING + ROW_ICON + ROW_GAP,
							backgroundColor: palette.border,
						}}
					/>
				)}
			</Pressable>
		);
	};

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: 48,
				gap: 24,
			}}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					onRefresh={onRefresh}
					tintColor={palette.tint}
				/>
			}>
			<Stack.Screen
				options={{
					titleBadge: unreadCount,
					headerRight:
						unreadCount > 0
							? () => (
									<Pressable
										onPress={handleMarkAllAsRead}
										hitSlop={10}
										accessibilityRole='button'
										accessibilityLabel='Tout marquer comme lu'
										style={({ pressed }) => ({
											opacity: pressed ? 0.5 : 1,
										})}>
										{/* Ligne dans une View : un style-fonction sur Pressable
										    peut être ignoré (NativeWind), l'icône passait au-dessus */}
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												flexWrap: "nowrap",
												gap: 4,
												paddingHorizontal: 4,
												paddingVertical: 6,
											}}>
											<CheckCheck
												size={17}
												color={palette.tint}
											/>
											<Text
												numberOfLines={1}
												maxFontSizeMultiplier={1.3}
												style={{
													flexShrink: 0,
													color: palette.tint,
													fontSize: 15,
													lineHeight: 20,
													fontFamily: "Inter_500Medium",
												}}>
												Tout lire
											</Text>
										</View>
									</Pressable>
								)
							: undefined,
				}}
			/>

			{localLoading && notifications.length === 0 ? (
				<View style={groupCardStyle}>
					{[1, 2, 3, 4, 5].map((i) => (
						<View
							key={i}
							style={{
								flexDirection: "row",
								gap: ROW_GAP,
								padding: ROW_PADDING,
							}}>
							<Skeleton width={ROW_ICON} height={ROW_ICON} radius={10} />
							<View style={{ flex: 1, gap: 8 }}>
								<View
									style={{
										flexDirection: "row",
										justifyContent: "space-between",
									}}>
									<Skeleton width='55%' height={14} />
									<Skeleton width={40} height={12} />
								</View>
								<Skeleton width='80%' height={12} />
							</View>
						</View>
					))}
				</View>
			) : notifications.length > 0 ? (
				<Animated.View entering={FadeIn.duration(200)} style={{ gap: 24 }}>
					{groups.map((group) => (
						<View key={group.key}>
							<Text accessibilityRole='header' style={sectionTitleStyle}>
								{group.title}
							</Text>
							<View style={groupCardStyle}>
								{group.items.map((n, i) =>
									renderRow(n, i, group.items.length),
								)}
							</View>
						</View>
					))}
				</Animated.View>
			) : (
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{
						alignItems: "center",
						paddingTop: 96,
						paddingHorizontal: 24,
						gap: 12,
					}}>
					<View
						style={{
							width: 56,
							height: 56,
							borderRadius: 16,
							backgroundColor: palette.tint20,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<Bell size={26} color={palette.tint} />
					</View>
					<Text
						style={{
							fontSize: 20,
							lineHeight: 24,
							letterSpacing: -0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						Vous êtes à jour
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						Les nouvelles candidatures, messages et mises à jour de
						vos documents apparaîtront ici.
					</Text>
				</Animated.View>
			)}
		</ScrollView>
	);
};

export default Notifications;
