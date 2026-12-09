/**
 * Un document légal du centre (?type=nda|kbis|urssaf|rc_pro) :
 * statut du document courant, consultation, et envoi d'un nouveau document
 * (photo, photothèque ou PDF) avec ses dates. Statut « pending » forcé en base.
 */
import React, { useMemo, useState } from "react";
import {
	Alert,
	Image,
	Platform,
	Pressable,
	ScrollView,
	View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import DateTimePicker, {
	DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import Constants from "expo-constants";
import { toast } from "sonner-native";
import {
	Camera,
	Eye,
	FileText,
	Images,
	RefreshCw,
	Upload,
	X,
} from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
	FieldNote,
	FormSection,
	Hairline,
	PickerRow,
} from "@/components/FormKit";
import {
	BottomActionBar,
	ChoiceRow,
	DocumentStatusHero,
} from "@/components/DocumentKit";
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

const { SUPERADMIN_ID } = Constants.expoConfig.extra;

const toISODate = (d) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
		d.getDate(),
	).padStart(2, "0")}`;

const longDate = (d) =>
	d
		? d.toLocaleDateString("fr-FR", {
				day: "numeric",
				month: "long",
				year: "numeric",
			})
		: "";

const monthsAgo = (n) => {
	const d = new Date();
	d.setMonth(d.getMonth() - n);
	d.setHours(0, 0, 0, 0);
	return d;
};

/** Ligne de date : sélecteur compact natif sur iOS, boîte de dialogue sur Android. */
const DateRow = ({
	palette,
	isDark,
	label,
	value,
	onChange,
	minimumDate,
	maximumDate,
	last,
}) => {
	if (Platform.OS === "ios") {
		// Pas encore de date : ligne « Choisir » (le sélecteur compact afficherait
		// une date par défaut qui n'est pas réellement choisie).
		if (!value) {
			const fallback = minimumDate || maximumDate || new Date();
			return (
				<PickerRow
					palette={palette}
					label={label}
					value=''
					placeholder='Choisir'
					last={last}
					onPress={() => onChange(fallback)}
				/>
			);
		}
		return (
			<View>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 52,
						paddingHorizontal: 16,
					}}>
					<Text
						style={{
							flex: 1,
							fontSize: 16,
							lineHeight: 21,
							color: palette.text,
						}}>
						{label}
					</Text>
					<DateTimePicker
						value={value || new Date()}
						mode='date'
						display='compact'
						locale='fr-FR'
						minimumDate={minimumDate}
						maximumDate={maximumDate}
						themeVariant={isDark ? "dark" : "light"}
						accentColor={palette.tint}
						onChange={(_, d) => d && onChange(d)}
					/>
				</View>
				{!last && <Hairline palette={palette} />}
			</View>
		);
	}
	return (
		<PickerRow
			palette={palette}
			label={label}
			value={value ? longDate(value) : ""}
			placeholder='Choisir'
			last={last}
			onPress={() =>
				DateTimePickerAndroid.open({
					value: value || new Date(),
					mode: "date",
					minimumDate,
					maximumDate,
					onChange: (event, d) => {
						if (event.type === "set" && d) onChange(d);
					},
				})
			}
		/>
	);
};

const STATUS_TEXTS = (doc) => ({
	pending: {
		title: "En cours de vérification",
		description:
			"Notre équipe vérifie votre document. Vous serez prévenu dès qu'il sera traité.",
	},
	verified: {
		title: "Document vérifié",
		description: doc?.expires_at
			? `Valable jusqu'au ${longDate(new Date(doc.expires_at))}. Vous pourrez le renouveler avant son échéance.`
			: "Ce document est validé, vous n'avez rien à faire.",
	},
	rejected: {
		title: "Document refusé",
		description:
			doc?.rejection_reason ||
			"Ce document n'a pas pu être validé. Envoyez une nouvelle version.",
	},
	expired: {
		title: "Document expiré",
		description:
			"Envoyez une version à jour : vos formations ne sont plus visibles tant qu'il n'est pas renouvelé.",
	},
});

export default function TrainingCenterDocument() {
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

	// ─── Choix du fichier ────────────────────────────────────────
	const takePhoto = async () => {
		const { status } = await ImagePicker.requestCameraPermissionsAsync();
		if (status !== "granted") {
			Alert.alert(
				"Accès à l'appareil photo",
				"Autorisez l'appareil photo dans les réglages pour photographier votre document.",
			);
			return;
		}
		const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
		if (!res.canceled && res.assets?.[0])
			setFile({ ...res.assets[0], kind: "image" });
	};

	const pickPhoto = async () => {
		const res = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.8,
		});
		if (!res.canceled && res.assets?.[0])
			setFile({ ...res.assets[0], kind: "image" });
	};

	const pickPdf = async () => {
		const res = await DocumentPicker.getDocumentAsync({
			type: ["application/pdf"],
			copyToCacheDirectory: true,
		});
		if (!res.canceled && res.assets?.[0])
			setFile({ ...res.assets[0], kind: "pdf" });
	};

	// ─── Validation ──────────────────────────────────────────────
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	const tomorrow = new Date(today);
	tomorrow.setDate(today.getDate() + 1);
	let dateError = "";
	if (def.needsIssuedAt && issuedAt) {
		if (issuedAt > new Date())
			dateError = "La date d'émission ne peut pas être dans le futur.";
		else if (type === "urssaf" && issuedAt < monthsAgo(6))
			dateError = "L'attestation URSSAF doit dater de moins de 6 mois.";
		else if (type === "kbis" && issuedAt < monthsAgo(3))
			dateError = "L'extrait K-bis doit dater de moins de 3 mois.";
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
						texts={STATUS_TEXTS(current)}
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
					<FormSection palette={palette} title='Document envoyé'>
						<ChoiceRow
							palette={palette}
							icon={Eye}
							title='Voir le document'
							subtitle={`Envoyé le ${longDate(new Date(current.created_at))}`}
							onPress={openCurrent}
							last={
								!(
									current.status === "pending" ||
									(current.status === "verified" && !renewing)
								)
							}
						/>
						{current.status === "pending" ? (
							<ChoiceRow
								palette={palette}
								icon={RefreshCw}
								tone='warning'
								title='Remplacer le document'
								subtitle='Le document en attente sera retiré'
								onPress={replacePending}
								last
							/>
						) : null}
						{current.status === "verified" && !renewing ? (
							<ChoiceRow
								palette={palette}
								icon={RefreshCw}
								title='Renouveler'
								subtitle="L'actuel reste valable jusqu'à la validation du nouveau"
								onPress={() => setRenewing(true)}
								last
							/>
						) : null}
					</FormSection>
				) : null}

				{showForm ? (
					<>
						<FormSection
							palette={palette}
							title={current ? "Nouveau document" : "Document"}
							footer={
								<FieldNote palette={palette}>
									PDF, JPEG ou PNG, 10 Mo maximum. Le document
									doit être lisible en entier.
								</FieldNote>
							}>
							{file ? (
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										padding: 12,
									}}>
									{file.kind === "image" ? (
										<Image
											source={{ uri: file.uri }}
											accessibilityLabel='Aperçu du document'
											style={{
												width: 56,
												height: 56,
												borderRadius: 8,
												backgroundColor:
													palette.muted20,
											}}
										/>
									) : (
										<View
											style={{
												width: 56,
												height: 56,
												borderRadius: 8,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor:
													palette.danger20,
											}}>
											<FileText
												size={24}
												color={palette.danger}
											/>
										</View>
									)}
									<View style={{ flex: 1, gap: 2 }}>
										<Text
											numberOfLines={1}
											style={{
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_500Medium",
												color: palette.text,
											}}>
											{file.kind === "pdf"
												? file.name || "Document PDF"
												: "Photo du document"}
										</Text>
										<Text
											style={{
												fontSize: 13,
												lineHeight: 18,
												color: palette.muted,
											}}>
											Prêt à envoyer
										</Text>
									</View>
									<Pressable
										onPress={() => setFile(null)}
										hitSlop={10}
										accessibilityRole='button'
										accessibilityLabel='Retirer le fichier'>
										<X size={20} color={palette.muted} />
									</Pressable>
								</View>
							) : (
								<>
									<ChoiceRow
										palette={palette}
										icon={Camera}
										title='Prendre une photo'
										onPress={takePhoto}
									/>
									<ChoiceRow
										palette={palette}
										icon={Images}
										title='Choisir dans la photothèque'
										onPress={pickPhoto}
									/>
									<ChoiceRow
										palette={palette}
										icon={Upload}
										title='Importer un PDF'
										onPress={pickPdf}
										last
									/>
								</>
							)}
						</FormSection>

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
