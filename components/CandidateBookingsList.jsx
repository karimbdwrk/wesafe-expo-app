/**
 * « Mes formations » du candidat : réservations à venir (en attente ou
 * confirmées) et historique, avec annulation et contact du centre.
 * Suivi du règlement renseigné par le centre (payé, financé…) et son historique.
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Linking,
	Pressable,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import { CalendarDays, GraduationCap } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, PrimaryButton } from "@/components/FormKit";
import PressableScale from "@/components/PressableScale";
import { PaymentHistory, PaymentSummary } from "@/components/BookingPayment";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	BOOKING_STATUS,
	formatSessionDates,
	isBookingActive,
} from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";
import { centerHasMessaging } from "@/constants/centerPlans";

const SectionTitle = ({ palette, children }) => (
	<Text
		accessibilityRole='header'
		style={{
			marginTop: 8,
			fontSize: 13,
			lineHeight: 18,
			letterSpacing: 0.4,
			fontFamily: "Inter_600SemiBold",
			color: palette.muted,
			textTransform: "uppercase",
		}}>
		{children}
	</Text>
);

const SmallButton = ({ palette, label, tone = "tint", onPress }) => (
	<PressableScale
		onPress={onPress}
		accessibilityRole='button'
		style={{ flex: 1 }}>
		<View
			style={{
				height: 38,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: palette[`${tone}20`],
			}}>
			<Text
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: palette[tone],
				}}>
				{label}
			</Text>
		</View>
	</PressableScale>
);

/**
 * header : contenu affiché au-dessus des inscriptions, dans le même défilement
 * (recyclages, catalogue, espace formateur de l'écran « Mes formations »).
 */
export default function CandidateBookingsList({ header = null }) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [bookings, setBookings] = useState([]);
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	// Conversations ouvertes par les centres : { booking_id: non lus }
	const [conversations, setConversations] = useState({});
	// Réservation dont l'historique du règlement est déplié
	const [historyOpen, setHistoryOpen] = useState(null);

	const load = useCallback(async () => {
		if (!accessToken || !user?.id) return;
		try {
			const { data, error } = await createSupabaseClient(accessToken)
				.from("training_bookings")
				.select(
					"id, status, cancelled_by, created_at, payment_status, payment_method, payment_note, payment_updated_at, training_sessions(id, start_date, end_date, schedule_details, trainings(id, title, location_type, city, training_centers(name, phone, subscription_status, status)))",
				)
				.eq("candidate_id", user.id)
				.order("created_at", { ascending: false });
			if (error) throw error;
			setBookings(data || []);
			const { data: msgs } = await createSupabaseClient(accessToken)
				.from("training_booking_messages")
				.select("booking_id, sender_id, is_read");
			const convs = {};
			(msgs || []).forEach((m) => {
				convs[m.booking_id] =
					(convs[m.booking_id] || 0) +
					(m.sender_id !== user.id && !m.is_read ? 1 : 0);
			});
			setConversations(convs);
		} catch (e) {
			console.error("Mes réservations :", e);
			toast.error("Impossible de charger vos réservations");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const cancel = (booking) =>
		Alert.alert(
			"Annuler votre inscription ?",
			booking.status === "confirmed"
				? "Votre place sera libérée. Prévenez aussi le centre si un financement était en cours."
				: "Votre demande sera retirée.",
			[
				{ text: "Garder", style: "cancel" },
				{
					text: "Annuler l'inscription",
					style: "destructive",
					onPress: async () => {
						try {
							const { error } = await createSupabaseClient(
								accessToken,
							)
								.from("training_bookings")
								.update({ status: "cancelled" })
								.eq("id", booking.id);
							if (error) throw error;
							toast("Inscription annulée");
							load();
						} catch (e) {
							console.error("Annulation de la réservation :", e);
							toast.error("Impossible d'annuler l'inscription");
						}
					},
				},
			],
		);

	const today = new Date().toISOString().slice(0, 10);
	const upcoming = bookings.filter(
		(b) => isBookingActive(b) && b.training_sessions?.end_date >= today,
	);
	const history = bookings.filter((b) => !upcoming.includes(b));

	const renderCard = (b) => {
		const session = b.training_sessions;
		const training = session?.trainings;
		const center = training?.training_centers;
		const status = BOOKING_STATUS[b.status] || BOOKING_STATUS.pending;
		const active = upcoming.includes(b);
		return (
			<Animated.View key={b.id} entering={FadeIn.duration(200)}>
				<PressableScale
					onPress={() =>
						training?.id &&
						router.push({
							pathname: "/training",
							params: { id: training.id },
						})
					}
					accessibilityRole='button'>
					<View
						style={{
							borderRadius: 12,
							borderCurve: "continuous",
							padding: 16,
							gap: 10,
							backgroundColor: palette.cardBackground,
							borderWidth: 1,
							borderColor: palette.border,
							opacity: active ? 1 : 0.75,
						}}>
						<View
							style={{
								flexDirection: "row",
								gap: 12,
								alignItems: "flex-start",
							}}>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									numberOfLines={2}
									style={{
										fontSize: 17,
										lineHeight: 22,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									{training?.title || "Formation"}
								</Text>
								<Text
									numberOfLines={1}
									style={{
										fontSize: 14,
										lineHeight: 19,
										color: palette.muted,
									}}>
									{[
										center?.name,
										training?.location_type === "remote"
											? "À distance"
											: training?.city,
									]
										.filter(Boolean)
										.join(" · ")}
								</Text>
							</View>
							<View
								style={{
									paddingHorizontal: 8,
									paddingVertical: 3,
									borderRadius: 999,
									backgroundColor:
										palette[`${status.tone}20`],
								}}>
								<Text
									style={{
										fontSize: 12,
										lineHeight: 16,
										fontFamily: "Inter_600SemiBold",
										color: palette[status.tone],
									}}>
									{b.status === "cancelled" &&
									b.cancelled_by === "center"
										? "Annulée par le centre"
										: status.label}
								</Text>
							</View>
						</View>
						{session ? (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 6,
								}}>
								<CalendarDays size={14} color={palette.muted} />
								<Text
									numberOfLines={1}
									style={{
										flex: 1,
										fontSize: 13,
										lineHeight: 18,
										color: palette.text,
										fontVariant: ["tabular-nums"],
									}}>
									{formatSessionDates(
										session.start_date,
										session.end_date,
									)}
									{session.schedule_details
										? ` · ${session.schedule_details}`
										: ""}
								</Text>
							</View>
						) : null}
						{b.status === "pending" && active ? (
							<FieldNote palette={palette}>
								En attente de confirmation par le centre.
							</FieldNote>
						) : null}
						{active ||
						(b.payment_status && b.payment_status !== "unpaid") ? (
							<View
								style={{
									gap: 10,
									padding: 12,
									borderRadius: 10,
									borderCurve: "continuous",
									backgroundColor: palette.muted20,
								}}>
								<PaymentSummary
									palette={palette}
									booking={b}
									candidate
								/>
								{b.payment_updated_at ? (
									<Pressable
										onPress={() =>
											setHistoryOpen((cur) =>
												cur === b.id ? null : b.id,
											)
										}
										hitSlop={8}
										accessibilityRole='button'
										accessibilityState={{
											expanded: historyOpen === b.id,
										}}
										style={({ pressed }) => ({
											opacity: pressed ? 0.5 : 1,
										})}>
										<Text
											style={{
												fontSize: 14,
												fontFamily: "Inter_600SemiBold",
												color: palette.tint,
											}}>
											{historyOpen === b.id
												? "Masquer le suivi"
												: "Voir le suivi du règlement"}
										</Text>
									</Pressable>
								) : (
									<FieldNote palette={palette}>
										Le règlement se fait directement auprès du
										centre, qui indiquera ici son avancement.
									</FieldNote>
								)}
								{historyOpen === b.id ? (
									<PaymentHistory
										palette={palette}
										accessToken={accessToken}
										bookingId={b.id}
										candidate
									/>
								) : null}
							</View>
						) : null}
						{/* Messagerie : conversation existante, ou inscription active
						    chez un centre qui a la messagerie (Plus / Premium) */}
						{b.id in conversations ||
						(active &&
							centerHasMessaging(center?.subscription_status)) ? (
							<View style={{ flexDirection: "row" }}>
							<SmallButton
								palette={palette}
								label={
									conversations[b.id]
										? `Messagerie avec le centre (${conversations[b.id]})`
										: "Messagerie avec le centre"
								}
								onPress={() =>
									router.push({
										pathname: "/bookingchat",
										params: { id: b.id },
									})
								}
							/>
							</View>
						) : null}
						{active ? (
							<View style={{ flexDirection: "row", gap: 10 }}>
								{center?.phone ? (
									<SmallButton
										palette={palette}
										label='Appeler le centre'
										onPress={() =>
											Linking.openURL(
												`tel:${center.phone.replace(/\s/g, "")}`,
											)
										}
									/>
								) : null}
								<SmallButton
									palette={palette}
									label='Annuler'
									tone='danger'
									onPress={() => cancel(b)}
								/>
							</View>
						) : null}
					</View>
				</PressableScale>
			</Animated.View>
		);
	};

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: Math.max(insets.bottom, 16) + 24,
				gap: 12,
			}}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={palette.tint}
					onRefresh={async () => {
						setRefreshing(true);
						await load();
						setRefreshing(false);
					}}
				/>
			}>
			{header}
			{!loaded ? (
				<ActivityIndicator
					color={palette.tint}
					style={{ marginTop: 48 }}
				/>
			) : !bookings.length ? (
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{
						alignItems: "center",
						gap: 10,
						paddingTop: header ? 24 : 48,
					}}>
					<View
						style={{
							width: 56,
							height: 56,
							borderRadius: 28,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.tint20,
						}}>
						<GraduationCap size={26} color={palette.tint} />
					</View>
					<Text
						style={{
							fontSize: 17,
							lineHeight: 22,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
							textAlign: "center",
						}}>
						Aucune formation réservée
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
							paddingHorizontal: 24,
						}}>
						SSIAP, APS, SST… trouvez une session près de chez vous.
					</Text>
					<PrimaryButton
						palette={palette}
						label='Voir les formations'
						onPress={() => router.push("/trainings")}
						style={{ alignSelf: "stretch", marginTop: 8 }}
					/>
				</Animated.View>
			) : (
				<>
					{upcoming.length ? (
						<>
							<SectionTitle palette={palette}>
								À venir
							</SectionTitle>
							{upcoming.map(renderCard)}
						</>
					) : null}
					{history.length ? (
						<>
							<SectionTitle palette={palette}>
								Historique
							</SectionTitle>
							{history.map(renderCard)}
						</>
					) : null}
				</>
			)}
		</ScrollView>
	);
}
