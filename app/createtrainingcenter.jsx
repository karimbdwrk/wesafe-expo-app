/**
 * Inscription d'un centre de formation (rôle « center », exclusif).
 * Crée la ligne training_centers (statut « pending », forcé en base) puis
 * renvoie vers l'accueil, qui guide vers l'envoi des 4 documents légaux.
 * Avec ?edit=1 (depuis Mon centre) : modification des informations du centre,
 * comme updatecompany pour les entreprises. SIRET et NDA ne se modifient plus
 * une fois le centre vérifié (ils ont servi à la vérification).
 */
import React, { useState } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import Constants from "expo-constants";
import { toast } from "sonner-native";
import { Check } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	FormSection,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar } from "@/components/DocumentKit";
import AddressField, { addressFromRow } from "@/components/AddressField";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";

const { SUPERADMIN_ID } = Constants.expoConfig.extra;

const digitsOnly = (v) => v.replace(/\D/g, "");

/** 123 456 789 00012 */
const formatSiret = (raw) =>
	[raw.slice(0, 3), raw.slice(3, 6), raw.slice(6, 9), raw.slice(9, 14)]
		.filter(Boolean)
		.join(" ");

/** 11 75 12345 67 (format usuel du numéro de déclaration d'activité) */
const formatNda = (raw) =>
	[raw.slice(0, 2), raw.slice(2, 4), raw.slice(4, 9), raw.slice(9, 11)]
		.filter(Boolean)
		.join(" ");

export default function CreateTrainingCenter() {
	const router = useRouter();
	const { user, accessToken, refreshUser, userTrainingCenter } = useAuth();
	const { edit } = useLocalSearchParams();
	const center = edit ? userTrainingCenter : null;
	const isEdit = !!center;
	// Identifiants légaux figés une fois le centre vérifié
	const legalLocked = isEdit && center.status === "verified";
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [name, setName] = useState(center?.name || "");
	const [description, setDescription] = useState(center?.description || "");
	const [phone, setPhone] = useState(center?.phone || "");
	const [website, setWebsite] = useState(center?.website || "");
	const [siret, setSiret] = useState(center?.siret || "");
	const [nda, setNda] = useState(center?.nda_number || "");

	const [address, setAddress] = useState(() => addressFromRow(center));
	const [complement, setComplement] = useState(
		center?.address_complement || "",
	);

	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");

	const siretOk = siret.length === 14;
	const ndaOk = nda.length === 11;
	const canSubmit = name.trim().length > 0 && siretOk && ndaOk && !!address;

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		try {
			const supabase = createSupabaseClient(accessToken);

			if (isEdit) {
				const changes = {
					name: name.trim(),
					description: description.trim() || null,
					phone: phone.trim() || null,
					website: website.trim() || null,
					street: address.street,
					address_complement: complement.trim() || null,
					postcode: address.postcode,
					city: address.city,
					department_code: address.department_code,
					latitude: address.latitude,
					longitude: address.longitude,
				};
				if (!legalLocked) {
					changes.siret = siret;
					changes.nda_number = nda;
				}
				const { error: updateError } = await supabase
					.from("training_centers")
					.update(changes)
					.eq("id", user.id);
				if (updateError) throw updateError;
				await refreshUser();
				toast.success("Informations enregistrées");
				router.back();
				return;
			}

			const { error: insertError } = await supabase
				.from("training_centers")
				.insert({
					id: user.id,
					name: name.trim(),
					description: description.trim() || null,
					email: user.email,
					phone: phone.trim() || null,
					website: website.trim() || null,
					siret,
					nda_number: nda,
					street: address.street,
					address_complement: complement.trim() || null,
					postcode: address.postcode,
					city: address.city,
					department_code: address.department_code,
					latitude: address.latitude,
					longitude: address.longitude,
				});
			if (insertError) throw insertError;

			// Prévenir l'admin d'un nouveau centre à vérifier (non bloquant)
			try {
				await supabase.from("notifications").insert({
					recipient_id: SUPERADMIN_ID,
					actor_id: user.id,
					type: "training_center_created",
					title: "Nouveau centre de formation à vérifier",
					body: name.trim(),
					entity_type: "training_center",
					entity_id: user.id,
				});
			} catch (e) {
				console.warn("Notification admin non envoyée :", e);
			}

			// Email de bienvenue (non bloquant) : le centre est lu côté serveur via la session
			supabase.functions
				.invoke("send-center-welcome-email")
				.catch((e) => console.warn("Email de bienvenue non envoyé :", e));

			await refreshUser();
			toast.success("Centre créé", {
				description: "Ajoutez maintenant vos documents légaux.",
			});
			router.replace("/tabs/(tabs)");
		} catch (e) {
			console.error(isEdit ? "Modification du centre :" : "Création du centre :", e);
			setError(
				e?.message?.includes("déjà")
					? e.message
					: isEdit
						? "Impossible d'enregistrer les modifications. Vérifiez vos informations puis réessayez."
						: "Impossible de créer le centre. Vérifiez vos informations puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<KeyboardAvoidingContainer
			style={{ backgroundColor: palette.background }}>
			{isEdit ? (
				<Stack.Screen options={{ headerTitle: "Informations du centre" }} />
			) : null}
			<KeyboardAwareScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: 32,
					gap: 28,
				}}>
				<View style={{ gap: 6 }}>
					<Text
						accessibilityRole='header'
						style={{
							fontSize: 28,
							lineHeight: 33,
							letterSpacing: -0.6,
							fontFamily: "Inter_700Bold",
							color: palette.text,
						}}>
						{isEdit ? "Informations du centre" : "Votre centre de formation"}
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
						}}>
						{isEdit
							? "Ces informations apparaissent sur vos formations et sur la page de votre centre."
							: "Ces informations apparaîtront sur vos formations. Notre équipe vérifie chaque centre avant publication."}
					</Text>
				</View>

				<FormSection palette={palette} title='Centre'>
					<FormRow palette={palette} label='Nom' required>
						<RowInput
							palette={palette}
							value={name}
							onChangeText={setName}
							placeholder='Nom du centre'
							autoCapitalize='words'
							returnKeyType='next'
						/>
					</FormRow>
					<FormRow palette={palette} label='Téléphone'>
						<RowInput
							palette={palette}
							value={phone}
							onChangeText={setPhone}
							placeholder='01 23 45 67 89'
							keyboardType='phone-pad'
						/>
					</FormRow>
					<FormRow palette={palette} label='Site web' last>
						<RowInput
							palette={palette}
							value={website}
							onChangeText={setWebsite}
							placeholder='www.moncentre.fr'
							autoCapitalize='none'
							keyboardType='url'
						/>
					</FormRow>
				</FormSection>

				<FormSection
					palette={palette}
					title='Présentation'
					footer={
						<FieldNote palette={palette}>
							Spécialités, agréments, installations… Visible par
							les candidats.
						</FieldNote>
					}>
					<RowInput
						palette={palette}
						value={description}
						onChangeText={setDescription}
						placeholder='Présentez votre centre en quelques lignes'
						multiline
						textAlignVertical='top'
						style={{
							minHeight: 110,
							paddingHorizontal: 16,
							paddingTop: 14,
						}}
					/>
				</FormSection>

				<FormSection
					palette={palette}
					title='Identifiants légaux'
					footer={
						<FieldNote palette={palette}>
							{legalLocked
								? "Votre centre est vérifié avec ces identifiants. Pour les modifier, écrivez à support@wesafeapp.fr."
								: "Le numéro de déclaration d'activité (NDA) figure sur le récépissé délivré par la DREETS."}
						</FieldNote>
					}>
					<FormRow palette={palette} label='SIRET' required>
						<RowInput
							palette={palette}
							value={formatSiret(siret)}
							onChangeText={(v) =>
								setSiret(digitsOnly(v).slice(0, 14))
							}
							editable={!legalLocked}
							placeholder='14 chiffres'
							keyboardType='number-pad'
							style={{
								fontVariant: ["tabular-nums"],
								color: legalLocked ? palette.muted : palette.text,
							}}
						/>
						{siretOk ? (
							<Check
								size={18}
								color={palette.success}
								strokeWidth={2.5}
							/>
						) : null}
					</FormRow>
					<FormRow palette={palette} label='NDA' required last>
						<RowInput
							palette={palette}
							value={formatNda(nda)}
							onChangeText={(v) =>
								setNda(digitsOnly(v).slice(0, 11))
							}
							editable={!legalLocked}
							placeholder='11 chiffres'
							keyboardType='number-pad'
							style={{
								fontVariant: ["tabular-nums"],
								color: legalLocked ? palette.muted : palette.text,
							}}
						/>
						{ndaOk ? (
							<Check
								size={18}
								color={palette.success}
								strokeWidth={2.5}
							/>
						) : null}
					</FormRow>
				</FormSection>

				<FormSection palette={palette} title='Adresse du centre'>
					<AddressField
						palette={palette}
						value={address}
						onChange={setAddress}
						required
						complement={complement}
						onComplementChange={setComplement}
					/>
				</FormSection>

				{error ? (
					<FieldNote palette={palette} tone='danger'>
						{error}
					</FieldNote>
				) : null}
			</KeyboardAwareScrollView>

			<BottomActionBar
				palette={palette}
				note={
					canSubmit
						? null
						: "Nom, SIRET, NDA et adresse sont obligatoires."
				}
				label={isEdit ? "Enregistrer" : "Créer mon centre"}
				onPress={handleSubmit}
				disabled={!canSubmit}
				loading={submitting}
			/>
		</KeyboardAvoidingContainer>
	);
}
