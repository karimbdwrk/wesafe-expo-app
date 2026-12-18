/**
 * Suivi du règlement d'une inscription à une formation (déclaratif : aucun
 * paiement ne passe par l'app).
 *   • PaymentChip : pastille de statut (« Payé », « Financement en cours »…) ;
 *   • PaymentSummary : statut + moyen / financeur + note du centre ;
 *   • PaymentHistory : historique des changements (training_booking_payment_events) ;
 *   • BookingPaymentSheet : feuille du centre pour modifier le règlement.
 * Chaque modification notifie le candidat (notification + email, en base).
 */
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Wallet } from "lucide-react-native";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormSection,
	PrimaryButton,
	RadioRow,
	RowInput,
} from "@/components/FormKit";
import KeyboardAwareScrollView from "@/components/KeyboardAwareScrollView";
import {
	FUNDING_PAYMENT_STATUSES,
	PAYMENT_METHODS,
	PAYMENT_STATUS,
	PAYMENT_STATUS_ORDER,
	paymentMethodLabel,
} from "@/constants/trainingCatalog";
import { createSupabaseClient } from "@/lib/supabase";

const NOTE_MAX = 500;

const formatDateTime = (iso) => {
	if (!iso) return "";
	const d = new Date(iso);
	return `${d.toLocaleDateString("fr-FR", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	})} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

/** « Réglé par » ou « Financeur » selon le statut. */
const methodCaption = (status) =>
	FUNDING_PAYMENT_STATUSES.includes(status) ? "Financeur" : "Réglé par";

export const PaymentChip = ({ palette, status }) => {
	const s = PAYMENT_STATUS[status] || PAYMENT_STATUS.unpaid;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 4,
				alignSelf: "flex-start",
				paddingHorizontal: 8,
				paddingVertical: 3,
				borderRadius: 999,
				backgroundColor: palette[`${s.tone}20`],
			}}>
			<Wallet size={12} color={palette[s.tone]} />
			<Text
				style={{
					fontSize: 12,
					lineHeight: 16,
					fontFamily: "Inter_600SemiBold",
					color: palette[s.tone],
				}}>
				{s.label}
			</Text>
		</View>
	);
};

/** Statut, moyen de règlement et note du centre. */
export const PaymentSummary = ({ palette, booking, candidate = false }) => {
	const method = paymentMethodLabel(booking?.payment_method, { candidate });
	return (
		<View style={{ gap: 6 }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					flexWrap: "wrap",
					gap: 8,
				}}>
				<PaymentChip palette={palette} status={booking?.payment_status} />
				{method ? (
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{methodCaption(booking.payment_status)} : {method}
					</Text>
				) : null}
			</View>
			{booking?.payment_note ? (
				<Text
					style={{ fontSize: 14, lineHeight: 20, color: palette.text }}>
					{candidate ? "Note du centre : " : "Note : "}
					{booking.payment_note}
				</Text>
			) : null}
		</View>
	);
};

/** Historique des changements de règlement, du plus récent au plus ancien. */
export const PaymentHistory = ({ palette, accessToken, bookingId, candidate }) => {
	const [events, setEvents] = useState(null);

	useEffect(() => {
		let alive = true;
		(async () => {
			const { data, error } = await createSupabaseClient(accessToken)
				.from("training_booking_payment_events")
				.select("id, payment_status, payment_method, note, created_at")
				.eq("booking_id", bookingId)
				.order("created_at", { ascending: false });
			if (!alive) return;
			if (error) {
				console.warn("Historique du règlement :", error.message);
				setEvents([]);
				return;
			}
			setEvents(data || []);
		})();
		return () => {
			alive = false;
		};
	}, [accessToken, bookingId]);

	if (events === null)
		return <ActivityIndicator size='small' color={palette.muted} />;
	if (!events.length)
		return (
			<FieldNote palette={palette}>
				Aucun changement enregistré pour l'instant.
			</FieldNote>
		);

	return (
		<View style={{ gap: 0 }}>
			{events.map((e, i) => {
				const s = PAYMENT_STATUS[e.payment_status] || PAYMENT_STATUS.unpaid;
				const method = paymentMethodLabel(e.payment_method, { candidate });
				const last = i === events.length - 1;
				return (
					<View key={e.id} style={{ flexDirection: "row", gap: 12 }}>
						{/* Frise : point + trait vers l'événement suivant */}
						<View style={{ alignItems: "center", width: 12 }}>
							<View
								style={{
									marginTop: 4,
									width: 10,
									height: 10,
									borderRadius: 5,
									backgroundColor: palette[s.tone],
								}}
							/>
							{!last ? (
								<View
									style={{
										flex: 1,
										width: 2,
										marginVertical: 2,
										backgroundColor: palette.border,
									}}
								/>
							) : null}
						</View>
						<View style={{ flex: 1, gap: 2, paddingBottom: last ? 0 : 14 }}>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{s.label}
								{method ? (
									<Text
										style={{
											fontFamily: "Inter_400Regular",
											color: palette.muted,
										}}>
										{" "}
										· {method}
									</Text>
								) : null}
							</Text>
							{e.note ? (
								<Text
									style={{
										fontSize: 14,
										lineHeight: 20,
										color: palette.text,
									}}>
									{e.note}
								</Text>
							) : null}
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									color: palette.muted,
									fontVariant: ["tabular-nums"],
								}}>
								{formatDateTime(e.created_at)}
							</Text>
						</View>
					</View>
				);
			})}
		</View>
	);
};

/**
 * Feuille du centre : statut, moyen / financeur, note visible du candidat.
 * `booking` : { id, payment_status, payment_method, payment_note }.
 */
export default function BookingPaymentSheet({
	palette,
	accessToken,
	visible,
	booking,
	candidateName,
	onClose,
	onSaved,
}) {
	const insets = useSafeAreaInsets();
	const [status, setStatus] = useState("unpaid");
	const [method, setMethod] = useState(null);
	const [note, setNote] = useState("");
	const [saving, setSaving] = useState(false);
	const [showError, setShowError] = useState(false);

	// Valeurs actuelles à chaque ouverture
	useEffect(() => {
		if (!visible || !booking) return;
		setStatus(booking.payment_status || "unpaid");
		setMethod(booking.payment_method || null);
		setNote(booking.payment_note || "");
		setShowError(false);
	}, [visible, booking]);

	const needsMethod = status !== "unpaid";
	const unchanged =
		booking &&
		status === (booking.payment_status || "unpaid") &&
		(needsMethod ? method : null) === (booking.payment_method || null) &&
		note.trim() === (booking.payment_note || "");

	const save = useCallback(async () => {
		if (!booking) return;
		if (needsMethod && !method) {
			setShowError(true);
			return;
		}
		setSaving(true);
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("training_bookings")
				.update({
					payment_status: status,
					payment_method: needsMethod ? method : null,
					payment_note: note.trim() || null,
				})
				.eq("id", booking.id);
			if (error) throw error;
			toast.success("Règlement mis à jour, le candidat est prévenu");
			onSaved?.();
			onClose?.();
		} catch (e) {
			console.warn("Règlement :", e?.message);
			toast.error(
				(e?.code === "P0001" || e?.code === "42501") && e.message
					? e.message
					: "La mise à jour a échoué",
			);
		} finally {
			setSaving(false);
		}
	}, [accessToken, booking, method, needsMethod, note, onClose, onSaved, status]);

	return (
		<Modal
			visible={visible}
			animationType='slide'
			presentationStyle='pageSheet'
			onRequestClose={onClose}>
			<View style={{ flex: 1, backgroundColor: palette.background }}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						paddingHorizontal: 20,
						paddingTop: 20,
						paddingBottom: 4,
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
						Règlement
					</Text>
					<Pressable
						onPress={onClose}
						hitSlop={10}
						accessibilityRole='button'
						style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette.tint,
							}}>
							Fermer
						</Text>
					</Pressable>
				</View>
				{candidateName ? (
					<Text
						style={{
							paddingHorizontal: 20,
							fontSize: 15,
							lineHeight: 20,
							color: palette.muted,
						}}>
						{candidateName}
					</Text>
				) : null}
				<KeyboardAwareScrollView
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 20,
						paddingBottom: Math.max(insets.bottom, 16) + 16,
						gap: 24,
					}}>
					<FormSection
						palette={palette}
						title='Statut'
						footer='Le candidat reçoit une notification et un email à chaque modification.'>
						{PAYMENT_STATUS_ORDER.map((code, i) => (
							<RadioRow
								key={code}
								palette={palette}
								label={PAYMENT_STATUS[code].label}
								selected={status === code}
								onPress={() => setStatus(code)}
								last={i === PAYMENT_STATUS_ORDER.length - 1}
							/>
						))}
					</FormSection>

					{needsMethod ? (
						<FormSection
							palette={palette}
							title={
								FUNDING_PAYMENT_STATUSES.includes(status)
									? "Financeur"
									: "Réglé par"
							}
							footer={
								showError && !method ? (
									<FieldNote palette={palette} tone='danger'>
										Choisissez qui règle ou finance la formation.
									</FieldNote>
								) : null
							}>
							{PAYMENT_METHODS.map((m, i) => (
								<RadioRow
									key={m.code}
									palette={palette}
									label={m.label}
									selected={method === m.code}
									onPress={() => {
										setMethod(m.code);
										setShowError(false);
									}}
									last={i === PAYMENT_METHODS.length - 1}
								/>
							))}
						</FormSection>
					) : null}

					<FormSection
						palette={palette}
						title='Note pour le candidat'
						footer={`Facultatif · visible du candidat (n° de dossier, échéance, montant restant…). ${note.length}/${NOTE_MAX}`}>
						<View style={{ paddingHorizontal: 16 }}>
							<RowInput
								palette={palette}
								value={note}
								onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
								placeholder='Ex. : dossier OPCO n° 2026-1234'
								multiline
								style={{ minHeight: 88, textAlignVertical: "top" }}
							/>
						</View>
					</FormSection>

					<PrimaryButton
						palette={palette}
						label='Enregistrer et prévenir le candidat'
						onPress={save}
						loading={saving}
						disabled={unchanged}
					/>

					{booking ? (
						<FormSection palette={palette} title='Historique'>
							<View style={{ padding: 16 }}>
								<PaymentHistory
									palette={palette}
									accessToken={accessToken}
									bookingId={booking.id}
								/>
							</View>
						</FormSection>
					) : null}
				</KeyboardAwareScrollView>
			</View>
		</Modal>
	);
}
