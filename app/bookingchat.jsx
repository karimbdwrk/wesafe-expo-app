/**
 * Messagerie centre ↔ inscrit d'une réservation (offres centre Plus et
 * Premium). Le candidat écrit dès que son inscription est confirmée (comme
 * pour les candidatures aux offres) ; avant, il répond une fois que le centre
 * a écrit (migration 20270114090000).
 * Règles appliquées en base (migration 20261219090000) : l'écran ne fait
 * qu'expliquer pourquoi la saisie est indisponible.
 * Temps réel sur training_booking_messages ; présence dans user_presence
 * (pas de notification si le destinataire est déjà sur la conversation).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	AppState,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { ArrowUp, Lock, MessagesSquare } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import {
	KeyboardAvoidingContainer,
	useKeyboardVisible,
} from "@/components/KeyboardAwareScrollView";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { centerHasMessaging } from "@/constants/centerPlans";
import { formatSessionDates } from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const timeLabel = (iso) =>
	new Date(iso).toLocaleTimeString("fr-FR", {
		hour: "2-digit",
		minute: "2-digit",
	});

const dayLabel = (iso) => {
	const d = new Date(iso);
	const today = new Date();
	const yesterday = new Date();
	yesterday.setDate(today.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
	if (d.toDateString() === yesterday.toDateString()) return "Hier";
	return d.toLocaleDateString("fr-FR", {
		weekday: "long",
		day: "numeric",
		month: "long",
	});
};

/** Bulle de message, à droite pour soi, à gauche pour l'interlocuteur. */
const Bubble = ({ palette, message, mine, pending }) => (
	<View
		style={{
			alignSelf: mine ? "flex-end" : "flex-start",
			maxWidth: "80%",
			paddingHorizontal: 14,
			paddingVertical: 9,
			borderRadius: 18,
			borderBottomRightRadius: mine ? 6 : 18,
			borderBottomLeftRadius: mine ? 18 : 6,
			backgroundColor: mine ? palette.tint : palette.cardBackground,
			borderWidth: mine ? 0 : 1,
			borderColor: palette.border,
			opacity: pending ? 0.6 : 1,
		}}>
		<Text
			selectable
			style={{
				fontSize: 16,
				lineHeight: 22,
				color: mine ? "#FFFFFF" : palette.text,
			}}>
			{message.body}
		</Text>
		<Text
			style={{
				marginTop: 2,
				alignSelf: "flex-end",
				fontSize: 11,
				lineHeight: 14,
				color: mine ? "rgba(255,255,255,0.75)" : palette.muted,
				fontVariant: ["tabular-nums"],
			}}>
			{timeLabel(message.created_at)}
		</Text>
	</View>
);

function BookingChat() {
	const { id } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	// Clavier ouvert : il recouvre déjà la zone de la barre système, pas de
	// marge en plus sous la saisie (sinon gros écart sur Android)
	const keyboardVisible = useKeyboardVisible();
	const { user, role, accessToken, userTrainingCenter } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();
	const isCenter = role === "center";

	const [booking, setBooking] = useState(null);
	const [messages, setMessages] = useState([]);
	const [loaded, setLoaded] = useState(false);
	const [draft, setDraft] = useState("");
	const [sending, setSending] = useState(false);
	const scrollRef = useRef(null);

	const supabaseRef = useRef(null);
	if (!supabaseRef.current && accessToken) {
		supabaseRef.current = createSupabaseClient(accessToken);
		// Le temps réel applique la RLS avec le jeton de l'utilisateur
		supabaseRef.current.realtime.setAuth(accessToken);
	}

	const markRead = useCallback(async () => {
		const supabase = supabaseRef.current;
		if (!supabase || !id || !user?.id) return;
		await supabase
			.from("training_booking_messages")
			.update({ is_read: true })
			.eq("booking_id", id)
			.neq("sender_id", user.id)
			.eq("is_read", false);
		await supabase
			.from("notifications")
			.update({ is_read: true, read_at: new Date().toISOString() })
			.eq("recipient_id", user.id)
			.eq("type", "training_booking_message")
			.eq("entity_id", id);
	}, [id, user?.id]);

	// Réservation + messages
	useEffect(() => {
		const supabase = supabaseRef.current;
		if (!supabase || !id) return;
		let active = true;
		(async () => {
			const [b, m] = await Promise.all([
				supabase
					.from("training_bookings")
					.select(
						"id, candidate_id, status, profiles(firstname, lastname), training_sessions(start_date, end_date, trainings(title, center_id, training_centers(name, subscription_status, status)))",
					)
					.eq("id", id)
					.maybeSingle(),
				supabase
					.from("training_booking_messages")
					.select("id, sender_id, body, created_at, is_read")
					.eq("booking_id", id)
					.order("created_at", { ascending: true }),
			]);
			if (!active) return;
			if (b.error) console.error("Conversation (réservation) :", b.error);
			setBooking(b.data || null);
			setMessages(m.data || []);
			setLoaded(true);
			markRead();
		})();
		return () => {
			active = false;
		};
	}, [id, markRead]);

	// Temps réel : nouveaux messages de la conversation
	useEffect(() => {
		const supabase = supabaseRef.current;
		if (!supabase || !id) return;
		const channel = supabase
			.channel(`booking-messages:${id}`)
			.on(
				"postgres_changes",
				{
					event: "INSERT",
					schema: "public",
					table: "training_booking_messages",
					filter: `booking_id=eq.${id}`,
				},
				(payload) => {
					const msg = payload.new;
					setMessages((prev) =>
						prev.some((p) => p.id === msg.id)
							? prev
							: [...prev, msg],
					);
					if (msg.sender_id !== user?.id) markRead();
				},
			)
			.subscribe();
		return () => {
			supabase.removeChannel(channel);
		};
	}, [id, user?.id, markRead]);

	// Présence sur la conversation (évite la notification si on est là)
	useEffect(() => {
		const supabase = supabaseRef.current;
		if (!supabase || !id || !user?.id) return;
		const upsert = () =>
			supabase
				.from("user_presence")
				.upsert({
					user_id: user.id,
					apply_id: id,
					last_seen: new Date().toISOString(),
				})
				.then(() => {});
		const remove = () =>
			supabase
				.from("user_presence")
				.delete()
				.eq("user_id", user.id)
				.eq("apply_id", id)
				.then(() => {});
		upsert();
		let timer = setInterval(upsert, 3000);
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				upsert();
				clearInterval(timer);
				timer = setInterval(upsert, 3000);
				markRead();
			} else {
				clearInterval(timer);
				remove();
			}
		});
		return () => {
			clearInterval(timer);
			sub.remove();
			remove();
		};
	}, [id, user?.id, markRead]);

	useEffect(() => {
		if (messages.length)
			setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
	}, [messages.length]);

	const session = booking?.training_sessions;
	const training = session?.trainings;
	const center = training?.training_centers;
	const candidateName =
		[booking?.profiles?.firstname, booking?.profiles?.lastname]
			.filter(Boolean)
			.join(" ") || "Candidat";
	const otherName = isCenter
		? candidateName
		: center?.name || "Centre de formation";
	const centerId = training?.center_id;

	// Qui peut écrire (mêmes règles que la base)
	const centerPlan = isCenter
		? userTrainingCenter?.subscription_status
		: center?.subscription_status;
	const planOk = centerHasMessaging(centerPlan);
	const centerHasWritten = messages.some((m) => m.sender_id === centerId);
	const canWrite =
		planOk &&
		(isCenter || centerHasWritten || booking?.status === "confirmed");

	const send = async () => {
		const body = draft.trim();
		const supabase = supabaseRef.current;
		if (!body || sending || !supabase) return;
		setSending(true);
		const tempId = `temp-${Date.now()}`;
		const optimistic = {
			id: tempId,
			sender_id: user.id,
			body,
			created_at: new Date().toISOString(),
			pending: true,
		};
		setMessages((prev) => [...prev, optimistic]);
		setDraft("");
		try {
			const { data, error } = await supabase
				.from("training_booking_messages")
				.insert({ booking_id: id, sender_id: user.id, body })
				.select("id, sender_id, body, created_at, is_read")
				.single();
			if (error) throw error;
			setMessages((prev) => {
				// Le temps réel a pu ajouter le message entre-temps
				const without = prev.filter((m) => m.id !== tempId);
				return without.some((m) => m.id === data.id)
					? without
					: [...without, data];
			});
		} catch (e) {
			console.error("Envoi du message :", e);
			setMessages((prev) => prev.filter((m) => m.id !== tempId));
			setDraft(body);
			toast.error("Le message n'a pas pu être envoyé");
		} finally {
			setSending(false);
		}
	};

	// Note affichée à la place de la saisie
	const lockedNote = !planOk
		? isCenter
			? "La messagerie avec vos inscrits est incluse dans les offres Plus et Premium."
			: "La messagerie n'est pas disponible pour ce centre."
		: booking?.status === "pending"
			? "Vous pourrez écrire au centre dès qu'il aura confirmé votre inscription, ou lui répondre s'il vous écrit avant."
			: "Cette inscription n'est plus active : la conversation est en lecture seule.";

	let lastDay = null;

	return (
		<KeyboardAvoidingContainer style={{ backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: otherName }} />

			{!loaded ? (
				<ActivityIndicator color={palette.tint} style={{ marginTop: 48 }} />
			) : (
				<ScrollView
					ref={scrollRef}
					style={{ flex: 1 }}
					keyboardShouldPersistTaps='handled'
					keyboardDismissMode='interactive'
					contentContainerStyle={{
						paddingHorizontal: 16,
						paddingTop: 12,
						paddingBottom: 16,
						gap: 6,
						flexGrow: 1,
					}}>
					{/* Contexte : formation et session */}
					{training ? (
						<View style={{ alignItems: "center", gap: 2, paddingBottom: 12 }}>
							<Text
								numberOfLines={1}
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{training.title}
							</Text>
							{session ? (
								<Text
									style={{
										fontSize: 12,
										lineHeight: 16,
										letterSpacing: 0.1,
										color: palette.muted,
									}}>
									{formatSessionDates(session.start_date, session.end_date)}
								</Text>
							) : null}
						</View>
					) : null}

					{!messages.length ? (
						<View
							style={{
								flex: 1,
								alignItems: "center",
								justifyContent: "center",
								gap: 10,
								paddingHorizontal: 24,
							}}>
							<MessagesSquare size={28} color={palette.muted} />
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								{isCenter
									? `Écrivez à ${candidateName} : informations pratiques, documents à apporter, changement d'horaire…`
									: "Aucun message pour le moment."}
							</Text>
						</View>
					) : (
						messages.map((m) => {
							const day = dayLabel(m.created_at);
							const showDay = day !== lastDay;
							lastDay = day;
							return (
								<Animated.View
									key={m.id}
									entering={reduceMotion ? undefined : FadeIn.duration(200)}
									style={{ gap: 6 }}>
									{showDay ? (
										<Text
											style={{
												alignSelf: "center",
												marginVertical: 8,
												fontSize: 12,
												lineHeight: 16,
												letterSpacing: 0.1,
												fontFamily: "Inter_500Medium",
												color: palette.muted,
											}}>
											{day}
										</Text>
									) : null}
									<Bubble
										palette={palette}
										message={m}
										mine={m.sender_id === user?.id}
										pending={m.pending}
									/>
								</Animated.View>
							);
						})
					)}
				</ScrollView>
			)}

			{/* Saisie, ou explication si l'envoi n'est pas possible */}
			<View
				style={{
					paddingHorizontal: 12,
					paddingTop: 8,
					paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8),
					borderTopWidth: 1,
					borderTopColor: palette.border,
					backgroundColor: palette.background,
				}}>
				{!loaded ? null : canWrite ? (
					<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
						<TextInput
							value={draft}
							onChangeText={setDraft}
							placeholder={`Message à ${otherName}`}
							placeholderTextColor={palette.muted}
							multiline
							maxLength={2000}
							accessibilityLabel='Votre message'
							style={{
								flex: 1,
								minHeight: 40,
								maxHeight: 120,
								paddingHorizontal: 14,
								paddingTop: 10,
								paddingBottom: 10,
								borderRadius: 20,
								fontSize: 16,
								lineHeight: 20,
								fontFamily: "Inter_400Regular",
								color: palette.text,
								backgroundColor: palette.cardBackground,
								borderWidth: 1,
								borderColor: palette.border,
							}}
						/>
						<PressableScale
							onPress={send}
							disabled={!draft.trim() || sending}
							pressedScale={0.9}
							accessibilityRole='button'
							accessibilityLabel='Envoyer'
							accessibilityState={{ disabled: !draft.trim() || sending }}
							style={{
								width: 40,
								height: 40,
								borderRadius: 20,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint,
								opacity: !draft.trim() || sending ? 0.4 : 1,
							}}>
							<ArrowUp size={20} color='#FFFFFF' />
						</PressableScale>
					</View>
				) : (
					<View style={{ alignItems: "center", gap: 8, paddingVertical: 6 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							<Lock size={14} color={palette.muted} />
							<Text
								style={{
									flexShrink: 1,
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
									textAlign: "center",
								}}>
								{lockedNote}
							</Text>
						</View>
						{isCenter && !planOk ? (
							<PressableScale
								onPress={() => router.push("/centersubscription")}
								accessibilityRole='button'
								style={{
									height: 36,
									paddingHorizontal: 16,
									borderRadius: 18,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.tint20,
								}}>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.tint,
									}}>
									Voir les offres
								</Text>
							</PressableScale>
						) : null}
					</View>
				)}
			</View>
		</KeyboardAvoidingContainer>
	);
}

export default withSensitiveGate(BookingChat, {
	title: "Messagerie protégée",
	message: "Déverrouillez pour afficher vos messages.",
	prompt: "Afficher vos messages",
});
