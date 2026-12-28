/**
 * Documents professionnels du candidat : cartes CNAPS, diplômes et
 * certifications (vérifiés par l'équipe WeSafe), et métiers déclarés.
 * Parcours d'ajout en 3 étapes : catégorie → type → fichier.
 * Le retour (en-tête, geste iOS, bouton Android) remonte d'une étape.
 */
import React, { useState, useCallback, useEffect, useRef } from "react";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { useFocusEffect, usePreventRemove, useRouter } from "expo-router";
import {
	ActivityIndicator,
	Alert,
	Keyboard,
	Pressable,
	View,
	useWindowDimensions,
} from "react-native";
import { Switch } from "@/components/ui/switch";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
	ActionsheetScrollView,
} from "@/components/ui/actionsheet";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import {
	BellRing,
	CheckCircle,
	AlertCircle,
	CreditCard,
	GraduationCap,
	Award,
	FileText,
	ChevronRight,
	Paperclip,
	Briefcase,
	Presentation,
	Plus,
	Sprout,
	X,
	Car,
	RotateCw,
} from "lucide-react-native";

import KeyboardAwareScrollView, {
	KeyboardAvoidingContainer,
} from "@/components/KeyboardAwareScrollView";
import {
	CheckRow,
	FieldNote,
	FormRow,
	FormSection,
	Hairline,
	PickerRow,
	PrimaryButton,
	RadioRow,
	RowInput,
	SheetHeader,
} from "@/components/FormKit";
import {
	BottomActionBar,
	ChoiceRow,
	DocumentSlot,
	DocumentStatusChip,
	DocumentStatusHero,
	InfoRow,
	withRejectionReason,
} from "@/components/DocumentKit";
import { StepBody, StepHeader } from "@/components/StepFlowKit";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useImage } from "@/context/ImageContext";
import { SUBMIT_PRODOC } from "@/utils/activityEvents";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";
import { CNAPS_CARDS } from "@/constants/cnapscards";
import { DIPLOMAS as DIPLOMAS_CONST } from "@/constants/diplomas";
import { CERTIFICATIONS as CERTIFICATIONS_CONST } from "@/constants/certifications";
import { CATEGORY } from "@/constants/categories";
import { getJobDocumentGaps, getSuggestedJobs } from "@/utils/jobDocuments";
import { getSignedStorageUrl } from "@/utils/signedStorageUrl";
import {
	isSsiapDiploma,
	needsRenewalProof,
	renewalTypeLabel,
	SSIAP_HOURS_OPTIONS,
	SSIAP_HOURS_QUESTION,
	SSIAP_RENEWAL_TYPES,
	ssiapAdvice,
	ssiapExpiry,
	ssiapPhase,
} from "@/utils/ssiap";
import {
	isSstCertification,
	sstAdvice,
	sstExpiry,
	sstNeedsMac,
} from "@/utils/sst";
import {
	HOBO_EMPLOYER_NOTE,
	dmy,
	hoboInfo,
	hoboRecycleDate,
	isHoboCertification,
} from "@/utils/hobo";
import DocumentViewer, {
	isPdfUrl,
	openDocument,
} from "@/components/DocumentViewer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { JOB_REQUIREMENTS } from "@/constants/jobrequirements";
import Constants from "expo-constants";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const JOB_GROUP_LABELS = {
	surveillance_humaine: "Surveillance humaine",
	securite_incendie: "Sécurité incendie",
	cynophile: "Cynophile",
	protection_rapprochee: "Protection rapprochée",
	videoprotection: "Surveillance technique",
	surete_aeroportuaire: "Sûreté aéroportuaire",
	transport_fonds: "Transport de fonds",
	formation: "Formation",
};

/** Métiers qui ont des documents obligatoires (constants/jobrequirements.js). */
const REQUIREMENT_JOB_IDS = new Set(
	Object.entries(JOB_REQUIREMENTS)
		.filter(([, r]) =>
			[r.cnaps, r.diplomas, r.certifications, r.driving_licenses].some(
				(l) => l.length,
			),
		)
		.map(([id]) => id),
);

const JOBS_GROUPED = CATEGORY.reduce((acc, job) => {
	if (!acc[job.category]) acc[job.category] = [];
	acc[job.category].push(job);
	return acc;
}, {});

const DOCUMENTS_BUCKET = "pro-documents";

// UUID du superadmin (récupéré depuis app.json > extra, ou à saisir en dur)
const SUPERADMIN_ID = Constants.expoConfig?.extra?.SUPERADMIN_ID;

/* ------------------------------------------------------------------ */
/* Data (from /constants)                                               */
/* ------------------------------------------------------------------ */

const CNAPS_ACTIVITIES = Object.entries(CNAPS_CARDS)
	.map(([key, val]) => ({
		code: key.toUpperCase(),
		id: key,
		name: val.name,
		acronym: val.acronym,
		validity_years: 5,
	}))
	.sort((a, b) => a.name.localeCompare(b.name, "fr"));

const DIPLOMAS = Object.entries(DIPLOMAS_CONST)
	.map(([key, val]) => ({
		code: key.toUpperCase(),
		id: key,
		name: val.name,
		acronym: val.acronym,
		validity_years: val.validity_years ?? null,
	}))
	.sort((a, b) => a.name.localeCompare(b.name, "fr"));

const CERTIFICATIONS = Object.entries(CERTIFICATIONS_CONST)
	.map(([key, val]) => ({
		code: key.toUpperCase(),
		id: key,
		name: val.name,
		acronym: val.acronym,
		validity_years: val.validity_years ?? null,
		renewal: val.renewal ?? null,
	}))
	.sort((a, b) => a.name.localeCompare(b.name, "fr"));

/** Les trois familles de documents (ordre d'affichage). */
const DOC_CATEGORIES = [
	{
		key: "cnaps",
		section: "Cartes CNAPS",
		label: "Carte professionnelle CNAPS",
		subtitle: "Carte d'agent privé de sécurité, valable 5 ans",
		addLabel: "Ajouter une carte CNAPS",
		short: "Carte CNAPS",
		icon: CreditCard,
		tone: "tint",
	},
	{
		key: "diploma",
		section: "Diplômes",
		label: "Diplôme professionnel",
		subtitle: "TFP APS, SSIAP 1/2/3, TFP ASC…",
		addLabel: "Ajouter un diplôme",
		short: "Diplôme",
		icon: GraduationCap,
		tone: "success",
	},
	{
		key: "certification",
		section: "Certifications",
		label: "Certification",
		subtitle: "SST, H0B0, formation au tir…",
		addLabel: "Ajouter une certification",
		short: "Certification",
		icon: Award,
		tone: "info",
	},
];

const getCategoryConfig = (key) =>
	DOC_CATEGORIES.find((c) => c.key === key) || DOC_CATEGORIES[2];

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const formatDate = (iso) => {
	if (!iso) return null;
	return new Date(iso).toLocaleDateString("fr-FR");
};

const formatLongDate = (d) =>
	d.toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

/** Échéance : libellé + ton (danger expiré, warning sous 6 mois, sinon neutre). */
const getExpiryInfo = (expiresAt) => {
	if (!expiresAt) return null;
	const now = new Date();
	const exp = new Date(expiresAt);
	const inSixMonths = new Date();
	inSixMonths.setMonth(inSixMonths.getMonth() + 6);
	if (exp < now)
		return { label: `Expiré le ${formatDate(expiresAt)}`, tone: "danger" };
	if (exp <= inSixMonths)
		return { label: `Expire le ${formatDate(expiresAt)}`, tone: "warning" };
	return { label: `Expire le ${formatDate(expiresAt)}`, tone: null };
};

const getDocInfo = (category, typeCode) => {
	if (category === "cnaps") {
		const act = CNAPS_ACTIVITIES.find((a) => a.code === typeCode);
		return { acronym: act?.acronym || null, name: act?.name || typeCode };
	} else if (category === "diploma") {
		const d = DIPLOMAS.find((d) => d.code === typeCode);
		return { acronym: d?.acronym || null, name: d?.name || typeCode };
	} else {
		const c = CERTIFICATIONS.find((c) => c.code === typeCode);
		return { acronym: c?.acronym || null, name: c?.name || typeCode };
	}
};

const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Certificat renouvelé par un MAC (SST) : { label, training_category } ou null. */
const getRenewal = (category, typeCode) =>
	category === "certification"
		? CERTIFICATIONS_CONST[String(typeCode || "").toLowerCase()]?.renewal ||
			null
		: null;

const isDocExpired = (d) =>
	!!d?.expires_at && new Date(d.expires_at).getTime() <= Date.now();

/** SST enregistré sans date (avant que la date d'obtention soit obligatoire). */
const isUndatedRenewal = (d) =>
	!!d && !d.expires_at && !!getRenewal(d._category, d.type);

/** Date locale au format AAAA-MM-JJ (toISOString décalerait d'un jour en France). */
const toIsoDate = (d) =>
	d
		? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
		: null;

/** SSIAP : dernière attestation en cours de saisie. */
const EMPTY_SSIAP = {
	hasProof: null,
	proofType: null,
	proofDate: null,
	proofFile: null,
	hours: null,
};

/** Date + n années (échéance d'un SST depuis sa date d'obtention). */
const addYears = (date, years) => {
	const d = new Date(date);
	d.setFullYear(d.getFullYear() + years);
	return d;
};

/* ------------------------------------------------------------------ */
/* Lignes (hors du composant : pas recréées à chaque rendu)             */
/* ------------------------------------------------------------------ */

/** Pastille d'acronyme (TFP APS, SST…). */
const AcronymBadge = ({ palette, children, tone = "tint", muted }) => (
	<View
		style={{
			minWidth: 44,
			paddingHorizontal: 8,
			height: 26,
			borderRadius: 8,
			alignItems: "center",
			justifyContent: "center",
			flexShrink: 0,
			backgroundColor: muted ? palette.muted20 : palette[`${tone}20`],
		}}>
		<Text
			numberOfLines={1}
			style={{
				fontSize: 12,
				lineHeight: 16,
				fontFamily: "Inter_700Bold",
				color: muted ? palette.muted : palette[tone],
			}}>
			{children}
		</Text>
	</View>
);

/**
 * Carte CNAPS : renouvellement à demander au CNAPS au moins 3 mois avant
 * l'échéance ; carte expirée = plus d'exercice possible.
 */
const cnapsAdvice = (doc) => {
	if (doc?._category !== "cnaps" || !doc.expires_at) return null;
	const days = Math.ceil(
		(new Date(doc.expires_at).getTime() - Date.now()) / (24 * 60 * 60 * 1000),
	);
	if (days <= 0)
		return {
			tone: "danger",
			label: "Carte expirée : envoyez votre nouvelle carte",
			detail:
				"Vous ne pouvez plus exercer avec cette carte. Ajoutez la nouvelle dès que le CNAPS vous l'a délivrée.",
		};
	if (days <= 90)
		return {
			tone: "warning",
			label: "Renouvellement à demander au CNAPS",
			detail:
				"La demande se fait au moins 3 mois avant l'échéance. Ajoutez la nouvelle carte dès réception.",
		};
	return null;
};

/** Statut affiché : un document vérifié ou en attente mais périmé est « Expiré ». */
const displayStatus = (doc) =>
	isDocExpired(doc) &&
	doc.status !== "rejected" &&
	!(doc._category === "certification" && isHoboCertification(doc.type))
		? "expired"
		: doc.status;

/** H0B0 : formation, recyclage seulement conseillé (jamais « Expiré »). */
const hoboOf = (doc) =>
	doc?._category === "certification" && isHoboCertification(doc.type)
		? hoboInfo(doc)
		: null;

/** SSIAP / SST : dernière attestation (ou dernier MAC) et conseil d'un document. */
const ssiapInfo = (doc) => {
	if (doc?._category === "certification" && isSstCertification(doc.type)) {
		return {
			sst: true,
			obtainedAt: doc.issued_at,
			proofLabel: "Dernier MAC SST",
			proof: doc.renewal_date ? formatDate(doc.renewal_date) : null,
			advice: sstAdvice(doc.expires_at),
		};
	}
	if (doc?._category !== "diploma" || !isSsiapDiploma(doc.type)) return null;
	const type = renewalTypeLabel(doc.renewal_type);
	return {
		sst: false,
		obtainedAt: doc.obtained_at,
		proofLabel: "Dernière attestation",
		proof:
			type && doc.renewal_date
				? `${type} du ${formatDate(doc.renewal_date)}`
				: null,
		advice: ssiapAdvice(doc.expires_at, doc.ssiap_hours),
	};
};

/** Ligne d'un document du dossier : intitulé, numéro, échéance, statut. */
const DocRow = ({ palette, doc, tone, onPress, last }) => {
	const hobo = hoboOf(doc);
	const info = hobo
		? { acronym: "H0B0", name: hobo.title }
		: getDocInfo(doc._category, doc.type);
	const exp = hobo
		? hobo.recycle
			? { label: hobo.recycle, tone: hobo.recycleDue ? "warning" : null }
			: null
		: isUndatedRenewal(doc)
			? { label: "Date d'obtention manquante", tone: "warning" }
			: getExpiryInfo(doc.expires_at);
	const number =
		doc._category === "cnaps" && doc.number ? `N° ···${doc.number}` : null;
	const ssiap = ssiapInfo(doc);
	const cnaps = cnapsAdvice(doc);
	return (
		<View>
			<Pressable
				onPress={onPress}
				accessibilityRole='button'
				accessibilityLabel={[
					info.acronym,
					info.name,
					number,
					exp?.label,
					ssiap?.advice?.label,
					cnaps?.label,
				]
					.filter(Boolean)
					.join(", ")}
				style={({ pressed }) => ({
					backgroundColor: pressed ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 64,
						paddingHorizontal: 16,
						paddingVertical: 12,
					}}>
					<AcronymBadge palette={palette} tone={tone}>
						{info.acronym || "DOC"}
					</AcronymBadge>
					<View style={{ flex: 1, gap: 2 }}>
						<Text
							numberOfLines={2}
							style={{
								fontSize: 16,
								lineHeight: 21,
								color: palette.text,
							}}>
							{info.name}
						</Text>
						{number ? (
							<Text
								numberOfLines={1}
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
									fontVariant: ["tabular-nums"],
								}}>
								{number}
							</Text>
						) : null}
						{/* Date d'expiration sur sa propre ligne : toujours lisible
						    en entier, même avec le badge de statut à droite */}
						{exp ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontVariant: ["tabular-nums"],
									fontFamily: exp.tone
										? "Inter_600SemiBold"
										: "Inter_400Regular",
									color: exp.tone ? palette[exp.tone] : palette.muted,
								}}>
								{exp.label}
							</Text>
						) : null}
						{ssiap?.proof ? (
							<Text
								numberOfLines={1}
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{`${ssiap.proofLabel} : ${ssiap.sst ? ssiap.proof : ssiap.proof.toLowerCase()}`}
							</Text>
						) : null}
						{ssiap?.advice ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_600SemiBold",
									color: palette[ssiap.advice.tone],
								}}>
								{ssiap.advice.label}
							</Text>
						) : null}
						{cnaps ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_600SemiBold",
									color: palette[cnaps.tone],
								}}>
								{cnaps.label}
							</Text>
						) : null}
					</View>
					<DocumentStatusChip palette={palette} status={displayStatus(doc)} />
					<ChevronRight size={18} color={palette.muted} />
				</View>
			</Pressable>
			{!last && <Hairline palette={palette} inset={16 + 44 + 12} />}
		</View>
	);
};

/** Ligne d'action en violet (« Ajouter une carte CNAPS »). */
const AddRow = ({ palette, label, onPress }) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
			}}>
			<View
				style={{
					width: 44,
					alignItems: "center",
				}}>
				<Plus size={20} color={palette.tint} strokeWidth={2.25} />
			</View>
			<Text
				style={{
					flex: 1,
					fontSize: 16,
					lineHeight: 21,
					fontFamily: "Inter_500Medium",
					color: palette.tint,
				}}>
				{label}
			</Text>
		</View>
	</Pressable>
);

/**
 * Type de document à choisir (étape 2). Un document déjà dans le dossier est
 * grisé avec son statut ; un document expiré peut être renouvelé.
 */
const TypeRow = ({ palette, item, tone, existing, expired, onPress, last }) => {
	const locked = !!existing && !expired;
	return (
		<View>
			<Pressable
				onPress={locked ? undefined : onPress}
				disabled={locked}
				accessibilityRole='button'
				accessibilityState={{ disabled: locked }}
				accessibilityLabel={[
					item.acronym,
					item.name,
					locked ? "déjà dans votre dossier" : null,
					expired ? "expiré, à renouveler" : null,
				]
					.filter(Boolean)
					.join(", ")}
				style={({ pressed }) => ({
					backgroundColor:
						pressed && !locked ? palette.muted20 : "transparent",
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 60,
						paddingHorizontal: 16,
						paddingVertical: 10,
						opacity: locked ? 0.55 : 1,
					}}>
					<AcronymBadge palette={palette} tone={tone} muted={locked}>
						{item.acronym || "DOC"}
					</AcronymBadge>
					<View style={{ flex: 1, gap: 2 }}>
						<Text
							style={{
								fontSize: 16,
								lineHeight: 21,
								color: palette.text,
							}}>
							{item.name}
						</Text>
						{expired ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_600SemiBold",
									color: palette.warning,
								}}>
								Expiré, à renouveler
							</Text>
						) : item.validity_years && !locked ? (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								Valable {plural(item.validity_years, "an")}
							</Text>
						) : null}
					</View>
					{locked ? (
						<DocumentStatusChip
							palette={palette}
							status={existing.status}
						/>
					) : (
						<ChevronRight size={18} color={palette.muted} />
					)}
				</View>
			</Pressable>
			{!last && <Hairline palette={palette} inset={16 + 44 + 12} />}
		</View>
	);
};

/** Fichier PDF choisi (à la place de l'aperçu photo). */
const PdfPreview = ({ palette, name, onRemove }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 12,
			margin: 12,
			padding: 12,
			borderRadius: 8,
			backgroundColor: palette.muted20,
		}}>
		<FileText size={28} color={palette.tint} />
		<Text
			numberOfLines={2}
			style={{ flex: 1, fontSize: 15, lineHeight: 20, color: palette.text }}>
			{name || "document.pdf"}
		</Text>
		<Pressable
			onPress={onRemove}
			hitSlop={10}
			accessibilityRole='button'
			accessibilityLabel='Retirer le fichier'
			style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
			<X size={20} color={palette.muted} />
		</Pressable>
	</View>
);

/** Textes du bandeau de statut de la fiche d'un document. */
const DETAIL_TEXTS = {
	verified: {
		title: "Document vérifié",
		description:
			"Il figure sur votre profil. Un document vérifié ne peut plus être modifié.",
	},
	pending: {
		title: "En cours de vérification",
		description:
			"L'équipe WeSafe vérifie votre document. Vous serez notifié dès qu'il sera validé.",
	},
	rejected: {
		title: "Document refusé",
		description:
			"Supprimez-le puis envoyez un document lisible et en cours de validité.",
	},
};

/* ------------------------------------------------------------------ */
/* Main component                                                       */
/* ------------------------------------------------------------------ */

const ProDocs = () => {
	const { user, accessToken, isTrainer, userProfile, refreshUser } = useAuth();
	const { trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const router = useRouter();
	const { proDocImage, setProDocImage } = useImage();
	const toast = useToast();

	/* --- state --- */
	const [docs, setDocs] = useState([]);
	const [loadingDocs, setLoadingDocs] = useState(true);

	const scrollRef = useRef(null);

	// Wizard steps: list | category | type | upload
	const [step, setStep] = useState("list");

	useEffect(() => {
		scrollRef.current?.scrollTo({ y: 0, animated: false });
	}, [step]);
	const [selectedCategory, setSelectedCategory] = useState(null);
	const [selectedType, setSelectedType] = useState(null);
	// Certificat renouvelé par un MAC (SST) en cours d'ajout
	const uploadRenewal = getRenewal(selectedCategory, selectedType?.code);
	const [cnapsCardNumber, setCnapsCardNumber] = useState("");
	const [docImage, setDocImage] = useState(null);
	// SST : date d'obtention (ou du dernier MAC) au lieu de la fin de validité
	const [validityDate, setValidityDate] = useState(null);
	const [showDatePicker, setShowDatePicker] = useState(false);
	// SSIAP 1/2/3 : validityDate = date d'obtention ; attestation, heures en poste (utils/ssiap.js)
	const [ssiap, setSsiap] = useState(EMPTY_SSIAP);
	const [showProofDatePicker, setShowProofDatePicker] = useState(false);
	const isSsiap =
		selectedCategory === "diploma" && isSsiapDiploma(selectedType?.code);
	const ssiapNeedsProof = isSsiap && needsRenewalProof(validityDate);
	const ssiapProofOn = ssiapNeedsProof && ssiap.hasProof === "yes";
	const ssiapEnd =
		isSsiap && validityDate
			? ssiapExpiry(validityDate, ssiapProofOn ? ssiap.proofDate : null)
			: null;
	const ssiapPhaseNow = ssiapPhase(ssiapEnd);
	// SST : validityDate = date d'obtention du certificat ; dernier MAC SST
	// dans le même état `ssiap` (hasProof, proofDate, proofFile) — utils/sst.js
	const isSst =
		selectedCategory === "certification" &&
		isSstCertification(selectedType?.code);
	const sstNeedsProof = isSst && sstNeedsMac(validityDate);
	// H0B0 : validityDate = date de fin de formation ; recyclage conseillé = + 3 ans
	const isHobo =
		selectedCategory === "certification" &&
		isHoboCertification(selectedType?.code);
	const hoboRecycle = isHobo && validityDate ? hoboRecycleDate(validityDate) : null;
	const [employerFile, setEmployerFile] = useState(null); // titre d'habilitation (facultatif)
	const sstProofOn = sstNeedsProof && ssiap.hasProof === "yes";
	const sstEnd =
		isSst && validityDate
			? sstExpiry(validityDate, sstProofOn ? ssiap.proofDate : null)
			: null;
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [selectedDoc, setSelectedDoc] = useState(null); // document affiché en détail
	const [isArchiving, setIsArchiving] = useState(false);
	// Fichier envoyé affiché dans l'app (visionneuse)
	const [viewerUrl, setViewerUrl] = useState(null);
	const [openingFile, setOpeningFile] = useState(false);

	/** Bucket privé : on ouvre le fichier avec une URL signée temporaire. */
	const openSentFile = async (doc) => {
		if (openingFile) return;
		setOpeningFile(true);
		try {
			const url = await getSignedStorageUrl(accessToken, doc.document_url);
			if (await openDocument(url)) setViewerUrl(url);
		} catch (e) {
			console.error("Ouverture du document :", e);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Document indisponible'
						description="Impossible d'ouvrir ce fichier pour le moment."
					/>
				),
			});
		} finally {
			setOpeningFile(false);
		}
	};

	/* --- métier(s) du candidat --- */
	const [jobCategories, setJobCategories] = useState([]);
	const [drivingLicenses, setDrivingLicenses] = useState("");
	const [tempJobCategories, setTempJobCategories] = useState([]);
	const [showJobSheet, setShowJobSheet] = useState(false);
	const [savingJobs, setSavingJobs] = useState(false);
	// Métiers proposés d'après les documents, que le candidat a écartés
	const [dismissedJobs, setDismissedJobs] = useState([]);
	const dismissedKey = `@wesafe_dismissed_job_suggestions:${user?.id}`;

	useEffect(() => {
		if (!user?.id) return;
		AsyncStorage.getItem(dismissedKey)
			.then((v) => setDismissedJobs(v ? JSON.parse(v) : []))
			.catch(() => {});
	}, [dismissedKey, user?.id]);

	const dismissJobSuggestion = (jobId) => {
		const next = [...new Set([...dismissedJobs, jobId])];
		setDismissedJobs(next);
		AsyncStorage.setItem(dismissedKey, JSON.stringify(next)).catch(() => {});
	};

	/* --- load --- */
	// Alertes de recyclage (même réglage que dans Paramètres) ; null = colonne
	// absente ou lecture impossible : la ligne est masquée
	const [recyclingAlerts, setRecyclingAlerts] = useState(null);

	const loadRecyclingAlerts = useCallback(async () => {
		if (!user?.id) return;
		const { data, error } = await createSupabaseClient(accessToken)
			.from("profiles")
			.select("recycling_alerts")
			.eq("id", user.id)
			.maybeSingle();
		setRecyclingAlerts(error ? null : !!data?.recycling_alerts);
	}, [user?.id, accessToken]);

	const toggleRecyclingAlerts = async (value) => {
		setRecyclingAlerts(value);
		const { error } = await createSupabaseClient(accessToken)
			.from("profiles")
			.update({ recycling_alerts: value })
			.eq("id", user.id);
		if (error) {
			console.error("recycling_alerts :", error);
			setRecyclingAlerts(!value);
		}
	};

	const loadDocs = useCallback(async () => {
		if (!user?.id) return;
		setLoadingDocs(true);
		try {
			const supabase = createSupabaseClient(accessToken);
			const now = new Date().toISOString();
			const [cnapsRes, diplomasRes, certsRes, profileRes] =
				await Promise.all([
					// Sans filtre d'échéance : une carte expirée reste affichée (à renouveler)
					supabase
						.from("user_cnaps_cards")
						.select("*")
						.eq("user_id", user.id)
						.order("created_at", { ascending: false }),
					// Sans filtre d'échéance : un SSIAP expiré reste affiché (remise à niveau)
					supabase
						.from("user_diplomas")
						.select("*")
						.eq("user_id", user.id)
						.order("created_at", { ascending: false }),
					// Sans filtre d'échéance : un SST expiré reste affiché (MAC à faire)
					supabase
						.from("user_certifications")
						.select("*")
						.eq("user_id", user.id)
						.order("created_at", { ascending: false }),
					supabase
						.from("profiles")
						.select("job_categories, driving_licenses")
						.eq("id", user.id)
						.maybeSingle(),
				]);
			if (cnapsRes.error) throw cnapsRes.error;
			if (diplomasRes.error) throw diplomasRes.error;
			if (certsRes.error) throw certsRes.error;
			if (!profileRes.error) {
				setJobCategories(profileRes.data?.job_categories || []);
				setDrivingLicenses(profileRes.data?.driving_licenses || "");
			}
			const merged = [
				...(cnapsRes.data || []).map((d) => ({
					...d,
					_category: "cnaps",
				})),
				...(diplomasRes.data || [])
					.filter((d) => !isDocExpired(d) || isSsiapDiploma(d.type))
					.map((d) => ({
						...d,
						_category: "diploma",
					})),
				...(certsRes.data || [])
					.filter((d, _, all) => {
						// SST sans date remplacé par un SST daté : masqué
						if (
							!d.expires_at &&
							getRenewal("certification", d.type) &&
							all.some(
								(o) =>
									o.id !== d.id &&
									String(o.type).toUpperCase() ===
										String(d.type).toUpperCase() &&
									o.status !== "rejected" &&
									!!o.expires_at,
							)
						)
							return false;
						if (!isDocExpired(d)) return true;
						// Expiré : seulement s'il se renouvelle par un MAC, n'est pas
						// refusé et n'a pas été remplacé par un certificat plus récent
						if (!getRenewal("certification", d.type)) return false;
						if (d.status === "rejected") return false;
						return !all.some(
							(o) =>
								o.id !== d.id &&
								String(o.type).toUpperCase() ===
									String(d.type).toUpperCase() &&
								o.status !== "rejected" &&
								(!o.expires_at ||
									new Date(o.expires_at) > new Date(d.expires_at)),
						);
					})
					.map((d) => ({
						...d,
						_category: "certification",
					})),
			].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
			setDocs(merged);
		} catch (e) {
			console.error("loadDocs error:", e);
			setDocs([]);
		} finally {
			setLoadingDocs(false);
		}
	}, [user?.id, accessToken]);

	useFocusEffect(
		useCallback(() => {
			loadDocs();
			loadRecyclingAlerts();
		}, [loadDocs, loadRecyclingAlerts]),
	);

	/* --- image from camera context --- */
	useEffect(() => {
		if (proDocImage) {
			setDocImage(proDocImage);
			setProDocImage(null);
		}
	}, [proDocImage]);

	/* --- image picker --- */
	const pickFromGallery = async (setFile = setDocImage) => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") return;
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.8,
		});
		if (!result.canceled) setFile(result.assets[0]);
	};

	/* --- file picker --- */
	const pickFromFiles = async (setFile = setDocImage) => {
		try {
			const result = await DocumentPicker.getDocumentAsync({
				type: ["image/*", "application/pdf"],
				copyToCacheDirectory: true,
			});
			if (!result.canceled && result.assets?.[0]) {
				const asset = result.assets[0];
				setFile({
					uri: asset.uri,
					name: asset.name,
					isPdf: asset.mimeType === "application/pdf",
				});
			}
		} catch (e) {
			console.error("pickFromFiles error:", e);
		}
	};

	/* --- upload to storage --- */
	const uploadFile = async (picked = docImage, suffix = "") => {
		if (!picked?.uri) throw new Error("No file selected");
		const docImage = picked; // fichier envoyé (le document ou l'attestation SSIAP)

		// Déterminer le MIME type
		let mime;
		if (docImage.mimeType) {
			mime = docImage.mimeType;
		} else if (docImage.isPdf) {
			mime = "application/pdf";
		} else {
			const rawName =
				docImage.name ||
				docImage.fileName ||
				docImage.uri.split("/").pop() ||
				"file.jpg";
			const match = /\.(\w+)$/.exec(rawName);
			const ext = (match?.[1] || "jpg").toLowerCase();
			mime = `image/${ext === "jpg" ? "jpeg" : ext}`;
		}

		// Convertir HEIC/HEIF → JPEG
		let sourceUri = docImage.uri;
		if (
			mime === "image/heic" ||
			mime === "image/heif" ||
			sourceUri.toLowerCase().match(/\.hei[cf]$/)
		) {
			const converted = await ImageManipulator.manipulateAsync(
				sourceUri,
				[],
				{ compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
			);
			sourceUri = converted.uri;
			mime = "image/jpeg";
		}

		// Extension de stockage
		const storageExt =
			mime === "application/pdf"
				? "pdf"
				: mime === "image/jpeg"
					? "jpg"
					: mime.split("/")[1] || "jpg";

		const filename = `${user.id}/${selectedCategory}_${selectedType.code}${suffix}_${Date.now()}.${storageExt}`;

		// Lire le fichier local en base64 (fetch→blob renvoie 0 bytes en React Native)
		const base64 = await FileSystem.readAsStringAsync(sourceUri, {
			encoding: "base64",
		});

		// Convertir base64 → Uint8Array
		const binaryStr = atob(base64);
		const bytes = new Uint8Array(binaryStr.length);
		for (let i = 0; i < binaryStr.length; i++) {
			bytes[i] = binaryStr.charCodeAt(i);
		}

		// Upload via le client Supabase (JWT injecté automatiquement)
		const supabase = createSupabaseClient(accessToken);
		const { error: uploadError } = await supabase.storage
			.from(DOCUMENTS_BUCKET)
			.upload(filename, bytes, {
				contentType: mime,
				upsert: true,
			});

		if (uploadError) {
			console.error("uploadFile failed:", JSON.stringify(uploadError));
			throw uploadError;
		}

		const { data: urlData } = supabase.storage
			.from(DOCUMENTS_BUCKET)
			.getPublicUrl(filename);

		return urlData.publicUrl;
	};

	/* --- submit --- */
	const handleSubmit = async () => {
		trackActivity(SUBMIT_PRODOC);
		if (!docImage) return;
		if (selectedCategory === "cnaps" && cnapsCardNumber.trim().length !== 7)
			return;
		if (uploadRenewal && !validityDate) return;
		if ((isSsiap || isSst || isHobo) && ssiapMissing) return;
		// Garde anti-doublon (ignorer les documents expirés). Certificat
		// renouvelé par un MAC : accepté s'il va plus loin que l'actuel.
		const newExpiry = isSst
			? sstEnd
			: isHobo
				? hoboRecycle // nouvelle formation : acceptée si plus récente
			: selectedCategory === "cnaps" && validityDate
				? validityDate // nouvelle carte avant l'échéance : acceptée si elle va plus loin
				: uploadRenewal && validityDate
				? addYears(validityDate, selectedType.validity_years || 2)
				: null;
		const isDuplicate = isSsiap
			? // SSIAP : une attestation plus récente (échéance plus lointaine) est acceptée
				docs.some(
					(d) =>
						d._category === "diploma" &&
						d.type === selectedType?.code &&
						d.status !== "rejected" &&
						(!d.expires_at || !ssiapEnd || new Date(d.expires_at) >= ssiapEnd),
				)
			: docs.some(
					(d) =>
						d._category === selectedCategory &&
						d.type === selectedType?.code &&
						!isDocExpired(d) &&
						!(
							newExpiry &&
							(!d.expires_at || new Date(d.expires_at) < newExpiry)
						),
				);
		if (isDuplicate) {
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.warning : Colors.light.warning
						}
						title='Document déjà soumis'
						description='Ce document est déjà dans votre dossier.'
					/>
				),
			});
			return;
		}
		setIsSubmitting(true);
		try {
			const [fileUrl, renewalUrl] = await Promise.all([
				uploadFile(),
				isSsiap && ssiapProofOn
					? uploadFile(ssiap.proofFile, `_${ssiap.proofType}`)
					: isSst && sstProofOn
						? uploadFile(ssiap.proofFile, "_mac")
						: isHobo && employerFile
							? uploadFile(employerFile, "_employer")
							: null,
			]);
			// SST : la date saisie est la date d'obtention (ou du dernier MAC)
			const expiryDate =
				validityDate && uploadRenewal
					? addYears(validityDate, selectedType.validity_years || 2)
					: validityDate;
			const dateStr = expiryDate
				? expiryDate.toISOString().split("T")[0]
				: null;
			const supabase = createSupabaseClient(accessToken);
			let tableName, payload;
			if (selectedCategory === "cnaps") {
				tableName = "user_cnaps_cards";
				payload = {
					user_id: user.id,
					number: cnapsCardNumber.trim(),
					type: selectedType.code,
					expires_at: dateStr,
					document_url: fileUrl,
					status: "pending",
				};
			} else if (selectedCategory === "diploma") {
				tableName = "user_diplomas";
				payload = isSsiap
					? {
							// SSIAP : échéance = document le plus récent + 3 ans (recalculée en base)
							user_id: user.id,
							type: selectedType.code,
							obtained_at: toIsoDate(validityDate),
							expires_at: toIsoDate(ssiapEnd),
							renewal_type: ssiapProofOn ? ssiap.proofType : null,
							renewal_date: ssiapProofOn ? toIsoDate(ssiap.proofDate) : null,
							renewal_document_url: renewalUrl,
							ssiap_hours: ssiapPhaseNow === "soon" ? ssiap.hours : null,
							document_url: fileUrl,
							status: "pending",
						}
					: {
							user_id: user.id,
							type: selectedType.code,
							expires_at: dateStr,
							document_url: fileUrl,
							status: "pending",
						};
			} else {
				tableName = "user_certifications";
				payload = isHobo
					? {
							// H0B0 : formation ; recyclage conseillé = fin de formation + 3 ans (recalculé en base)
							user_id: user.id,
							type: selectedType.code,
							issued_at: toIsoDate(validityDate),
							expires_at: toIsoDate(hoboRecycle),
							employer_title_url: renewalUrl,
							document_url: fileUrl,
							status: "pending",
						}
					: isSst
					? {
							// SST : échéance = document le plus récent + 2 ans (recalculée en base)
							user_id: user.id,
							type: selectedType.code,
							issued_at: toIsoDate(validityDate),
							expires_at: toIsoDate(sstEnd),
							renewal_date: sstProofOn ? toIsoDate(ssiap.proofDate) : null,
							renewal_document_url: renewalUrl,
							document_url: fileUrl,
							status: "pending",
						}
					: {
							user_id: user.id,
							type: selectedType.code,
							expires_at: dateStr,
							document_url: fileUrl,
							status: "pending",
						};
			}
			const { error } = await supabase.from(tableName).insert(payload);
			if (error) throw error;

			// Notifier le superadmin d'un nouveau document à vérifier
			const docInfo = getDocInfo(selectedCategory, selectedType.code);
			const categoryLabel =
				selectedCategory === "cnaps"
					? "Carte CNAPS"
					: selectedCategory === "diploma"
						? "Diplôme"
						: "Certification";
			await supabase.from("notifications").insert({
				recipient_id: SUPERADMIN_ID,
				actor_id: user.id,
				type: "document_created",
				title: `Nouveau document à vérifier`,
				body: `${categoryLabel} — ${docInfo.acronym ? `${docInfo.acronym} · ` : ""}${docInfo.name}`,
				entity_type: selectedCategory,
				is_read: false,
				metadata: {
					user_id: user.id,
					document_type: selectedType.code,
					category: selectedCategory,
					table: tableName,
				},
			});

			await loadDocs();
			// Carte CNAPS ajoutée par un débutant : proposer de pouvoir postuler
			const addedCnapsAsBeginner =
				selectedCategory === "cnaps" && userProfile?.is_beginner;
			// Reset wizard
			setStep("list");
			setSelectedCategory(null);
			setSelectedType(null);
			setCnapsCardNumber("");
			setDocImage(null);
			setValidityDate(null);
			setSsiap(EMPTY_SSIAP);
			setEmployerFile(null);
			toast.show({
				placement: "top",
				duration: 5000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={
							isDark ? Colors.dark.success : Colors.light.success
						}
						title='Document soumis !'
						description='Votre document est en cours de vérification.'
					/>
				),
			});
			if (addedCnapsAsBeginner)
				Alert.alert(
					"Prêt à postuler ?",
					"Vous avez ajouté votre carte professionnelle : votre profil n'est plus « débutant » et vous pouvez postuler aux offres.",
					[
						{ text: "Plus tard", style: "cancel" },
						{ text: "Postuler aux offres", onPress: () => saveBeginner(false) },
					],
				);
		} catch (e) {
			console.error("handleSubmit error:", e);
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title="Erreur lors de l'envoi"
						description='Veuillez réessayer.'
					/>
				),
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	/* ---------------------------------------------------------------- */
	/* Archive (suppression logique)                                      */
	/* ---------------------------------------------------------------- */

	const handleArchive = async (doc) => {
		const tableMap = {
			cnaps: "user_cnaps_cards",
			diploma: "user_diplomas",
			certification: "user_certifications",
		};
		const table = tableMap[doc._category];
		if (!table) return;
		setIsArchiving(true);
		try {
			const supabase = createSupabaseClient(accessToken);
			const { error } = await supabase
				.from(table)
				.update({ isArchived: true })
				.eq("id", doc.id);
			if (error) throw error;
			await loadDocs();
			setStep("list");
			setSelectedDoc(null);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={
							isDark ? Colors.dark.success : Colors.light.success
						}
						title='Document supprimé'
						description='Le document a été retiré de votre dossier.'
					/>
				),
			});
		} catch (e) {
			console.error("handleArchive error:", e);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Erreur'
						description='Impossible de supprimer ce document.'
					/>
				),
			});
		} finally {
			setIsArchiving(false);
		}
	};

	/* ---------------------------------------------------------------- */
	/* Métier(s) du candidat                                              */
	/* ---------------------------------------------------------------- */

	const openJobSheet = () => {
		setTempJobCategories(jobCategories);
		setShowJobSheet(true);
	};

	/** Ajoute un métier proposé d'après les documents (sans ouvrir la feuille). */
	const addSuggestedJob = async (job) => {
		if (!user?.id) return;
		const next = [...new Set([...jobCategories, job.id])];
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("profiles")
				.update({ job_categories: next })
				.eq("id", user.id);
			if (error) throw error;
			setJobCategories(next);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={isDark ? Colors.dark.success : Colors.light.success}
						title='Métier ajouté'
						description={`${job.acronym} · ${job.name}`}
					/>
				),
			});
		} catch (e) {
			console.error("addSuggestedJob error:", e);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Erreur'
						description="Impossible d'ajouter ce métier."
					/>
				),
			});
		}
	};

	const saveJobCategories = async () => {
		if (!user?.id) return;
		setSavingJobs(true);
		try {
			const supabase = createSupabaseClient(accessToken);
			const { error } = await supabase
				.from("profiles")
				.update({ job_categories: tempJobCategories })
				.eq("id", user.id);
			if (error) throw error;
			setJobCategories(tempJobCategories);
			setShowJobSheet(false);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={
							isDark ? Colors.dark.success : Colors.light.success
						}
						title='Métier mis à jour'
						description='Votre sélection a été enregistrée.'
					/>
				),
			});
		} catch (e) {
			console.error("saveJobCategories error:", e);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Erreur'
						description='Impossible d’enregistrer votre sélection.'
					/>
				),
			});
		} finally {
			setSavingJobs(false);
		}
	};

	/* ---------------------------------------------------------------- */
	/* Navigation dans le parcours                                        */
	/* ---------------------------------------------------------------- */

	const palette = isDark ? Colors.dark : Colors.light;
	const { height: windowHeight } = useWindowDimensions();

	// Ajout lancé depuis une section (« Ajouter une carte CNAPS ») : le choix
	// de la catégorie est sauté, le parcours compte alors 2 étapes
	const [startedAtType, setStartedAtType] = useState(false);

	/** Ajout d'un document ; avec un type précis (document manquant d'un
	 *  métier), on va directement à l'envoi. */
	const startAdd = (category = null, typeCode = null) => {
		const list =
			category === "cnaps"
				? CNAPS_ACTIVITIES
				: category === "diploma"
					? DIPLOMAS
					: category === "certification"
						? CERTIFICATIONS
						: [];
		const type = typeCode
			? list.find((t) => t.code === typeCode) || null
			: null;
		setSelectedType(type);
		setDocImage(null);
		setCnapsCardNumber("");
		setValidityDate(null);
		setSsiap(EMPTY_SSIAP);
			setEmployerFile(null);
		setSelectedCategory(category);
		setStartedAtType(!!category);
		setStep(type ? "upload" : category ? "type" : "category");
	};

	/**
	 * Renouveler un SST déjà au dossier : le certificat reste le même, on lui
	 * ajoute le dernier MAC SST (et la date d'obtention d'un ancien envoi qui
	 * n'en a pas). RPC renew_my_sst (migration 20270128090000).
	 */
	const startRenewSst = (doc) => {
		setSelectedDoc(doc);
		setSelectedCategory("certification");
		setSelectedType(CERTIFICATIONS.find((t) => t.code === "SST") || null);
		setValidityDate(doc.issued_at ? new Date(doc.issued_at) : null);
		setSsiap({ ...EMPTY_SSIAP, hasProof: "yes" });
		setStep("renew");
	};

	const handleRenewSst = async () => {
		const doc = selectedDoc;
		if (!doc || renewMissing || isSubmitting) return;
		setIsSubmitting(true);
		try {
			const hasMac = !!ssiap.proofDate;
			const macUrl = hasMac ? await uploadFile(ssiap.proofFile, "_mac") : null;
			const supabase = createSupabaseClient(accessToken);
			const { error } = await supabase.rpc("renew_my_sst", {
				p_certification_id: doc.id,
				p_issued_at: doc.issued_at ? null : toIsoDate(validityDate),
				p_mac_date: hasMac ? toIsoDate(ssiap.proofDate) : null,
				p_mac_document_url: macUrl,
			});
			if (error) throw error;
			await supabase.from("notifications").insert({
				recipient_id: SUPERADMIN_ID,
				actor_id: user.id,
				type: "document_created",
				title: "Nouveau document à vérifier",
				body: hasMac
					? "Certification — MAC SST ajouté au SST"
					: "Certification — date du SST complétée",
				entity_type: "certification",
				is_read: false,
				metadata: {
					user_id: user.id,
					document_type: "SST",
					category: "certification",
					table: "user_certifications",
				},
			});
			await loadDocs();
			setStep("list");
			setSelectedDoc(null);
			setSelectedCategory(null);
			setSelectedType(null);
			setValidityDate(null);
			setSsiap(EMPTY_SSIAP);
			setEmployerFile(null);
			toast.show({
				placement: "top",
				duration: 5000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={isDark ? Colors.dark.success : Colors.light.success}
						title={hasMac ? "MAC SST envoyé !" : "Certificat complété !"}
						description='Votre document est en cours de vérification.'
					/>
				),
			});
		} catch (e) {
			console.error("handleRenewSst error:", e);
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title="Erreur lors de l'envoi"
						description={
							e?.code === "P0001" ? e.message : "Veuillez réessayer."
						}
					/>
				),
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	/** Remonte d'une étape (bouton retour de l'en-tête, geste, Android). */
	const goBack = () => {
		if (step === "renew") {
			setStep("detail");
			setValidityDate(null);
			setSsiap(EMPTY_SSIAP);
			setEmployerFile(null);
		} else if (step === "detail") {
			setStep("list");
			setSelectedDoc(null);
		} else if (step === "category") {
			setStep("list");
		} else if (step === "type") {
			setSelectedCategory(startedAtType ? null : selectedCategory);
			setStep(startedAtType ? "list" : "category");
		} else if (step === "upload") {
			setSelectedType(null);
			setDocImage(null);
			setCnapsCardNumber("");
			setValidityDate(null);
			setSsiap(EMPTY_SSIAP);
			setEmployerFile(null);
			setStep("type");
		}
	};

	// Hors de la liste, « retour » ramène à l'étape précédente au lieu de
	// quitter l'écran (et de perdre la saisie)
	usePreventRemove(step !== "list", () => goBack());

	const flowSteps = startedAtType
		? ["type", "upload"]
		: ["category", "type", "upload"];
	const flowIndex = flowSteps.indexOf(step) + 1;

	const deleteDoc = (doc) =>
		Alert.alert(
			"Supprimer ce document ?",
			"Il sera retiré de votre dossier. Vous pourrez en envoyer un nouveau.",
			[
				{ text: "Annuler", style: "cancel" },
				{
					text: "Supprimer",
					style: "destructive",
					onPress: () => handleArchive(doc),
				},
			],
		);

	/* ---------------------------------------------------------------- */
	/* Étape : LISTE                                                      */
	/* ---------------------------------------------------------------- */

	/* Profil « Je débute dans la sécurité » (profiles.is_beginner) :
	   pas de candidature aux offres tant qu'il n'a pas de carte pro. */
	const isBeginner = !!userProfile?.is_beginner;

	const saveBeginner = async (value) => {
		try {
			const { error } = await createSupabaseClient(accessToken)
				.from("profiles")
				.update({ is_beginner: value })
				.eq("id", user.id);
			if (error) throw error;
			await refreshUser();
		} catch (e) {
			console.error("is_beginner :", e);
			Alert.alert(
				"Erreur",
				"Impossible de mettre à jour votre profil. Réessayez plus tard.",
			);
		}
	};

	const confirmStartBeginner = () =>
		Alert.alert(
			"Vous débutez dans la sécurité ?",
			"Vous pourrez réserver des formations pour démarrer. Pour postuler aux offres, il faudra ajouter votre carte professionnelle.",
			[
				{ text: "Annuler", style: "cancel" },
				{ text: "Je débute", onPress: () => saveBeginner(true) },
			],
		);

	const confirmLeaveBeginner = () =>
		Alert.alert(
			"Vous avez votre carte professionnelle ?",
			"Ajoutez-la dans vos documents : vous pourrez postuler aux offres dès maintenant, pendant sa vérification.",
			[
				{ text: "Pas encore", style: "cancel" },
				{ text: "Oui, je l'ai", onPress: () => saveBeginner(false) },
			],
		);

	const renderList = () => {
		const jobs = jobCategories
			.map((id) => CATEGORY.find((c) => c.id === id))
			.filter(Boolean);
		// Documents obligatoires des métiers choisis : manquants / en vérification
		const jobsWithRequirements = jobs.filter((j) =>
			REQUIREMENT_JOB_IDS.has(j.id),
		);
		const gaps = getJobDocumentGaps(jobCategories, docs, drivingLicenses);
		const missingCount = gaps.filter((g) => g.state === "missing").length;
		// Métiers auxquels correspondent les documents, pas encore choisis
		const suggestedJobs = loadingDocs
			? []
			: getSuggestedJobs(jobCategories, docs).filter(
					(j) => !dismissedJobs.includes(j.id),
				);

		return (
			<>
				<View style={{ gap: 16 }}>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							color: palette.muted,
						}}>
						Vos cartes CNAPS, diplômes et certifications sont vérifiés
						par l'équipe WeSafe avant d'apparaître sur votre profil.
					</Text>
					<PrimaryButton
						palette={palette}
						label='Ajouter un document'
						onPress={() => startAdd()}
					/>
				</View>

				{/* Débutant : se former d'abord ; sinon, proposé tant qu'aucun document */}
				{isBeginner ? (
					<FormSection
						palette={palette}
						title='Expérience'
						footer='Il faut une carte professionnelle CNAPS pour postuler aux offres. Une fois obtenue, ajoutez-la ci-dessous.'>
						<ChoiceRow
							palette={palette}
							icon={Sprout}
							tone='success'
							title='Je débute dans la sécurité'
							subtitle='Votre profil est vérifié sans document professionnel.'
							onPress={confirmLeaveBeginner}
						/>
						<ChoiceRow
							palette={palette}
							icon={GraduationCap}
							title='Trouver ma formation'
							subtitle='APS, SSIAP 1, SST… près de chez vous'
							onPress={() => router.navigate("/tabs/(tabs)/tab4")}
							last
						/>
					</FormSection>
				) : !loadingDocs && docs.length === 0 ? (
					<FormSection palette={palette} title='Expérience'>
						<ChoiceRow
							palette={palette}
							icon={Sprout}
							tone='success'
							title='Je débute dans la sécurité'
							subtitle='Pas encore de carte pro ni de diplôme ? Commencez par une formation.'
							onPress={confirmStartBeginner}
							last
						/>
					</FormSection>
				) : null}

				{/* Métier(s) */}
				<FormSection
					palette={palette}
					title='Mon métier'
					footer='Vos métiers servent à vous proposer des offres adaptées.'>
					<ChoiceRow
						palette={palette}
						icon={Briefcase}
						title={
							jobs.length
								? jobs.map((j) => j.acronym).join(", ")
								: "Choisir mon métier"
						}
						subtitle={
							jobs.length
								? plural(jobs.length, "métier") +
									" sélectionné" +
									(jobs.length > 1 ? "s" : "") +
									(missingCount
										? ` · ${plural(missingCount, "document")} manquant${missingCount > 1 ? "s" : ""}`
										: "")
								: "Agent APS, SSIAP, cynophile…"
						}
						onPress={openJobSheet}
						last={
							!(jobCategories.includes("formateur") && !isTrainer) &&
							!suggestedJobs.length
						}
					/>
					{/* Métiers proposés d'après les documents envoyés */}
					{suggestedJobs.map((job, i) => (
						<ChoiceRow
							key={job.id}
							palette={palette}
							icon={Plus}
							tone='success'
							title={`Ajouter ${job.acronym} à mes métiers`}
							subtitle={`Vos documents correspondent au métier ${job.name}.`}
							onPress={() => addSuggestedJob(job)}
							trailing={
								<Pressable
									onPress={() => dismissJobSuggestion(job.id)}
									hitSlop={10}
									accessibilityRole='button'
									accessibilityLabel={`Ne plus proposer ${job.acronym}`}
									style={{
										width: 28,
										height: 28,
										borderRadius: 14,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.muted20,
									}}>
									<X size={14} color={palette.muted} />
								</Pressable>
							}
							last={
								i === suggestedJobs.length - 1 &&
								!(jobCategories.includes("formateur") && !isTrainer)
							}
						/>
					))}
					{/* Métier « Formateur » sans Espace formateur : les spécialités
					    (vérifiées par catégorie) se déclarent là-bas */}
					{jobCategories.includes("formateur") && !isTrainer && (
						<ChoiceRow
							palette={palette}
							icon={Presentation}
							tone='info'
							title='Déclarez vos spécialités'
							subtitle='SSIAP, SST, APS… à faire vérifier dans l’Espace formateur pour être recruté par les centres.'
							onPress={() => router.push("/trainerspace")}
							last
						/>
					)}
				</FormSection>

				{/* Documents requis pour les métiers choisis */}
				{jobsWithRequirements.length && !loadingDocs ? (
					<FormSection
						palette={palette}
						title='Documents requis pour vos métiers'
						footer={
							gaps.some((g) => g.kind === "diploma" && !g.code)
								? "Pour « Un diplôme », un seul des diplômes proposés suffit."
								: null
						}>
						{gaps.length === 0 ? (
							<ChoiceRow
								palette={palette}
								icon={CheckCircle}
								tone='success'
								title='Dossier complet'
								subtitle={`Tous les documents requis pour ${jobsWithRequirements
									.map((j) => j.acronym)
									.join(", ")} sont vérifiés.`}
								trailing={null}
								last
							/>
						) : (
							gaps.map((g, i) => {
								const pending = g.state === "pending";
								const forJobs =
									jobsWithRequirements.length > 1
										? `Pour ${g.jobs.join(", ")}`
										: null;
								return (
									<ChoiceRow
										key={g.key}
										palette={palette}
										icon={
											g.kind === "cnaps"
												? CreditCard
												: g.kind === "diploma" || g.kind === "renewal"
													? GraduationCap
													: g.kind === "license"
														? Car
														: Award
										}
										tone={pending ? "warning" : "danger"}
										title={g.label}
										subtitle={[
											pending
												? "En cours de vérification"
												: g.kind === "license"
													? "À ajouter dans votre profil"
													: g.kind === "renewal"
														? `${g.detail} · Voir les sessions`
														: g.detail,
											forJobs,
										]
											.filter(Boolean)
											.join(" · ")}
										trailing={pending ? null : undefined}
										onPress={
											pending
												? undefined
												: g.kind === "license"
													? () => router.push("/updateprofile")
													: g.kind === "renewal"
														? () =>
																router.push({
																	pathname: "/trainings",
																	params: { category: g.trainingCategory },
																})
														: () => startAdd(g.category, g.code)
										}
										last={i === gaps.length - 1}
									/>
								);
							})
						)}
					</FormSection>
				) : null}

				{loadingDocs && !docs.length ? (
					<ActivityIndicator
						color={palette.tint}
						style={{ marginTop: 8 }}
					/>
				) : (
					DOC_CATEGORIES.map((cat) => {
						const items = docs.filter((d) => d._category === cat.key);
						return (
							<FormSection
								key={cat.key}
								palette={palette}
								title={cat.section}>
								{items.map((doc) => (
									<DocRow
										key={doc.id}
										palette={palette}
										doc={doc}
										tone={cat.tone}
										onPress={() => {
											setSelectedDoc(doc);
											setStep("detail");
										}}
									/>
								))}
								<AddRow
									palette={palette}
									label={cat.addLabel}
									onPress={() => startAdd(cat.key)}
								/>
							</FormSection>
						);
					})
				)}

				{recyclingAlerts !== null ? (
					<FormSection
						palette={palette}
						title='Recyclage'
						footer={
							<FieldNote palette={palette}>
								Quand votre carte CNAPS, votre SSIAP ou votre SST
								expire dans les 2 mois, WeSafe vous signale les
								sessions de recyclage près de chez vous. Les centres
								de formation ne voient jamais qui est concerné.
							</FieldNote>
						}>
						<ChoiceRow
							palette={palette}
							icon={BellRing}
							title='Alertes de recyclage'
							trailing={
								<Switch
									value={recyclingAlerts}
									onValueChange={toggleRecyclingAlerts}
									accessibilityLabel='Alertes de recyclage'
									trackColor={{
										false: palette.muted50,
										true: palette.tint,
									}}
									thumbColor='#FFFFFF'
									ios_backgroundColor={palette.muted50}
								/>
							}
							last
						/>
					</FormSection>
				) : null}
			</>
		);
	};

	/* ---------------------------------------------------------------- */
	/* Étape : FICHE D'UN DOCUMENT                                        */
	/* ---------------------------------------------------------------- */

	const renderDetail = () => {
		if (!selectedDoc) return null;
		const doc = selectedDoc;
		const hobo = hoboOf(doc);
		const info = hobo
			? { acronym: "H0B0", name: hobo.title }
			: getDocInfo(doc._category, doc.type);
		const cat = getCategoryConfig(doc._category);
		const exp = hobo ? null : getExpiryInfo(doc.expires_at);
		const ssiap = ssiapInfo(doc);
		const cnaps = cnapsAdvice(doc);

		return (
			<>
				<DocumentStatusHero
					palette={palette}
					status={doc.status}
					// Motif du refus saisi par l'équipe (migration 20270131090000)
					texts={withRejectionReason(DETAIL_TEXTS, doc.status, doc.rejection_reason)}
				/>

				<FormSection palette={palette} title={cat.short}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							padding: 16,
						}}>
						<AcronymBadge palette={palette} tone={cat.tone}>
							{info.acronym || "DOC"}
						</AcronymBadge>
						<Text
							accessibilityRole='header'
							style={{
								flex: 1,
								fontSize: 17,
								lineHeight: 22,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							{info.name}
						</Text>
					</View>
					<Hairline palette={palette} />
					{doc._category === "cnaps" && doc.number ? (
						<InfoRow
							palette={palette}
							label='N° de carte'
							value={doc.number}
						/>
					) : null}
					{exp ? (
						<View>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									minHeight: 48,
									paddingHorizontal: 16,
								}}>
								<Text
									style={{
										fontSize: 16,
										lineHeight: 21,
										color: palette.text,
									}}>
									Fin de validité
								</Text>
								<Text
									style={{
										flex: 1,
										textAlign: "right",
										fontSize: 16,
										lineHeight: 21,
										fontFamily: exp.tone
											? "Inter_600SemiBold"
											: "Inter_400Regular",
										color: exp.tone
											? palette[exp.tone]
											: palette.muted,
									}}>
									{formatDate(doc.expires_at)}
								</Text>
							</View>
							<Hairline palette={palette} />
						</View>
					) : null}
					{hobo?.training ? (
						<InfoRow
							palette={palette}
							label='Fin de formation'
							value={formatDate(doc.issued_at)}
						/>
					) : null}
					{hobo?.recycle ? (
						<InfoRow
							palette={palette}
							label='Recyclage conseillé'
							value={hobo.recycle.replace("Recyclage conseillé le ", "")}
						/>
					) : null}
					{ssiap?.obtainedAt ? (
						<InfoRow
							palette={palette}
							label='Obtenu le'
							value={formatDate(ssiap.obtainedAt)}
						/>
					) : null}
					{ssiap && (!ssiap.sst || ssiap.obtainedAt) ? (
						<InfoRow
							palette={palette}
							label={ssiap.proofLabel}
							value={ssiap.proof || (ssiap.sst ? "Aucun" : "Aucune")}
						/>
					) : null}
					<InfoRow
						palette={palette}
						label='Envoyé le'
						value={formatDate(doc.created_at)}
						last
					/>
				</FormSection>

				{/* H0B0 : la formation ne vaut pas habilitation */}
				{hobo ? (
					<FormSection
						palette={palette}
						footer={`${HOBO_EMPLOYER_NOTE}. Les entreprises voient cette mention sur votre profil.`}>
						{doc.employer_title_url ? (
							<ChoiceRow
								palette={palette}
								icon={FileText}
								title="Voir le titre d'habilitation"
								subtitle='Délivré par un employeur'
								onPress={() =>
									openSentFile({ document_url: doc.employer_title_url })
								}
							/>
						) : null}
						<ChoiceRow
							palette={palette}
							icon={GraduationCap}
							tone={hobo.recycleDue ? "warning" : "tint"}
							title={hobo.recycleDue ? "Recyclage conseillé" : "Ajouter une formation plus récente"}
							subtitle={hobo.recycle || "Formation H0B0"}
							onPress={() => startAdd("certification", "HO_BO")}
							last
						/>
					</FormSection>
				) : null}

				{/* Carte CNAPS expirée ou à renouveler sous 3 mois */}
				{cnaps ? (
					<FormSection palette={palette} footer={cnaps.detail}>
						<ChoiceRow
							palette={palette}
							icon={AlertCircle}
							tone={cnaps.tone}
							title='Ajouter ma nouvelle carte'
							subtitle={cnaps.label}
							onPress={() =>
								startAdd("cnaps", String(doc.type).toUpperCase())
							}
							last
						/>
					</FormSection>
				) : null}

				{/* SSIAP : recyclage ou remise à niveau selon l'échéance et les heures en poste */}
				{ssiap?.advice && !ssiap.sst ? (
					<FormSection palette={palette} footer={ssiap.advice.detail}>
						<ChoiceRow
							palette={palette}
							icon={GraduationCap}
							tone={ssiap.advice.tone === "danger" ? "danger" : "warning"}
							title={ssiap.advice.label}
							subtitle='Ajoutez votre nouvelle attestation une fois la formation faite'
							onPress={() =>
								startAdd("diploma", String(doc.type).toUpperCase())
							}
							last
						/>
					</FormSection>
				) : null}

				{/* SST daté : ajouter le dernier MAC SST sur le même certificat */}
				{ssiap?.sst && doc.status !== "rejected" && !isUndatedRenewal(doc) ? (
					<FormSection
						palette={palette}
						footer='Votre certificat reste le même : le MAC SST prolonge sa validité de 2 ans.'>
						<ChoiceRow
							palette={palette}
							icon={RotateCw}
							tone={ssiap.advice?.tone === "danger" ? "danger" : ssiap.advice ? "warning" : "tint"}
							title='Ajouter mon MAC SST'
							subtitle={ssiap.advice?.label || "Renouveler mon SST"}
							onPress={() => startRenewSst(doc)}
							last
						/>
					</FormSection>
				) : null}

				{/* SST sans date : à compléter avec sa date d'obtention */}
				{isUndatedRenewal(doc) ? (
					<FormSection
						palette={palette}
						footer={`La date d'obtention (ou du dernier ${getRenewal(doc._category, doc.type).label}) permet de calculer la validité de 2 ans. Sans elle, ce certificat ne compte pas pour vos métiers.`}>
						<ChoiceRow
							palette={palette}
							icon={AlertCircle}
							tone='warning'
							title='Compléter mon SST'
							subtitle="Date d'obtention manquante"
							onPress={() =>
								doc.status === "rejected"
									? startAdd("certification", String(doc.type).toUpperCase())
									: startRenewSst(doc)
							}
							last
						/>
					</FormSection>
				) : null}

				{/* SST expiré ou à échéance sous 90 jours : sessions de MAC */}
				{getRenewal(doc._category, doc.type) &&
				doc.expires_at &&
				new Date(doc.expires_at).getTime() <
					Date.now() + 90 * 24 * 60 * 60 * 1000 ? (
					<FormSection
						palette={palette}
						footer={
							isDocExpired(doc)
								? `Après le ${getRenewal(doc._category, doc.type).label}, ajoutez votre nouveau certificat avec sa date.`
								: "À faire avant l'échéance pour garder votre certificat valide."
						}>
						<ChoiceRow
							palette={palette}
							icon={GraduationCap}
							tone={isDocExpired(doc) ? "danger" : "warning"}
							title={`Trouver un ${getRenewal(doc._category, doc.type).label}`}
							subtitle='Sessions près de chez vous'
							onPress={() =>
								router.push({
									pathname: "/trainings",
									params: {
										category: getRenewal(doc._category, doc.type)
											.training_category,
									},
								})
							}
							last
						/>
					</FormSection>
				) : null}

				{doc.document_url ? (
					<FormSection palette={palette}>
						<ChoiceRow
							palette={palette}
							icon={isPdfUrl(doc.document_url) ? FileText : Paperclip}
							title='Voir le fichier envoyé'
							subtitle={isPdfUrl(doc.document_url) ? "Document PDF" : "Photo"}
							trailing={
								openingFile ? (
									<ActivityIndicator size='small' color={palette.muted} />
								) : undefined
							}
							onPress={() => openSentFile(doc)}
							last
						/>
					</FormSection>
				) : null}

				<DocumentViewer
					url={viewerUrl}
					title={info.acronym || info.name}
					visible={!!viewerUrl}
					onClose={() => setViewerUrl(null)}
				/>

				<Pressable
					onPress={() => deleteDoc(doc)}
					disabled={isArchiving}
					accessibilityRole='button'
					style={({ pressed }) => ({
						alignSelf: "center",
						opacity: pressed || isArchiving ? 0.5 : 1,
					})}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
							paddingVertical: 12,
							paddingHorizontal: 16,
						}}>
						{isArchiving ? (
							<ActivityIndicator size='small' color={palette.danger} />
						) : null}
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_500Medium",
								color: palette.danger,
							}}>
							{isArchiving ? "Suppression…" : "Supprimer ce document"}
						</Text>
					</View>
				</Pressable>
			</>
		);
	};

	/* ---------------------------------------------------------------- */
	/* Étape : CATÉGORIE                                                  */
	/* ---------------------------------------------------------------- */

	const renderCategory = () => (
		<FormSection palette={palette}>
			{DOC_CATEGORIES.map((cat, i) => (
				<ChoiceRow
					key={cat.key}
					palette={palette}
					icon={cat.icon}
					tone={cat.tone}
					title={cat.label}
					subtitle={cat.subtitle}
					onPress={() => {
						setSelectedCategory(cat.key);
						setStep("type");
					}}
					last={i === DOC_CATEGORIES.length - 1}
				/>
			))}
		</FormSection>
	);

	/* ---------------------------------------------------------------- */
	/* Étape : TYPE                                                       */
	/* ---------------------------------------------------------------- */

	const renderType = () => {
		const cat = getCategoryConfig(selectedCategory);
		const items =
			selectedCategory === "cnaps"
				? CNAPS_ACTIVITIES
				: selectedCategory === "diploma"
					? DIPLOMAS
					: CERTIFICATIONS;
		const now = new Date();
		const isExpiredDoc = (d) =>
			!!d.expires_at && new Date(d.expires_at) < now;

		return (
			<FormSection
				palette={palette}
				footer='Un document déjà dans votre dossier ne peut pas être envoyé deux fois.'>
				{items.map((item, i) => {
					const sameType = docs.filter(
						(d) =>
							d._category === selectedCategory &&
							d.type === item.code,
					);
					// Document en cours de validité (bloque un nouvel envoi)
					const existing = sameType.find((d) => !isExpiredDoc(d));
					// Uniquement expiré : re-soumission autorisée
					const expired = !existing && sameType.length > 0;
					return (
						<TypeRow
							key={item.code}
							palette={palette}
							item={item}
							tone={cat.tone}
							existing={existing}
							expired={expired}
							onPress={() => {
								setSelectedType(item);
								setStep("upload");
							}}
							last={i === items.length - 1}
						/>
					);
				})}
			</FormSection>
		);
	};

	/* ---------------------------------------------------------------- */
	/* Étape : FICHIER                                                    */
	/* ---------------------------------------------------------------- */

	const numberLeft = 7 - cnapsCardNumber.length;
	const needsNumber = selectedCategory === "cnaps";
	const ssiapMissing = isHobo
		? !validityDate
			? "Indiquez la date de fin de formation."
			: null
		: isSst
		? !validityDate
			? "Indiquez la date d'obtention du certificat SST."
			: sstNeedsProof && !ssiap.hasProof
				? "Indiquez si vous avez suivi un MAC SST."
				: sstProofOn && !ssiap.proofDate
					? "Indiquez la date du MAC SST."
					: sstProofOn && ssiap.proofDate < validityDate
						? "Le MAC SST ne peut pas être antérieur au certificat."
						: sstProofOn && !ssiap.proofFile
							? "Ajoutez l'attestation du MAC SST."
							: null
		: !isSsiap
		? null
		: !validityDate
			? "Indiquez la date d'obtention du diplôme."
			: ssiapNeedsProof && !ssiap.hasProof
				? "Indiquez si vous avez une attestation de recyclage ou de remise à niveau."
				: ssiapProofOn && !ssiap.proofType
					? "Choisissez le type de l'attestation."
					: ssiapProofOn && !ssiap.proofDate
						? "Indiquez la date de l'attestation."
						: ssiapProofOn && ssiap.proofDate < validityDate
							? "L'attestation ne peut pas être antérieure au diplôme."
							: ssiapProofOn && !ssiap.proofFile
								? "Ajoutez le fichier de l'attestation."
								: ssiapPhaseNow === "soon" && !ssiap.hours
									? "Répondez à la question sur vos heures en poste."
									: null;
	// Renouvellement d'un SST (étape « renew ») : MAC exigé, sauf pour un ancien
	// envoi sans date dont le certificat a moins de 2 ans
	const renewDoc = step === "renew" ? selectedDoc : null;
	const renewMacRequired =
		!!renewDoc && (!!renewDoc.issued_at || sstNeedsMac(validityDate));
	const renewHasMac = !!ssiap.proofDate || !!ssiap.proofFile;
	const renewMissing = !renewDoc
		? null
		: !validityDate
			? "Indiquez la date d'obtention du certificat."
			: (renewMacRequired || renewHasMac) && !ssiap.proofDate
				? "Indiquez la date du MAC SST."
				: ssiap.proofDate && ssiap.proofDate < validityDate
					? "Le MAC SST ne peut pas être antérieur au certificat."
					: ssiap.proofDate &&
						  renewDoc.renewal_date &&
						  toIsoDate(ssiap.proofDate) <= renewDoc.renewal_date
						? "Ce MAC SST n'est pas plus récent que celui déjà enregistré."
						: renewHasMac && !ssiap.proofFile
							? "Ajoutez l'attestation du MAC SST."
							: null;
	const canSubmit =
		!!docImage &&
		!isSubmitting &&
		(!needsNumber || numberLeft === 0) &&
		(!uploadRenewal || !!validityDate) &&
		!ssiapMissing;
	const missingNote = ssiapMissing
		? ssiapMissing
		: !docImage
		? "Ajoutez une photo ou un fichier du document."
		: needsNumber && numberLeft > 0
			? `Saisissez le numéro de carte (${plural(numberLeft, "chiffre")} restant${numberLeft > 1 ? "s" : ""}).`
			: uploadRenewal && !validityDate
				? "Indiquez la date d'obtention du certificat."
				: null;
	// Échéance calculée (SST) à partir de la date d'obtention
	const computedExpiry =
		uploadRenewal && validityDate
			? addYears(validityDate, selectedType?.validity_years || 2)
			: null;

	/** Date et fichier de la dernière attestation (SSIAP) ou du dernier MAC (SST). */
	const renderProofFile = (label) => {
		const set = (patch) => setSsiap((v) => ({ ...v, ...patch }));
		return (
			<>
				<FormSection palette={palette} title={label}>
					<PickerRow
						palette={palette}
						label='Date'
						value={
							ssiap.proofDate ? formatLongDate(ssiap.proofDate) : null
						}
						placeholder='Obligatoire'
						onPress={() => {
							Keyboard.dismiss();
							setShowProofDatePicker(true);
						}}
					/>
					<Hairline palette={palette} />
					{ssiap.proofFile?.isPdf ? (
						<PdfPreview
							palette={palette}
							name={ssiap.proofFile.name}
							onRemove={() => set({ proofFile: null })}
						/>
					) : (
						<DocumentSlot
							palette={palette}
							label={label}
							image={ssiap.proofFile}
							aspectRatio={4 / 3}
							onPick={() => {
								Keyboard.dismiss();
								pickFromGallery((f) => set({ proofFile: f }));
							}}
							onRemove={() => set({ proofFile: null })}
						/>
					)}
					<Hairline palette={palette} />
					<ChoiceRow
						palette={palette}
						icon={Paperclip}
						tone='muted'
						title='Importer un fichier'
						subtitle='PDF ou image depuis Fichiers'
						onPress={() => pickFromFiles((f) => set({ proofFile: f }))}
						last
					/>
				</FormSection>
				<DateTimePickerModal
					isVisible={showProofDatePicker}
					mode='date'
					minimumDate={validityDate || undefined}
					maximumDate={new Date()}
					date={ssiap.proofDate || undefined}
					onConfirm={(date) => {
						set({ proofDate: date, hours: null });
						setShowProofDatePicker(false);
					}}
					onCancel={() => setShowProofDatePicker(false)}
					locale='fr_FR'
					pickerStyleIOS={{ alignItems: "center" }}
					isDarkModeEnabled={isDark}
					confirmTextIOS='Valider'
					cancelTextIOS='Annuler'
					buttonTextColorIOS={palette.tint}
				/>
			</>
		);
	};

	/** H0B0 : titre d'habilitation d'un employeur (facultatif), recyclage conseillé. */
	const renderHobo = () => (
		<>
			<FormSection
				palette={palette}
				title="Titre d'habilitation (facultatif)"
				footer="Si un employeur vous a déjà délivré un titre d'habilitation.">
				{employerFile?.isPdf ? (
					<PdfPreview
						palette={palette}
						name={employerFile.name}
						onRemove={() => setEmployerFile(null)}
					/>
				) : (
					<DocumentSlot
						palette={palette}
						label="Titre d'habilitation"
						image={employerFile}
						aspectRatio={4 / 3}
						onPick={() => {
							Keyboard.dismiss();
							pickFromGallery(setEmployerFile);
						}}
						onRemove={() => setEmployerFile(null)}
					/>
				)}
				<Hairline palette={palette} />
				<ChoiceRow
					palette={palette}
					icon={Paperclip}
					tone='muted'
					title='Importer un fichier'
					subtitle='PDF ou image depuis Fichiers'
					onPress={() => pickFromFiles(setEmployerFile)}
					last
				/>
			</FormSection>
			<View style={{ marginTop: -16, marginHorizontal: 4, gap: 8 }}>
				{hoboRecycle ? (
					<FieldNote palette={palette}>
						{`Recyclage conseillé le ${dmy(hoboRecycle)} (date de formation + 3 ans).`}
					</FieldNote>
				) : null}
				<FieldNote palette={palette}>
					{`La formation H0B0 ne vaut pas habilitation : ${HOBO_EMPLOYER_NOTE.charAt(0).toLowerCase()}${HOBO_EMPLOYER_NOTE.slice(1)}. Les entreprises verront cette mention sur votre profil.`}
				</FieldNote>
			</View>
		</>
	);

	/** SST : dernier MAC SST (certificat de plus de 2 ans), échéance et conseil. */
	const renderSst = () => {
		const set = (patch) => setSsiap((v) => ({ ...v, ...patch }));
		const advice = sstAdvice(sstEnd);
		const expired = advice?.tone === "danger";
		const showEnd = !sstNeedsProof || !!ssiap.hasProof;
		return (
			<>
				{sstNeedsProof ? (
					<FormSection
						palette={palette}
						title='Dernier MAC SST'
						footer={
							ssiap.hasProof === "no"
								? "Vous pouvez continuer : l'échéance est calculée à partir de la date du certificat."
								: "Votre certificat a plus de 2 ans : l'échéance se calcule à partir de votre dernier MAC SST (maintien et actualisation des compétences)."
						}>
						<RadioRow
							palette={palette}
							label="J'ai suivi un MAC SST"
							selected={ssiap.hasProof === "yes"}
							onPress={() => set({ hasProof: "yes" })}
						/>
						<RadioRow
							palette={palette}
							label="Je n'en ai pas"
							selected={ssiap.hasProof === "no"}
							onPress={() => set({ hasProof: "no" })}
							last
						/>
					</FormSection>
				) : null}

				{sstProofOn ? renderProofFile("Attestation MAC SST") : null}

				{showEnd && sstEnd ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote palette={palette} tone={expired ? "danger" : undefined}>
							{expired
								? `Échéance dépassée depuis le ${formatLongDate(sstEnd)} (document le plus récent + 2 ans).`
								: `Échéance : ${formatLongDate(sstEnd)} (document le plus récent + 2 ans).`}
						</FieldNote>
					</View>
				) : null}

				{showEnd && advice ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote
							palette={palette}
							tone={expired ? "danger" : "warning"}>
							{`${advice.label}. ${advice.detail}${expired ? " Vous pouvez tout de même l'enregistrer." : ""}`}
						</FieldNote>
					</View>
				) : null}
			</>
		);
	};

	/** SSIAP : dernière attestation (diplôme de plus de 3 ans), échéance, heures en poste. */
	const renderSsiap = () => {
		const set = (patch) => setSsiap((v) => ({ ...v, ...patch }));
		const advice =
			ssiapPhaseNow === "soon" && !ssiap.hours
				? null
				: ssiapAdvice(ssiapEnd, ssiap.hours);
		const showEnd = !ssiapNeedsProof || !!ssiap.hasProof;
		return (
			<>
				{ssiapNeedsProof ? (
					<FormSection
						palette={palette}
						title='Dernière attestation'
						footer={
							ssiap.hasProof === "no"
								? "Vous pouvez continuer : l'échéance est calculée à partir de la date du diplôme."
								: "Votre diplôme a plus de 3 ans : l'échéance se calcule à partir de votre dernière attestation de recyclage ou de remise à niveau."
						}>
						<RadioRow
							palette={palette}
							label="J'ai une attestation"
							selected={ssiap.hasProof === "yes"}
							onPress={() => set({ hasProof: "yes", hours: null })}
						/>
						<RadioRow
							palette={palette}
							label="Je n'en ai pas"
							selected={ssiap.hasProof === "no"}
							onPress={() => set({ hasProof: "no", hours: null })}
							last
						/>
					</FormSection>
				) : null}

				{ssiapProofOn ? (
					<>
						<FormSection palette={palette} title="Type d'attestation">
							{SSIAP_RENEWAL_TYPES.map((t, i) => (
								<RadioRow
									key={t.key}
									palette={palette}
									label={t.label}
									selected={ssiap.proofType === t.key}
									onPress={() => set({ proofType: t.key })}
									last={i === SSIAP_RENEWAL_TYPES.length - 1}
								/>
							))}
						</FormSection>
						{renderProofFile("Attestation")}
					</>
				) : null}

				{showEnd && ssiapEnd ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote
							palette={palette}
							tone={ssiapPhaseNow === "expired" ? "danger" : undefined}>
							{ssiapPhaseNow === "expired"
								? `Échéance dépassée depuis le ${formatLongDate(ssiapEnd)} (document le plus récent + 3 ans).`
								: `Échéance : ${formatLongDate(ssiapEnd)} (document le plus récent + 3 ans).`}
						</FieldNote>
					</View>
				) : null}

				{showEnd && ssiapPhaseNow === "soon" ? (
					<FormSection palette={palette} title={SSIAP_HOURS_QUESTION}>
						{SSIAP_HOURS_OPTIONS.map((o, i) => (
							<RadioRow
								key={o.key}
								palette={palette}
								label={o.label}
								selected={ssiap.hours === o.key}
								onPress={() => set({ hours: o.key })}
								last={i === SSIAP_HOURS_OPTIONS.length - 1}
							/>
						))}
					</FormSection>
				) : null}

				{showEnd && advice ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote
							palette={palette}
							tone={advice.tone === "danger" ? "danger" : "warning"}>
							{`${advice.label}. ${advice.detail}`}
						</FieldNote>
					</View>
				) : null}
			</>
		);
	};

	/** SST déjà au dossier : le certificat, puis le MAC SST à ajouter en dessous. */
	const renderRenew = () => {
		const doc = selectedDoc;
		if (!doc) return null;
		const latestMac =
			ssiap.proofDate &&
			(!doc.renewal_date || toIsoDate(ssiap.proofDate) > doc.renewal_date)
				? ssiap.proofDate
				: doc.renewal_date;
		const end = validityDate ? sstExpiry(validityDate, latestMac || null) : null;
		const advice = sstAdvice(end);
		const expired = advice?.tone === "danger";
		const docExpired = isDocExpired(doc);
		return (
			<>
				<FormSection palette={palette} title='Certificat SST'>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							padding: 16,
						}}>
						<AcronymBadge palette={palette} tone='warning'>
							SST
						</AcronymBadge>
						<Text
							style={{
								flex: 1,
								fontSize: 17,
								lineHeight: 22,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							Sauveteur Secouriste du Travail
						</Text>
					</View>
					<Hairline palette={palette} />
					{doc.issued_at ? (
						<InfoRow
							palette={palette}
							label='Obtenu le'
							value={formatDate(doc.issued_at)}
						/>
					) : (
						<>
							<PickerRow
								palette={palette}
								label="Date d'obtention"
								value={validityDate ? formatLongDate(validityDate) : null}
								placeholder='Obligatoire'
								onPress={() => setShowDatePicker(true)}
							/>
							<Hairline palette={palette} />
						</>
					)}
					{doc.renewal_date ? (
						<InfoRow
							palette={palette}
							label='Dernier MAC SST'
							value={formatDate(doc.renewal_date)}
						/>
					) : null}
					{doc.expires_at ? (
						<InfoRow
							palette={palette}
							label={docExpired ? "Expiré le" : "Expire le"}
							value={formatDate(doc.expires_at)}
						/>
					) : null}
					{doc.document_url ? (
						<ChoiceRow
							palette={palette}
							icon={isPdfUrl(doc.document_url) ? FileText : Paperclip}
							title='Voir le certificat'
							subtitle={isPdfUrl(doc.document_url) ? "Document PDF" : "Photo"}
							trailing={
								openingFile ? (
									<ActivityIndicator size='small' color={palette.muted} />
								) : undefined
							}
							onPress={() => openSentFile(doc)}
							last
						/>
					) : null}
				</FormSection>

				{renderProofFile(
					renewMacRequired ? "Ajouter le MAC SST" : "Ajouter le MAC SST (facultatif)",
				)}

				{end ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote palette={palette} tone={expired ? "danger" : undefined}>
							{expired
								? `Échéance dépassée depuis le ${formatLongDate(end)} (document le plus récent + 2 ans).`
								: `Nouvelle échéance : ${formatLongDate(end)} (document le plus récent + 2 ans).`}
						</FieldNote>
					</View>
				) : null}
				{advice ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
						<FieldNote palette={palette} tone={expired ? "danger" : "warning"}>
							{`${advice.label}. ${advice.detail}`}
						</FieldNote>
					</View>
				) : null}

				<DocumentViewer
					url={viewerUrl}
					title='SST'
					visible={!!viewerUrl}
					onClose={() => setViewerUrl(null)}
				/>
				<DateTimePickerModal
					isVisible={showDatePicker}
					mode='date'
					maximumDate={new Date()}
					date={validityDate || undefined}
					onConfirm={(date) => {
						setValidityDate(date);
						setShowDatePicker(false);
					}}
					onCancel={() => setShowDatePicker(false)}
					locale='fr_FR'
					pickerStyleIOS={{ alignItems: "center" }}
					isDarkModeEnabled={isDark}
					confirmTextIOS='Valider'
					cancelTextIOS='Annuler'
					buttonTextColorIOS={palette.tint}
				/>
			</>
		);
	};

	const renderUpload = () => {
		const cat = getCategoryConfig(selectedCategory);
		const hasDetails = needsNumber || !!selectedType?.validity_years;

		return (
			<>
				<FormSection palette={palette} title={cat.short}>
					<ChoiceRow
						palette={palette}
						icon={cat.icon}
						tone={cat.tone}
						title={selectedType?.acronym || selectedType?.name}
						subtitle={selectedType?.acronym ? selectedType.name : null}
						onPress={goBack}
						trailing={
							<Text
								style={{
									fontSize: 15,
									fontFamily: "Inter_500Medium",
									color: palette.tint,
								}}>
								Modifier
							</Text>
						}
						last
					/>
				</FormSection>

				{hasDetails ? (
					<FormSection
						palette={palette}
						title='Informations'
						footer={
							needsNumber && cnapsCardNumber.length > 0 && numberLeft > 0 ? (
								<FieldNote palette={palette} tone='warning'>
									{plural(numberLeft, "chiffre")} restant
									{numberLeft > 1 ? "s" : ""}
								</FieldNote>
							) : needsNumber && numberLeft === 0 ? (
								<FieldNote
									palette={palette}
									tone='success'
									icon={CheckCircle}>
									Numéro complet
								</FieldNote>
							) : needsNumber ? (
								<FieldNote palette={palette}>
									Les 7 derniers chiffres du numéro inscrit sur
									votre carte.
								</FieldNote>
							) : null
						}>
						{needsNumber ? (
							<FormRow
								palette={palette}
								label='N° de carte'
								required
								last={!selectedType?.validity_years}>
								<RowInput
									palette={palette}
									value={cnapsCardNumber}
									onChangeText={(t) =>
										setCnapsCardNumber(
											t.replace(/\D/g, "").slice(0, 7),
										)
									}
									keyboardType='number-pad'
									maxLength={7}
									placeholder='7 derniers chiffres'
									accessibilityLabel='Numéro de carte, 7 derniers chiffres'
									style={{ fontVariant: ["tabular-nums"] }}
								/>
							</FormRow>
						) : null}
						{selectedType?.validity_years ? (
							<PickerRow
								palette={palette}
								label={
									isHobo
										? "Fin de formation"
										: isSsiap
										? "Obtenu le"
										: uploadRenewal
											? "Obtenu le"
											: "Fin de validité"
								}
								value={
									validityDate ? formatLongDate(validityDate) : null
								}
								placeholder={
									uploadRenewal || isSsiap || isHobo ? "Obligatoire" : "Facultatif"
								}
								onPress={() => {
									Keyboard.dismiss();
									setShowDatePicker(true);
								}}
								last
							/>
						) : null}
					</FormSection>
				) : null}

				{(computedExpiry || uploadRenewal) && !isSst ? (
					<View style={{ marginTop: -16, marginHorizontal: 4 }}>
				{computedExpiry ? (
					<FieldNote
						palette={palette}
						tone={isDocExpired({ expires_at: computedExpiry }) ? "danger" : undefined}>
						{isDocExpired({ expires_at: computedExpiry })
							? `Ce certificat a expiré le ${formatLongDate(computedExpiry)} (validité ${plural(selectedType?.validity_years || 2, "an")}). Pour le retrouver, suivez un ${uploadRenewal.label} : vous pouvez tout de même l'enregistrer.`
							: `Valable jusqu'au ${formatLongDate(computedExpiry)}. Indiquez la date de votre dernier ${uploadRenewal.label} si vous en avez suivi un.`}
					</FieldNote>
				) : uploadRenewal ? (
					<FieldNote palette={palette}>
						Date figurant sur votre certificat SST, ou celle de votre dernier{" "}
						{uploadRenewal.label} : l'échéance (2 ans) est calculée automatiquement.
					</FieldNote>
				) : null}
					</View>
				) : null}

				{/* Carte CNAPS à renouveler sous 3 mois (ou expirée) : signalé dès la saisie */}
				{selectedCategory === "cnaps" && validityDate
					? (() => {
							const advice = cnapsAdvice({
								_category: "cnaps",
								expires_at: toIsoDate(validityDate),
							});
							return advice ? (
								<View style={{ marginTop: -16, marginHorizontal: 4 }}>
									<FieldNote palette={palette} tone={advice.tone}>
										{`${advice.label}. ${advice.detail}`}
									</FieldNote>
								</View>
							) : null;
						})()
					: null}

				{validityDate && !uploadRenewal && !isSsiap && !isHobo ? (
					<Pressable
						onPress={() => setValidityDate(null)}
						accessibilityRole='button'
						hitSlop={8}
						style={({ pressed }) => ({
							alignSelf: "flex-start",
							marginTop: -16,
							marginLeft: 4,
							opacity: pressed ? 0.5 : 1,
						})}>
						<Text
							style={{
								fontSize: 14,
								fontFamily: "Inter_500Medium",
								color: palette.tint,
							}}>
							Retirer la date
						</Text>
					</Pressable>
				) : null}

				<FormSection
					palette={palette}
					title={
						selectedCategory === "diploma"
							? "Diplôme"
							: isSst
								? "Certificat SST"
								: isHobo
									? "Attestation ou avis après formation"
									: "Fichier"
					}
					footer='Photo nette, document entier et lisible. Les PDF sont acceptés.'>
					{docImage?.isPdf ? (
						<PdfPreview
							palette={palette}
							name={docImage.name}
							onRemove={() => setDocImage(null)}
						/>
					) : (
						<DocumentSlot
							palette={palette}
							label={selectedType?.acronym || "Document"}
							image={docImage}
							aspectRatio={needsNumber ? 1.586 : 4 / 3}
							onPick={() => {
								Keyboard.dismiss();
								pickFromGallery();
							}}
							onCamera={() => {
								Keyboard.dismiss();
								setProDocImage(null);
								router.push("/cameraprodocs");
							}}
							onRemove={() => setDocImage(null)}
						/>
					)}
					<Hairline palette={palette} />
					<ChoiceRow
						palette={palette}
						icon={Paperclip}
						tone='muted'
						title='Importer un fichier'
						subtitle='PDF ou image depuis Fichiers'
						onPress={() => pickFromFiles()}
						last
					/>
				</FormSection>

				{/* SSIAP : attestation, échéance et heures après le diplôme ; SST : dernier MAC */}
				{isSsiap && validityDate ? renderSsiap() : null}
				{isSst && validityDate ? renderSst() : null}
				{isHobo ? renderHobo() : null}

				<DateTimePickerModal
					isVisible={showDatePicker}
					mode='date'
					minimumDate={uploadRenewal || isSsiap || isHobo ? undefined : new Date()}
					maximumDate={uploadRenewal || isSsiap || isHobo ? new Date() : undefined}
					date={validityDate || undefined}
					onConfirm={(date) => {
						setValidityDate(date);
						if (isSsiap || isSst) setSsiap((v) => ({ ...v, hours: null }));
						setShowDatePicker(false);
					}}
					onCancel={() => setShowDatePicker(false)}
					locale='fr_FR'
					// iOS : la roue a une largeur fixe et se calait à gauche
					pickerStyleIOS={{ alignItems: "center" }}
					// Thème de l'app (peut différer du réglage système)
					isDarkModeEnabled={isDark}
					confirmTextIOS='Valider'
					cancelTextIOS='Annuler'
					buttonTextColorIOS={palette.tint}
				/>
			</>
		);
	};

	/* ---------------------------------------------------------------- */
	/* Rendu                                                              */
	/* ---------------------------------------------------------------- */

	const STEP_TITLES = {
		category: {
			title: "Quel type de document ?",
			subtitle: "Choisissez la catégorie de votre document.",
		},
		type: {
			title: getCategoryConfig(selectedCategory).label,
			subtitle: "Sélectionnez le document à ajouter.",
		},
		upload: {
			title: "Ajouter le document",
			subtitle: "Une photo ou un PDF, bien lisible et en cours de validité.",
		},
	};
	const inFlow = flowIndex > 0;

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<KeyboardAvoidingContainer>
				<KeyboardAwareScrollView
					ref={scrollRef}
					showsVerticalScrollIndicator={false}
					keyboardDismissMode='interactive'
					contentContainerStyle={{
						flexGrow: 1,
						paddingHorizontal: 20,
						paddingTop: 20,
						paddingBottom: 32,
					}}>
					{/* Toucher en dehors d'un champ ferme le clavier */}
					<Pressable
						onPress={Keyboard.dismiss}
						accessible={false}
						style={{ flexGrow: 1, gap: 28 }}>
					{inFlow ? (
						<StepHeader
							palette={palette}
							step={flowIndex}
							total={flowSteps.length}
							title={STEP_TITLES[step].title}
							subtitle={STEP_TITLES[step].subtitle}
						/>
					) : null}
					<StepBody step={step}>
						{step === "list" && renderList()}
						{step === "detail" && renderDetail()}
						{step === "category" && renderCategory()}
						{step === "type" && renderType()}
						{step === "upload" && renderUpload()}
						{step === "renew" && renderRenew()}
					</StepBody>
					</Pressable>
				</KeyboardAwareScrollView>

				{step === "renew" ? (
					<BottomActionBar
						palette={palette}
						note={renewMissing}
						label={isSubmitting ? "Envoi en cours…" : "Envoyer pour vérification"}
						onPress={handleRenewSst}
						disabled={!!renewMissing || isSubmitting}
						loading={isSubmitting}
					/>
				) : null}
				{step === "upload" ? (
					<BottomActionBar
						palette={palette}
						note={missingNote}
						label={
							isSubmitting
								? "Envoi en cours…"
								: "Envoyer pour vérification"
						}
						onPress={handleSubmit}
						disabled={!canSubmit}
						loading={isSubmitting}
					/>
				) : null}
			</KeyboardAvoidingContainer>

			{/* Feuille — Mon métier */}
			<Actionsheet
				isOpen={showJobSheet}
				onClose={() => setShowJobSheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title='Mon métier'
						onClear={
							tempJobCategories.length > 0
								? () => setTempJobCategories([])
								: null
						}
					/>
					<ActionsheetScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%", height: windowHeight * 0.5 }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 16,
							gap: 24,
						}}>
						{Object.entries(JOBS_GROUPED).map(([groupKey, items]) => (
							<FormSection
								key={groupKey}
								palette={palette}
								title={JOB_GROUP_LABELS[groupKey] || groupKey}>
								{items.map((job, i) => {
									const isSel = tempJobCategories.includes(job.id);
									return (
										<CheckRow
											key={job.id}
											palette={palette}
											badge={job.acronym}
											label={job.name}
											selected={isSel}
											onPress={() =>
												setTempJobCategories((prev) =>
													isSel
														? prev.filter((v) => v !== job.id)
														: [...prev, job.id],
												)
											}
											last={i === items.length - 1}
										/>
									);
								})}
							</FormSection>
						))}
					</ActionsheetScrollView>
					<View
						style={{
							width: "100%",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: 32,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						<PrimaryButton
							palette={palette}
							label={
								savingJobs
									? "Enregistrement…"
									: tempJobCategories.length > 0
										? `Enregistrer (${tempJobCategories.length})`
										: "Enregistrer"
							}
							onPress={saveJobCategories}
							loading={savingJobs}
						/>
					</View>
				</ActionsheetContent>
			</Actionsheet>
		</View>
	);
};

// Documents pro (cartes CNAPS, diplômes, certifications) : protégés
export default withSensitiveGate(ProDocs, {
	title: "Documents protégés",
	message: "Déverrouillez pour afficher vos documents professionnels.",
	prompt: "Afficher vos documents",
});
