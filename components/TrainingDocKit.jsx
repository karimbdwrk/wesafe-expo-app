/**
 * Briques communes aux écrans d'envoi de justificatifs « formation »
 * (documents du centre, documents du formateur) : ligne de date, choix du
 * fichier (photo, photothèque, PDF) et bloc « Document envoyé ».
 */
import React from "react";
import { Alert, Image, Platform, Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import DateTimePicker, {
	DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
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
import { ChoiceRow } from "@/components/DocumentKit";

export const toISODate = (d) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
		d.getDate(),
	).padStart(2, "0")}`;

export const longDate = (d) =>
	d
		? d.toLocaleDateString("fr-FR", {
				day: "numeric",
				month: "long",
				year: "numeric",
			})
		: "";

export const monthsAgo = (n) => {
	const d = new Date();
	d.setMonth(d.getMonth() - n);
	d.setHours(0, 0, 0, 0);
	return d;
};

/** Aujourd'hui et demain à minuit (bornes des dates de validité). */
export const todayAndTomorrow = () => {
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	const tomorrow = new Date(today);
	tomorrow.setDate(today.getDate() + 1);
	return { today, tomorrow };
};

/** Ligne de date : sélecteur compact natif sur iOS, boîte de dialogue sur Android. */
export const DateRow = ({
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

/** Textes du bandeau de statut d'un justificatif. */
export const documentStatusTexts = (doc, expiredConsequence) => ({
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
		description: `Envoyez une version à jour : ${expiredConsequence}`,
	},
});

/**
 * Section « Document » : trois façons de choisir un fichier, puis aperçu du
 * fichier choisi avec possibilité de le retirer.
 */
export const FilePickerSection = ({ palette, title, file, onChange }) => {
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
			onChange({ ...res.assets[0], kind: "image" });
	};

	const pickPhoto = async () => {
		const res = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.8,
		});
		if (!res.canceled && res.assets?.[0])
			onChange({ ...res.assets[0], kind: "image" });
	};

	const pickPdf = async () => {
		const res = await DocumentPicker.getDocumentAsync({
			type: ["application/pdf"],
			copyToCacheDirectory: true,
		});
		if (!res.canceled && res.assets?.[0])
			onChange({ ...res.assets[0], kind: "pdf" });
	};

	return (
		<FormSection
			palette={palette}
			title={title}
			footer={
				<FieldNote palette={palette}>
					PDF, JPEG ou PNG, 10 Mo maximum. Le document doit être
					lisible en entier.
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
								backgroundColor: palette.muted20,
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
								backgroundColor: palette.danger20,
							}}>
							<FileText size={24} color={palette.danger} />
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
						onPress={() => onChange(null)}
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
	);
};

/**
 * Section « Document envoyé » : consultation, remplacement d'un envoi en
 * attente, ou renouvellement d'un document validé.
 */
export const CurrentDocumentSection = ({
	palette,
	doc,
	renewing,
	onOpen,
	onReplace,
	onRenew,
}) => {
	const canReplace = doc.status === "pending";
	const canRenew = doc.status === "verified" && !renewing;
	return (
		<FormSection palette={palette} title='Document envoyé'>
			<ChoiceRow
				palette={palette}
				icon={Eye}
				title='Voir le document'
				subtitle={`Envoyé le ${longDate(new Date(doc.created_at))}`}
				onPress={onOpen}
				last={!canReplace && !canRenew}
			/>
			{canReplace ? (
				<ChoiceRow
					palette={palette}
					icon={RefreshCw}
					tone='warning'
					title='Remplacer le document'
					subtitle='Le document en attente sera retiré'
					onPress={onReplace}
					last
				/>
			) : null}
			{canRenew ? (
				<ChoiceRow
					palette={palette}
					icon={RefreshCw}
					title='Renouveler'
					subtitle="L'actuel reste valable jusqu'à la validation du nouveau"
					onPress={onRenew}
					last
				/>
			) : null}
		</FormSection>
	);
};
