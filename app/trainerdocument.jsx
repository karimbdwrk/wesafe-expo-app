/**
 * Un justificatif du formateur (?type=<doc_type>&category=<code>) : pièce
 * d'identité (sans catégorie) ou document exigé pour une spécialité.
 * Statut du document courant, consultation, et envoi d'un nouveau document.
 * Statut « pending » forcé en base ; seul l'admin valide.
 */
import React, { useMemo, useState } from "react";
import { Alert, Keyboard, Pressable, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormRow,
	FormSection,
	RowInput,
} from "@/components/FormKit";
import { BottomActionBar, DocumentStatusHero } from "@/components/DocumentKit";
import {
	CurrentDocumentSection,
	DateRow,
	FilePickerSection,
	documentStatusTexts,
	toISODate,
	todayAndTomorrow,
} from "@/components/TrainingDocKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import {
	TRAINER_DOC_TYPES,
	TRAINING_DOCUMENTS_BUCKET,
	getCurrentTrainerDocument,
	isSharedTrainerDoc,
	trainerSpecialtyLeader,
} from "@/constants/trainingRequirements";
import {
	getTrainingFileUrl,
	uploadTrainingFile,
} from "@/utils/trainingStorage";
import { createSupabaseClient } from "@/lib/supabase";

const { SUPERADMIN_ID } = Constants.expoConfig.extra;

export default function TrainerDocument() {
	const { type, category, categoryLabel } = useLocalSearchParams();
	// Spécialité groupée : pièces rangées sous la catégorie de tête (comme en base)
	const categoryCode = category ? trainerSpecialtyLeader(category) : null;
	// Document commun à toutes les spécialités : enregistré sans catégorie
	const shared = isSharedTrainerDoc(type);
	const docCategory = shared ? null : categoryCode;
	const router = useRouter();
	const { user, accessToken, userProfile, userTrainer, refreshUser } =
		useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const def = TRAINER_DOC_TYPES[type];
	const current = useMemo(
		() =>
			getCurrentTrainerDocument(
				userTrainer?.trainer_documents || [],
				type,
				categoryCode,
			),
		[userTrainer, type, categoryCode],
	);

	const [file, setFile] = useState(null);
	const [number, setNumber] = useState("");
	const [issuedAt, setIssuedAt] = useState(null);
	const [expiresAt, setExpiresAt] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const [error, setError] = useState("");

	if (!def || !userTrainer) {
		return (
			<View style={{ flex: 1, backgroundColor: palette.background }} />
		);
	}

	const expiredConsequence = shared
		? "les spécialités qui l'exigent sont suspendues tant qu'il n'est pas renouvelé."
		: categoryCode
		? "votre vérification pour cette spécialité est suspendue tant qu'il n'est pas renouvelé."
		: "vos vérifications sont suspendues tant qu'elle n'est pas renouvelée.";

	// Formulaire visible : aucun document, refusé, expiré, ou renouvellement demandé
	const showForm =
		!current ||
		current.status === "rejected" ||
		current.status === "expired" ||
		(current.status === "verified" && renewing);

	// ─── Validation ──────────────────────────────────────────────
	const { today, tomorrow } = todayAndTomorrow();
	let dateError = "";
	if (def.needsIssuedAt && issuedAt && issuedAt > new Date())
		dateError = "La date d'obtention ne peut pas être dans le futur.";
	if (def.needsExpiresAt && expiresAt && expiresAt <= today)
		dateError = "La date de fin de validité doit être dans le futur.";
	// Carte CNAPS : uniquement les 7 derniers chiffres
	const numberDigits = def.numberDigits || null;
	const numberLeft = numberDigits ? numberDigits - number.length : 0;
	const numberOk = numberDigits
		? numberLeft === 0
		: number.trim().length > 0;
	const canSubmit =
		!!file &&
		(!def.needsNumber || numberOk) &&
		(!def.needsIssuedAt || !!issuedAt) &&
		(!def.needsExpiresAt || !!expiresAt) &&
		!dateError;

	// ─── Actions ─────────────────────────────────────────────────
	const openCurrent = async () => {
		try {
			const url = await getTrainingFileUrl(
				accessToken,
				current.file_path,
			);
			await WebBrowser.openBrowserAsync(url);
		} catch (e) {
			console.error("Ouverture du document :", e);
			toast.error("Impossible d'ouvrir le document");
		}
	};

	// Remplacer un document encore en attente : on retire l'envoi précédent
	const replacePending = () => {
		Alert.alert(
			"Remplacer le document ?",
			"Le document en attente sera retiré et remplacé par le nouveau.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Remplacer",
					style: "destructive",
					onPress: async () => {
						try {
							const supabase = createSupabaseClient(accessToken);
							const { error: delError } = await supabase
								.from("trainer_documents")
								.delete()
								.eq("id", current.id);
							if (delError) throw delError;
							await supabase.storage
								.from(TRAINING_DOCUMENTS_BUCKET)
								.remove([current.file_path]);
							await refreshUser();
						} catch (e) {
							console.error("Remplacement :", e);
							toast.error("Impossible de retirer le document");
						}
					},
				},
			],
		);
	};

	// Nouvel envoi pour une spécialité refusée ou expirée → nouvelle demande
	const requestCategoryReview = async (supabase) => {
		const statusRow = (userTrainer.trainer_category_status || []).find(
			(s) => s.category_code === categoryCode,
		);
		if (!statusRow) {
			const { error: e } = await supabase
				.from("trainer_category_status")
				.insert({ trainer_id: user.id, category_code: categoryCode });
			if (e) throw e;
		} else if (["rejected", "expired"].includes(statusRow.status)) {
			const { error: e } = await supabase
				.from("trainer_category_status")
				.update({ status: "pending" })
				.eq("trainer_id", user.id)
				.eq("category_code", categoryCode);
			if (e) throw e;
		}
	};

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		try {
			const path = await uploadTrainingFile({
				accessToken,
				folder: "trainers",
				ownerId: user.id,
				prefix: docCategory ? `${docCategory}_${type}` : type,
				file,
			});
			const supabase = createSupabaseClient(accessToken);
			const { error: insertError } = await supabase
				.from("trainer_documents")
				.insert({
					trainer_id: user.id,
					category_code: docCategory,
					doc_type: type,
					file_path: path,
					number: def.needsNumber ? number.trim() : null,
					issued_at: issuedAt ? toISODate(issuedAt) : null,
					expires_at: expiresAt ? toISODate(expiresAt) : null,
				});
			if (insertError) throw insertError;

			if (categoryCode) await requestCategoryReview(supabase);

			// Prévenir l'admin (non bloquant)
			try {
				const name = [userProfile?.firstname, userProfile?.lastname]
					.filter(Boolean)
					.join(" ");
				await supabase.from("notifications").insert({
					recipient_id: SUPERADMIN_ID,
					actor_id: user.id,
					type: "document_created",
					title: "Nouveau document formateur à vérifier",
					body: `${name || "Formateur"} — ${def.label}${
						categoryLabel ? ` (${categoryLabel})` : ""
					}`,
					entity_type: "trainer",
					entity_id: user.id,
				});
			} catch (e) {
				console.warn("Notification admin non envoyée :", e);
			}

			await refreshUser();
			toast.success("Document envoyé", {
				description: "Il sera vérifié par notre équipe.",
			});
			router.back();
		} catch (e) {
			console.error("Envoi du document formateur :", e);
			setError(
				"L'envoi a échoué. Vérifiez votre connexion puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const hasDates = def.needsIssuedAt || def.needsExpiresAt;

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: def.shortLabel }} />
			<KeyboardAvoidingContainer>
				<KeyboardAwareScrollView
					showsVerticalScrollIndicator={false}
					keyboardDismissMode='interactive'
					contentContainerStyle={{
						flexGrow: 1,
						paddingHorizontal: 20,
						paddingTop: 24,
						paddingBottom: 32,
					}}>
					{/* Toucher en dehors d'un champ ferme le clavier */}
					<Pressable
						onPress={Keyboard.dismiss}
						accessible={false}
						style={{ flexGrow: 1, gap: 28 }}>
						{current ? (
							<DocumentStatusHero
								palette={palette}
								status={current.status}
								texts={documentStatusTexts(current, expiredConsequence)}
							/>
						) : (
							<View style={{ gap: 6 }}>
								{categoryLabel || shared ? (
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											letterSpacing: 0.2,
											fontFamily: "Inter_600SemiBold",
											color: palette.tint,
										}}>
										{shared ? "Toutes vos spécialités" : categoryLabel}
									</Text>
								) : null}
								<Text
									accessibilityRole='header'
									style={{
										fontSize: 22,
										lineHeight: 28,
										letterSpacing: -0.3,
										fontFamily: "Inter_700Bold",
										color: palette.text,
									}}>
									{def.label}
								</Text>
								<Text
									style={{
										fontSize: 15,
										lineHeight: 21,
										color: palette.muted,
									}}>
									{def.description}
								</Text>
							</View>
						)}

						{current ? (
							<CurrentDocumentSection
								palette={palette}
								doc={current}
								renewing={renewing}
								onOpen={openCurrent}
								onReplace={replacePending}
								onRenew={() => setRenewing(true)}
							/>
						) : null}

						{showForm ? (
							<>
								<FilePickerSection
									palette={palette}
									title={current ? "Nouveau document" : "Document"}
									file={file}
									onChange={setFile}
								/>

								{def.needsNumber || hasDates ? (
									<FormSection
										palette={palette}
										title='Informations'
										footer={
											dateError ? (
												<FieldNote
													palette={palette}
													tone='danger'>
													{dateError}
												</FieldNote>
											) : numberDigits && number.length > 0 && numberLeft > 0 ? (
												<FieldNote
													palette={palette}
													tone='warning'>
													{`${numberLeft} chiffre${numberLeft > 1 ? "s" : ""} restant${numberLeft > 1 ? "s" : ""}`}
												</FieldNote>
											) : numberDigits && numberLeft === 0 ? (
												<FieldNote
													palette={palette}
													tone='success'>
													Numéro complet
												</FieldNote>
											) : numberDigits ? (
												<FieldNote palette={palette}>
													{`Les ${numberDigits} derniers chiffres du numéro inscrit sur votre carte.`}
												</FieldNote>
											) : null
										}>
										{def.needsNumber ? (
											<FormRow
												palette={palette}
												label='Numéro'
												required
												last={!hasDates}>
												{numberDigits ? (
													<RowInput
														palette={palette}
														value={number}
														onChangeText={(t) =>
															setNumber(
																t
																	.replace(/\D/g, "")
																	.slice(0, numberDigits),
															)
														}
														keyboardType='number-pad'
														maxLength={numberDigits}
														placeholder={`${numberDigits} derniers chiffres`}
														accessibilityLabel={`Numéro de carte, ${numberDigits} derniers chiffres`}
														style={{
															fontVariant: ["tabular-nums"],
														}}
													/>
												) : (
													<RowInput
														palette={palette}
														value={number}
														onChangeText={setNumber}
														placeholder='Numéro de la carte'
														autoCapitalize='characters'
														autoCorrect={false}
													/>
												)}
											</FormRow>
										) : null}
										{def.needsIssuedAt ? (
											<DateRow
												palette={palette}
												isDark={isDark}
												label="Date d'obtention"
												value={issuedAt}
												onChange={setIssuedAt}
												maximumDate={new Date()}
												last={!def.needsExpiresAt}
											/>
										) : null}
										{def.needsExpiresAt ? (
											<DateRow
												palette={palette}
												isDark={isDark}
												label="Valable jusqu'au"
												value={expiresAt}
												onChange={setExpiresAt}
												minimumDate={tomorrow}
												last
											/>
										) : null}
									</FormSection>
								) : null}

								{error ? (
									<FieldNote palette={palette} tone='danger'>
										{error}
									</FieldNote>
								) : null}
							</>
						) : null}
					</Pressable>
				</KeyboardAwareScrollView>

				{showForm ? (
					<BottomActionBar
						palette={palette}
						label='Envoyer le document'
						onPress={handleSubmit}
						disabled={!canSubmit}
						loading={submitting}
					/>
				) : null}
			</KeyboardAvoidingContainer>
		</View>
	);
}
