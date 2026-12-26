import React, { useState, useEffect, useCallback } from "react";
import Constants from "expo-constants";

import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	useRouter,
	useLocalSearchParams,
	useFocusEffect,
	Stack,
} from "expo-router";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import {
	FormSection,
	FieldNote,
	Hairline,
	groupCard,
} from "@/components/FormKit";
import {
	Building2,
	MapPin,
	Clock,
	FileText,
	Check,
	CircleCheck,
	Download,
	Pen,
	PenLine,
	Signature,
	AlertCircle,
} from "lucide-react-native";
import {
	Modal,
	ModalBackdrop,
	ModalContent,
	ModalBody,
} from "@/components/ui/modal";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useDataContext } from "@/context/DataContext";
import { SEND_CONTRACT_OTP, SIGN_CONTRACT } from "@/utils/activityEvents";

import { createSupabaseClient } from "@/lib/supabase";
import { withSignedUrls } from "@/utils/signedStorageUrl";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import axios from "axios";

import { OtpCodeInput } from "@/components/OtpCodeInput";
import { sendRecruitmentStatusEmail } from "@/utils/sendRecruitmentStatusEmail";
import { withSensitiveGate } from "@/components/SensitiveScreenGate";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;
const SUPABASE_STORAGE_BUCKET = "contracts";

// Erreurs de verify-contract-otp → messages affichés
const OTP_ERROR_MESSAGES = {
	"Code incorrect": "Code incorrect",
	"OTP expiré": "Code expiré. Demandez un nouveau code.",
	"OTP non trouvé pour ce contrat": "Aucun code en cours. Demandez un nouveau code.",
	"Trop de tentatives": "Trop de tentatives. Demandez un nouveau code.",
	"Invalid contract_id or otp format": "Le code doit contenir 6 chiffres",
	"Non authentifié": "Session expirée. Reconnectez-vous.",
	Forbidden: "Ce contrat ne vous concerne pas",
};

// Formater le SIRET avec des espaces : 123 456 789 00013
const formatSiret = (value) => {
	if (!value) return value;
	const cleaned = value.toString().replace(/\s/g, "");
	const match = cleaned.match(/^(\d{0,3})(\d{0,3})(\d{0,3})(\d{0,5})$/);
	if (match) {
		return [match[1], match[2], match[3], match[4]]
			.filter(Boolean)
			.join(" ");
	}
	return value;
};

const formatDateFR = (iso) => {
	if (!iso) return "—";
	try {
		return new Date(iso).toLocaleDateString("fr-FR");
	} catch {
		return "—";
	}
};

// ── HTML template helpers (used in handleDownloadAndUploadPdf) ──────────────
const fr = (iso) => {
	if (!iso) return "—";
	try {
		return new Date(iso).toLocaleDateString("fr-FR");
	} catch {
		return "—";
	}
};
const money = (v) => (v != null && v !== "" ? `${v} €` : null);
const row = (label, value) =>
	value
		? `<tr><td class="lbl">${label}</td><td class="val">${value}</td></tr>`
		: "";
const fmt2 = (n) =>
	n != null
		? n.toLocaleString("fr-FR", {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			})
		: "—";
const fmtH = (n) =>
	n != null
		? n.toLocaleString("fr-FR", {
				minimumFractionDigits: 0,
				maximumFractionDigits: 2,
			})
		: "—";

// ── Composants d'affichage (façon Réglages iOS) ─────────────────────────────

/** Ligne libellé / valeur dans une carte groupée. Masquée si la valeur est vide. */
const ContractRow = ({ palette, label, value, last, tabular }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: 12,
				minHeight: 48,
				paddingHorizontal: 16,
				paddingVertical: 13,
			}}>
			<Text
				style={{
					flexShrink: 0,
					maxWidth: "48%",
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
				}}>
				{label}
			</Text>
			<Text
				style={{
					flex: 1,
					textAlign: "right",
					fontSize: 15,
					lineHeight: 21,
					fontFamily: "Inter_500Medium",
					color: palette.text,
					fontVariant: tabular ? ["tabular-nums"] : undefined,
				}}>
				{String(value)}
			</Text>
		</View>
		{!last && <Hairline palette={palette} />}
	</View>
);

/** Section groupée : n'affiche que les lignes renseignées, rien si toutes sont vides. */
const ContractSection = ({ palette, title, rows, footer }) => {
	const filled = rows.filter(
		(r) => r && r.value !== null && r.value !== undefined && r.value !== "",
	);
	if (!filled.length) return null;
	return (
		<FormSection palette={palette} title={title} footer={footer}>
			{filled.map((r, i) => (
				<ContractRow
					key={r.label}
					palette={palette}
					label={r.label}
					value={r.value}
					tabular={r.tabular}
					last={i === filled.length - 1}
				/>
			))}
		</FormSection>
	);
};

/** Paragraphe dans une carte groupée (lieu, clauses, mentions). */
const ParagraphRow = ({ palette, children, muted, last }) => (
	<View>
		<Text
			style={{
				paddingHorizontal: 16,
				paddingVertical: 13,
				fontSize: 15,
				lineHeight: 22,
				color: muted ? palette.muted : palette.text,
			}}>
			{children}
		</Text>
		{!last && <Hairline palette={palette} />}
	</View>
);

/** Ligne avec pastille d'icône à gauche (lieux multiples, équipement). */
const IconRow = ({
	palette,
	icon: IconCmp,
	tone = "tint",
	title,
	subtitle,
	last,
}) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
				paddingVertical: 10,
			}}>
			<View
				style={{
					width: 30,
					height: 30,
					borderRadius: 8,
					borderCurve: "continuous",
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette[`${tone}20`],
				}}>
				<IconCmp size={16} color={palette[tone]} strokeWidth={2.25} />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.text,
					}}>
					{title}
				</Text>
				{subtitle ? (
					<Text
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{subtitle}
					</Text>
				) : null}
			</View>
		</View>
		{!last && <Hairline palette={palette} inset={16 + 30 + 12} />}
	</View>
);

/** Partie signataire : initiales, nom, rôle, état de la signature. */
const SignatureRow = ({ palette, role, name, signed, last }) => (
	<View>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 60,
				paddingHorizontal: 16,
				paddingVertical: 10,
			}}>
			<View
				style={{
					width: 36,
					height: 36,
					borderRadius: 18,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: signed
						? palette.success20
						: palette.muted20,
				}}>
				{signed ? (
					<Check
						size={18}
						color={palette.success}
						strokeWidth={2.75}
					/>
				) : (
					<PenLine
						size={16}
						color={palette.muted}
						strokeWidth={2.25}
					/>
				)}
			</View>
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					numberOfLines={1}
					style={{
						fontSize: 15,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{name || "—"}
				</Text>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
					}}>
					{role}
				</Text>
			</View>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 4,
					paddingHorizontal: 10,
					paddingVertical: 4,
					borderRadius: 999,
					backgroundColor: signed
						? palette.success20
						: palette.muted20,
				}}>
				{signed ? (
					<CircleCheck
						size={13}
						color={palette.success}
						strokeWidth={2.5}
					/>
				) : (
					<Clock size={13} color={palette.muted} strokeWidth={2.5} />
				)}
				<Text
					style={{
						fontSize: 12,
						lineHeight: 16,
						fontFamily: "Inter_600SemiBold",
						color: signed ? palette.success : palette.muted,
					}}>
					{signed ? "Signé" : "En attente"}
				</Text>
			</View>
		</View>
		{!last && <Hairline palette={palette} inset={16 + 36 + 12} />}
	</View>
);

/** Bouton d'action : plein (action principale) ou teinté (action secondaire). */
const ActionButton = ({
	palette,
	icon: IconCmp,
	label,
	onPress,
	variant = "filled",
}) => {
	const filled = variant === "filled";
	return (
		<PressableScale
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={label}
			style={{
				height: 52,
				borderRadius: 14,
				borderCurve: "continuous",
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: 8,
				paddingHorizontal: 16,
				backgroundColor: filled ? palette.tint : palette.tint20,
			}}>
			{IconCmp ? (
				<IconCmp
					size={19}
					color={filled ? "#FFFFFF" : palette.tint}
					strokeWidth={2.25}
				/>
			) : null}
			<Text
				numberOfLines={1}
				style={{
					fontSize: 17,
					lineHeight: 22,
					fontFamily: "Inter_600SemiBold",
					color: filled ? "#FFFFFF" : palette.tint,
				}}>
				{label}
			</Text>
		</PressableScale>
	);
};

// ── Template builders ────────────────────────────────────────────────────────
const buildContractCss = (ACCENT, ACCENT_LIGHT, footerText) => `
  @page {
    size: A4;
    margin: 24mm 22mm 20mm 22mm;
    @bottom-center {
      content: "${footerText} · Page " counter(page) " / " counter(pages);
      font-size: 7pt; color: #999;
    }
  }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; color: #1a1a1a; line-height: 1.6; margin: 0; padding: 5mm 6mm; }
  .doc-header { background: ${ACCENT}; color: #fff; padding: 20px 26px 16px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-start; border-radius: 4px; }
  .doc-header .company-block .company-name { font-size: 15pt; font-weight: 700; margin: 0 0 4px; }
  .doc-header .company-block p { margin: 1px 0; font-size: 8pt; opacity: 0.8; }
  .doc-header .title-block { text-align: right; }
  .doc-header .title-block .contract-title { font-size: 18pt; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; margin: 0; line-height: 1.1; }
  .doc-header .title-block .contract-sub { font-size: 9pt; opacity: 0.8; margin: 4px 0 0; }
  .doc-header .title-block .ref { display: inline-block; background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.35); border-radius: 20px; padding: 2px 10px; font-size: 7.5pt; margin-top: 6px; }
  .section { margin-bottom: 18px; page-break-inside: avoid; }
  .section-title { font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: ${ACCENT}; border-left: 3.5px solid ${ACCENT}; padding: 3px 0 3px 10px; margin: 0 0 10px; background: ${ACCENT_LIGHT}; }
  .two-col { display: flex; gap: 16px; }
  .two-col > div { flex: 1; }
  .col-label { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: ${ACCENT}; margin: 0 0 6px; padding-bottom: 3px; border-bottom: 1px solid #d0daea; }
  table.data { width: 100%; border-collapse: collapse; }
  table.data td { padding: 5px 8px; vertical-align: top; font-size: 9pt; border-bottom: 1px solid #eee; }
  table.data td.lbl { width: 40%; color: #555; font-size: 8.5pt; }
  table.data td.val { font-weight: 500; color: #1a1a1a; }
  table.data tr:nth-child(even) td { background-color: #f7f9fc; }
  .legal { font-size: 9pt; text-align: justify; color: #333; margin: 6px 0 0; line-height: 1.65; }
  .legal strong { color: #1a1a1a; }
  .info-box { background: #f7f9fc; border: 1px solid #d0daea; border-left: 3px solid ${ACCENT}; border-radius: 3px; padding: 10px 14px; font-size: 9pt; margin-top: 8px; line-height: 1.6; }
  .warn-box { background: #fff5f5; border: 1px solid #f0b4b4; border-left: 3px solid #c0392b; border-radius: 3px; padding: 10px 14px; font-size: 9pt; margin-top: 8px; line-height: 1.6; }
  .salary-box { background: #f0f5ff; border: 1.5px solid #a5b8d8; border-radius: 4px; padding: 12px 16px; margin-top: 10px; }
  .salary-box .salary-title { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: ${ACCENT}; margin: 0 0 8px; }
  .salary-box table { width: 100%; border-collapse: collapse; }
  .salary-box td { padding: 3px 0; font-size: 9pt; }
  .salary-box td.sl { color: #555; }
  .salary-box td.sv { font-weight: 600; text-align: right; color: #1a1a1a; }
  .salary-box .total-row td { border-top: 1.5px solid #a5b8d8; padding-top: 7px; font-weight: 700; font-size: 10pt; color: ${ACCENT}; }
  table.planning { width: 100%; border-collapse: collapse; margin-top: 6px; }
  table.planning th { background: ${ACCENT}; color: #fff; font-size: 8pt; text-align: left; padding: 5px 8px; font-weight: 600; }
  table.planning td { padding: 5px 8px; font-size: 9pt; border-bottom: 1px solid #e8e8e8; }
  table.planning tr:nth-child(even) td { background: #f7f9fc; }
  .planning-section-row td { background: #eef2f8 !important; font-size: 8pt; font-weight: 700; color: ${ACCENT}; padding: 4px 8px; }
  .sig-page { page-break-before: always; padding-top: 4px; }
  .sig-intro { font-size: 9pt; color: #444; margin-bottom: 20px; padding: 10px 14px; background: #f7f9fc; border: 1px solid #ddd; border-radius: 3px; }
  .sig-grid { display: flex; justify-content: space-between; gap: 20px; margin-top: 10px; }
  .sig-block { flex: 1; border: 1.5px solid #ccc; border-radius: 6px; padding: 16px 18px; }
  .sig-role { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; color: ${ACCENT}; letter-spacing: 0.8px; background: ${ACCENT_LIGHT}; margin: -16px -18px 12px; padding: 5px 12px; border-radius: 4px 4px 0 0; border-bottom: 1px solid #d0daea; }
  .sig-name { font-size: 10.5pt; font-weight: 700; margin: 0 0 2px; }
  .sig-meta { font-size: 8pt; color: #666; margin-bottom: 14px; }
  .sig-img-area { min-height: 90px; position: relative; border: 1px dashed #ccc; border-radius: 4px; padding: 8px; overflow: hidden; }
  .sig-stamp { position: absolute; top: 50%; left: 50%; margin-top: -40px; margin-left: -40px; opacity: 0.25; z-index: 0; }
  .sig-stamp img { height: 80px; width: 80px; object-fit: contain; display: block; }
  .sig-img-area img.sig-img { position: relative; z-index: 1; max-height: 70px; max-width: 180px; object-fit: contain; display: block; }
  .sig-no { font-size: 8pt; color: #bbb; position: relative; z-index: 1; }
  .sig-date { margin-top: 10px; font-size: 8.5pt; color: #555; border-top: 1px solid #ddd; padding-top: 7px; }
  .paraphe-row { text-align: right; margin-top: 10px; font-size: 8pt; color: #bbb; }
  .legal-notice { background: #fffbf0; border: 1px solid #e8d88a; border-radius: 3px; padding: 10px 14px; font-size: 8.5pt; margin-top: 16px; line-height: 1.6; color: #5a4a00; }
  .section-divider { border: none; border-top: 1px solid #e0e0e0; margin: 6px 0 14px; }
`;

// ── Page signatures partagée ──────────────────────────────────────────────────
const buildSigPage = ({ dc, dd, contract, company, candidate, legalNotice }) => `
<hr class="section-divider"/>
<div class="paraphe-row">Lu et approuvé – Paraphes des parties (chaque page) : __________ / __________</div>
<div class="sig-page">
  <p class="section-title" style="font-size:10.5pt; padding:6px 0 6px 12px;">Signatures des parties</p>
  <div class="sig-intro">
    Fait en <strong>deux exemplaires originaux</strong>, à
    <strong>${dc?.city || "_______________"}</strong>,
    le <strong>${fr(contract?.signed_at_candidate || contract?.signed_at_company || new Date().toISOString())}</strong>.<br/>
    Chaque partie reconnaît avoir reçu un exemplaire et avoir pris connaissance de l'intégralité du contrat.
  </div>
  <div class="sig-grid">
    <div class="sig-block">
      <p class="sig-role">L'Employeur</p>
      <p class="sig-name">${dc?.name || "—"}</p>
      <p class="sig-meta">
        ${dc?.legal_representative ? `${dc.legal_representative}<br/>` : ""}Qualité : ${dc?.legal_representative_role || "Dirigeant"}<br/>
        SIRET : ${dc?.siret ? formatSiret(dc.siret) : "—"}
      </p>
      <div class="sig-img-area">
        ${company?.stamp_url ? `<div class="sig-stamp"><img src="${company.stamp_url}" alt="Tampon"/></div>` : ""}
        ${company?.signature_url ? `<img class="sig-img" src="${company.signature_url}" alt="Signature"/>` : `<span class="sig-no">Signature à apposer</span>`}
      </div>
      <p class="sig-date">${contract?.signed_at_company ? `✓ Signé numériquement le ${fr(contract.signed_at_company)}` : "Date et lieu : ________________________"}</p>
    </div>
    <div class="sig-block">
      <p class="sig-role">Le Salarié</p>
      <p class="sig-name">${`${dd?.firstname || ""} ${dd?.lastname || ""}`.trim() || "—"}</p>
      <p class="sig-meta">
        ${dd?.birth_date ? `Né(e) le ${fr(dd.birth_date)}<br/>` : ""}
        N° SS : ${dd?.social_security_number || "________________________"}<br/>
        <em>Mention manuscrite : « Lu et approuvé »</em>
      </p>
      <div class="sig-img-area">
        ${candidate?.signature_url ? `<img src="${candidate.signature_url}" alt="Signature"/>` : `<span class="sig-no">Signature à apposer</span>`}
      </div>
      <p class="sig-date">${contract?.signed_at_candidate ? `✓ Signé numériquement le ${fr(contract.signed_at_candidate)}` : "Date et lieu : ________________________"}</p>
    </div>
  </div>
  <div class="legal-notice" style="margin-top:20px;">${legalNotice}</div>
</div>
</html>`;

// ── Sections communes ─────────────────────────────────────────────────────────
const buildHeader = (dc, subtitle, refId, ACCENT) => `
<div class="doc-header">
  <div class="company-block">
    <p class="company-name">${dc?.name || "—"}</p>
    ${dc?.siret ? `<p>SIRET : ${formatSiret(dc.siret)}</p>` : ""}
    ${dc?.street || dc?.postcode || dc?.city ? `<p>${[dc.street, dc.postcode, dc.city].filter(Boolean).join(" · ")}</p>` : dc?.address ? `<p>${dc.address}</p>` : ""}
    ${dc?.legal_representative ? `<p>Représentant légal : ${dc.legal_representative}</p>` : ""}
  </div>
  <div class="title-block">
    <p class="contract-title">Contrat<br/>de travail</p>
    <p class="contract-sub">${subtitle}</p>
    <span class="ref">Réf. : ${refId}</span>
  </div>
</div>`;

const buildPartiesSection = (dc, dd, artFn) => `
<div class="section">
  <p class="section-title">${artFn("Parties au contrat")}</p>
  <div class="two-col">
    <div>
      <p class="col-label">L'Employeur</p>
      <table class="data">
        ${row("Raison sociale", dc?.name)}
        ${row("N° SIRET", dc?.siret ? formatSiret(dc.siret) : null)}
        ${row("Adresse du siège", dc?.street || dc?.postcode || dc?.city ? [dc.street, dc.postcode, dc.city].filter(Boolean).join(", ") : dc?.address || null)}
        ${row("Représentant légal", dc?.legal_representative)}
        ${row("Qualité", dc?.legal_representative_role || null)}
        ${row("Code NAF / APE", dc?.naf_code || null)}
      </table>
    </div>
    <div>
      <p class="col-label">Le Salarié</p>
      <table class="data">
        ${row("Nom et prénom", `${dd?.firstname || ""} ${dd?.lastname || ""}`.trim() || null)}
        ${row("Date de naissance", fr(dd?.birthday))}
        ${row("Lieu de naissance", dd?.birth_place || null)}
        ${row("Nationalité", dd?.nationality || null)}
        ${row("N° Sécurité sociale", dd?.social_security_number || null)}
        ${row("Adresse", dd?.address || null)}
      </table>
    </div>
  </div>
</div>`;

const buildLocationSection = ({ contract, locHtml, wLocType, artFn }) => `
<div class="section">
  <p class="section-title">${artFn("Lieu de travail")}</p>
  ${contract?.work_location_name ? `<p style="font-weight:700; font-size:9.5pt; margin:0 0 4px;">${contract.work_location_name}</p>` : ""}
  <div class="info-box">${locHtml}</div>
  <p class="legal">${
    wLocType === "multiple"
      ? "Le salarié est amené à intervenir sur les différents sites listés ci-dessus."
      : wLocType === "zone"
        ? "Le salarié est susceptible d'exercer ses fonctions dans l'ensemble de la zone géographique définie ci-dessus."
        : "Le lieu de travail habituel est défini ci-dessus. Toute modification substantielle nécessiterait l'accord du salarié."
  }</p>
</div>`;

const buildRemuSection = ({ contract, remuRows, monthlyHours, hourlyRate, monthlySalary, artFn }) => `
<div class="section">
  <p class="section-title">${artFn("Rémunération")}</p>
  ${remuRows ? `<table class="data">${remuRows}</table>` : ""}
  ${monthlySalary != null ? `
  <div class="salary-box">
    <p class="salary-title">Détail du salaire brut mensuel</p>
    <table>
      <tr><td class="sl">Taux horaire brut</td><td class="sv">${fmt2(hourlyRate)}&nbsp;€ / h</td></tr>
      <tr><td class="sl">Heures mensuelles</td><td class="sv">${fmtH(monthlyHours)}&nbsp;h</td></tr>
      ${contract?.meal_bonus != null && contract.meal_bonus !== "" ? `<tr><td class="sl">Prime de repas</td><td class="sv">variable</td></tr>` : ""}
      <tr class="total-row"><td>Salaire brut mensuel de base</td><td style="text-align:right;">${fmt2(monthlySalary)}&nbsp;€ brut</td></tr>
    </table>
  </div>` : ""}
  <p class="legal">La rémunération versée est au moins égale au SMIC en vigueur (art. L. 3231-2 C. trav.) ou au salaire minimum conventionnel si plus favorable. Le bulletin de paie est remis mensuellement (art. L. 3243-2 C. trav.).</p>
</div>`;

const buildMajoBox = (contract) =>
  contract?.is_night || contract?.is_sunday || contract?.is_holiday
    ? `<div class="info-box" style="margin-top:8px;"><strong>Majorations applicables :</strong><br/>
    ${contract?.is_night && contract?.night_bonus != null ? `· Nuit : +${contract.night_bonus}&nbsp;€/h<br/>` : ""}
    ${contract?.is_sunday && contract?.sunday_bonus != null ? `· Dimanche : +${contract.sunday_bonus}&nbsp;€/h<br/>` : ""}
    ${contract?.is_holiday && contract?.holiday_bonus != null ? `· Jours fériés : +${contract.holiday_bonus}&nbsp;€/h` : ""}
    </div>`
    : "";

const buildTrialSection = (contract, artFn) =>
  contract?.trial_period
    ? `<div class="section">
  <p class="section-title">${artFn("Période d'essai")}</p>
  <p class="legal">Le présent contrat est soumis à une <strong>période d'essai de ${contract.trial_period}</strong>, renouvelable une fois dans la limite autorisée par la convention collective (art. L. 1221-19 C. trav.). Durant cette période, chaque partie peut y mettre fin en respectant les délais de prévenance légaux.</p>
</div>`
    : "";

const buildObligSection = (artFn) => `
<div class="section">
  <p class="section-title">${artFn("Obligations du salarié – Loyauté, discrétion et confidentialité")}</p>
  <p class="legal">Le salarié s'engage à observer une <strong>obligation de loyauté</strong> envers l'employeur, à exécuter de bonne foi les tâches confiées et à respecter le règlement intérieur. Il est tenu à une <strong>obligation de discrétion</strong> sur toutes les informations confidentielles auxquelles il aurait accès dans le cadre de ses fonctions, pendant et après l'exécution du contrat.</p>
</div>`;

const buildCcnSection = (artFn) => `
<div class="section">
  <p class="section-title">${artFn("Convention collective et règlement intérieur")}</p>
  <p class="legal">Le présent contrat est régi par la <strong>Convention collective nationale des entreprises de sécurité privée</strong> (IDCC 1351, Brochure JO n° 3196). Le salarié déclare avoir pris connaissance du règlement intérieur de l'entreprise et s'engage à le respecter.</p>
</div>`;

const buildRgpdSection = (artFn) => `
<div class="section">
  <p class="section-title">${artFn("Protection des données personnelles (RGPD)")}</p>
  <p class="legal">Les données personnelles du salarié sont collectées et traitées conformément au Règlement (UE) 2016/679 (RGPD) et à la loi n° 78-17 du 6 janvier 1978 modifiée. La durée de conservation est de 5 ans après la fin du contrat. Le salarié dispose d'un droit d'accès, de rectification et d'effacement en contactant l'employeur, et peut introduire une réclamation auprès de la CNIL.</p>
</div>`;

const buildOptionalSections = (contract, artFn) => [
  contract?.equipment_provided
    ? `<div class="section"><p class="section-title">${artFn("Équipements fournis")}</p><p class="legal">L'employeur met à disposition les EPI et équipements professionnels nécessaires (art. L. 4121-1 C. trav.). Ces équipements demeurent la propriété de l'employeur et devront être restitués en fin de contrat.</p>${contract?.equipment_details ? `<div class="info-box" style="margin-top:6px;"><strong>Équipements :</strong><br/>${contract.equipment_details}</div>` : ""}</div>`
    : "",
  contract?.custom_clauses
    ? `<div class="section"><p class="section-title">${artFn("Clauses particulières")}</p><p class="legal">${contract.custom_clauses}</p></div>`
    : "",
].join("");

// ── OLD Template CDI (deprecated) ────────────────────────────────────────────
const _buildCdiHtml_v1 = (d) => {
  const { dc, dd, contract, company, candidate, apply, locHtml, wLocType, remuRows, monthlyHours, hourlyRate, monthlySalary, ws, DAY_FR } = d;
  const ACCENT = "#1B3A6B";
  const ACCENT_LIGHT = "#EBF0F8";
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  let artN = 0;
  const art = (t) => `Article ${++artN} – ${t}`;
  const schedKnown = d.schedKnown;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>${buildContractCss(ACCENT, ACCENT_LIGHT, `${dc?.name || ""} · CDI · Réf. ${refId}`)}</style>
</head><body>

${buildHeader(dc, "CDI – Contrat à durée indéterminée", refId, ACCENT)}

${buildPartiesSection(dc, dd, art)}

<div class="section">
  <p class="section-title">${art("Engagement et nature du contrat")}</p>
  <p class="legal">L'employeur engage le salarié dans le cadre d'un <strong>contrat de travail à durée indéterminée (CDI)</strong>, régi par les dispositions du Code du travail et par la Convention collective nationale des entreprises de sécurité privée (IDCC 1351).</p>
  <table class="data" style="margin-top:8px;">
    ${row("Intitulé du poste", contract?.job_title || null)}
    ${row("Classification / Catégorie", contract?.category || null)}
    ${row("Date de prise d'effet", fr(contract?.start_date))}
    ${row("Convention collective", "Sécurité privée – IDCC 1351")}
  </table>
  ${contract?.job_description ? `<div class="info-box" style="margin-top:8px;"><strong>Description de la mission :</strong><br/>${contract.job_description}</div>` : ""}
</div>

${buildTrialSection(contract, art)}

${buildLocationSection({ contract, locHtml, wLocType, artFn: art })}

<div class="section">
  <p class="section-title">${art("Durée du travail et horaires")}</p>
  <p class="legal">La durée mensuelle de travail est fixée à <strong>${fmtH(monthlyHours)} heures / mois</strong>.</p>
  ${schedKnown && Object.entries(ws).some(([, v]) => v?.enabled)
    ? `<table class="planning" style="margin-top:8px;">
        <thead><tr><th style="width:30%">Jour</th><th style="width:35%">Horaires</th><th>Amplitude</th></tr></thead>
        <tbody>${Object.entries(ws).filter(([, v]) => v?.enabled).map(([day, h]) => {
          const s = h.start || "—"; const e = h.end || "—";
          let amp = "—";
          try { const [sh,sm] = s.split(":").map(Number); const [eh,em] = e.split(":").map(Number); const diff = eh*60+em-(sh*60+sm); if(!isNaN(diff)&&diff>0) amp=`${Math.floor(diff/60)}h${diff%60>0?String(diff%60).padStart(2,"0"):""}`;} catch{}
          return `<tr><td>${DAY_FR[day]||day}</td><td>${s} – ${e}</td><td>${amp}</td></tr>`;
        }).join("")}</tbody>
      </table>`
    : `<p class="legal" style="margin-top:4px;">Les horaires précis seront communiqués par l'employeur. Toute heure au-delà de 35 h/semaine constitue une heure supplémentaire ouvrant droit à majoration (art. L. 3121-28 C. trav.).</p>`}
  ${buildMajoBox(contract)}
</div>

${buildRemuSection({ contract, remuRows, monthlyHours, hourlyRate, monthlySalary, artFn: art })}

<div class="section">
  <p class="section-title">${art("Congés payés")}</p>
  <p class="legal">Le salarié bénéficie de <strong>2,5 jours ouvrables</strong> de congés payés par mois de travail effectif, soit 30 jours ouvrables par an (art. L. 3141-3 C. trav.). Les dates sont fixées par l'employeur après consultation du salarié, en respectant un délai de prévenance d'un mois.</p>
</div>

<div class="section">
  <p class="section-title">${art("Mutuelle, prévoyance et protection sociale")}</p>
  <p class="legal">Le salarié bénéficie du régime collectif obligatoire de frais de santé (loi n° 2013-504 du 14 juin 2013). La cotisation patronale représente au minimum 50 % de la cotisation totale. Un régime de prévoyance collective (incapacité, invalidité, décès) est applicable selon les dispositions conventionnelles.</p>
</div>

<div class="section">
  <p class="section-title">${art("Rupture du contrat de travail")}</p>
  <p class="legal">Le présent CDI peut être rompu à l'initiative de l'une ou l'autre des parties dans les conditions suivantes :</p>
  <div class="info-box" style="margin-top:8px;">
    <table style="width:100%; border-collapse:collapse; font-size:8.5pt;">
      <tr style="background:#e8edf5;"><th style="padding:4px 8px; text-align:left; width:35%;">Mode de rupture</th><th style="padding:4px 8px; text-align:left; width:35%;">Préavis</th><th style="padding:4px 8px; text-align:left;">Référence</th></tr>
      <tr><td style="padding:4px 8px;">Démission</td><td>Selon convention collective</td><td>Art. L. 1237-1</td></tr>
      <tr style="background:#f7f9fc;"><td style="padding:4px 8px;">Licenciement</td><td>Selon ancienneté et convention</td><td>Art. L. 1234-1</td></tr>
      <tr><td style="padding:4px 8px;">Rupture conventionnelle</td><td>15 jours (rétractation)</td><td>Art. L. 1237-11</td></tr>
    </table>
  </div>
  <p class="legal" style="margin-top:8px;">En cas de licenciement (sauf faute grave ou lourde), le salarié ayant au moins 8 mois d'ancienneté bénéficiera d'une indemnité légale de licenciement (art. L. 1234-9 C. trav.).</p>
</div>

${buildOptionalSections(contract, art)}
${buildObligSection(art)}
${buildCcnSection(art)}
${buildRgpdSection(art)}

${buildSigPage({ dc, dd, contract, company, candidate, legalNotice: `<strong>Information :</strong> Le présent CDI est conclu conformément aux dispositions du Code du travail et de la Convention collective nationale de la sécurité privée (IDCC 1351). Chaque partie conserve un exemplaire original.` })}`;
};

// ── OLD Template CDD classique (deprecated) ──────────────────────────────────
const _buildCddHtml_v1 = (d) => {
  const { dc, dd, contract, company, candidate, apply, locHtml, wLocType, remuRows, monthlyHours, hourlyRate, monthlySalary, ws, DAY_FR } = d;
  const ACCENT = "#1B3A6B";
  const ACCENT_LIGHT = "#EBF0F8";
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  let artN = 0;
  const art = (t) => `Article ${++artN} – ${t}`;
  const schedKnown = d.schedKnown;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>${buildContractCss(ACCENT, ACCENT_LIGHT, `${dc?.name || ""} · CDD · Réf. ${refId}`)}</style>
</head><body>

${buildHeader(dc, "CDD – Contrat à durée déterminée", refId, ACCENT)}

${buildPartiesSection(dc, dd, art)}

<div class="section">
  <p class="section-title">${art("Motif de recours au CDD")}</p>
  <p class="legal">Conformément à l'article L. 1242-2 du Code du travail, le présent contrat est conclu pour le motif suivant :</p>
  <div class="warn-box" style="margin-top:8px;">
    <strong>Motif de recours :</strong> ${contract?.contract_reason || "________________________"}<br/>
    ${contract?.cdd_reason_code ? `<span style="font-size:8.5pt; color:#555;">Code : ${contract.cdd_reason_code}</span>` : ""}
  </div>
  <p class="legal" style="margin-top:6px; font-size:8.5pt; color:#666;">⚠ Le CDD est un contrat d'exception (art. L. 1242-1 C. trav.). Tout CDD conclu en dehors des motifs légaux ou comportant des mentions manquantes peut être requalifié en CDI.</p>
</div>

<div class="section">
  <p class="section-title">${art("Durée et terme du contrat")}</p>
  <table class="data">
    ${row("Date de début", fr(contract?.start_date))}
    ${contract?.end_date ? row("Date de fin", fr(contract.end_date)) : row("Terme", "Sans terme précis")}
    ${row("Volume horaire mensuel", `${fmtH(monthlyHours)} h / mois`)}
    ${row("Intitulé du poste", contract?.job_title || null)}
    ${row("Classification / Catégorie", contract?.category || null)}
  </table>
  ${!contract?.end_date ? `<p class="legal" style="margin-top:6px;">Le contrat prendra fin à la réalisation de l'objet pour lequel il a été conclu (art. L. 1242-7 C. trav.).</p>` : ""}
  ${contract?.job_description ? `<div class="info-box" style="margin-top:8px;"><strong>Description de la mission :</strong><br/>${contract.job_description}</div>` : ""}
  <p class="legal" style="margin-top:8px;">À l'issue du présent contrat, le salarié percevra une <strong>indemnité de fin de contrat égale à 10 %</strong> de la rémunération totale brute perçue (art. L. 1243-8 C. trav.), sauf renouvellement ou embauche en CDI.</p>
</div>

${buildTrialSection(contract, art)}

${buildLocationSection({ contract, locHtml, wLocType, artFn: art })}

<div class="section">
  <p class="section-title">${art("Durée du travail et horaires")}</p>
  <p class="legal">La durée mensuelle de travail est fixée à <strong>${fmtH(monthlyHours)} heures / mois</strong>.</p>
  ${schedKnown && Object.entries(ws).some(([, v]) => v?.enabled)
    ? `<table class="planning" style="margin-top:8px;">
        <thead><tr><th style="width:30%">Jour</th><th style="width:35%">Horaires</th><th>Amplitude</th></tr></thead>
        <tbody>${Object.entries(ws).filter(([, v]) => v?.enabled).map(([day, h]) => {
          const s = h.start || "—"; const e = h.end || "—";
          let amp = "—";
          try { const [sh,sm] = s.split(":").map(Number); const [eh,em] = e.split(":").map(Number); const diff = eh*60+em-(sh*60+sm); if(!isNaN(diff)&&diff>0) amp=`${Math.floor(diff/60)}h${diff%60>0?String(diff%60).padStart(2,"0"):""}`;} catch{}
          return `<tr><td>${DAY_FR[day]||day}</td><td>${s} – ${e}</td><td>${amp}</td></tr>`;
        }).join("")}</tbody>
      </table>`
    : `<p class="legal" style="margin-top:4px;">Les horaires seront communiqués par l'employeur conformément aux besoins du service.</p>`}
  ${buildMajoBox(contract)}
</div>

${buildRemuSection({ contract, remuRows, monthlyHours, hourlyRate, monthlySalary, artFn: art })}

<div class="section">
  <p class="section-title">${art("Congés payés et indemnité compensatrice")}</p>
  <p class="legal">Le salarié acquiert des congés payés à raison de <strong>2,5 jours ouvrables</strong> par mois de travail effectif (art. L. 3141-3 C. trav.). À l'issue du contrat, si le salarié n'a pu solder ses congés, une <strong>indemnité compensatrice de congés payés égale à 10 %</strong> de la rémunération totale brute lui sera versée (art. L. 3141-26 C. trav.).</p>
</div>

<div class="section">
  <p class="section-title">${art("Rupture anticipée du contrat")}</p>
  <p class="legal">Le présent CDD ne peut être rompu avant son terme qu'en cas de (art. L. 1243-1 C. trav.) :</p>
  <div class="info-box" style="margin-top:6px;">
    · Accord amiable écrit entre les parties<br/>
    · Faute grave de l'une ou l'autre des parties<br/>
    · Force majeure<br/>
    · Inaptitude constatée par le médecin du travail<br/>
    · Embauche en CDI (préavis : 1 jour/semaine restante, max 2 semaines)
  </div>
  <p class="legal" style="margin-top:6px; font-size:8.5pt; color:#666;">⚠ Toute rupture anticipée en dehors de ces cas ouvre droit à des dommages-intérêts correspondant au minimum aux salaires restant dûs jusqu'au terme.</p>
</div>

<div class="section">
  <p class="section-title">${art("Mutuelle et prévoyance")}</p>
  <p class="legal">Le salarié en CDD bénéficie des mêmes avantages collectifs que les salariés en CDI (art. L. 1242-14 C. trav.), notamment l'accès au régime collectif de frais de santé et au régime de prévoyance conventionnel.</p>
</div>

${buildOptionalSections(contract, art)}
${buildObligSection(art)}
${buildCcnSection(art)}
${buildRgpdSection(art)}

${buildSigPage({ dc, dd, contract, company, candidate, legalNotice: `<strong>⚠ Remise du contrat (art. L. 1242-13 C. trav.) :</strong> Le contrat doit être transmis au salarié <strong>dans les 2 jours ouvrables suivant l'embauche</strong>. L'absence de signature dans ce délai peut entraîner la requalification en CDI. Chaque partie conserve un exemplaire original.` })}`;
};

// ── OLD Template CDD Vacations (deprecated) ──────────────────────────────────
const _buildVacationsHtml_v1 = (d) => {
  const { dc, dd, contract, company, candidate, apply, locHtml, wLocType, remuRows, monthlyHours, hourlyRate, monthlySalary, vacs } = d;
  const ACCENT = "#1B3A6B";
  const ACCENT_LIGHT = "#EBF0F8";
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  let artN = 0;
  const art = (t) => `Article ${++artN} – ${t}`;

  const firstVacDate = vacs.length > 0 ? fr(vacs[0].date) : "—";
  const lastVacDate = vacs.length > 0 ? fr(vacs[vacs.length - 1].date) : "—";
  const totalVacs = vacs.length;

  const totalMinutes = vacs.reduce((acc, v) => {
    try {
      const [sh, sm] = v.start_time.split(":").map(Number);
      const [eh, em] = v.end_time.split(":").map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      return acc + (diff > 0 ? diff : 0);
    } catch { return acc; }
  }, 0);
  const totalH = Math.floor(totalMinutes / 60);
  const totalMin = totalMinutes % 60;
  const totalHLabel = `${totalH}h${totalMin > 0 ? String(totalMin).padStart(2, "0") : ""}`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>${buildContractCss(ACCENT, ACCENT_LIGHT, `${dc?.name || ""} · CDD Vacations · Réf. ${refId}`)}</style>
</head><body>

${buildHeader(dc, "CDD Vacations – Contrat à durée déterminée", refId, ACCENT)}

${buildPartiesSection(dc, dd, art)}

<div class="section">
  <p class="section-title">${art("Motif de recours au CDD")}</p>
  <p class="legal">Conformément à l'article L. 1242-2 du Code du travail, le présent contrat est conclu pour le motif suivant :</p>
  <div class="warn-box" style="margin-top:8px;">
    <strong>Motif de recours :</strong> ${contract?.contract_reason || "Accroissement temporaire d'activité"}<br/>
    ${contract?.cdd_reason_code ? `<span style="font-size:8.5pt; color:#555;">Code : ${contract.cdd_reason_code}</span>` : ""}
  </div>
  ${contract?.job_description ? `<div class="info-box" style="margin-top:8px;"><strong>Description de la mission :</strong><br/>${contract.job_description}</div>` : ""}
</div>

<div class="section">
  <p class="section-title">${art("Calendrier des vacations")}</p>
  <table class="data" style="margin-bottom:8px;">
    ${row("Poste", contract?.job_title || null)}
    ${row("Classification / Catégorie", contract?.category || null)}
    ${row("Première vacation", firstVacDate)}
    ${row("Dernière vacation", lastVacDate)}
    ${row("Nombre de vacations", String(totalVacs))}
    ${row("Volume horaire total", totalHLabel)}
  </table>
  <table class="planning">
    <thead>
      <tr>
        <th style="width:35%">Date</th>
        <th style="width:30%">Début</th>
        <th style="width:20%">Fin</th>
        <th>Durée</th>
      </tr>
    </thead>
    <tbody>
      ${vacs.map((v) => {
        let dur = "—";
        try {
          const [sh, sm] = v.start_time.split(":").map(Number);
          const [eh, em] = v.end_time.split(":").map(Number);
          const diff = eh * 60 + em - (sh * 60 + sm);
          if (!isNaN(diff) && diff > 0) dur = `${Math.floor(diff / 60)}h${diff % 60 > 0 ? String(diff % 60).padStart(2, "0") : ""}`;
        } catch {}
        return `<tr><td>${fr(v.date)}</td><td>${v.start_time}</td><td>${v.end_time}</td><td>${dur}</td></tr>`;
      }).join("")}
      <tr class="planning-section-row"><td colspan="3"><strong>Total</strong></td><td><strong>${totalHLabel}</strong></td></tr>
    </tbody>
  </table>
  <p class="legal" style="margin-top:8px;">L'employeur se réserve le droit de modifier les horaires de chaque vacation avec un délai de prévenance raisonnable, dans le respect des dispositions légales.</p>
</div>

${buildLocationSection({ contract, locHtml, wLocType, artFn: art })}

${buildRemuSection({ contract, remuRows, monthlyHours: totalH + totalMin / 60, hourlyRate, monthlySalary: hourlyRate != null ? Math.round((totalH + totalMin / 60) * hourlyRate * 100) / 100 : null, artFn: art })}

<div class="section">
  <p class="section-title">${art("Congés payés et indemnité de fin de contrat")}</p>
  <p class="legal">En raison de la nature discontinue des vacations, une <strong>indemnité compensatrice de congés payés égale à 10 %</strong> de la rémunération totale brute sera versée à l'issue de chaque vacation ou en fin de contrat (art. L. 3141-26 et L. 1243-8 C. trav.).</p>
</div>

<div class="section">
  <p class="section-title">${art("Rupture et fin de contrat")}</p>
  <p class="legal">Le contrat prend fin à l'issue de la dernière vacation figurant au calendrier ci-dessus. Il ne peut être rompu anticipativement qu'en cas d'accord amiable, de faute grave, de force majeure, d'inaptitude constatée par le médecin du travail ou d'embauche en CDI (art. L. 1243-1 C. trav.).</p>
</div>

${buildOptionalSections(contract, art)}
${buildObligSection(art)}
${buildCcnSection(art)}
${buildRgpdSection(art)}

${buildSigPage({ dc, dd, contract, company, candidate, legalNotice: `<strong>⚠ Remise du contrat (art. L. 1242-13 C. trav.) :</strong> Le présent contrat de vacations doit être remis au salarié <strong>avant la première vacation</strong>. L'absence de signature peut entraîner la requalification en CDI. Chaque partie conserve un exemplaire original.` })}`;
};

// ── Template CDI ──────────────────────────────────────────────────────────────
const buildCdiHtml = (d) => {
  const { dc, dd, contract, company, candidate, apply, ws, schedKnown, DAY_FR, monthlyHours, hourlyRate, monthlySalary } = d;
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  const genDate = fr(new Date().toISOString());
  const compAddr = dc?.address || [dc?.street, dc?.postcode, dc?.city].filter(Boolean).join(", ") || "—";
  const legalRepName = [dc?.legal_representative_firstname, dc?.legal_representative_lastname].filter(Boolean).join(" ") || dc?.legal_representative || "—";
  const legalRepRole = dc?.legal_representative_role || "Dirigeant";
  const initials = [dd?.firstname?.[0], dd?.lastname?.[0]].filter(Boolean).map(l => l.toUpperCase() + ".").join("") || "";
  const collective = contract?.collective_agreement || "CCN Sécurité privée — IDCC 1351";
  const calcDur = (s, e) => {
    try {
      const [sh, sm] = s.split(":").map(Number);
      const [eh, em] = e.split(":").map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      if (!isNaN(diff) && diff > 0) return `${Math.floor(diff / 60)}h${diff % 60 > 0 ? String(diff % 60).padStart(2, "0") : ""}`;
    } catch {}
    return "—";
  };
  const schedRows = schedKnown && ws && Object.entries(ws).some(([, v]) => v?.enabled)
    ? Object.entries(ws).filter(([, v]) => v?.enabled).map(([day, h]) =>
        `<tr><td>${DAY_FR?.[day] || day}</td><td>${h.start || "—"}</td><td>${h.end || "—"}</td><td>${calcDur(h.start || "", h.end || "")}</td></tr>`
      ).join("")
    : "";
  const sigCo = company?.signature_url
    ? `<img src="${company.signature_url}" alt="Signature employeur">`
    : `<span class="empty">En attente de signature</span>`;
  const sigCa = candidate?.signature_url
    ? `<img src="${candidate.signature_url}" alt="Signature salarié">`
    : `<span class="empty">En attente de signature</span>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Contrat de Travail CDI — ${dd?.lastname || ""} ${dd?.firstname || ""}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
  :root {
    --navy: #1a2744; --navy-mid: #2d3f6e; --gold: #b8972a; --gold-light: #d4af4a;
    --ink: #1c1c1e; --ink-light: #3a3a3c; --muted: #6e6e73;
    --border: #d1d5e0; --bg: #f8f7f4; --white: #ffffff;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; font-size: 10pt; line-height: 1.65; color: var(--ink); background: var(--bg); padding: 0; }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; background: var(--white); padding: 18mm 20mm 20mm 20mm; box-sizing: border-box; overflow: hidden; }
  .contract-header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2.5px solid var(--navy); margin-bottom: 18px; }
  .header-left .company-logo { font-family: 'Inter', sans-serif; font-size: 20pt; font-weight: 600; color: var(--navy); letter-spacing: -0.3px; display: block; margin-bottom: 3px; }
  .header-left .company-sub { font-size: 8pt; color: var(--muted); letter-spacing: 0.8px; text-transform: uppercase; }
  .header-right { text-align: right; }
  .contract-badge { display: inline-block; background: var(--navy); color: var(--white); font-size: 8pt; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; padding: 5px 12px; margin-bottom: 4px; }
  .contract-ref { font-size: 8pt; color: var(--muted); }
  .title-block { text-align: center; padding: 22px 0 20px; border-bottom: 1px solid var(--border); margin-bottom: 22px; }
  .title-block h1 { font-family: 'Inter', sans-serif; font-size: 22pt; font-weight: 600; color: var(--navy); letter-spacing: -0.5px; line-height: 1.15; }
  .title-block .subtitle { font-size: 11pt; color: var(--gold); font-style: italic; margin-top: 4px; }
  .parties-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 14px; margin-bottom: 22px; width: 100%; }
  .party-card { border: 1px solid var(--border); border-top: 3px solid var(--navy); padding: 14px 16px; }
  .party-card.candidate { border-top-color: var(--gold); }
  .party-label { font-size: 7pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 10px; }
  .party-name { font-family: 'Inter', sans-serif; font-size: 13pt; font-weight: 600; color: var(--navy); margin-bottom: 8px; }
  .party-detail { display: flex; gap: 6px; font-size: 8.5pt; color: var(--ink-light); margin-bottom: 3px; }
  .party-detail .label { color: var(--muted); min-width: 90px; flex-shrink: 0; }
  .section { margin-bottom: 28px; }
  .section-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--navy); border-left: 3px solid var(--gold); padding-left: 10px; margin-bottom: 10px; line-height: 1.2; }
  .article-number { font-size: 7.5pt; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; color: var(--gold); margin-bottom: 3px; }
  .info-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 6px; }
  .info-table tr { border-bottom: 1px solid var(--border); }
  .info-table tr:last-child { border-bottom: none; }
  .info-table td { padding: 6px 8px; vertical-align: top; }
  .info-table td:first-child { color: var(--muted); width: 38%; font-size: 8.5pt; }
  .info-table td:last-child { font-weight: 500; color: var(--ink); }
  .mission-list { list-style: none; margin-top: 6px; }
  .mission-list li { display: flex; gap: 8px; padding: 4px 0; font-size: 9pt; color: var(--ink-light); border-bottom: 1px dashed var(--border); }
  .mission-list li:last-child { border-bottom: none; }
  .mission-list li::before { content: "—"; color: var(--gold); font-weight: 600; flex-shrink: 0; }
  .highlight-box { background: #f0f2f8; border-left: 3px solid var(--navy-mid); padding: 10px 14px; font-size: 8.5pt; color: var(--ink-light); margin: 8px 0; line-height: 1.5; }
  .highlight-box.warning { background: #fef9ec; border-left-color: var(--gold); }
  .remu-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; margin-top: 8px; }
  .remu-card { border: 1px solid var(--border); padding: 10px 12px; text-align: center; }
  .remu-card .remu-value { font-family: 'Inter', sans-serif; font-size: 14pt; font-weight: 600; color: var(--navy); display: block; }
  .remu-card .remu-label { font-size: 7.5pt; color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; margin-top: 2px; }
  .schedule-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-top: 8px; }
  .schedule-table th { background: var(--navy); color: var(--white); padding: 6px 10px; text-align: left; font-weight: 500; font-size: 8pt; }
  .schedule-table td { padding: 5px 10px; border-bottom: 1px solid var(--border); color: var(--ink-light); }
  .schedule-table tr:nth-child(even) td { background: #f8f9fb; }
  .bonus-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 6px; margin-top: 8px; }
  .bonus-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 10px; background: #f8f9fb; border: 1px solid var(--border); font-size: 8.5pt; }
  .bonus-row .bonus-label { color: var(--muted); }
  .bonus-row .bonus-value { font-weight: 600; color: var(--navy); }
  .legal-text { font-size: 8.5pt; color: var(--ink-light); line-height: 1.6; text-align: justify; }
  .cnaps-badge { display: inline-flex; align-items: center; gap: 6px; background: var(--navy); color: var(--white); font-size: 7.5pt; padding: 4px 10px; font-weight: 500; letter-spacing: 0.5px; }
  .signatures-section { margin-top: 28px; padding-top: 20px; border-top: 2px solid var(--navy); page-break-inside: avoid; break-inside: avoid; }
  .signatures-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--navy); margin-bottom: 16px; text-align: center; letter-spacing: 1px; text-transform: uppercase; }
  .signatures-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 20px; width: 100%; page-break-inside: avoid; break-inside: avoid; }
  .sig-block { border: 1px solid var(--border); padding: 16px; page-break-inside: avoid; break-inside: avoid; }
  .sig-block .sig-role { font-size: 7.5pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
  .sig-block .sig-name { font-family: 'Inter', sans-serif; font-size: 12pt; color: var(--navy); margin-bottom: 12px; font-weight: 600; }
  .sig-image-zone { height: 60px; border: 1px dashed var(--border); display: flex; align-items: center; justify-content: center; margin-bottom: 8px; background: #fbfbfb; }
  .sig-image-zone img { max-height: 55px; max-width: 100%; }
  .sig-image-zone .empty { font-size: 8pt; color: var(--border); font-style: italic; }
  .sig-date { font-size: 8pt; color: var(--muted); }
  .sig-mention { font-size: 7.5pt; color: var(--muted); font-style: italic; margin-top: 4px; }
  .page-footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; font-size: 7.5pt; color: var(--muted); }
  .text-bold { font-weight: 600; }
  .pdf-running-header { display: none; position: fixed; top: 0; left: 0; right: 0; height: 40px; background: white; border-bottom: 1px solid var(--border); padding: 0 20mm; align-items: center; justify-content: space-between; font-size: 8pt; z-index: 9999; box-sizing: border-box; }
  .pdf-running-header .rh-title { font-weight: 600; color: var(--ink); font-size: 8pt; }
  .pdf-running-header .rh-ref { color: var(--muted); font-size: 7.5pt; }
  @page { size: A4; margin: 40px 0; }
  @media print { body { background: white; margin: 0; padding: 40px 0; } .page { margin: 0; padding: 0 20mm; width: 100%; box-sizing: border-box; } .pdf-running-header { display: flex !important; } }
</style>
</head>
<body>
<div class="pdf-running-header">
  <span class="rh-title">${dc?.name || "—"} — Contrat à Durée Indéterminée</span>
  <span class="rh-ref">Réf. ${refId}</span>
</div>
<div class="page">

  <div class="title-block">
    <h1>Contrat de Travail<br>à Durée Indéterminée</h1>
    <div class="subtitle">Prise d'effet au ${fr(contract?.start_date)}</div>
  </div>

  <div class="parties-grid">
    <div class="party-card">
      <div class="party-label">L'Employeur</div>
      <div class="party-name">${dc?.name || "—"}</div>
      <div class="party-detail"><span class="label">Forme juridique</span><span>${dc?.legal_form || "—"}</span></div>
      <div class="party-detail"><span class="label">SIRET</span><span>${formatSiret(dc?.siret) || "—"}</span></div>
      <div class="party-detail"><span class="label">Siège social</span><span>${compAddr}</span></div>
      <div class="party-detail"><span class="label">Représenté par</span><span>${legalRepName}, ${legalRepRole}</span></div>
    </div>
    <div class="party-card candidate">
      <div class="party-label">Le / La Salarié(e)</div>
      <div class="party-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
      <div class="party-detail"><span class="label">Date de naissance</span><span>${fr(dd?.birthday)}</span></div>
      <div class="party-detail"><span class="label">Adresse</span><span>${[dd?.street, [dd?.postcode, dd?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || dd?.address || "—"}</span></div>
      <div class="party-detail"><span class="label">N° Sécu</span><span>${dd?.social_security_number || "—"}</span></div>
      <div class="party-detail"><span class="label">Nationalité</span><span>${dd?.nationality || (dd?.id_type === "residence_permit" ? "—" : "Française")}</span></div>
    </div>
  </div>

  <div class="section">
    <div class="article-number">Article 1</div>
    <div class="section-title">Engagement et nature du contrat</div>
    <p class="legal-text">L'Employeur engage le (la) Salarié(e) dans le cadre d'un contrat de travail à durée indéterminée (CDI), régi par les dispositions du Code du travail et par la convention collective applicable.</p>
    <table class="info-table" style="margin-top:10px">
      <tr><td>Convention collective</td><td>${collective}</td></tr>
      <tr><td>Code IDCC</td><td>1351</td></tr>
      <tr><td>Date de prise d'effet</td><td class="text-bold">${fr(contract?.start_date)}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="article-number">Article 2</div>
    <div class="section-title">Fonctions et qualification</div>
    <table class="info-table">
      <tr><td>Intitulé du poste</td><td class="text-bold">${contract?.job_title || "—"}</td></tr>
    </table>
    <p class="legal-text" style="margin-top:10px">Le (la) Salarié(e) exercera les missions principales suivantes :</p>
    <ul class="mission-list"><li>${contract?.job_description || "Sécurité des personnes et des biens"}</li></ul>
    <p class="legal-text" style="margin-top:8px">Cette liste n'est pas exhaustive. Le (la) Salarié(e) pourra être amené(e) à effectuer toute tâche annexe liée à ses fonctions ou aux besoins de l'entreprise.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 3</div>
    <div class="section-title">Lieu de travail</div>
    <table class="info-table">
      <tr><td>Lieu d'exécution principal</td><td class="text-bold">${contract?.work_location_name || "—"}</td></tr>
      <tr><td>Adresse</td><td>${contract?.work_location || "—"}</td></tr>
      <tr><td>Zone de mobilité</td><td>${contract?.mobility_zone || "—"}</td></tr>
    </table>
    <p class="legal-text" style="margin-top:8px">Le (la) Salarié(e) pourra être amené(e) à se déplacer ponctuellement dans le cadre de ses fonctions au sein de la zone de mobilité définie ci-dessus.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 4</div>
    <div class="section-title">Durée du travail</div>
    <table class="info-table">
      <tr><td>Volume mensuel contractuel</td><td class="text-bold">${fmtH(monthlyHours)} heures / mois</td></tr>
    </table>
    ${schedRows ? `<p class="legal-text" style="margin-top:10px">Répartition des horaires :</p>
    <table class="schedule-table">
      <thead><tr><th>Jour</th><th>Heure début</th><th>Heure fin</th><th>Durée</th></tr></thead>
      <tbody>${schedRows}</tbody>
    </table>` : ""}
    <div class="highlight-box" style="margin-top:10px">
      <strong>Spécificités :</strong>
      Travail de nuit : <strong>${contract?.is_night ? "Oui" : "Non"}</strong> —
      Travail le dimanche : <strong>${contract?.is_sunday ? "Oui" : "Non"}</strong> —
      Jours fériés : <strong>${contract?.is_holiday ? "Oui" : "Non"}</strong>
    </div>
  </div>

  <div class="section">
    <div class="article-number">Article 5</div>
    <div class="section-title">Rémunération</div>
    <div class="remu-grid">
      <div class="remu-card"><span class="remu-value">${hourlyRate != null ? fmt2(hourlyRate) : "—"} €</span><div class="remu-label">Taux horaire brut</div></div>
      <div class="remu-card"><span class="remu-value">${fmtH(monthlyHours)} h</span><div class="remu-label">Volume horaire contractuel</div></div>
      <div class="remu-card"><span class="remu-value">${contract?.overtime_rate != null ? contract.overtime_rate + " %" : "—"}</span><div class="remu-label">Majoration heures sup.</div></div>
    </div>
    ${monthlySalary != null ? `<div class="highlight-box" style="margin-top:10px; font-size:10pt; text-align:center;"><strong>Salaire brut mensuel de base : ${fmt2(monthlySalary)} €</strong></div>` : ""}
    <p class="legal-text" style="margin-top:12px">La rémunération est versée mensuellement par virement bancaire sur le compte indiqué par le (la) Salarié(e).</p>
    <p class="legal-text" style="margin-top:10px; margin-bottom:6px"><strong>Primes et indemnités :</strong></p>
    <div class="bonus-grid">
      <div class="bonus-row"><span class="bonus-label">Indemnité repas</span><span class="bonus-value">${contract?.meal_bonus != null && contract.meal_bonus !== "" ? contract.meal_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Indemnité transport</span><span class="bonus-value">${contract?.transport_bonus != null && contract.transport_bonus !== "" ? contract.transport_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration nuit</span><span class="bonus-value">${contract?.night_bonus != null && contract.night_bonus !== "" ? contract.night_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration dimanche</span><span class="bonus-value">${contract?.sunday_bonus != null && contract.sunday_bonus !== "" ? contract.sunday_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration jour férié</span><span class="bonus-value">${contract?.holiday_bonus != null && contract.holiday_bonus !== "" ? contract.holiday_bonus + " €" : "—"}</span></div>
    </div>
    ${contract?.equipment_provided ? `<div class="highlight-box" style="margin-top:10px"><strong>Équipements fournis :</strong> ${contract?.equipment_details || "—"}</div>` : ""}
  </div>

  <div class="section">
    <div class="article-number">Article 6</div>
    <div class="section-title">Période d'essai</div>
    <p class="legal-text">Le présent contrat est soumis à une période d'essai conformément aux dispositions légales et conventionnelles applicables.</p>
    <table class="info-table" style="margin-top:8px">
      <tr><td>Durée</td><td class="text-bold">${contract?.trial_period_days ? contract.trial_period_days + " jours" : "—"}${contract?.trial_period ? " (" + contract.trial_period + ")" : ""}</td></tr>
      <tr><td>Renouvelable</td><td>${contract?.trial_period_renewable ? "Oui, une fois" : "Non"}</td></tr>
    </table>
    <p class="legal-text" style="margin-top:8px">Durant cette période, chacune des parties peut rompre le contrat sans indemnité, sous réserve du respect du délai de prévenance prévu par la loi et la convention collective.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 7</div>
    <div class="section-title">Congés payés</div>
    <p class="legal-text">Le (la) Salarié(e) bénéficie de 2,5 jours ouvrables de congés payés par mois de travail effectif, soit 30 jours ouvrables par an (5 semaines), conformément aux dispositions légales.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 8</div>
    <div class="section-title">Obligations professionnelles</div>
    <p class="legal-text">Le (la) Salarié(e) s'engage à :</p>
    <ul class="mission-list" style="margin-top:6px">
      <li>Respecter les règles internes de l'entreprise (règlement intérieur, chartes, procédures).</li>
      <li>Consacrer toute son activité professionnelle à l'exercice de ses fonctions, sauf autorisation écrite préalable de l'Employeur.</li>
      <li>Informer immédiatement l'Employeur de toute situation susceptible d'affecter l'exécution de sa mission.</li>
      <li>Conserver le matériel et les équipements mis à disposition et les restituer à la fin du contrat.</li>
      <li>Maintenir en cours de validité sa carte professionnelle CNAPS et toute habilitation requise.</li>
    </ul>
  </div>

  <div class="section">
    <div class="article-number">Article 9</div>
    <div class="section-title">Confidentialité</div>
    <p class="legal-text">Le (la) Salarié(e) s'engage à observer la plus stricte confidentialité sur toutes les informations dont il (elle) aura connaissance dans le cadre de l'exécution de ses fonctions. Cette obligation s'applique pendant toute la durée du contrat et se poursuit après sa rupture.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 10</div>
    <div class="section-title">Protection des données personnelles</div>
    <p class="legal-text">Dans le cadre du contrat de travail, l'Employeur collecte et traite des données personnelles concernant le (la) Salarié(e) conformément au RGPD et à la loi Informatique et Libertés. Le (la) Salarié(e) dispose d'un droit d'accès, de rectification et d'opposition auprès du responsable RH.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 11</div>
    <div class="section-title">Rupture du contrat</div>
    <p class="legal-text">Le présent contrat peut être rompu dans les conditions prévues par le Code du travail, notamment par démission, licenciement, rupture conventionnelle homologuée, ou tout autre mode de rupture prévu par la loi, sous réserve du respect des préavis applicables.</p>
  </div>

  ${contract?.custom_clauses ? `<div class="section">
    <div class="article-number">Article 12</div>
    <div class="section-title">Clauses particulières</div>
    <p class="legal-text">${contract.custom_clauses}</p>
  </div>` : ""}

  <div class="section">
    <div class="article-number">Article ${contract?.custom_clauses ? "13" : "12"}</div>
    <div class="section-title">Dispositions diverses</div>
    <p class="legal-text">Le présent contrat annule et remplace tout accord verbal ou écrit antérieur portant sur le même objet. Toute modification devra faire l'objet d'un avenant écrit signé par les deux parties. En cas de litige, les parties s'efforceront de trouver une solution amiable ; à défaut, le différend sera porté devant le Conseil de Prud'hommes compétent.</p>
    <p class="legal-text" style="margin-top:6px">Fait en deux exemplaires originaux, dont un remis à chaque partie. <strong>Le ${genDate}.</strong></p>
  </div>

  <div class="signatures-section">
    <div class="signatures-title">Signatures</div>
    <div class="signatures-grid">
      <div class="sig-block">
        <div class="sig-role">Pour l'Employeur</div>
        <div class="sig-name">${legalRepName}</div>
        <div class="sig-mention" style="margin-bottom:8px;">${legalRepRole}</div>
        <div class="sig-image-zone" style="position:relative;">
          ${company?.stamp_url ? `<img src="${company.stamp_url}" alt="Tampon" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); max-height:55px; max-width:90%; opacity:0.5; object-fit:contain; z-index:0;"/>` : ""}
          <div style="position:relative; z-index:1;">${sigCo}</div>
        </div>
        <div class="sig-date">${contract?.signed_at_company ? "Signé le " + fr(contract.signed_at_company) : "—"}</div>
        <div class="sig-mention">« Bon pour accord »</div>
      </div>
      <div class="sig-block">
        <div class="sig-role">Le / La Salarié(e)</div>
        <div class="sig-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
        <div class="sig-image-zone">${sigCa}</div>
        <div class="sig-date">${contract?.signed_at_candidate ? "Signé le " + fr(contract.signed_at_candidate) : "—"}</div>
        <div class="sig-mention">« Lu et approuvé »</div>
      </div>
    </div>
  </div>

  <footer class="page-footer">
    <span>Généré le ${genDate} par WeSafe Recruitment</span>
  </footer>

</div></body></html>`;
};

// ── Template CDD classique ────────────────────────────────────────────────────
const buildCddHtml = (d) => {
  const { dc, dd, contract, company, candidate, apply, ws, schedKnown, DAY_FR, monthlyHours, hourlyRate, monthlySalary } = d;
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  const genDate = fr(new Date().toISOString());
  const compAddr = dc?.address || [dc?.street, dc?.postcode, dc?.city].filter(Boolean).join(", ") || "—";
  const legalRepName = [dc?.legal_representative_firstname, dc?.legal_representative_lastname].filter(Boolean).join(" ") || dc?.legal_representative || "—";
  const legalRepRole = dc?.legal_representative_role || "Dirigeant";
  const initials = [dd?.firstname?.[0], dd?.lastname?.[0]].filter(Boolean).map(l => l.toUpperCase() + ".").join("") || "";
  const cddDays = contract?.start_date && contract?.end_date
    ? Math.round((new Date(contract.end_date) - new Date(contract.start_date)) / 86400000)
    : null;
  const isLongCdd = cddDays == null || cddDays > 30;
  const collective = contract?.collective_agreement || "CCN Sécurité privée — IDCC 1351";
  const calcDur = (s, e) => {
    try {
      const [sh, sm] = s.split(":").map(Number);
      const [eh, em] = e.split(":").map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      if (!isNaN(diff) && diff > 0) return `${Math.floor(diff / 60)}h${diff % 60 > 0 ? String(diff % 60).padStart(2, "0") : ""}`;
    } catch {}
    return "—";
  };
  const schedRows = schedKnown && ws && Object.entries(ws).some(([, v]) => v?.enabled)
    ? Object.entries(ws).filter(([, v]) => v?.enabled).map(([day, h]) =>
        `<tr><td>${DAY_FR?.[day] || day}</td><td>${h.start || "—"}</td><td>${h.end || "—"}</td><td>${calcDur(h.start || "", h.end || "")}</td></tr>`
      ).join("")
    : "";
  const eq = (code) => contract?.cdd_reason_code === code ? "active" : "";
  const sigCo = company?.signature_url
    ? `<img src="${company.signature_url}" alt="Signature employeur">`
    : `<span class="empty">En attente de signature</span>`;
  const sigCa = candidate?.signature_url
    ? `<img src="${candidate.signature_url}" alt="Signature salarié">`
    : `<span class="empty">En attente de signature</span>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Contrat de Travail CDD — ${dd?.lastname || ""} ${dd?.firstname || ""}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
  :root {
    --navy: #1a2744; --navy-mid: #2d3f6e; --accent: #c0392b; --accent-light: #e74c3c;
    --ink: #1c1c1e; --ink-light: #3a3a3c; --muted: #6e6e73;
    --border: #d1d5e0; --bg: #f8f7f4; --white: #ffffff;
    --warning-bg: #fef3f2; --warning-border: #c0392b;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; font-size: 10pt; line-height: 1.65; color: var(--ink); background: var(--bg); }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; background: var(--white); padding: 18mm 20mm 20mm 20mm; box-sizing: border-box; overflow: hidden; }
  .contract-header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2.5px solid var(--navy); margin-bottom: 18px; }
  .header-left .company-logo { font-family: 'Inter', sans-serif; font-size: 20pt; font-weight: 600; color: var(--navy); display: block; margin-bottom: 3px; }
  .header-left .company-sub { font-size: 8pt; color: var(--muted); letter-spacing: 0.8px; text-transform: uppercase; }
  .contract-badge { display: inline-block; background: var(--accent); color: var(--white); font-size: 8pt; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; padding: 5px 12px; margin-bottom: 4px; }
  .contract-ref { font-size: 8pt; color: var(--muted); text-align: right; }
  .alert-banner { background: var(--warning-bg); border: 1px solid var(--warning-border); border-left: 4px solid var(--warning-border); padding: 8px 14px; font-size: 8pt; color: var(--accent); margin-bottom: 16px; line-height: 1.5; }
  .title-block { text-align: center; padding: 22px 0 20px; border-bottom: 1px solid var(--border); margin-bottom: 22px; }
  .title-block h1 { font-family: 'Inter', sans-serif; font-size: 22pt; font-weight: 600; color: var(--navy); line-height: 1.15; }
  .title-block .period-badge { display: inline-block; background: var(--navy); color: var(--white); font-size: 9pt; font-weight: 500; padding: 5px 16px; margin-top: 10px; }
  .parties-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 14px; margin-bottom: 22px; width: 100%; }
  .party-card { border: 1px solid var(--border); border-top: 3px solid var(--navy); padding: 14px 16px; }
  .party-card.candidate { border-top-color: var(--accent); }
  .party-label { font-size: 7pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 10px; }
  .party-name { font-family: 'Inter', sans-serif; font-size: 13pt; font-weight: 600; color: var(--navy); margin-bottom: 8px; }
  .party-detail { display: flex; gap: 6px; font-size: 8.5pt; color: var(--ink-light); margin-bottom: 3px; }
  .party-detail .label { color: var(--muted); min-width: 90px; flex-shrink: 0; }
  .section { margin-bottom: 28px; }
  .section-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--navy); border-left: 3px solid var(--accent); padding-left: 10px; margin-bottom: 10px; line-height: 1.2; }
  .article-number { font-size: 7.5pt; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; color: var(--accent); margin-bottom: 3px; }
  .motif-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 10px 0; }
  .motif-item { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--border); font-size: 8.5pt; color: var(--muted); }
  .motif-item.active { border-color: var(--accent); color: var(--ink); background: var(--warning-bg); font-weight: 500; }
  .motif-dot { width: 8px; height: 8px; border-radius: 50%; border: 2px solid var(--border); flex-shrink: 0; }
  .motif-item.active .motif-dot { background: var(--accent); border-color: var(--accent); }
  .info-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 6px; }
  .info-table tr { border-bottom: 1px solid var(--border); }
  .info-table tr:last-child { border-bottom: none; }
  .info-table td { padding: 6px 8px; vertical-align: top; }
  .info-table td:first-child { color: var(--muted); width: 38%; font-size: 8.5pt; }
  .info-table td:last-child { font-weight: 500; }
  .period-visual { display: flex; align-items: center; gap: 0; margin: 12px 0; font-size: 9pt; }
  .period-date { background: var(--navy); color: var(--white); padding: 8px 16px; font-weight: 600; font-size: 10pt; }
  .period-arrow { flex: 1; height: 2px; background: var(--accent); position: relative; margin: 0 12px; }
  .mission-list { list-style: none; margin-top: 6px; }
  .mission-list li { display: flex; gap: 8px; padding: 4px 0; font-size: 9pt; color: var(--ink-light); border-bottom: 1px dashed var(--border); }
  .mission-list li:last-child { border-bottom: none; }
  .mission-list li::before { content: "—"; color: var(--accent); font-weight: 600; flex-shrink: 0; }
  .highlight-box { background: #f0f2f8; border-left: 3px solid var(--navy-mid); padding: 10px 14px; font-size: 8.5pt; color: var(--ink-light); margin: 8px 0; line-height: 1.5; }
  .highlight-box.warning { background: var(--warning-bg); border-left-color: var(--accent); }
  .remu-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; margin-top: 8px; }
  .remu-card { border: 1px solid var(--border); padding: 10px 12px; text-align: center; }
  .remu-card .remu-value { font-family: 'Inter', sans-serif; font-size: 14pt; font-weight: 600; color: var(--navy); display: block; }
  .remu-card .remu-label { font-size: 7.5pt; color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; margin-top: 2px; }
  .schedule-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-top: 8px; }
  .schedule-table th { background: var(--navy); color: var(--white); padding: 6px 10px; text-align: left; font-weight: 500; font-size: 8pt; }
  .schedule-table td { padding: 5px 10px; border-bottom: 1px solid var(--border); color: var(--ink-light); }
  .schedule-table tr:nth-child(even) td { background: #f8f9fb; }
  .bonus-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 6px; margin-top: 8px; }
  .bonus-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 10px; background: #f8f9fb; border: 1px solid var(--border); font-size: 8.5pt; }
  .bonus-row .bonus-label { color: var(--muted); }
  .bonus-row .bonus-value { font-weight: 600; color: var(--navy); }
  .ifc-box { background: #f0f8f4; border: 1px solid #2ecc71; border-left: 4px solid #27ae60; padding: 10px 14px; font-size: 8.5pt; color: var(--ink-light); margin-top: 8px; }
  .legal-text { font-size: 8.5pt; color: var(--ink-light); line-height: 1.6; text-align: justify; }
  .cnaps-badge { display: inline-flex; align-items: center; gap: 6px; background: var(--navy); color: var(--white); font-size: 7.5pt; padding: 4px 10px; font-weight: 500; }
  .signatures-section { margin-top: 28px; padding-top: 20px; border-top: 2px solid var(--navy); page-break-inside: avoid; break-inside: avoid; }
  .signatures-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--navy); margin-bottom: 16px; text-align: center; letter-spacing: 1px; text-transform: uppercase; }
  .signatures-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 20px; width: 100%; page-break-inside: avoid; break-inside: avoid; }
  .sig-block { border: 1px solid var(--border); padding: 16px; page-break-inside: avoid; break-inside: avoid; }
  .sig-block .sig-role { font-size: 7.5pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
  .sig-block .sig-name { font-family: 'Inter', sans-serif; font-size: 12pt; color: var(--navy); margin-bottom: 12px; font-weight: 600; }
  .sig-image-zone { height: 60px; border: 1px dashed var(--border); display: flex; align-items: center; justify-content: center; margin-bottom: 8px; background: #fbfbfb; }
  .sig-image-zone img { max-height: 55px; max-width: 100%; }
  .sig-image-zone .empty { font-size: 8pt; color: var(--border); font-style: italic; }
  .sig-date { font-size: 8pt; color: var(--muted); }
  .sig-mention { font-size: 7.5pt; color: var(--muted); font-style: italic; margin-top: 4px; }
  .page-footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; font-size: 7.5pt; color: var(--muted); }
  .text-bold { font-weight: 600; }
  .pdf-running-header { display: none; position: fixed; top: 0; left: 0; right: 0; height: 40px; background: white; border-bottom: 1px solid var(--border); padding: 0 20mm; align-items: center; justify-content: space-between; font-size: 8pt; z-index: 9999; box-sizing: border-box; }
  .pdf-running-header .rh-title { font-weight: 600; color: var(--ink); font-size: 8pt; }
  .pdf-running-header .rh-ref { color: var(--muted); font-size: 7.5pt; }
  @page { size: A4; margin: 40px 0; }
  @media print { body { background: white; margin: 0; padding: 40px 0; } .page { margin: 0; padding: 0 20mm; width: 100%; box-sizing: border-box; } .pdf-running-header { display: flex !important; } }
</style>
</head>
<body>
<div class="pdf-running-header">
  <span class="rh-title">${dc?.name || "—"} — Contrat à Durée Déterminée</span>
  <span class="rh-ref">Réf. ${refId}</span>
</div>
<div class="page">

  <div class="alert-banner"><strong>⚠ Contrat d'exception :</strong> Le CDD ne peut être conclu que pour les motifs limitativement énumérés par le Code du travail (art. L1242-2). Tout CDD conclu en dehors de ces cas peut être requalifié en CDI.</div>

  <div class="title-block">
    <h1>Contrat de Travail<br>à Durée Déterminée</h1>
    <div class="period-badge">Du ${fr(contract?.start_date)} au ${fr(contract?.end_date)}</div>
  </div>

  <div class="parties-grid">
    <div class="party-card">
      <div class="party-label">L'Employeur</div>
      <div class="party-name">${dc?.name || "—"}</div>
      <div class="party-detail"><span class="label">Forme juridique</span><span>${dc?.legal_form || "—"}</span></div>
      <div class="party-detail"><span class="label">SIRET</span><span>${formatSiret(dc?.siret) || "—"}</span></div>
      <div class="party-detail"><span class="label">Siège social</span><span>${compAddr}</span></div>
      <div class="party-detail"><span class="label">Représenté par</span><span>${legalRepName}, ${legalRepRole}</span></div>
    </div>
    <div class="party-card candidate">
      <div class="party-label">Le / La Salarié(e)</div>
      <div class="party-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
      <div class="party-detail"><span class="label">Date de naissance</span><span>${fr(dd?.birthday)}</span></div>
      <div class="party-detail"><span class="label">Adresse</span><span>${[dd?.street, [dd?.postcode, dd?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || dd?.address || "—"}</span></div>
      <div class="party-detail"><span class="label">N° Sécu</span><span>${dd?.social_security_number || "—"}</span></div>
      <div class="party-detail"><span class="label">Nationalité</span><span>${dd?.nationality || (dd?.id_type === "residence_permit" ? "—" : "Française")}</span></div>
    </div>
  </div>

  <div class="section">
    <div class="article-number">Article 1</div>
    <div class="section-title">Motif de recours au CDD</div>
    <p class="legal-text">Conformément à l'article L1242-2 du Code du travail, le présent contrat est conclu pour le motif suivant :</p>
    <div class="motif-grid">
      <div class="motif-item ${eq("REMPLACEMENT")}"><div class="motif-dot"></div>Remplacement d'un salarié absent</div>
      <div class="motif-item ${eq("ACCROISSEMENT")}"><div class="motif-dot"></div>Accroissement temporaire d'activité</div>
      <div class="motif-item ${eq("SAISONNIER")}"><div class="motif-dot"></div>Emploi saisonnier</div>
      <div class="motif-item ${eq("USAGE")}"><div class="motif-dot"></div>Contrat d'usage</div>
      <div class="motif-item ${eq("ATTENTE_CDI")}"><div class="motif-dot"></div>Attente d'entrée en service d'un CDI</div>
      <div class="motif-item ${eq("URGENCE")}"><div class="motif-dot"></div>Travaux urgents de sécurité</div>
    </div>
    <table class="info-table" style="margin-top:8px">
      <tr><td>Précision du motif</td><td>${contract?.contract_reason || "—"}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="article-number">Article 2</div>
    <div class="section-title">Durée et terme du contrat</div>
    <div class="period-visual">
      <div class="period-date">${fr(contract?.start_date)}</div>
      <div class="period-arrow"></div>
      <div class="period-date">${fr(contract?.end_date)}</div>
    </div>
    <table class="info-table" style="margin-top:8px">
      <tr><td>Date de début</td><td class="text-bold">${fr(contract?.start_date)}</td></tr>
      <tr><td>Date de fin</td><td class="text-bold">${fr(contract?.end_date)}</td></tr>
      <tr><td>Convention collective</td><td>${collective}</td></tr>
    </table>
    <div class="highlight-box warning" style="margin-top:10px"><strong>Durées maximales légales (renouvellement inclus) :</strong> 18 mois en principe — 24 mois pour commande à l'exportation ou travaux urgents — 9 mois pour attente d'un CDI ou travaux urgents de sécurité.</div>
  </div>

  <div class="section">
    <div class="article-number">Article 3</div>
    <div class="section-title">Fonctions et qualification</div>
    <table class="info-table">
      <tr><td>Intitulé du poste</td><td class="text-bold">${contract?.job_title || "—"}</td></tr>
    </table>
    <p class="legal-text" style="margin-top:10px">Le (la) Salarié(e) exercera les missions principales suivantes :</p>
    <ul class="mission-list"><li>${contract?.job_description || "Sécurité des personnes et des biens"}</li></ul>
  </div>

  <div class="section">
    <div class="article-number">Article 4</div>
    <div class="section-title">Lieu de travail</div>
    <table class="info-table">
      <tr><td>Lieu d'exécution principal</td><td class="text-bold">${contract?.work_location_name || "—"}</td></tr>
      <tr><td>Adresse</td><td>${contract?.work_location || "—"}</td></tr>
      <tr><td>Zone de mobilité</td><td>${contract?.mobility_zone || "—"}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="article-number">Article 5</div>
    <div class="section-title">Durée du travail</div>
    <table class="info-table">
      <tr><td>Volume mensuel contractuel</td><td class="text-bold">${fmtH(monthlyHours)} heures / mois</td></tr>
    </table>
    ${schedRows ? `<table class="schedule-table" style="margin-top:10px">
      <thead><tr><th>Jour</th><th>Heure début</th><th>Heure fin</th><th>Durée</th></tr></thead>
      <tbody>${schedRows}</tbody>
    </table>` : ""}
    <div class="highlight-box" style="margin-top:10px">
      <strong>Spécificités :</strong>
      Nuit : <strong>${contract?.is_night ? "Oui" : "Non"}</strong> —
      Dimanche : <strong>${contract?.is_sunday ? "Oui" : "Non"}</strong> —
      Jours fériés : <strong>${contract?.is_holiday ? "Oui" : "Non"}</strong>
    </div>
  </div>

  <div class="section">
    <div class="article-number">Article 6</div>
    <div class="section-title">Rémunération</div>
    <div class="remu-grid">
      <div class="remu-card"><span class="remu-value">${hourlyRate != null ? fmt2(hourlyRate) : "—"} €</span><div class="remu-label">Taux horaire brut</div></div>
      <div class="remu-card"><span class="remu-value">${fmtH(monthlyHours)} h</span><div class="remu-label">Volume horaire</div></div>
      <div class="remu-card"><span class="remu-value">${contract?.overtime_rate != null ? contract.overtime_rate + " %" : "—"}</span><div class="remu-label">Majoration H. sup.</div></div>
    </div>
    ${monthlySalary != null ? `<div class="highlight-box" style="margin-top:10px; font-size:10pt; text-align:center;"><strong>${isLongCdd ? "Salaire brut mensuel de base" : "Salaire brut total du contrat"} : ${fmt2(monthlySalary)} €</strong></div>` : ""}
    <p class="legal-text" style="margin-top:10px; margin-bottom:6px"><strong>Primes et indemnités :</strong></p>
    <div class="bonus-grid">
      <div class="bonus-row"><span class="bonus-label">Indemnité repas</span><span class="bonus-value">${contract?.meal_bonus != null && contract.meal_bonus !== "" ? contract.meal_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Indemnité transport</span><span class="bonus-value">${contract?.transport_bonus != null && contract.transport_bonus !== "" ? contract.transport_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration nuit</span><span class="bonus-value">${contract?.night_bonus != null && contract.night_bonus !== "" ? contract.night_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration dimanche</span><span class="bonus-value">${contract?.sunday_bonus != null && contract.sunday_bonus !== "" ? contract.sunday_bonus + " €" : "—"}</span></div>
      <div class="bonus-row"><span class="bonus-label">Majoration jour férié</span><span class="bonus-value">${contract?.holiday_bonus != null && contract.holiday_bonus !== "" ? contract.holiday_bonus + " €" : "—"}</span></div>
    </div>
    ${contract?.equipment_provided ? `<div class="highlight-box" style="margin-top:10px"><strong>Équipements fournis :</strong> ${contract?.equipment_details || "—"}</div>` : ""}
  </div>

  <div class="section">
    <div class="article-number">Article 7</div>
    <div class="section-title">Période d'essai</div>
    <table class="info-table">
      <tr><td>Durée</td><td class="text-bold">${contract?.trial_period_days ? contract.trial_period_days + " jours" : "—"}${contract?.trial_period ? " (" + contract.trial_period + ")" : ""}</td></tr>
    </table>
    <div class="highlight-box warning" style="margin-top:8px"><strong>⚠ Rappel légal :</strong> La période d'essai est calculée à raison d'un jour par semaine — dans la limite de 2 semaines si la durée initiale est ≤ 6 mois, dans la limite d'un mois au-delà.</div>
  </div>

  <div class="section">
    <div class="article-number">Article 8</div>
    <div class="section-title">Congés payés</div>
    <p class="legal-text">Le (la) Salarié(e) acquiert des congés payés à raison de 2,5 jours ouvrables par mois de travail effectif. Si le contrat prend fin avant que le (la) Salarié(e) ait pu solder l'ensemble de ses congés acquis, une indemnité compensatrice de congés payés lui sera versée dans le solde de tout compte (art. L3141-28 C.trav.).</p>
  </div>

  <div class="section">
    <div class="article-number">Article 9</div>
    <div class="section-title">Indemnité de fin de contrat (IFC)</div>
    <div class="ifc-box"><strong>Indemnité de précarité :</strong> Au terme du présent contrat, le (la) Salarié(e) percevra une indemnité de fin de contrat égale à <strong>10 % de la rémunération brute totale</strong> perçue pendant la durée du contrat, conformément à l'article L1243-8 du Code du travail.</div>
    <p class="legal-text" style="margin-top:8px">L'IFC n'est pas due en cas de refus par le salarié d'un CDI pour le même poste, rupture à l'initiative du salarié, faute grave ou force majeure.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 10</div>
    <div class="section-title">Rupture anticipée</div>
    <p class="legal-text">Le CDD ne peut être rompu avant son terme que dans les cas suivants :</p>
    <ul class="mission-list" style="margin-top:6px">
      <li>Accord amiable écrit entre les parties.</li>
      <li>Faute grave de l'une ou l'autre des parties.</li>
      <li>Force majeure.</li>
      <li>Inaptitude constatée par le médecin du travail.</li>
      <li>Embauche du (de la) salarié(e) en CDI (préavis : 1 jour/semaine restant, max 2 semaines).</li>
    </ul>
  </div>

  <div class="section">
    <div class="article-number">Article 11</div>
    <div class="section-title">Obligations professionnelles et confidentialité</div>
    <ul class="mission-list">
      <li>Respecter le règlement intérieur, les chartes et procédures internes.</li>
      <li>Consacrer son activité professionnelle à l'exécution de ses fonctions pendant toute la durée du contrat.</li>
      <li>Restituer à la fin du contrat l'ensemble du matériel et équipements mis à disposition.</li>
      <li>Maintenir en cours de validité sa carte professionnelle CNAPS et toute habilitation requise.</li>
      <li>Observer la plus stricte confidentialité sur toutes les informations dont il (elle) aura connaissance, pendant et après le contrat.</li>
    </ul>
  </div>

  <div class="section">
    <div class="article-number">Article 12</div>
    <div class="section-title">Protection des données personnelles</div>
    <p class="legal-text">Dans le cadre du contrat, l'Employeur collecte et traite des données personnelles conformément au RGPD et à la loi Informatique et Libertés. Le (la) Salarié(e) dispose de droits d'accès, de rectification et d'opposition auprès du service RH.</p>
  </div>

  ${contract?.custom_clauses ? `<div class="section">
    <div class="article-number">Article 13</div>
    <div class="section-title">Clauses particulières</div>
    <p class="legal-text">${contract.custom_clauses}</p>
  </div>` : ""}

  <div class="section">
    <div class="article-number">Article ${contract?.custom_clauses ? "14" : "13"}</div>
    <div class="section-title">Dispositions diverses</div>
    <p class="legal-text">Le présent contrat est régi par les dispositions du Code du travail et par la convention collective <strong>${collective}</strong> (IDCC 1351). Toute modification devra faire l'objet d'un avenant écrit signé par les deux parties. En cas de litige, le différend sera porté devant le Conseil de Prud'hommes compétent.</p>
    <p class="legal-text" style="margin-top:6px">Fait en deux exemplaires originaux, dont un remis à chaque partie. <strong>Le ${genDate}.</strong></p>
  </div>

  <div class="signatures-section">
    <div class="signatures-title">Signatures</div>
    <div class="signatures-grid">
      <div class="sig-block">
        <div class="sig-role">Pour l'Employeur</div>
        <div class="sig-name">${legalRepName}</div>
        <div class="sig-mention" style="margin-bottom:8px;">${legalRepRole}</div>
        <div class="sig-image-zone" style="position:relative;">
          ${company?.stamp_url ? `<img src="${company.stamp_url}" alt="Tampon" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); max-height:55px; max-width:90%; opacity:0.5; object-fit:contain; z-index:0;"/>` : ""}
          <div style="position:relative; z-index:1;">${sigCo}</div>
        </div>
        <div class="sig-date">${contract?.signed_at_company ? "Signé le " + fr(contract.signed_at_company) : "—"}</div>
        <div class="sig-mention">« Bon pour accord »</div>
      </div>
      <div class="sig-block">
        <div class="sig-role">Le / La Salarié(e)</div>
        <div class="sig-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
        <div class="sig-image-zone">${sigCa}</div>
        <div class="sig-date">${contract?.signed_at_candidate ? "Signé le " + fr(contract.signed_at_candidate) : "—"}</div>
        <div class="sig-mention">« Lu et approuvé »</div>
      </div>
    </div>
  </div>

  <footer class="page-footer">
    <span>Généré le ${genDate} par WeSafe Recruitment</span>
  </footer>

</div></body></html>`;
};

// ── Template CDD Vacations ────────────────────────────────────────────────────
const buildVacationsHtml = (d) => {
  const { dc, dd, contract, company, candidate, apply, monthlyHours, hourlyRate, monthlySalary, vacs } = d;
  const refId = apply?.id?.substring(0, 8)?.toUpperCase() || "—";
  const genDate = fr(new Date().toISOString());
  const compAddr = dc?.address || [dc?.street, dc?.postcode, dc?.city].filter(Boolean).join(", ") || "—";
  const legalRepName = [dc?.legal_representative_firstname, dc?.legal_representative_lastname].filter(Boolean).join(" ") || dc?.legal_representative || "—";
  const legalRepRole = dc?.legal_representative_role || "Dirigeant";
  const initials = [dd?.firstname?.[0], dd?.lastname?.[0]].filter(Boolean).map(l => l.toUpperCase() + ".").join("") || "";
  const collective = contract?.collective_agreement || "CCN Sécurité privée — IDCC 1351";
  const startDate = fr(contract?.start_date ?? (vacs.length > 0 ? vacs[0].date : null));
  const endDate = fr(contract?.end_date ?? (vacs.length > 0 ? vacs[vacs.length - 1].date : null));

  const calcDur = (s, e) => {
    try {
      const [sh, sm] = s.split(":").map(Number);
      const [eh, em] = e.split(":").map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      if (!isNaN(diff) && diff > 0) return `${Math.floor(diff / 60)}h${diff % 60 > 0 ? String(diff % 60).padStart(2, "0") : ""}`;
    } catch {}
    return "—";
  };

  const shiftBadge = (type) =>
    type === "night"
      ? `<span class="shift-badge shift-night">Nuit</span>`
      : type === "mixed"
        ? `<span class="shift-badge shift-mixed">Mixte</span>`
        : `<span class="shift-badge shift-day">Jour</span>`;

  const vacRows = vacs.map((v) =>
    `<tr>
      <td>${fr(v.date)}</td>
      <td>${v.start_time || "—"}</td>
      <td>${v.end_time || "—"}</td>
      <td>${calcDur(v.start_time || "", v.end_time || "")}</td>
      <td>${shiftBadge(v.type || "day")}</td>
      <td>${v.location || contract?.work_location_name || "—"}</td>
    </tr>`
  ).join("");

  const workLocationsRows = Array.isArray(contract?.work_locations) && contract.work_locations.length
    ? contract.work_locations.map((loc) =>
        `<tr><td><span class="location-pill">${loc.name || "—"}</span></td><td>${loc.address || "—"}</td><td>${loc.zone || "—"}</td></tr>`
      ).join("")
    : "";

  const sigCo = company?.signature_url
    ? `<img src="${company.signature_url}" alt="Signature employeur">`
    : `<span class="empty">En attente de signature</span>`;
  const sigCa = candidate?.signature_url
    ? `<img src="${candidate.signature_url}" alt="Signature agent">`
    : `<span class="empty">En attente de signature</span>`;
  const bonusActive = (val) => (val != null && val !== "" && val !== 0 && val !== "0") ? "active" : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Contrat Vacations — ${dd?.lastname || ""} ${dd?.firstname || ""}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
  :root {
    --dark: #141820; --dark-mid: #1e2535; --teal: #0d7377; --teal-light: #14a085;
    --gold: #e8a838; --ink: #1c1c1e; --ink-light: #3a3a3c; --muted: #6e6e73;
    --border: #d1d5e0; --bg: #f8f7f4; --white: #ffffff;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; font-size: 10pt; line-height: 1.65; color: var(--ink); background: var(--bg); }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; background: var(--white); padding: 18mm 20mm 20mm 20mm; box-sizing: border-box; overflow: hidden; }
  .header-stripe { background: var(--dark); margin: -18mm -20mm 18px; padding: 14px 20mm; display: flex; justify-content: space-between; align-items: center; }
  .header-stripe .company-logo { font-family: 'Inter', sans-serif; font-size: 20pt; font-weight: 600; color: var(--white); letter-spacing: -0.3px; }
  .header-stripe .company-sub { font-size: 8pt; color: rgba(255,255,255,0.5); letter-spacing: 0.8px; text-transform: uppercase; margin-top: 2px; }
  .header-right-block { text-align: right; }
  .contract-badge { display: inline-block; background: var(--teal); color: var(--white); font-size: 8pt; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; padding: 5px 12px; margin-bottom: 3px; }
  .contract-sub-badge { display: inline-block; background: var(--gold); color: var(--dark); font-size: 7pt; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; padding: 3px 10px; margin-left: 4px; }
  .contract-ref { font-size: 8pt; color: rgba(255,255,255,0.4); margin-top: 4px; }
  .title-block { text-align: center; padding: 20px 0 18px; border-bottom: 1px solid var(--border); margin-bottom: 20px; }
  .title-block h1 { font-family: 'Inter', sans-serif; font-size: 21pt; font-weight: 600; color: var(--dark); line-height: 1.15; }
  .title-block .subtitle { font-size: 9.5pt; color: var(--teal); font-weight: 500; margin-top: 6px; }
  .period-chips { display: flex; justify-content: center; gap: 8px; margin-top: 12px; }
  .period-chip { background: var(--dark); color: var(--white); font-size: 9pt; font-weight: 500; padding: 5px 14px; }
  .period-sep { display: flex; align-items: center; font-size: 8pt; color: var(--teal); font-weight: 600; }
  .parties-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 14px; margin-bottom: 20px; width: 100%; }
  .party-card { border: 1px solid var(--border); border-top: 3px solid var(--dark); padding: 14px 16px; }
  .party-card.candidate { border-top-color: var(--teal); }
  .party-label { font-size: 7pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
  .party-name { font-family: 'Inter', sans-serif; font-size: 13pt; font-weight: 600; color: var(--dark); margin-bottom: 8px; }
  .party-detail { display: flex; gap: 6px; font-size: 8.5pt; color: var(--ink-light); margin-bottom: 3px; }
  .party-detail .label { color: var(--muted); min-width: 90px; flex-shrink: 0; }
  .section { margin-bottom: 28px; }
  .section-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--dark); border-left: 3px solid var(--teal); padding-left: 10px; margin-bottom: 10px; line-height: 1.2; }
  .article-number { font-size: 7.5pt; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; color: var(--teal); margin-bottom: 3px; }
  .info-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 6px; }
  .info-table tr { border-bottom: 1px solid var(--border); }
  .info-table tr:last-child { border-bottom: none; }
  .info-table td { padding: 6px 8px; vertical-align: top; }
  .info-table td:first-child { color: var(--muted); width: 38%; font-size: 8.5pt; }
  .info-table td:last-child { font-weight: 500; }
  .planning-header { background: var(--dark); color: var(--white); padding: 8px 14px; font-size: 8.5pt; font-weight: 500; letter-spacing: 0.5px; }
  .vacation-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
  .vacation-table thead tr th { background: var(--teal); color: var(--white); padding: 7px 10px; text-align: left; font-weight: 500; font-size: 8pt; }
  .vacation-table tbody tr td { padding: 6px 10px; border-bottom: 1px solid var(--border); color: var(--ink-light); vertical-align: middle; }
  .vacation-table tbody tr:nth-child(even) td { background: #f8f9fb; }
  .shift-badge { display: inline-block; padding: 2px 8px; font-size: 7.5pt; font-weight: 600; border-radius: 2px; }
  .shift-day { background: #e8f4fd; color: #1a6ea8; }
  .shift-night { background: #1e2535; color: #8ab4d4; }
  .shift-mixed { background: #f0f8e8; color: #3a7a2a; }
  .location-pill { background: #f0f8f4; border: 1px solid var(--teal); color: var(--teal); font-size: 7.5pt; padding: 2px 8px; font-weight: 500; }
  .remu-main { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px; margin-top: 8px; }
  .remu-card { border: 1px solid var(--border); padding: 10px 12px; text-align: center; }
  .remu-card.primary { border-color: var(--teal); border-top: 3px solid var(--teal); }
  .remu-card .remu-value { font-family: 'Inter', sans-serif; font-size: 16pt; font-weight: 600; color: var(--dark); display: block; }
  .remu-card.primary .remu-value { color: var(--teal); }
  .remu-card .remu-label { font-size: 7.5pt; color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; margin-top: 2px; }
  .bonus-section { margin-top: 10px; }
  .bonus-title { font-size: 8pt; font-weight: 600; color: var(--muted); letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 6px; }
  .bonus-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; }
  .bonus-item { border: 1px solid var(--border); padding: 8px 10px; display: flex; flex-direction: column; gap: 3px; }
  .bonus-item .b-label { font-size: 7.5pt; color: var(--muted); }
  .bonus-item .b-value { font-weight: 600; font-size: 10pt; color: var(--dark); }
  .bonus-item.active { border-color: var(--teal); background: #f0f9f8; }
  .bonus-item.active .b-value { color: var(--teal); }
  .cnaps-block { display: flex; align-items: center; gap: 10px; background: var(--dark); color: var(--white); padding: 10px 16px; margin-top: 8px; }
  .cnaps-info .cnaps-num { font-weight: 600; font-size: 11pt; letter-spacing: 1px; }
  .cnaps-info .cnaps-exp { font-size: 8pt; color: rgba(255,255,255,0.5); margin-top: 2px; }
  .highlight-box { background: #f0f8f7; border-left: 3px solid var(--teal); padding: 10px 14px; font-size: 8.5pt; color: var(--ink-light); margin: 8px 0; line-height: 1.5; }
  .highlight-box.warning { background: #fef9ec; border-left-color: var(--gold); }
  .mission-list { list-style: none; margin-top: 6px; }
  .mission-list li { display: flex; gap: 8px; padding: 4px 0; font-size: 9pt; color: var(--ink-light); border-bottom: 1px dashed var(--border); }
  .mission-list li:last-child { border-bottom: none; }
  .mission-list li::before { content: "—"; color: var(--teal); font-weight: 600; flex-shrink: 0; }
  .legal-text { font-size: 8.5pt; color: var(--ink-light); line-height: 1.6; text-align: justify; }
  .signatures-section { margin-top: 28px; padding-top: 20px; border-top: 2px solid var(--dark); page-break-inside: avoid; break-inside: avoid; }
  .signatures-title { font-family: 'Inter', sans-serif; font-size: 12pt; font-weight: 600; color: var(--dark); margin-bottom: 16px; text-align: center; letter-spacing: 1px; text-transform: uppercase; }
  .signatures-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 20px; width: 100%; page-break-inside: avoid; break-inside: avoid; }
  .sig-block { border: 1px solid var(--border); padding: 16px; page-break-inside: avoid; break-inside: avoid; }
  .sig-block .sig-role { font-size: 7.5pt; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
  .sig-block .sig-name { font-family: 'Inter', sans-serif; font-size: 12pt; color: var(--dark); margin-bottom: 12px; font-weight: 600; }
  .sig-image-zone { height: 60px; border: 1px dashed var(--border); display: flex; align-items: center; justify-content: center; margin-bottom: 8px; background: #fbfbfb; }
  .sig-image-zone img { max-height: 55px; max-width: 100%; }
  .sig-image-zone .empty { font-size: 8pt; color: var(--border); font-style: italic; }
  .sig-date { font-size: 8pt; color: var(--muted); }
  .sig-mention { font-size: 7.5pt; color: var(--muted); font-style: italic; margin-top: 4px; }
  .page-footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; font-size: 7.5pt; color: var(--muted); }
  .text-bold { font-weight: 600; }
  .pdf-running-header { display: none; position: fixed; top: 0; left: 0; right: 0; height: 40px; background: white; border-bottom: 1px solid var(--border); padding: 0 20mm; align-items: center; justify-content: space-between; font-size: 8pt; z-index: 9999; box-sizing: border-box; }
  .pdf-running-header .rh-title { font-weight: 600; color: var(--ink); font-size: 8pt; }
  .pdf-running-header .rh-ref { color: var(--muted); font-size: 7.5pt; }
  @page { size: A4; margin: 40px 0; }
  @media print { body { background: white; margin: 0; padding: 40px 0; } .page { margin: 0; padding: 0 20mm; width: 100%; box-sizing: border-box; } .pdf-running-header { display: flex !important; } }
</style>
</head>
<body>
<div class="pdf-running-header">
  <span class="rh-title">${dc?.name || "—"} — CDD Vacations</span>
  <span class="rh-ref">Réf. ${refId}</span>
</div>
<div class="page">

  <div class="title-block">
    <h1>Contrat de Travail à Durée Déterminée<br><em style="font-style:italic; font-weight:400;">Contrat de Vacations</em></h1>
    <div class="subtitle">Sécurité privée — ${contract?.job_title || "—"}</div>
    <div class="period-chips">
      <div class="period-chip">Du ${startDate}</div>
      <div class="period-sep">→</div>
      <div class="period-chip">Au ${endDate}</div>
    </div>
  </div>

  <div class="parties-grid">
    <div class="party-card">
      <div class="party-label">L'Employeur</div>
      <div class="party-name">${dc?.name || "—"}</div>
      <div class="party-detail"><span class="label">Forme juridique</span><span>${dc?.legal_form || "—"}</span></div>
      <div class="party-detail"><span class="label">SIRET</span><span>${formatSiret(dc?.siret) || "—"}</span></div>
      <div class="party-detail"><span class="label">Siège social</span><span>${compAddr}</span></div>
      <div class="party-detail"><span class="label">Représenté par</span><span>${legalRepName}, ${legalRepRole}</span></div>
    </div>
    <div class="party-card candidate">
      <div class="party-label">L'Agent de Sécurité</div>
      <div class="party-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
      <div class="party-detail"><span class="label">Date de naissance</span><span>${fr(dd?.birthday)}</span></div>
      <div class="party-detail"><span class="label">Adresse</span><span>${[dd?.street, [dd?.postcode, dd?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || dd?.address || "—"}</span></div>
      <div class="party-detail"><span class="label">N° Sécu</span><span>${dd?.social_security_number || "—"}</span></div>
      <div class="party-detail"><span class="label">Nationalité</span><span>${dd?.nationality || (dd?.id_type === "residence_permit" ? "—" : "Française")}</span></div>
    </div>
  </div>

  <div class="section">
    <div class="article-number">Article 1</div>
    <div class="section-title">Engagement et motif de recours</div>
    <p class="legal-text">Le présent contrat de vacations est conclu conformément aux dispositions du Code du travail relatives aux contrats à durée déterminée (art. L1242-1 et suivants) et à la convention collective nationale des entreprises de prévention et de sécurité.</p>
    <table class="info-table" style="margin-top:10px">
      <tr><td>Motif de recours</td><td class="text-bold">${contract?.contract_reason || "Accroissement temporaire d'activité"}</td></tr>
      <tr><td>Code motif</td><td>${contract?.cdd_reason_code || "—"}</td></tr>
      <tr><td>Convention collective</td><td>${collective}</td></tr>
      <tr><td>Code IDCC</td><td>1351</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="article-number">Article 2</div>
    <div class="section-title">Qualification et habilitations professionnelles</div>
    <table class="info-table">
      <tr><td>Intitulé du poste</td><td class="text-bold">${contract?.job_title || "—"}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="article-number">Article 3</div>
    <div class="section-title">Site(s) d'affectation</div>
    <table class="info-table">
      <tr><td>Site principal</td><td class="text-bold">${contract?.work_location_name || "—"}</td></tr>
      <tr><td>Adresse</td><td>${contract?.work_location || "—"}</td></tr>
      <tr><td>Zone de mobilité</td><td>${contract?.mobility_zone || "—"}</td></tr>
    </table>
    ${workLocationsRows ? `<p class="legal-text" style="margin-top:10px; margin-bottom:6px">L'agent pourra être affecté sur les sites suivants selon les besoins opérationnels :</p>
    <table class="vacation-table" style="margin-top:6px">
      <thead><tr><th>Site</th><th>Adresse</th><th>Zone</th></tr></thead>
      <tbody>${workLocationsRows}</tbody>
    </table>` : ""}
  </div>

  <div class="section">
    <div class="article-number">Article 4</div>
    <div class="section-title">Planning des vacations</div>
    <table class="info-table" style="margin-bottom:10px">
      <tr><td>Volume total contractuel</td><td class="text-bold">${fmtH(monthlyHours)} heures</td></tr>
    </table>
    ${vacRows ? `<div class="planning-header">Planning détaillé des vacations</div>
    <table class="vacation-table">
      <thead><tr><th>Date / Jour</th><th>Début</th><th>Fin</th><th>Durée</th><th>Type</th><th>Site</th></tr></thead>
      <tbody>${vacRows}</tbody>
    </table>` : ""}
    <div class="highlight-box" style="margin-top:10px">
      <strong>Particularités de service :</strong>
      Vacation de nuit : <strong>${contract?.is_night ? "Oui" : "Non"}</strong> —
      Dimanche : <strong>${contract?.is_sunday ? "Oui" : "Non"}</strong> —
      Jours fériés : <strong>${contract?.is_holiday ? "Oui" : "Non"}</strong>
    </div>
    <p class="legal-text" style="margin-top:8px">Le planning pourra être modifié par accord entre les parties, dans le respect des durées maximales légales et conventionnelles du travail.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 5</div>
    <div class="section-title">Rémunération</div>
    <div class="remu-main">
      <div class="remu-card primary"><span class="remu-value">${hourlyRate != null ? fmt2(hourlyRate) : "—"} €</span><div class="remu-label">Taux horaire brut</div></div>
      <div class="remu-card"><span class="remu-value">${fmtH(monthlyHours)} h</span><div class="remu-label">Volume total</div></div>
      <div class="remu-card"><span class="remu-value">${contract?.overtime_rate != null ? contract.overtime_rate + " %" : "—"}</span><div class="remu-label">Maj. H. sup.</div></div>
    </div>
    <div class="bonus-section">
      <div class="bonus-title">Primes et indemnités applicables</div>
      <div class="bonus-grid">
        <div class="bonus-item ${bonusActive(contract?.meal_bonus)}"><span class="b-label">Indemnité repas</span><span class="b-value">${contract?.meal_bonus != null && contract.meal_bonus !== "" ? contract.meal_bonus + " €" : "—"}</span></div>
        <div class="bonus-item ${bonusActive(contract?.transport_bonus)}"><span class="b-label">Indemnité transport</span><span class="b-value">${contract?.transport_bonus != null && contract.transport_bonus !== "" ? contract.transport_bonus + " €" : "—"}</span></div>
        <div class="bonus-item ${contract?.is_night ? "active" : ""}"><span class="b-label">Majoration nuit</span><span class="b-value">${contract?.night_bonus != null && contract.night_bonus !== "" ? contract.night_bonus + " €" : "—"}</span></div>
        <div class="bonus-item ${contract?.is_sunday ? "active" : ""}"><span class="b-label">Majoration dimanche</span><span class="b-value">${contract?.sunday_bonus != null && contract.sunday_bonus !== "" ? contract.sunday_bonus + " €" : "—"}</span></div>
        <div class="bonus-item ${contract?.is_holiday ? "active" : ""}"><span class="b-label">Majoration férié</span><span class="b-value">${contract?.holiday_bonus != null && contract.holiday_bonus !== "" ? contract.holiday_bonus + " €" : "—"}</span></div>
        <div class="bonus-item"><span class="b-label">IFC (fin contrat)</span><span class="b-value">10 %</span></div>
      </div>
    </div>
    ${monthlySalary != null ? `<div class="highlight-box" style="margin-top:10px; font-size:10pt; text-align:center;"><strong>Salaire brut total du contrat : ${fmt2(monthlySalary)} €</strong></div>` : ""}
    <p class="legal-text" style="margin-top:10px">La rémunération est versée mensuellement par virement bancaire, sur la base des heures effectivement réalisées.</p>
    <div class="highlight-box" style="margin-top:8px"><strong>Indemnité de fin de contrat :</strong> Au terme du présent contrat, le (la) Salarié(e) percevra une indemnité de précarité égale à 10 % de la rémunération brute totale perçue (art. L1243-8 C.trav.).</div>
    ${contract?.equipment_provided ? `<div class="highlight-box" style="margin-top:8px"><strong>Tenue et équipements fournis :</strong> ${contract?.equipment_details || "—"}</div>` : ""}
  </div>

  <div class="section">
    <div class="article-number">Article 6</div>
    <div class="section-title">Description des missions</div>
    <ul class="mission-list"><li>${contract?.job_description || "Sécurité des personnes et des biens"}</li></ul>
    <p class="legal-text" style="margin-top:8px">Le (la) salarié(e) exercera ses missions dans le strict respect de la réglementation en vigueur relative à la sécurité privée (loi n° 83-629), des consignes du client et des procédures internes de l'entreprise.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 7</div>
    <div class="section-title">Période d'essai</div>
    <table class="info-table">
      <tr><td>Durée de la période d'essai</td><td class="text-bold">${contract?.trial_period_days ? contract.trial_period_days + " jours" : "—"}${contract?.trial_period ? " (" + contract.trial_period + ")" : ""}</td></tr>
    </table>
    <p class="legal-text" style="margin-top:8px">Durant cette période, chacune des parties peut rompre le contrat sans indemnité sous réserve du respect du délai de prévenance légal.</p>
  </div>

  <div class="section">
    <div class="article-number">Article 8</div>
    <div class="section-title">Obligations de l'agent de sécurité</div>
    <ul class="mission-list">
      <li>Se présenter aux vacations à l'heure convenue, en tenue réglementaire et en possession de sa carte professionnelle CNAPS.</li>
      <li>Respecter les consignes et procédures du site d'affectation et de l'employeur.</li>
      <li>Signaler immédiatement tout incident, anomalie ou situation de danger au responsable hiérarchique.</li>
      <li>Maintenir la confidentialité sur les informations relatives aux clients, sites et activités de l'entreprise.</li>
      <li>Restituer à la fin du contrat l'ensemble du matériel et des équipements mis à disposition.</li>
      <li>Informer sans délai l'employeur de toute modification de sa situation administrative ou de ses habilitations.</li>
    </ul>
  </div>

  <div class="section">
    <div class="article-number">Article 9</div>
    <div class="section-title">Rupture anticipée</div>
    <p class="legal-text">Le présent contrat ne peut être rompu avant son terme que dans les cas limitatifs prévus par l'article L1243-1 du Code du travail : accord amiable écrit, faute grave, force majeure, inaptitude constatée par le médecin du travail, ou embauche en CDI.</p>
    <div class="highlight-box warning" style="margin-top:8px"><strong>⚠ Important :</strong> Toute rupture anticipée en dehors de ces cas ouvre droit pour la partie lésée à des dommages-intérêts correspondant au moins au montant des salaires restant dûs jusqu'au terme.</div>
  </div>

  <div class="section">
    <div class="article-number">Article 10</div>
    <div class="section-title">Protection des données personnelles</div>
    <p class="legal-text">L'Employeur collecte et traite les données personnelles du (de la) Salarié(e) conformément au RGPD et à la loi Informatique et Libertés, aux fins de gestion du contrat de travail. Le (la) Salarié(e) dispose de droits d'accès, de rectification et d'opposition auprès du responsable RH.</p>
  </div>

  ${contract?.custom_clauses ? `<div class="section">
    <div class="article-number">Article 11</div>
    <div class="section-title">Clauses particulières</div>
    <p class="legal-text">${contract.custom_clauses}</p>
  </div>` : ""}

  <div class="section">
    <div class="article-number">Article ${contract?.custom_clauses ? "12" : "11"}</div>
    <div class="section-title">Dispositions diverses</div>
    <p class="legal-text">Le présent contrat est régi par le Code du travail et par la convention collective nationale des entreprises de prévention et de sécurité (<strong>${collective}</strong>). Toute modification devra faire l'objet d'un avenant écrit signé par les deux parties. En cas de litige, les parties s'efforceront de trouver une solution amiable ; à défaut, le différend sera porté devant le Conseil de Prud'hommes compétent.</p>
    <p class="legal-text" style="margin-top:6px">Fait en deux exemplaires originaux, dont un remis à chaque partie. <strong>Le ${genDate}.</strong></p>
  </div>

  <div class="signatures-section">
    <div class="signatures-title">Signatures</div>
    <div class="signatures-grid">
      <div class="sig-block">
        <div class="sig-role">Pour l'Employeur</div>
        <div class="sig-name">${legalRepName}</div>
        <div class="sig-mention" style="margin-bottom:8px;">${legalRepRole}</div>
        <div class="sig-image-zone" style="position:relative;">
          ${company?.stamp_url ? `<img src="${company.stamp_url}" alt="Tampon" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); max-height:55px; max-width:90%; opacity:0.5; object-fit:contain; z-index:0;"/>` : ""}
          <div style="position:relative; z-index:1;">${sigCo}</div>
        </div>
        <div class="sig-date">${contract?.signed_at_company ? "Signé le " + fr(contract.signed_at_company) : "—"}</div>
        <div class="sig-mention">« Bon pour accord »</div>
      </div>
      <div class="sig-block">
        <div class="sig-role">L'Agent de Sécurité</div>
        <div class="sig-name">${dd?.firstname || ""} ${dd?.lastname || ""}</div>
        <div class="sig-image-zone">${sigCa}</div>
        <div class="sig-date">${contract?.signed_at_candidate ? "Signé le " + fr(contract.signed_at_candidate) : "—"}</div>
        <div class="sig-mention">« Lu et approuvé »</div>
      </div>
    </div>
  </div>

  <footer class="page-footer">
    <span>Généré le ${genDate} par WeSafe Recruitment</span>
  </footer>

</div></body></html>`;
};

const ContractScreen = () => {
	const { apply_id } = useLocalSearchParams();
	const router = useRouter();
	const { user, role, accessToken } = useAuth();
	const {
		getById,
		getAll,
		create,
		update,
		updateApplicationStatus,
		createNotification,
		trackActivity,
	} = useDataContext();
	const toast = useToast();
	const { isDark } = useTheme();

	const [isSigned, setIsSigned] = useState(false);
	const [isProSigned, setIsProSigned] = useState(false);
	const [showSignModal, setShowSignModal] = useState(false);
	const [candidate, setCandidate] = useState(null);
	const [company, setCompany] = useState(null);
	const [job, setJob] = useState(null);
	const [apply, setApply] = useState(null);

	const [contract, setContract] = useState(null);
	const [contractId, setContractId] = useState(null);

	const [otp, setOtp] = useState("");
	const [otpSent, setOtpSent] = useState(false);
	const [error, setError] = useState("");
	const [resendTimer, setResendTimer] = useState(0);
	const [canResend, setCanResend] = useState(false);

	useEffect(() => {
		// console.log("OTP actuel:", otp, otp.length);
		if (otp.length === 6) {
			handleConfirm();
		}
	}, [otp]);

	const getAllData = async () => {
		const response = await getById(
			"applications",
			apply_id,
			"*,jobs(*), profiles(*), companies(*)",
		);
		setApply(response);
		// Signatures et tampon : liens temporaires (buckets privés)
		const [signedCandidate, signedCompany] = await Promise.all([
			withSignedUrls(accessToken, response.profiles, ["signature_url"]),
			withSignedUrls(accessToken, response.companies, [
				"signature_url",
				"stamp_url",
			]),
		]);
		setCandidate(signedCandidate);
		setCompany(signedCompany);
		setJob(response.jobs);
	};

	// 1. ENVOYER OTP (avec JWT)
	const sendContractOtp = async (
		email,
		firstName,
		companyName,
		contractIdParam = null,
		recipientRole = "candidat",
		jobTitle = "",
		candidateDisplayName = "",
	) => {
		// console.log("OTP contract ID :", contractIdParam);
		setOtpSent(true);
		setResendTimer(30);
		setCanResend(false);
		const supabase = createSupabaseClient(accessToken);

		const body = {
			candidate_email: email,
			candidate_name: firstName,
			company_name: companyName,
			role: recipientRole,
			job_title: jobTitle,
			...(recipientRole === "pro" && {
				candidate_display_name: candidateDisplayName,
			}),
		};

		// Si on a un contractId (cas du pro), on l'ajoute
		if (contractIdParam) {
			body.contract_id = contractIdParam;
		}
		// console.log("Envoi OTP avec body:", body);

		const { data, error } = await supabase.functions.invoke(
			"send-contract-otp",
			{
				body,
				// ➕ JWT automatique via headers
				headers: {
					Authorization: `Bearer ${accessToken}`, // ton accessToken du useAuth
				},
			},
		);

		if (error) throw error;
		console.log("✅ OTP envoyé:", data);
		return data;
	};

	const handleConfirm = async () => {
		trackActivity(SEND_CONTRACT_OTP, { apply_id });
		if (otp.length !== 6) {
			setError("Code invalide");
			return;
		}
		setError("");

		try {
			// Vérifier l'OTP avant de confirmer
			const result = await verifyContractOtp(contractId, otp);
			// console.log("result verifyOTP :", result);
			if (result) {
				confirmSign();
			}
		} catch (error) {
			// Code faux ou expiré : cas attendu, message à l'écran sans log d'erreur
			let errorMessage = "Code invalide ou expiré";
			if (error.message) {
				errorMessage = error.message;
			}

			setError(errorMessage);

			toast.show({
				placement: "top",
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title={errorMessage}
					/>
				),
			});
		}
	};

	// 2. VÉRIFIER OTP (avec JWT)
	const verifyContractOtp = async (contractId, otpCode) => {
		// console.log(
		// 	"Vérification OTP - contractId:",
		// 	contractId,
		// 	"otp:",
		// 	otpCode,
		// );
		const supabase = createSupabaseClient(accessToken);
		const { data, error } = await supabase.functions.invoke(
			"verify-contract-otp",
			{
				body: {
					contract_id: contractId,
					otp: otpCode,
				},
				headers: {
					Authorization: `Bearer ${accessToken}`, // JWT envoyé automatiquement
				},
			},
		);

		if (error) {
			if (error.context?.status === 404) {
				throw new Error("La vérification du code est indisponible");
			}
			let serverMessage = "";
			try {
				const errorBody = await error.context.json();
				serverMessage = errorBody?.error || errorBody?.message || "";
			} catch {
				// corps illisible : message par défaut
			}
			const errorMessage =
				OTP_ERROR_MESSAGES[serverMessage] ||
				"Vérification impossible. Réessayez.";
			throw new Error(errorMessage);
		}
		// console.log("✅ OTP vérifié:", data);
		return data;
	};

	const getContract = async () => {
		const { data } = await getAll(
			"contracts",
			"*",
			`&apply_id=eq.${apply_id}`,
			1,
			10,
			"created_at.desc",
		);
		if (data.length) {
			// setIsSigned(true);
			setContract(data[0]);
			setContractId(data[0].id);
			if (data[0].isSigned) {
				setIsSigned(true);
			}
			if (data[0].isProSigned) {
				setIsProSigned(true);
			}
		}
	};

	useFocusEffect(
		useCallback(() => {
			getAllData();
			getContract();
		}, []),
	);

	// useEffect(() => {
	// 	console.log("contract id :", contractId);
	// }, [contractId]);

	// Timer pour le renvoi OTP
	useEffect(() => {
		let interval;
		if (resendTimer > 0) {
			interval = setInterval(() => {
				setResendTimer((prev) => {
					if (prev <= 1) {
						setCanResend(true);
						return 0;
					}
					return prev - 1;
				});
			}, 1000);
		}
		return () => {
			if (interval) clearInterval(interval);
		};
	}, [resendTimer]);

	const handleSign = () => {
		setShowSignModal(true);
	};

	// Créer le contrat pour le candidat avant d'envoyer l'OTP
	const createContract = async () => {
		try {
			// console.log("Vérification de l'existence d'un contrat...");

			// Vérifier si un contrat existe déjà
			const { data: existingContracts } = await getAll(
				"contracts",
				"*",
				`&apply_id=eq.${apply.id}`,
				1,
				1,
				"created_at.desc",
			);

			if (existingContracts && existingContracts.length > 0) {
				const contractId = existingContracts[0].id;
				setContractId(contractId);
				// console.log(
				// 	"✅ Un contrat existe déjà pour cette candidature:",
				// 	contractId,
				// );

				// Envoyer l'OTP au candidat
				await sendContractOtp(
					candidate.email,
					candidate.firstname,
					company.name,
					contractId,
					"candidat",
					job.title,
				);

				return contractId;
			}

			// console.log(
			// 	"❌ Aucun contrat trouvé, création d'un nouveau contrat...",
			// );
			const newContract = await create("contracts", {
				job_id: job.id,
				company_id: company.id,
				candidate_id: candidate.id,
				apply_id: apply.id,
				category: job.category,
				isSigned: false, // Pas encore signé
			});
			// console.log("Contrat créé - response:", newContract);

			// Vérifier si c'est une réponse Axios avec status 201
			if (newContract?.status === 201) {
				// Le contrat a été créé, récupérer son ID via getAll
				// console.log(
				// 	"Contrat créé avec succès, récupération de l'ID...",
				// );
				const { data: contracts } = await getAll(
					"contracts",
					"*",
					`&apply_id=eq.${apply.id}`,
					1,
					1,
					"created_at.desc",
				);

				if (contracts && contracts.length > 0) {
					const contractId = contracts[0].id;
					setContractId(contractId);
					// console.log(
					// 	"✅ Nouveau contrat créé avec succès, ID:",
					// 	contractId,
					// );

					// Envoyer l'OTP au candidat
					await sendContractOtp(
						candidate.email,
						candidate.firstname,
						company.name,
						contractId,
						"candidat",
						job.title,
					);

					return contractId;
				}
			}

			// Sinon, essayer de récupérer l'ID directement
			const contractId =
				newContract?.id ||
				newContract?.data?.id ||
				newContract?.[0]?.id;
			if (contractId) {
				setContractId(contractId);
				// console.log(
				// 	"✅ Nouveau contrat créé avec succès, ID:",
				// 	contractId,
				// );

				// Envoyer l'OTP au candidat
				await sendContractOtp(
					candidate.email,
					candidate.firstname,
					company.name,
					contractId,
					"candidat",
					job.title,
				);

				return contractId;
			}

			// console.error("Pas de contract ID trouvé dans:", newContract);
			return null;
		} catch (error) {
			console.error("error create contract", error);
			toast.show({
				placement: "top",
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Erreur lors de la création du contrat'
					/>
				),
			});
			return null;
		}
	};

	const confirmSign = async () => {
		trackActivity(SIGN_CONTRACT, { apply_id });
		try {
			if (role === "pro") {
				// Signature Pro
				await update("contracts", contractId, {
					isProSigned: true,
					signed_at_company: new Date().toISOString(),
				});

				await updateApplicationStatus(
					apply_id,
					"contract_signed_pro",
					"company",
				);

				setIsProSigned(true);
				setShowSignModal(false);
				setOtpSent(false);
				setOtp("");
				toast.show({
					placement: "top",
					render: ({ id }) => (
						<CustomToast
							id={id}
							icon={Signature}
							color={
								isDark
									? Colors.dark.success
									: Colors.light.success
							}
							title='Contrat signé et tamponné !'
						/>
					),
				});
				await createNotification({
					recipientId: candidate.id,
					actorId: company.id,
					type: "contract_signed_pro",
					title: "Contrat signé et tamponné par l'entreprise",
					body: "L'entreprise a signé et tamponné le contrat.",
					entityType: "application",
					entityId: apply_id,
				});

				// Envoyer l'email au candidat
				await sendRecruitmentStatusEmail(
					candidate.email,
					`${candidate.firstname} ${candidate.lastname}`,
					company.name,
					"contract_signed_pro",
					job.title,
					"candidate",
					accessToken,
				);
			} else {
				// Signature Candidat
				await update("contracts", contractId, {
					isSigned: true,
					signed_at_candidate: new Date().toISOString(),
				});

				await updateApplicationStatus(
					apply_id,
					"contract_signed_candidate",
					"candidate",
				);

				setIsSigned(true);
				setShowSignModal(false);
				setOtpSent(false);
				setOtp("");
				getContract();
				toast.show({
					placement: "top",
					render: ({ id }) => (
						<CustomToast
							id={id}
							icon={Signature}
							color={
								isDark
									? Colors.dark.success
									: Colors.light.success
							}
							title='Contrat signé !'
						/>
					),
				});
				await createNotification({
					recipientId: company.id,
					actorId: candidate.id,
					type: "contract_signed_candidate",
					title: "Contrat signé par le candidat",
					body: "Le candidat a signé le contrat.",
					entityType: "application",
					entityId: apply_id,
				});

				// Envoyer l'email au pro
				const statusEmail = await sendRecruitmentStatusEmail(
					company.email,
					company.name,
					`${candidate.firstname} ${candidate.lastname}`,
					"contract_signed_candidate",
					job.title,
					"company",
					accessToken,
				);
				// console.log(
				// 	"Email de notification de statut envoyé:",
				// 	statusEmail,
				// );
			}
		} catch (error) {
			console.log("error sign contract", error);
		}
	};

	const handleDownloadAndUploadPdf = async () => {
		if (!company || !candidate || !job) return;

		const dc = { ...(company || {}), ...(contract?.company_snapshot || {}) };
		const dd = { ...(candidate || {}), ...(contract?.candidate_snapshot || {}) };
		const sched = contract?.schedule || {};
		const ws = sched.week_schedule || {};
		const vacs = sched.vacations || [];
		const schedKnown = sched.schedule_known || false;

		const wLocType = contract?.work_location_type || "single";
		let locHtml = "";
		if (wLocType === "multiple" && contract?.work_location) {
			try {
				const locs = Array.isArray(contract.work_location)
					? contract.work_location
					: JSON.parse(contract.work_location);
				locHtml = `<ul style="margin:4px 0 0 18px; padding:0;">${(Array.isArray(locs) ? locs : []).map((l) => `<li>${l}</li>`).join("")}</ul>`;
			} catch { locHtml = contract.work_location || "—"; }
		} else {
			locHtml = contract?.work_location || "—";
		}

		const DAY_FR = { lundi: "Lundi", mardi: "Mardi", mercredi: "Mercredi", jeudi: "Jeudi", vendredi: "Vendredi", samedi: "Samedi", dimanche: "Dimanche" };

		const remuRows = [
			row("Taux horaire brut", money(contract?.hourly_rate) ? `${contract.hourly_rate} €/h` : null),
			row("Taux heures supplémentaires", money(contract?.overtime_rate) ? `${contract.overtime_rate} €/h` : null),
			row("Prime de repas", money(contract?.meal_bonus)),
			row("Prime de transport", money(contract?.transport_bonus)),
			contract?.is_night ? row("Majoration nuit", money(contract?.night_bonus)) : "",
			contract?.is_sunday ? row("Majoration dimanche", money(contract?.sunday_bonus)) : "",
			contract?.is_holiday ? row("Majoration jour férié", money(contract?.holiday_bonus)) : "",
		].join("");

		const rawHours = contract?.total_hours ? parseFloat(contract.total_hours) : null;
		const jobWeeklyH = job?.weekly_hours ? parseFloat(job.weekly_hours) : null;
		const monthlyHours = rawHours != null && rawHours % 1 !== 0
			? Math.round(rawHours * 100) / 100
			: jobWeeklyH != null
				? Math.round(jobWeeklyH * 52 / 12 * 100) / 100
				: rawHours ?? 151.67;
		const hourlyRate = contract?.hourly_rate ? parseFloat(contract.hourly_rate) : null;
		const monthlySalary = hourlyRate != null ? Math.round(monthlyHours * hourlyRate * 100) / 100 : null;

		const d = { dc, dd, contract, company, candidate, apply, job, locHtml, wLocType, remuRows, monthlyHours, hourlyRate, monthlySalary, ws, vacs, schedKnown, DAY_FR };

		const htmlContent =
			contract?.contract_type === 'CDD Vacations'
				? buildVacationsHtml(d)
				: contract?.contract_type === 'CDD'
					? buildCddHtml(d)
					: buildCdiHtml(d);

		try {
			// Générer le PDF localement
			const { uri } = await Print.printToFileAsync({ html: htmlContent });

			// Créer un objet FormData
			const formData = new FormData();

			// Récupérer nom fichier depuis uri
			const fileName = `contract-${apply.id}-${Date.now()}.pdf`;

			// Dans React Native, pour FormData, il faut passer un objet avec uri, type et name
			formData.append("file", {
				uri,
				type: "application/pdf",
				name: fileName,
			});

			// Faire la requête POST vers Supabase Storage API (upload)
			const res = await axios.post(
				`${SUPABASE_URL}/storage/v1/object/${SUPABASE_STORAGE_BUCKET}/${fileName}`,
				formData,
				{
					headers: {
						Authorization: `Bearer ${accessToken}`,
						apikey: SUPABASE_API_KEY,
						"Content-Type": "multipart/form-data",
					},
				},
			);

			if (res.status !== 200) {
				throw new Error("Upload échoué: " + JSON.stringify(res.data));
			}

			const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_STORAGE_BUCKET}/${fileName}`;

			console.log("✅ Upload réussi :", publicUrl);

			await handleUpdatePdfUrl(publicUrl);

			await Sharing.shareAsync(uri);
		} catch (error) {
			console.error("❌ Erreur PDF ou upload :", error);
		}
	};

	const handleUpdatePdfUrl = async (url) => {
		try {
			const updateContract = await update("contracts", contractId, {
				pdf_url: url,
			});
			console.log("update pdf url in contract :", updateContract);
			getContract();
		} catch (error) {
			console.log("error update pdf url in contract :", error);
		}
	};

	const downloadAndOpenPdf = async (pdfUrl) => {
		console.log("downloadAndOpenPdf :", pdfUrl);
		try {
			// Extract the filename from the URL
			const urlParts = pdfUrl.split("/");
			const fileName = urlParts[urlParts.length - 1] || "contract.pdf";

			// Define the local path with the original file name
			const fileUri = FileSystem.documentDirectory + fileName;

			// Download the file
			const { uri } = await FileSystem.downloadAsync(pdfUrl, fileUri);

			console.log("File downloaded to:", uri);

			// Open/share the file
			if (await Sharing.isAvailableAsync()) {
				await Sharing.shareAsync(uri);
			} else {
				alert("Le partage n'est pas disponible sur cet appareil.");
			}
		} catch (error) {
			console.error(
				"Erreur lors du téléchargement ou partage du PDF:",
				error,
			);
		}
	};

	// Données d'affichage depuis les snapshots du contrat
	const displayCompany = contract?.company_snapshot;
	const displayCandidate = contract?.candidate_snapshot;
	const schedule = contract?.schedule || {};
	const weekSchedule = schedule.week_schedule || {};
	const vacations = schedule.vacations || [];
	const scheduleKnown = schedule.schedule_known || false;

	// Gestion des lieux de travail multiples
	const wLocType = contract?.work_location_type || "single";
	let multipleLocations = null;
	if (wLocType === "multiple" && contract?.work_location) {
		try {
			const parsed = Array.isArray(contract.work_location)
				? contract.work_location
				: JSON.parse(contract.work_location);
			multipleLocations = Array.isArray(parsed) ? parsed : null;
		} catch {
			multipleLocations = null;
		}
	}

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();

	// Pastille de statut (header)
	const statusLabel =
		contract?.status === "published"
			? "Publié"
			: contract?.status === "draft"
				? "Brouillon"
				: contract?.status || "—";
	const statusTone = contract?.status === "published" ? "tint" : "muted";

	// État des signatures, formulé du point de vue de l'utilisateur
	const bothSigned = isSigned && isProSigned;
	const progress = bothSigned
		? {
				tone: "success",
				icon: CircleCheck,
				title: "Contrat signé",
				subtitle: "Signé par les deux parties. Le PDF est disponible.",
			}
		: role === "candidat"
			? !isSigned
				? {
						tone: "warning",
						icon: PenLine,
						title: "En attente de votre signature",
						subtitle:
							"Relisez le contrat puis signez-le en bas de l'écran.",
					}
				: {
						tone: "info",
						icon: Clock,
						title: "En attente de l'entreprise",
						subtitle:
							"Vous avez signé. L'entreprise doit maintenant signer à son tour.",
					}
			: !isSigned
				? {
						tone: "info",
						icon: Clock,
						title: "En attente du candidat",
						subtitle:
							"Le candidat doit signer en premier, vous signerez ensuite.",
					}
				: {
						tone: "warning",
						icon: PenLine,
						title: "À vous de signer",
						subtitle:
							"Le candidat a signé. Signez et tamponnez pour finaliser.",
					};
	const ProgressIcon = progress.icon;

	const candidateName =
		`${displayCandidate?.firstname || ""} ${displayCandidate?.lastname || ""}`.trim();
	const companyAddress = displayCompany?.address
		? displayCompany.address
		: [
				displayCompany?.street,
				displayCompany?.postcode,
				displayCompany?.city,
			]
				.filter(Boolean)
				.join(", ");
	const activeDays = Object.entries(weekSchedule).filter(
		([, v]) => v?.enabled,
	);

	// Actions disponibles (mêmes conditions et mêmes destinations qu'avant)
	const showEdit = role === "pro" && !isSigned && !isProSigned;
	const showCandidateSign = role === "candidat" && !isSigned;
	const showProSign = role === "pro" && isSigned && !isProSigned;
	const showDownload = isSigned && isProSigned;
	const hasActions =
		showEdit || showCandidateSign || showProSign || showDownload;

	const sendOtpErrorToast = () =>
		toast.show({
			placement: "top",
			render: ({ id }) => (
				<CustomToast
					id={id}
					icon={AlertCircle}
					color={palette.danger}
					title="Erreur lors de l'envoi du code"
				/>
			),
		});

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen
				options={{
					headerRight: () =>
						contract?.status ? (
							<View
								style={{
									paddingHorizontal: 10,
									paddingVertical: 4,
									borderRadius: 999,
									backgroundColor: palette[`${statusTone}20`],
								}}>
								<Text
									style={{
										fontSize: 12,
										lineHeight: 16,
										fontFamily: "Inter_600SemiBold",
										color: palette[statusTone],
									}}>
									{statusLabel}
								</Text>
							</View>
						) : null,
				}}
			/>
			<ScrollView
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 20,
					paddingBottom: hasActions
						? 24
						: Math.max(insets.bottom, 16) + 24,
					gap: 28,
				}}
				showsVerticalScrollIndicator={false}>
				{/* En-tête : poste, type de contrat, état des signatures */}
				<Animated.View
					entering={FadeIn.duration(200)}
					style={groupCard(palette)}>
					<View style={{ padding: 16, gap: 12 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								flexWrap: "wrap",
							}}>
							<View
								style={{
									width: 40,
									height: 40,
									borderRadius: 10,
									borderCurve: "continuous",
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.tint20,
								}}>
								<FileText
									size={20}
									color={palette.tint}
									strokeWidth={2.25}
								/>
							</View>
							{contract?.contract_type ? (
								<View
									style={{
										paddingHorizontal: 10,
										paddingVertical: 4,
										borderRadius: 999,
										backgroundColor: palette.muted20,
									}}>
									<Text
										style={{
											fontSize: 12,
											lineHeight: 16,
											letterSpacing: 0.2,
											fontFamily: "Inter_600SemiBold",
											color: palette.text,
										}}>
										{contract.contract_type}
									</Text>
								</View>
							) : null}
						</View>
						{contract?.job_title ? (
							<View style={{ gap: 4 }}>
								<Text
									accessibilityRole='header'
									style={{
										fontSize: 22,
										lineHeight: 27,
										letterSpacing: -0.4,
										fontFamily: "Inter_700Bold",
										color: palette.text,
									}}>
									{contract.job_title}
								</Text>
								{contract?.job_description ? (
									<Text
										style={{
											fontSize: 15,
											lineHeight: 21,
											color: palette.muted,
										}}>
										{contract.job_description}
									</Text>
								) : null}
							</View>
						) : null}
					</View>
					<Hairline palette={palette} inset={0} />
					<View
						accessible
						accessibilityLabel={`${progress.title}. ${progress.subtitle}`}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							paddingHorizontal: 16,
							paddingVertical: 12,
						}}>
						<View
							style={{
								width: 30,
								height: 30,
								borderRadius: 15,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette[`${progress.tone}20`],
							}}>
							<ProgressIcon
								size={16}
								color={palette[progress.tone]}
								strokeWidth={2.5}
							/>
						</View>
						<View style={{ flex: 1, gap: 1 }}>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{progress.title}
							</Text>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								{progress.subtitle}
							</Text>
						</View>
					</View>
				</Animated.View>

				{/* Signatures (en haut : c'est l'information qu'on vient chercher) */}
				<FormSection palette={palette} title='Signatures'>
					<SignatureRow
						palette={palette}
						role='Candidat'
						name={candidateName}
						signed={isSigned}
					/>
					<SignatureRow
						palette={palette}
						role='Entreprise'
						name={displayCompany?.name}
						signed={isProSigned}
						last
					/>
				</FormSection>

				<ContractSection
					palette={palette}
					title='Contrat'
					rows={[
						{ label: "Type", value: contract?.contract_type },
						{ label: "Classification", value: contract?.category },
						{ label: "Motif", value: contract?.contract_reason },
						{
							label: "Début",
							value: formatDateFR(
								contract?.start_date ?? vacations[0]?.date,
							),
						},
						{
							label: "Fin",
							value: contract?.end_date
								? formatDateFR(contract.end_date)
								: null,
						},
						{
							label: "Volume horaire",
							value:
								contract?.total_hours != null
									? `${contract.total_hours} h`
									: null,
							tabular: true,
						},
						{
							label: "Période d'essai",
							value: contract?.trial_period,
						},
					]}
				/>

				<ContractSection
					palette={palette}
					title='Rémunération'
					rows={[
						{
							label: "Taux horaire brut",
							value:
								contract?.hourly_rate != null
									? `${contract.hourly_rate} €/h`
									: null,
							tabular: true,
						},
						{
							label: "Heures supplémentaires",
							value:
								contract?.overtime_rate != null
									? `${contract.overtime_rate} €/h`
									: null,
							tabular: true,
						},
						{
							label: "Prime de repas",
							value:
								contract?.meal_bonus != null
									? `${contract.meal_bonus} €`
									: null,
							tabular: true,
						},
						{
							label: "Prime de transport",
							value:
								contract?.transport_bonus != null
									? `${contract.transport_bonus} €`
									: null,
							tabular: true,
						},
						{
							label: "Majoration nuit",
							value:
								contract?.is_night &&
								contract?.night_bonus != null
									? `${contract.night_bonus} €`
									: null,
							tabular: true,
						},
						{
							label: "Majoration dimanche",
							value:
								contract?.is_sunday &&
								contract?.sunday_bonus != null
									? `${contract.sunday_bonus} €`
									: null,
							tabular: true,
						},
						{
							label: "Majoration jour férié",
							value:
								contract?.is_holiday &&
								contract?.holiday_bonus != null
									? `${contract.holiday_bonus} €`
									: null,
							tabular: true,
						},
					]}
				/>

				{/* Lieu de travail */}
				{contract?.work_location || contract?.work_location_name ? (
					<FormSection palette={palette} title='Lieu de travail'>
						{contract?.work_location_name ? (
							<IconRow
								palette={palette}
								icon={Building2}
								title={contract.work_location_name}
								last={!contract?.work_location}
							/>
						) : null}
						{wLocType === "multiple" && multipleLocations ? (
							multipleLocations.map((loc, i) => (
								<IconRow
									key={i}
									palette={palette}
									icon={MapPin}
									title={loc}
									last={i === multipleLocations.length - 1}
								/>
							))
						) : contract?.work_location ? (
							<IconRow
								palette={palette}
								icon={MapPin}
								title={contract.work_location}
								subtitle={
									wLocType === "zone"
										? "Zone d'intervention"
										: null
								}
								last
							/>
						) : null}
					</FormSection>
				) : null}

				{/* Planning */}
				{scheduleKnown ? (
					<FormSection palette={palette} title='Planning'>
						{activeDays.map(([day, hours], i) => (
							<ContractRow
								key={day}
								palette={palette}
								label={
									day.charAt(0).toUpperCase() + day.slice(1)
								}
								value={`${hours.start} – ${hours.end}`}
								tabular
								last={
									i === activeDays.length - 1 &&
									vacations.length === 0
								}
							/>
						))}
						{vacations.map((v, i) => (
							<ContractRow
								key={`vac-${i}`}
								palette={palette}
								label={v.date ? formatDateFR(v.date) : "—"}
								value={`${v.start_time} – ${v.end_time}`}
								tabular
								last={i === vacations.length - 1}
							/>
						))}
						{activeDays.length === 0 && vacations.length === 0 ? (
							<ParagraphRow palette={palette} muted last>
								Horaires à définir
							</ParagraphRow>
						) : null}
					</FormSection>
				) : null}

				{/* Clauses & équipement */}
				{contract?.equipment_provided || contract?.custom_clauses ? (
					<FormSection
						palette={palette}
						title='Clauses et équipement'>
						{contract?.equipment_provided ? (
							<IconRow
								palette={palette}
								icon={CircleCheck}
								tone='success'
								title="Équipement fourni par l'entreprise"
								subtitle={contract?.equipment_details}
								last={!contract?.custom_clauses}
							/>
						) : null}
						{contract?.custom_clauses ? (
							<ParagraphRow palette={palette} last>
								{contract.custom_clauses}
							</ParagraphRow>
						) : null}
					</FormSection>
				) : null}

				<ContractSection
					palette={palette}
					title='Entreprise'
					rows={[
						{
							label: "Raison sociale",
							value: displayCompany?.name,
						},
						{
							label: "SIRET",
							value: formatSiret(displayCompany?.siret),
							tabular: true,
						},
						{ label: "Adresse", value: companyAddress },
						{
							label: "Représentant légal",
							value: displayCompany?.legal_representative,
						},
					]}
				/>

				<ContractSection
					palette={palette}
					title='Candidat'
					rows={[
						{ label: "Nom", value: candidateName || null },
						{
							label: "Date de naissance",
							value: displayCandidate?.birth_date
								? formatDateFR(displayCandidate.birth_date)
								: null,
						},
						{
							label: "N° de sécurité sociale",
							value: displayCandidate?.social_security_number,
							tabular: true,
						},
						{ label: "Adresse", value: displayCandidate?.address },
					]}
					footer={
						<FieldNote palette={palette}>
							Convention collective applicable : Convention
							collective nationale des entreprises de sécurité
							privée.
						</FieldNote>
					}
				/>
			</ScrollView>

			{/* Barre d'action fixe : l'action du moment, toujours à portée de pouce */}
			{hasActions ? (
				<View
					style={{
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: Math.max(insets.bottom, 16),
						gap: 8,
						backgroundColor: palette.background,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					{showEdit ? (
						<ActionButton
							palette={palette}
							icon={Pen}
							variant={
								contract?.status === "draft"
									? "filled"
									: "tinted"
							}
							label={
								contract?.status === "draft"
									? "Modifier ou finaliser le contrat"
									: "Modifier le contrat"
							}
							onPress={() =>
								router.push({
									pathname: "/contractgeneration",
									params: { application_id: apply_id },
								})
							}
						/>
					) : null}

					{showCandidateSign ? (
						!candidate?.signature_url ? (
							<>
								<Text
									style={{
										fontSize: 13,
										lineHeight: 18,
										color: palette.muted,
										textAlign: "center",
									}}>
									Enregistrez d'abord votre signature
									manuscrite.
								</Text>
								<ActionButton
									palette={palette}
									icon={PenLine}
									label='Enregistrer une signature'
									onPress={() =>
										router.push({
											pathname: "/signature",
											params: { type: "profiles" },
										})
									}
								/>
							</>
						) : (
							<ActionButton
								palette={palette}
								icon={Signature}
								label='Signer le contrat'
								onPress={() => setShowSignModal(true)}
							/>
						)
					) : null}

					{showProSign ? (
						!company?.signature_url || !company?.stamp_url ? (
							<>
								<Text
									style={{
										fontSize: 13,
										lineHeight: 18,
										color: palette.muted,
										textAlign: "center",
									}}>
									Enregistrez d'abord votre signature et votre
									tampon.
								</Text>
								<ActionButton
									palette={palette}
									icon={PenLine}
									label='Enregistrer signature et tampon'
									onPress={() =>
										router.push({
											pathname: "/signature",
											params: { type: "companies" },
										})
									}
								/>
							</>
						) : (
							<ActionButton
								palette={palette}
								icon={Signature}
								label='Signer et tamponner'
								onPress={() => setShowSignModal(true)}
							/>
						)
					) : null}

					{showDownload ? (
						<ActionButton
							palette={palette}
							icon={Download}
							label='Télécharger le PDF'
							onPress={handleDownloadAndUploadPdf}
						/>
					) : null}
				</View>
			) : null}

			{/* Confirmation de signature par code email */}
			<Modal
				isOpen={showSignModal}
				onClose={() => setShowSignModal(false)}>
				<ModalBackdrop />
				<ModalContent
					style={{
						backgroundColor: palette.cardBackground,
						borderRadius: 20,
						borderCurve: "continuous",
						borderWidth: 0,
						marginHorizontal: 24,
						padding: 24,
					}}>
					<ModalBody>
						<View style={{ alignItems: "center", gap: 12 }}>
							<View
								style={{
									width: 52,
									height: 52,
									borderRadius: 26,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.tint20,
								}}>
								<Signature
									size={24}
									color={palette.tint}
									strokeWidth={2.25}
								/>
							</View>
							<Text
								accessibilityRole='header'
								style={{
									fontSize: 20,
									lineHeight: 25,
									letterSpacing: -0.3,
									fontFamily: "Inter_700Bold",
									color: palette.text,
									textAlign: "center",
								}}>
								{role === "pro"
									? "Signer et tamponner"
									: "Signer le contrat"}
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								{otpSent
									? "Saisissez le code à 6 chiffres reçu par email. Cette signature est définitive."
									: "Pour confirmer votre identité, nous vous envoyons un code par email. Cette signature est définitive."}
							</Text>
						</View>

						{otpSent ? (
							<View
								style={{
									marginTop: 20,
									gap: 12,
									width: "100%",
									alignItems: "center",
								}}>
								<OtpCodeInput
									value={otp}
									onChange={setOtp}
									isInvalid={!!error}
									onComplete={handleConfirm}
								/>
								{error ? (
									<Text
										style={{
											color: palette.danger,
											fontSize: 13,
											lineHeight: 18,
											textAlign: "center",
										}}>
										{error}
									</Text>
								) : null}
								{canResend ? (
									<Pressable
										onPress={() => {
											if (role === "pro") {
												sendContractOtp(
													user.email,
													company.name,
													company.name,
													contractId,
													"pro",
													job.title,
													`${candidate.firstname} ${candidate.lastname}`,
												);
											} else {
												sendContractOtp(
													candidate.email,
													candidate.firstname,
													company.name,
													contractId,
													"candidat",
													job.title,
												);
											}
										}}
										hitSlop={8}
										accessibilityRole='button'
										style={({ pressed }) => ({
											opacity: pressed ? 0.5 : 1,
										})}>
										<Text
											style={{
												color: palette.tint,
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_500Medium",
											}}>
											Renvoyer le code
										</Text>
									</Pressable>
								) : (
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
											fontVariant: ["tabular-nums"],
										}}>
										Renvoyer le code dans {resendTimer} s
									</Text>
								)}
							</View>
						) : null}

						<View style={{ marginTop: 24, gap: 4 }}>
							{!otpSent ? (
								<ActionButton
									palette={palette}
									label='Envoyer le code par email'
									onPress={async () => {
										try {
											if (role === "pro") {
												await sendContractOtp(
													user.email,
													company.name,
													company.name,
													contractId,
													"pro",
													job.title,
													`${candidate.firstname} ${candidate.lastname}`,
												);
											} else {
												await createContract();
											}
										} catch (error) {
											console.error(
												"Erreur envoi OTP:",
												error,
											);
											sendOtpErrorToast();
										}
									}}
								/>
							) : null}
							<Pressable
								onPress={() => setShowSignModal(false)}
								accessibilityRole='button'
								style={({ pressed }) => ({
									opacity: pressed ? 0.5 : 1,
								})}>
								<View
									style={{
										height: 48,
										alignItems: "center",
										justifyContent: "center",
									}}>
									<Text
										style={{
											fontSize: 17,
											lineHeight: 22,
											fontFamily: "Inter_500Medium",
											color: palette.tint,
										}}>
										Annuler
									</Text>
								</View>
							</Pressable>
						</View>
					</ModalBody>
				</ModalContent>
			</Modal>
		</View>
	);
};

// Contrat : données personnelles du candidat (dont n° de sécurité sociale)
export default withSensitiveGate(ContractScreen, {
	title: "Contrat protégé",
	message:
		"Ce contrat contient des informations personnelles. Déverrouillez pour l'afficher.",
	prompt: "Afficher le contrat",
});
