/**
 * Fiche d'une formation (?id=) côté candidat : centre, informations,
 * programme, prérequis et sessions avec réservation. La demande part en
 * « en attente » ; le centre confirme ou refuse. Paiement au centre.
 */
import React, { useCallback, useState } from "react";
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Linking,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	CalendarDays,
	Globe,
	GraduationCap,
	Info,
	MessagesSquare,
	Phone,
} from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection, PrimaryButton } from "@/components/FormKit";
import { ChoiceRow, InfoRow } from "@/components/DocumentKit";
import PressableScale from "@/components/PressableScale";
import VerifiedBadge, { isVerifiedCenter } from "@/components/VerifiedBadge";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	BOOKING_STATUS,
	FUNDING_OPTIONS,
	formatPrice,
	formatSessionDates,
	getLocationLabel,
	isBookingActive,
	isSessionOpen,
	seatsLeft,
} from "@/constants/trainingCatalog";
import { useTrainingCategories } from "@/utils/trainingCategories";
import { createSupabaseClient } from "@/lib/supabase";
import { centerHasMessaging } from "@/constants/centerPlans";

const shortDate = (iso) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
	});

const Paragraph = ({ palette, title, children }) => (
	<View style={{ gap: 6 }}>
		<Text
			accessibilityRole='header'
			style={{
				fontSize: 17,
				lineHeight: 22,
				fontFamily: "Inter_600SemiBold",
				color: palette.text,
			}}>
			{title}
		</Text>
		<Text style={{ fontSize: 15, lineHeight: 22, color: palette.text }}>
			{children}
		</Text>
	</View>
);

export default function TrainingScreen() {
	const { id } = useLocalSearchParams();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { user, role, accessToken } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const { byCode } = useTrainingCategories(accessToken);

	const [training, setTraining] = useState(null);
	const [bookings, setBookings] = useState([]);
	// Messages non lus du centre, par réservation
	const [unreadByBooking, setUnreadByBooking] = useState({});
	const [notFound, setNotFound] = useState(false);
	const [bookingSession, setBookingSession] = useState(null);
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);
	const [bookError, setBookError] = useState("");

	const isCandidate = role === "candidat";

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		const supabase = createSupabaseClient(accessToken);
		try {
			const { data, error } = await supabase
				.from("trainings")
				.select(
					"*, training_centers(name, city, phone, website, subscription_status, status), training_sessions(*)",
				)
				.eq("id", id)
				.maybeSingle();
			if (error) throw error;
			if (!data) {
				setNotFound(true);
				return;
			}
			setTraining(data);
			if (isCandidate && user?.id && data.training_sessions?.length) {
				const { data: mine } = await supabase
					.from("training_bookings")
					.select("id, session_id, status")
					.eq("candidate_id", user.id)
					.in(
						"session_id",
						data.training_sessions.map((s) => s.id),
					);
				setBookings(mine || []);
				const ids = (mine || []).map((b) => b.id);
				if (ids.length) {
					const { data: unread } = await supabase
						.from("training_booking_messages")
						.select("booking_id")
						.in("booking_id", ids)
						.neq("sender_id", user.id)
						.eq("is_read", false);
					const counts = {};
					(unread || []).forEach((m) => {
						counts[m.booking_id] = (counts[m.booking_id] || 0) + 1;
					});
					setUnreadByBooking(counts);
				}
			}
		} catch (e) {
			console.error("Fiche formation :", e);
			toast.error("Impossible de charger la formation");
		}
	}, [accessToken, id, isCandidate, user?.id]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	if (notFound) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					padding: 32,
					backgroundColor: palette.background,
				}}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
					}}>
					Cette formation n'est plus disponible.
				</Text>
			</View>
		);
	}

	if (!training) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.background,
				}}>
				<ActivityIndicator color={palette.tint} />
			</View>
		);
	}

	// ─── Données dérivées ────────────────────────────────────────
	const center = training.training_centers;
	const today = new Date().toISOString().slice(0, 10);
	const sessions = (training.training_sessions || [])
		.filter((s) => s.status === "scheduled" && s.end_date >= today)
		.sort((a, b) => a.start_date.localeCompare(b.start_date));
	const activeBookingFor = (sessionId) =>
		bookings.find((b) => b.session_id === sessionId && isBookingActive(b));
	// Inscriptions actives du candidat, avec la messagerie du centre (Plus / Premium)
	const messagingBookings = centerHasMessaging(center?.subscription_status)
		? bookings
				.filter(isBookingActive)
				.map((b) => ({
					...b,
					session: (training.training_sessions || []).find(
						(s) => s.id === b.session_id,
					),
				}))
		: [];
	const location =
		training.location_type === "remote"
			? "À distance"
			: [
					getLocationLabel(training.location_type),
					[
						training.street,
						[training.postcode, training.city]
							.filter(Boolean)
							.join(" "),
					]
						.filter(Boolean)
						.join(", "),
				]
					.filter(Boolean)
					.join(" · ");
	const funding = FUNDING_OPTIONS.filter((f) =>
		(training.funding_options || []).includes(f.code),
	);

	// ─── Réservation ─────────────────────────────────────────────
	const openBooking = (session) => {
		setMessage("");
		setBookError("");
		setBookingSession(session);
	};

	const sendBooking = async () => {
		if (!bookingSession || sending) return;
		setSending(true);
		setBookError("");
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("training_bookings")
				.insert({
					session_id: bookingSession.id,
					candidate_id: user.id,
					candidate_message: message.trim() || null,
				});
			if (error) throw error;
			setBookingSession(null);
			toast.success("Demande envoyée", {
				description: "Le centre va confirmer votre inscription.",
			});
			await load();
		} catch (e) {
			console.error("Réservation :", e);
			setBookError(
				e?.code === "23505"
					? "Vous avez déjà une demande en cours pour cette session."
					: e?.code === "P0001"
						? "Cette session n'est plus ouverte à la réservation."
						: "La demande n'a pas pu être envoyée. Réessayez.",
			);
		} finally {
			setSending(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: "Formation" }} />
			<ScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: Math.max(insets.bottom, 16) + 24,
					gap: 28,
				}}>
				{/* En-tête */}
				<View style={{ gap: 6 }}>
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							letterSpacing: 0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{byCode[training.category_code]?.label || ""}
					</Text>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 26,
							lineHeight: 31,
							letterSpacing: -0.5,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{training.title}
					</Text>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
						}}>
						<Text
							style={{
								flexShrink: 1,
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
							}}>
							{[center?.name, center?.city]
								.filter(Boolean)
								.join(" · ") || "Centre de formation"}
						</Text>
						<VerifiedBadge
							palette={palette}
							kind="center"
							verified={isVerifiedCenter(center)}
						/>
					</View>
				</View>

				{/* Sessions */}
				<FormSection
					palette={palette}
					title='Sessions'
					footer={
						!isCandidate ? (
							<FieldNote palette={palette}>
								La réservation est réservée aux comptes
								candidats.
							</FieldNote>
						) : null
					}>
					{sessions.length ? (
						sessions.map((s, i) => {
							const booking = activeBookingFor(s.id);
							const open = isSessionOpen(s);
							const left = seatsLeft(s);
							const details = [
								s.schedule_details,
								open
									? `${left} place${left > 1 ? "s" : ""} restante${left > 1 ? "s" : ""}`
									: left === 0
										? "Complet"
										: "Inscriptions closes",
								open && s.registration_deadline
									? `inscriptions jusqu'au ${shortDate(s.registration_deadline)}`
									: null,
							]
								.filter(Boolean)
								.join(" · ");
							return (
								<View
									key={s.id}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										paddingHorizontal: 16,
										paddingVertical: 14,
										borderBottomWidth:
											i < sessions.length - 1 ? 1 : 0,
										borderBottomColor: palette.border,
									}}>
									<CalendarDays
										size={20}
										color={palette.tint}
									/>
									<View style={{ flex: 1, gap: 2 }}>
										<Text
											style={{
												fontSize: 16,
												lineHeight: 21,
												fontFamily: "Inter_500Medium",
												color: palette.text,
												fontVariant: ["tabular-nums"],
											}}>
											{formatSessionDates(
												s.start_date,
												s.end_date,
											)}
										</Text>
										<Text
											style={{
												fontSize: 13,
												lineHeight: 18,
												color: palette.muted,
											}}>
											{details}
										</Text>
									</View>
									{booking ? (
										<View
											style={{
												paddingHorizontal: 8,
												paddingVertical: 3,
												borderRadius: 999,
												backgroundColor:
													palette[
														`${BOOKING_STATUS[booking.status].tone}20`
													],
											}}>
											<Text
												style={{
													fontSize: 12,
													lineHeight: 16,
													fontFamily:
														"Inter_600SemiBold",
													color: palette[
														BOOKING_STATUS[
															booking.status
														].tone
													],
												}}>
												{
													BOOKING_STATUS[
														booking.status
													].label
												}
											</Text>
										</View>
									) : isCandidate && open ? (
										<PressableScale
											onPress={() => openBooking(s)}
											accessibilityRole='button'
											accessibilityLabel={`Réserver la session ${formatSessionDates(s.start_date, s.end_date)}`}>
											<View
												style={{
													height: 34,
													paddingHorizontal: 14,
													borderRadius: 999,
													alignItems: "center",
													justifyContent: "center",
													backgroundColor:
														palette.tint,
												}}>
												<Text
													style={{
														fontSize: 14,
														fontFamily:
															"Inter_600SemiBold",
														color: "#FFFFFF",
													}}>
													Réserver
												</Text>
											</View>
										</PressableScale>
									) : null}
								</View>
							);
						})
					) : (
						<View
							style={{
								paddingHorizontal: 16,
								paddingVertical: 14,
							}}>
							<Text
								style={{ fontSize: 15, color: palette.muted }}>
								Aucune session programmée pour le moment.
							</Text>
						</View>
					)}
				</FormSection>

				{/* Informations */}
				<FormSection palette={palette} title='Informations'>
					<InfoRow
						palette={palette}
						label='Durée'
						value={
							training.duration_hours
								? `${String(training.duration_hours).replace(".", ",")} h`
								: "—"
						}
					/>
					<InfoRow
						palette={palette}
						label='Prix indicatif'
						value={
							formatPrice(training.price_cents) || "Sur demande"
						}
					/>
					<InfoRow
						palette={palette}
						label='Lieu'
						value={location || "—"}
					/>
					<InfoRow
						palette={palette}
						label='Financements'
						value={funding.map((f) => f.badge).join(", ") || "—"}
						last
					/>
				</FormSection>

				<FieldNote palette={palette} icon={Info}>
					Le règlement et les financements (CPF, France Travail,
					OPCO…) se font directement avec le centre.
				</FieldNote>

				{training.description ? (
					<Paragraph palette={palette} title='Programme'>
						{training.description}
					</Paragraph>
				) : null}
				{training.prerequisites ? (
					<Paragraph palette={palette} title='Prérequis'>
						{training.prerequisites}
					</Paragraph>
				) : null}

				{/* Échanges avec le centre, comme la messagerie des candidatures */}
				{isCandidate && messagingBookings.length ? (
					<FormSection
						palette={palette}
						title='Échanges avec le centre'
						footer={
							messagingBookings.some((b) => b.status === "pending")
								? "Vous pourrez écrire au centre dès qu'il aura confirmé votre inscription."
								: null
						}>
						{messagingBookings.map((b, i) => (
							<ChoiceRow
								key={b.id}
								palette={palette}
								icon={MessagesSquare}
								title='Messagerie'
								subtitle={[
									`Discuter avec ${center?.name || "le centre"}`,
									messagingBookings.length > 1 && b.session
										? formatSessionDates(
												b.session.start_date,
												b.session.end_date,
											)
										: null,
								]
									.filter(Boolean)
									.join(" · ")}
								trailing={
									unreadByBooking[b.id] ? (
										<View
											style={{
												minWidth: 22,
												height: 22,
												paddingHorizontal: 6,
												borderRadius: 11,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: palette.tint,
											}}>
											<Text
												style={{
													fontSize: 12,
													fontFamily: "Inter_600SemiBold",
													color: "#FFFFFF",
													fontVariant: ["tabular-nums"],
												}}>
												{unreadByBooking[b.id] > 99
													? "99+"
													: unreadByBooking[b.id]}
											</Text>
										</View>
									) : undefined
								}
								onPress={() =>
									router.push({
										pathname: "/bookingchat",
										params: { id: b.id },
									})
								}
								last={i === messagingBookings.length - 1}
							/>
						))}
					</FormSection>
				) : null}

				{/* Page du centre */}
				{training.center_id ? (
					<FormSection palette={palette} title='Centre de formation'>
						<ChoiceRow
							palette={palette}
							icon={GraduationCap}
							title={center?.name || "Le centre"}
							subtitle='Voir le centre et ses formations'
							onPress={() =>
								router.push({
									pathname: "/centerprofile",
									params: { id: training.center_id },
								})
							}
							last
						/>
					</FormSection>
				) : null}

				{/* Contact du centre */}
				{center?.phone || center?.website ? (
					<FormSection palette={palette} title='Contacter le centre'>
						{center?.phone ? (
							<ChoiceRow
								palette={palette}
								icon={Phone}
								title='Appeler'
								subtitle={center.phone}
								onPress={() =>
									Linking.openURL(
										`tel:${center.phone.replace(/\s/g, "")}`,
									)
								}
								last={!center?.website}
							/>
						) : null}
						{center?.website ? (
							<ChoiceRow
								palette={palette}
								icon={Globe}
								title='Site web'
								subtitle={center.website}
								onPress={() =>
									Linking.openURL(
										/^https?:\/\//.test(center.website)
											? center.website
											: `https://${center.website}`,
									)
								}
								last
							/>
						) : null}
					</FormSection>
				) : null}
			</ScrollView>

			{/* Demande de réservation */}
			<Modal
				visible={!!bookingSession}
				animationType='slide'
				presentationStyle='pageSheet'
				onRequestClose={() => setBookingSession(null)}>
				<KeyboardAvoidingView
					style={{ flex: 1, backgroundColor: palette.background }}
					behavior={Platform.OS === "ios" ? "padding" : undefined}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							paddingHorizontal: 20,
							paddingTop: 20,
							paddingBottom: 12,
						}}>
						<Text
							accessibilityRole='header'
							style={{
								fontSize: 22,
								lineHeight: 28,
								letterSpacing: -0.3,
								fontFamily: "Inter_700Bold",
								color: palette.text,
							}}>
							Réserver
						</Text>
						<Pressable
							onPress={() => setBookingSession(null)}
							hitSlop={10}
							accessibilityRole='button'
							style={({ pressed }) => ({
								opacity: pressed ? 0.5 : 1,
							})}>
							<Text
								style={{
									fontSize: 16,
									fontFamily: "Inter_600SemiBold",
									color: palette.tint,
								}}>
								Annuler
							</Text>
						</Pressable>
					</View>
					<ScrollView
						keyboardShouldPersistTaps='handled'
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingTop: 8,
							paddingBottom: Math.max(insets.bottom, 16) + 16,
							gap: 24,
						}}>
						{bookingSession ? (
							<FormSection palette={palette}>
								<InfoRow
									palette={palette}
									label='Formation'
									value={training.title}
								/>
								<InfoRow
									palette={palette}
									label='Session'
									value={formatSessionDates(
										bookingSession.start_date,
										bookingSession.end_date,
									)}
								/>
								<InfoRow
									palette={palette}
									label='Centre'
									value={center?.name || "—"}
									last
								/>
							</FormSection>
						) : null}

						<FormSection
							palette={palette}
							title='Message au centre'
							footer={
								<FieldNote palette={palette}>
									Facultatif : financement envisagé (CPF,
									France Travail…), questions, disponibilités.
								</FieldNote>
							}>
							<TextInput
								value={message}
								onChangeText={setMessage}
								placeholder='Bonjour, je souhaite…'
								placeholderTextColor={palette.muted}
								multiline
								maxLength={1000}
								style={{
									minHeight: 110,
									padding: 16,
									fontSize: 16,
									lineHeight: 22,
									fontFamily: "Inter_400Regular",
									color: palette.text,
									textAlignVertical: "top",
								}}
							/>
						</FormSection>

						<FieldNote palette={palette} icon={Info}>
							Votre demande est envoyée au centre, qui la confirme
							ou non. Aucun paiement dans l'app : le règlement se
							fait avec le centre.
						</FieldNote>

						{bookError ? (
							<FieldNote palette={palette} tone='danger'>
								{bookError}
							</FieldNote>
						) : null}

						<PrimaryButton
							palette={palette}
							label='Envoyer ma demande'
							onPress={sendBooking}
							loading={sending}
						/>
					</ScrollView>
				</KeyboardAvoidingView>
			</Modal>
		</View>
	);
}
