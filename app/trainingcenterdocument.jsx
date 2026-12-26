/**
 * Un document légal du centre (?type=nda|kbis|urssaf|rc_pro) :
 * statut du document courant, consultation, et envoi d'un nouveau document
 * (photo, photothèque ou PDF) avec ses dates. Statut « pending » forcé en base.
 */
import React, { useMemo, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import { toast } from "sonner-native";

import { Text } from "@/components/ui/text";
import { FieldNote, FormSection } from "@/components/FormKit";
import { BottomActionBar, DocumentStatusHero } from "@/components/DocumentKit";
import {
	CurrentDocumentSection,
	DateRow,
	FilePickerSection,
	documentStatusTexts,
	monthsAgo,
	toISODate,
	todayAndTomorrow,
} from "@/components/TrainingDocKit";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import {
	TRAINING_DOCUMENTS_BUCKET,
	getCenterDocument,
	getCurrentCenterDocument,
} from "@/constants/trainingRequirements";
import {
	getTrainingFileUrl,
	uploadTrainingFile,
} from "@/utils/trainingStorage";
import { createSupabaseClient } from "@/lib/supabase";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const { SUPERADMIN_ID } = Constants.expoConfig.extra;

const EXPIRED_CONSEQUENCE =
	"vos formations ne sont plus visibles tant qu'il n'est pas renouvelé.";

function TrainingCenterDocument() {
	const { type } = useLocalSearchParams();
	const router = useRouter();
	const { user, accessToken, userTrainingCenter, refreshUser } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const def = getCenterDocument(type);
	const current = useMemo(
		() =>
			getCurrentCenterDocument(
				userTrainingCenter?.training_center_documents || [],
				type,
			),
		[userTrainingCenter, type],
	);

	const [file, setFile] = useState(null);
	const [issuedAt, setIssuedAt] = useState(null);
	const [expiresAt, setExpiresAt] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const [error, setError] = useState("");

	if (!def) {
		return (
			<View style={{ flex: 1, backgroundColor: palette.background }} />
		);
	}

	// Formulaire visible : aucun document, refusé, expiré, ou renouvellement demandé
	const showForm =
		!current ||
		current.status === "rejected" ||
		current.status === "expired" ||
		(current.status === "verified" && renewing);

	// ─── Validation ──────────────────────────────────────────────
	const { today, tomorrow } = todayAndTomorrow();
	let dateError = "";
	if (def.needsIssuedAt && issuedAt) {
		if (issuedAt > new Date())
			dateError = "La date d'émission ne peut pas être dans le futur.";
		else if (type === "urssaf" && issuedAt < monthsAgo(6))
			dateError = "L'attestation URSSAF doit dater de moins de 6 mois.";
		else if (type === "kbis" && issuedAt < monthsAgo(3))
			dateError = "L'extrait K-BIS doit dater de moins de 3 mois.";
	}
	if (def.needsExpiresAt && expiresAt && expiresAt <= today) {
		dateError = "La date de fin de validité doit être dans le futur.";
	}
	const canSubmit =
		!!file &&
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
								.from("training_center_documents")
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

	const handleSubmit = async () => {
		if (!canSubmit || submitting) return;
		setSubmitting(true);
		setError("");
		try {
			const path = await uploadTrainingFile({
				accessToken,
				folder: "centers",
				ownerId: user.id,
				prefix: type,
				file,
			});
			const supabase = createSupabaseClient(accessToken);
			const { error: insertError } = await supabase
				.from("training_center_documents")
				.insert({
					center_id: user.id,
					type,
					file_path: path,
					issued_at: issuedAt ? toISODate(issuedAt) : null,
					expires_at: expiresAt ? toISODate(expiresAt) : null,
				});
			if (insertError) throw insertError;

			// Prévenir l'admin (non bloquant)
			try {
				await supabase.from("notifications").insert({
					recipient_id: SUPERADMIN_ID,
					actor_id: user.id,
					type: "document_created",
					title: "Nouveau document à vérifier",
					body: `${userTrainingCenter?.name || "Centre de formation"} — ${def.label}`,
					entity_type: "training_center",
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
			console.error("Envoi du document :", e);
			setError(
				"L'envoi a échoué. Vérifiez votre connexion puis réessayez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerTitle: def.shortLabel }} />
			<ScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 24,
					paddingBottom: 32,
					gap: 28,
				}}>
				{current ? (
					<DocumentStatusHero
						palette={palette}
						status={current.status}
						texts={documentStatusTexts(
							current,
							EXPIRED_CONSEQUENCE,
						)}
					/>
				) : (
					<View style={{ gap: 6 }}>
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

				{/* Document actuel */}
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

						{def.needsIssuedAt || def.needsExpiresAt ? (
							<FormSection
								palette={palette}
								title='Dates'
								footer={
									dateError ? (
										<FieldNote
											palette={palette}
											tone='danger'>
											{dateError}
										</FieldNote>
									) : type === "urssaf" ? (
										<FieldNote palette={palette}>
											L'attestation est valable 6 mois à
											partir de sa date d'émission.
										</FieldNote>
									) : null
								}>
								{def.needsIssuedAt ? (
									<DateRow
										palette={palette}
										isDark={isDark}
										label="Date d'émission"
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
			</ScrollView>

			{showForm ? (
				<BottomActionBar
					palette={palette}
					label='Envoyer le document'
					onPress={handleSubmit}
					disabled={!canSubmit}
					loading={submitting}
				/>
			) : null}
		</View>
	);
}

// Fichier enregistré : protégé (rien à protéger avant le premier envoi)
export default withSensitiveGate(TrainingCenterDocument, {
	enabled: (auth) =>
		(auth.userTrainingCenter?.training_center_documents || []).length > 0,
	title: "Document protégé",
	message: "Déverrouillez pour afficher ce document du centre.",
	prompt: "Afficher vos documents",
});
