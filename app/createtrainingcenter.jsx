/**
 * Inscription d'un centre de formation (rôle « center », exclusif).
 * Crée la ligne training_centers (statut « pending », forcé en base) puis
 * renvoie vers l'accueil, qui guide vers l'envoi des 4 documents légaux.
 */
import React, { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	View,
} from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { toast } from "sonner-native";
import { Check, MapPin, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	FormSection,
	Hairline,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar } from "@/components/DocumentKit";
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
	const { user, accessToken, refreshUser } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [phone, setPhone] = useState("");
	const [website, setWebsite] = useState("");
	const [siret, setSiret] = useState("");
	const [nda, setNda] = useState("");

	const [addrQuery, setAddrQuery] = useState("");
	const [addrResults, setAddrResults] = useState([]);
	const [addrLoading, setAddrLoading] = useState(false);
	const [address, setAddress] = useState(null);

	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");
	const searchTimer = useRef(null);

	// Recherche d'adresse (api-adresse.data.gouv.fr), avec un léger délai de frappe
	useEffect(() => {
		clearTimeout(searchTimer.current);
		if (address || addrQuery.trim().length < 3) {
			setAddrResults([]);
			return;
		}
		searchTimer.current = setTimeout(async () => {
			setAddrLoading(true);
			try {
				const res = await fetch(
					`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(addrQuery)}&limit=5`,
				);
				const data = await res.json();
				setAddrResults(
					(data.features || []).map((item) => {
						const ctx = (item.properties.context || "").split(", ");
						return {
							label: item.properties.label,
							street: item.properties.name,
							city: item.properties.city,
							postcode: item.properties.postcode,
							department_code: ctx[0] || null,
							latitude: item.geometry?.coordinates?.[1] ?? null,
							longitude: item.geometry?.coordinates?.[0] ?? null,
						};
					}),
				);
			} catch {
				setAddrResults([]);
			} finally {
				setAddrLoading(false);
			}
		}, 300);
		return () => clearTimeout(searchTimer.current);
	}, [addrQuery, address]);

	const siretOk = siret.length === 14;
	const ndaOk = nda.length === 11;
	const canSubmit = name.trim().length > 0 && siretOk && ndaOk && !!address;

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		try {
			const supabase = createSupabaseClient(accessToken);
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

			await refreshUser();
			toast.success("Centre créé", {
				description: "Ajoutez maintenant vos documents légaux.",
			});
			router.replace("/tabs/(tabs)");
		} catch (e) {
			console.error("Création du centre :", e);
			setError(
				e?.message?.includes("déjà")
					? e.message
					: "Impossible de créer le centre. Vérifiez vos informations puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<KeyboardAvoidingView
			style={{ flex: 1, backgroundColor: palette.background }}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
			keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
			<ScrollView
				keyboardShouldPersistTaps='handled'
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
						Votre centre de formation
					</Text>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
						}}>
						Ces informations apparaîtront sur vos formations. Notre
						équipe vérifie chaque centre avant publication.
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
							Le numéro de déclaration d'activité (NDA) figure sur
							le récépissé délivré par la DREETS.
						</FieldNote>
					}>
					<FormRow palette={palette} label='SIRET' required>
						<RowInput
							palette={palette}
							value={formatSiret(siret)}
							onChangeText={(v) =>
								setSiret(digitsOnly(v).slice(0, 14))
							}
							placeholder='14 chiffres'
							keyboardType='number-pad'
							style={{ fontVariant: ["tabular-nums"] }}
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
							placeholder='11 chiffres'
							keyboardType='number-pad'
							style={{ fontVariant: ["tabular-nums"] }}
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
					{address ? (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								minHeight: 56,
								paddingHorizontal: 16,
								paddingVertical: 10,
							}}>
							<MapPin size={18} color={palette.tint} />
							<Text
								style={{
									flex: 1,
									fontSize: 16,
									lineHeight: 21,
									color: palette.text,
								}}>
								{address.label}
							</Text>
							<Pressable
								onPress={() => {
									setAddress(null);
									setAddrQuery("");
								}}
								hitSlop={10}
								accessibilityRole='button'
								accessibilityLabel="Changer d'adresse">
								<X size={18} color={palette.muted} />
							</Pressable>
						</View>
					) : (
						<>
							<FormRow
								palette={palette}
								label='Adresse'
								required
								last={!addrResults.length}>
								<RowInput
									palette={palette}
									value={addrQuery}
									onChangeText={setAddrQuery}
									placeholder='Numéro, rue, ville'
									autoCorrect={false}
								/>
								{addrLoading ? (
									<ActivityIndicator
										size='small'
										color={palette.muted}
									/>
								) : null}
							</FormRow>
							{addrResults.map((r, i) => (
								<View key={`${r.label}-${i}`}>
									<Pressable
										onPress={() => {
											setAddress(r);
											setAddrResults([]);
										}}
										accessibilityRole='button'
										style={({ pressed }) => ({
											backgroundColor: pressed
												? palette.muted20
												: "transparent",
										})}>
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 12,
												minHeight: 48,
												paddingHorizontal: 16,
											}}>
											<MapPin
												size={16}
												color={palette.muted}
											/>
											<Text
												numberOfLines={1}
												style={{
													flex: 1,
													fontSize: 15,
													lineHeight: 20,
													color: palette.text,
												}}>
												{r.label}
											</Text>
										</View>
									</Pressable>
									{i < addrResults.length - 1 && (
										<Hairline
											palette={palette}
											inset={16 + 16 + 12}
										/>
									)}
								</View>
							))}
						</>
					)}
				</FormSection>

				{error ? (
					<FieldNote palette={palette} tone='danger'>
						{error}
					</FieldNote>
				) : null}
			</ScrollView>

			<BottomActionBar
				palette={palette}
				note={
					canSubmit
						? null
						: "Nom, SIRET, NDA et adresse sont obligatoires."
				}
				label='Créer mon centre'
				onPress={handleSubmit}
				disabled={!canSubmit}
				loading={submitting}
			/>
		</KeyboardAvoidingView>
	);
}
