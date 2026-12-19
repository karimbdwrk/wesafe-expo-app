/**
 * Réservations reçues par le centre : demandes à traiter (confirmer /
 * refuser), inscriptions confirmées (appeler, annuler) et historique.
 * Le contrôle des places est fait en base au moment de la confirmation.
 * Suivi du règlement (payé, financé…) par inscription : BookingPaymentSheet.
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Linking,
	RefreshControl,
	ScrollView,
	View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	CalendarDays,
	ChevronRight,
	Inbox,
	Lock,
	MessagesSquare,
} from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { SegmentedControl } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import BookingPaymentSheet, { PaymentSummary } from "@/components/BookingPayment";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	BOOKING_STATUS,
	formatSessionDates,
} from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";
import { centerHasMessaging } from "@/constants/centerPlans";

const EMPTY = {
	pending: "Aucune demande à traiter.",
	confirmed: "Aucune inscription confirmée à venir.",
	history: "Aucune réservation passée.",
};

const ActionButton = ({
	palette,
	label,
	accessibilityLabel,
	tone,
	filled,
	onPress,
	disabled,
}) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		accessibilityRole='button'
		accessibilityLabel={accessibilityLabel || label}
		accessibilityState={{ disabled }}
		style={{ flex: 1, opacity: disabled ? 0.5 : 1 }}>
		<View
			style={{
				height: 38,
				paddingHorizontal: 8,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: filled ? palette[tone] : palette[`${tone}20`],
			}}>
			<Text
				numberOfLines={1}
				style={{
					fontSize: 15,
					fontFamily: "Inter_600SemiBold",
					color: filled ? "#FFFFFF" : palette[tone],
				}}>
				{label}
			</Text>
		</View>
	</PressableScale>
);

/** Bouton carré « Message » (cadenas si l'offre n'inclut pas la messagerie). */
const MessageButton = ({ palette, locked, unread, onPress }) => (
	<PressableScale
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={
			locked
				? "Messagerie : offres Plus et Premium"
				: unread
					? `Messages, ${unread} non lu${unread > 1 ? "s" : ""}`
					: "Messages"
		}
		pressedScale={0.92}>
		<View
			style={{
				width: 44,
				height: 38,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: locked ? palette.muted20 : palette.tint20,
			}}>
			{locked ? (
				<Lock size={16} color={palette.muted} />
			) : (
				<MessagesSquare size={18} color={palette.tint} />
			)}
			{unread ? (
				<View
					style={{
						position: "absolute",
						top: -5,
						right: -5,
						minWidth: 18,
						height: 18,
						paddingHorizontal: 5,
						borderRadius: 9,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.danger,
					}}>
					<Text
						style={{
							fontSize: 11,
							lineHeight: 14,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						{unread}
					</Text>
				</View>
			) : null}
		</View>
	</PressableScale>
);

export default function CenterBookingsList() {
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const { accessToken, user, userTrainingCenter } = useAuth();
	const messagingUnlocked = centerHasMessaging(
		userTrainingCenter?.subscription_status,
	);
	const [unreadByBooking, setUnreadByBooking] = useState({});
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [bookings, setBookings] = useState([]);
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [filter, setFilter] = useState("pending");
	const [busyId, setBusyId] = useState(null);
	const [paymentBooking, setPaymentBooking] = useState(null);

	const load = useCallback(async () => {
		if (!accessToken) return;
		try {
			// La RLS limite aux réservations des sessions du centre
			const { data, error } = await createSupabaseClient(accessToken)
				.from("training_bookings")
				.select(
					"id, candidate_id, status, cancelled_by, candidate_message, created_at, payment_status, payment_method, payment_note, profiles(firstname, lastname, phone), training_sessions(id, start_date, end_date, capacity, seats_taken, trainings(id, title))",
				)
				.order("created_at", { ascending: false });
			if (error) throw error;
			setBookings(data || []);
			// Messages non lus des inscrits (messagerie Plus / Premium)
			if (user?.id) {
				const { data: unread } = await createSupabaseClient(accessToken)
					.from("training_booking_messages")
					.select("booking_id")
					.neq("sender_id", user.id)
					.eq("is_read", false);
				const counts = {};
				(unread || []).forEach((m) => {
					counts[m.booking_id] = (counts[m.booking_id] || 0) + 1;
				});
				setUnreadByBooking(counts);
			}
		} catch (e) {
			console.error("Réservations du centre :", e);
			toast.error("Impossible de charger les réservations");
		} finally {
			setLoaded(true);
		}
	}, [accessToken, user?.id]);

	const openMessages = (b) => {
		if (!messagingUnlocked) {
			Alert.alert(
				"Messagerie avec vos inscrits",
				"Échangez avec vos candidats directement dans l'app avec les offres Plus et Premium.",
				[
					{ text: "Plus tard", style: "cancel" },
					{
						text: "Voir les offres",
						onPress: () => router.push("/centersubscription"),
					},
				],
			);
			return;
		}
		router.push({ pathname: "/bookingchat", params: { id: b.id } });
	};

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const setStatus = async (booking, status, successMessage) => {
		setBusyId(booking.id);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("training_bookings")
				.update({ status })
				.eq("id", booking.id);
			if (error) throw error;
			toast.success(successMessage);
			await load();
		} catch (e) {
			console.error("Réservation :", e);
			toast.error(
				e?.code === "P0001" && e.message
					? e.message
					: "La modification a échoué",
			);
		} finally {
			setBusyId(null);
		}
	};

	const confirmReject = (b, name) =>
		Alert.alert(
			`Refuser la demande de ${name} ?`,
			"Le candidat sera prévenu que sa demande n'est pas retenue.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Refuser",
					style: "destructive",
					onPress: () => setStatus(b, "rejected", "Demande refusée"),
				},
			],
		);

	const confirmCancel = (b, name) =>
		Alert.alert(
			`Annuler l'inscription de ${name} ?`,
			"Sa place sera libérée et le candidat sera prévenu.",
			[
				{ text: "Garder", style: "cancel" },
				{
					text: "Annuler l'inscription",
					style: "destructive",
					onPress: () =>
						setStatus(b, "cancelled", "Inscription annulée"),
				},
			],
		);

	const today = new Date().toISOString().slice(0, 10);
	const groups = {
		pending: bookings.filter(
			(b) =>
				b.status === "pending" &&
				b.training_sessions?.end_date >= today,
		),
		confirmed: bookings.filter(
			(b) =>
				b.status === "confirmed" &&
				b.training_sessions?.end_date >= today,
		),
	};
	groups.history = bookings.filter(
		(b) => !groups.pending.includes(b) && !groups.confirmed.includes(b),
	);
	const visible = groups[filter];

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
			<SegmentedControl
				palette={palette}
				options={[
					{
						key: "pending",
						label: groups.pending.length
							? `À traiter (${groups.pending.length})`
							: "À traiter",
					},
					{ key: "confirmed", label: "Confirmées" },
					{ key: "history", label: "Historique" },
				]}
				value={filter}
				onChange={setFilter}
			/>

			{!loaded ? (
				<ActivityIndicator
					color={palette.tint}
					style={{ marginTop: 48 }}
				/>
			) : !visible.length ? (
				<Animated.View
					entering={FadeIn.duration(200)}
					style={{ alignItems: "center", gap: 10, paddingTop: 48 }}>
					<Inbox size={28} color={palette.muted} />
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
							textAlign: "center",
						}}>
						{EMPTY[filter]}
					</Text>
				</Animated.View>
			) : (
				visible.map((b) => {
					const session = b.training_sessions;
					const name =
						[b.profiles?.firstname, b.profiles?.lastname]
							.filter(Boolean)
							.join(" ") || "Candidat";
					const status =
						BOOKING_STATUS[b.status] || BOOKING_STATUS.pending;
					const busy = busyId === b.id;
					return (
						<Animated.View
							key={b.id}
							entering={FadeIn.duration(200)}>
							<View
								style={{
									borderRadius: 12,
									borderCurve: "continuous",
									padding: 16,
									gap: 10,
									backgroundColor: palette.cardBackground,
									borderWidth: 1,
									borderColor: palette.border,
								}}>
								<View
									style={{
										flexDirection: "row",
										gap: 12,
										alignItems: "flex-start",
									}}>
									{/* Profil du candidat, comme pour les candidatures aux offres */}
									<PressableScale
										onPress={() =>
											router.push({
												pathname: "/profile",
												params: { profile_id: b.candidate_id },
											})
										}
										disabled={!b.candidate_id}
										accessibilityRole='button'
										accessibilityLabel={`Voir le profil de ${name}`}
										style={{ flex: 1, gap: 2 }}>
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
													fontSize: 17,
													lineHeight: 22,
													fontFamily: "Inter_600SemiBold",
													color: palette.text,
												}}>
												{name}
											</Text>
											<ChevronRight
												size={16}
												color={palette.muted}
											/>
										</View>
										<Text
											numberOfLines={1}
											style={{
												fontSize: 14,
												lineHeight: 19,
												color: palette.muted,
											}}>
											{session?.trainings?.title ||
												"Formation"}
										</Text>
									</PressableScale>
									{filter === "history" ? (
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
													fontFamily:
														"Inter_600SemiBold",
													color: palette[status.tone],
												}}>
												{b.status === "cancelled" &&
												b.cancelled_by === "candidate"
													? "Annulée par le candidat"
													: status.label}
											</Text>
										</View>
									) : null}
								</View>
								{session ? (
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 6,
										}}>
										<CalendarDays
											size={14}
											color={palette.muted}
										/>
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
											)}{" "}
											· {session.seats_taken}/
											{session.capacity} places confirmées
										</Text>
									</View>
								) : null}
								{b.candidate_message ? (
									<Text
										style={{
											fontSize: 15,
											lineHeight: 21,
											color: palette.text,
											fontStyle: "italic",
										}}>
										« {b.candidate_message} »
									</Text>
								) : null}
								{filter === "history" ? (
									b.payment_status &&
									b.payment_status !== "unpaid" ? (
										<PaymentSummary
											palette={palette}
											booking={b}
										/>
									) : null
								) : (
									<PressableScale
										onPress={() =>
											setPaymentBooking({ ...b, name })
										}
										accessibilityRole='button'
										accessibilityLabel={`Règlement de ${name}`}
										accessibilityHint='Modifier le statut du règlement'
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 8,
											padding: 12,
											borderRadius: 10,
											borderCurve: "continuous",
											backgroundColor: palette.muted20,
										}}>
										<View style={{ flex: 1 }}>
											<PaymentSummary
												palette={palette}
												booking={b}
											/>
										</View>
										<Text
											style={{
												fontSize: 14,
												fontFamily: "Inter_600SemiBold",
												color: palette.tint,
											}}>
											Modifier
										</Text>
									</PressableScale>
								)}
								{filter === "pending" ? (
									<View
										style={{
											flexDirection: "row",
											gap: 10,
										}}>
										<ActionButton
											palette={palette}
											label='Refuser'
											tone='danger'
											disabled={busy}
											onPress={() =>
												confirmReject(b, name)
											}
										/>
										<ActionButton
											palette={palette}
											label='Confirmer'
											tone='tint'
											filled
											disabled={busy}
											onPress={() =>
												setStatus(
													b,
													"confirmed",
													"Inscription confirmée",
												)
											}
										/>
										<MessageButton
											palette={palette}
											locked={!messagingUnlocked}
											unread={unreadByBooking[b.id]}
											onPress={() => openMessages(b)}
										/>
									</View>
								) : null}
								{filter === "confirmed" ? (
									<View
										style={{
											flexDirection: "row",
											gap: 10,
										}}>
										{b.profiles?.phone ? (
											<ActionButton
												palette={palette}
												label='Appeler'
												tone='tint'
												onPress={() =>
													Linking.openURL(
														`tel:${b.profiles.phone.replace(/\s/g, "")}`,
													)
												}
											/>
										) : null}
										<ActionButton
											palette={palette}
											label='Annuler'
											accessibilityLabel={`Annuler l'inscription de ${name}`}
											tone='danger'
											disabled={busy}
											onPress={() =>
												confirmCancel(b, name)
											}
										/>
										<MessageButton
											palette={palette}
											locked={!messagingUnlocked}
											unread={unreadByBooking[b.id]}
											onPress={() => openMessages(b)}
										/>
									</View>
								) : null}
							</View>
						</Animated.View>
					);
				})
			)}
			<BookingPaymentSheet
				palette={palette}
				accessToken={accessToken}
				visible={!!paymentBooking}
				booking={paymentBooking}
				candidateName={paymentBooking?.name}
				onClose={() => setPaymentBooking(null)}
				onSaved={load}
			/>
		</ScrollView>
	);
}
