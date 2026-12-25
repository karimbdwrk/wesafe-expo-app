import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { canSendDecisionEmail } from "../_shared/admin.ts";

import { goLink, button, callout, details, esc, paragraph, plain, renderEmail, type Tone, emailOptedOut } from "../_shared/email.ts";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─── Config par statut ────────────────────────────────────────────────────────

type StatusConfig = {
  iconBg: string;
  iconChar: string;
  iconColor: string;
  blockBg: string;
  blockBorder: string;
  blockLabelColor: string;
  blockTitleColor: string;
  blockSubtitleColor: string;
  blockLabel: string;
  infoBg: string;
  infoBorderColor: string;
  infoTextColor: string;
  infoText: string;
  titleText: string;
  introText: string;
  subjectPrefix: string;
  subjectSuffix: string;
};

// Documents au féminin, reconnus au premier mot du libellé (« carte CNAPS APS »,
// « Attestation de Sécurité Sociale », « pièce d'identité »…) ; `feminine` envoyé par l'appelant prime.
const FEMININE_WORDS = new Set([
  "carte",
  "certification",
  "formation",
  "pièce",
  "attestation",
  "signature",
  "habilitation",
  "déclaration",
  "licence",
]);

function isFeminineLabel(label: string): boolean {
  const first = label.trim().split(/[\s'’]/)[0]?.toLowerCase() ?? "";
  return FEMININE_WORDS.has(first);
}

/** Libellé inséré en milieu de phrase : « Carte Vitale » → « carte Vitale », « K-BIS » inchangé. */
function inSentence(label: string): string {
  const t = label.trim();
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}

function getStatusConfig(status: string, documentLabel: string, feminine = false): StatusConfig {
  const e = feminine ? "e" : "";
  const it = feminine ? "la" : "le";
  switch (status) {
    case "verified":
      return {
        iconBg: "#DCFCE7",
        iconChar: "&#x2713;&#xFE0E;",
        iconColor: "#16A34A",
        blockBg: "#F0FDF4",
        blockBorder: "#BBF7D0",
        blockLabelColor: "#15803D",
        blockTitleColor: "#15803D",
        blockSubtitleColor: "#166534",
        blockLabel: "Document validé",
        infoBg: "#F0F9FF",
        infoBorderColor: "#BAE6FD",
        infoTextColor: "#0C4A6E",
        infoText: "Votre document est désormais validé. Retrouvez l&#39;état de vos documents dans l&#39;application WeSafe.",
        titleText: `Votre ${documentLabel} a été validé${e}&nbsp;!`,
        introText: `Bonne nouvelle&nbsp;! Votre ${documentLabel} a été vérifié${e} et validé${e} par notre équipe.`,
        subjectPrefix: "✅ Votre",
        subjectSuffix: `a été validé${e} – WeSafe`,
      };
    case "rejected":
      return {
        iconBg: "#FEE2E2",
        iconChar: "&#x2715;&#xFE0E;",
        iconColor: "#DC2626",
        blockBg: "#FEF2F2",
        blockBorder: "#FECACA",
        blockLabelColor: "#991B1B",
        blockTitleColor: "#991B1B",
        blockSubtitleColor: "#7F1D1D",
        blockLabel: "Document refusé",
        infoBg: "#FFF7ED",
        infoBorderColor: "#F97316",
        infoTextColor: "#7C2D12",
        infoText: "Rendez-vous sur l&#39;application WeSafe pour mettre à jour votre document et soumettre à nouveau.",
        titleText: `Votre ${documentLabel} n&#39;a pas pu être validé${e}`,
        introText: `Votre ${documentLabel} a été examiné${e} par notre équipe mais n&#39;a pas pu être accepté${e} en l&#39;état.`,
        subjectPrefix: "Votre",
        subjectSuffix: `n'a pas pu être validé${e} – WeSafe`,
      };
    case "pending":
    default:
      return {
        iconBg: "#DBEAFE",
        iconChar: "&#x23F3;&#xFE0E;",
        iconColor: "#2563EB",
        blockBg: "#EFF6FF",
        blockBorder: "#BFDBFE",
        blockLabelColor: "#1D4ED8",
        blockTitleColor: "#1D4ED8",
        blockSubtitleColor: "#1E40AF",
        blockLabel: "En cours d&#39;examen",
        infoBg: "#EFF6FF",
        infoBorderColor: "#BFDBFE",
        infoTextColor: "#1E40AF",
        infoText: "La vérification peut prendre 24 à 48h ouvrées. Vous serez notifié dès qu&#39;elle sera terminée.",
        titleText: `Votre ${documentLabel} est en cours de vérification`,
        introText: `Nous avons bien reçu votre ${documentLabel}. Notre équipe est en train de ${it} vérifier et reviendra vers vous dans les plus brefs délais.`,
        subjectPrefix: "Votre",
        subjectSuffix: "est en cours de vérification – WeSafe",
      };
  }
}

// ─── Template HTML ─────────────────────────────────────────────────────────────

const DOC_TONES: Record<string, Tone> = { verified: "success", rejected: "danger", pending: "warning" };

function buildEmailHtml(params: {
  recipientName: string;
  documentLabel: string;
  status: string;
  statusDate: string;
  reason?: string;
  feminine: boolean;
}): string {
  const { recipientName, documentLabel, status, statusDate, reason, feminine } = params;
  // Le libellé du document est inséré dans les textes de la config : échappé
  const cfg = getStatusConfig(status, esc(inSentence(documentLabel)), feminine);
  return renderEmail({
    preheader: plain(cfg.titleText),
    eyebrow: { label: plain(cfg.blockLabel), tone: DOC_TONES[status] ?? "warning" },
    title: plain(getStatusConfig(status, inSentence(documentLabel), feminine).titleText),
    blocks: [
      paragraph(`Bonjour ${esc(recipientName)},`),
      paragraph(cfg.introText),
      details([
        ["Document", documentLabel],
        ["Mis à jour le", statusDate],
      ]),
      status === "rejected" && reason ? callout("danger", esc(reason), "Motif du refus") : "",
      callout(status === "rejected" ? "warning" : "info", cfg.infoText),
      button(status === "rejected" ? "Mettre à jour mon document" : "Voir mes documents", goLink("documents")),
    ],
    footerNote: "Vous recevez cet email car le statut d'un de vos documents WeSafe a changé.",
  });
}

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // ── Vérification JWT + rôle admin ─────────────────────────────────────────
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(
      JSON.stringify({ error: "Non autorisé." }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } } },
  );

  const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
  if (authError || !user || !(await canSendDecisionEmail(supabaseClient, user.id, ["candidates", "companies"]))) {
    return new Response(
      JSON.stringify({ error: "Accès refusé." }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const { email, recipientName, documentLabel, status, reason, feminine: feminineParam } = await req.json() as {
      email: string;
      recipientName: string;
      documentLabel: string;
      status: string;
      reason?: string;
      feminine?: boolean;
    };

    if (!email || !recipientName || !documentLabel || !status) {
      return new Response(
        JSON.stringify({ error: "Paramètres manquants : email, recipientName, documentLabel, status requis." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const statusDate = new Date().toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const feminine = typeof feminineParam === "boolean" ? feminineParam : isFeminineLabel(documentLabel);
    const cfg = getStatusConfig(status, inSentence(documentLabel), feminine);
    const subject = `${cfg.subjectPrefix} ${inSentence(documentLabel)} ${cfg.subjectSuffix}`;
    const html = buildEmailHtml({ recipientName, documentLabel, status, statusDate, reason, feminine });

    // Le destinataire a coupé les emails (Paramètres > Notifications)
    if (await emailOptedOut(email)) {
      return new Response(JSON.stringify({ success: true, skipped: "opted-out" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[send-document-status-email] Resend error:", err);
      return new Response(
        JSON.stringify({ error: "Erreur lors de l'envoi de l'e-mail.", detail: err }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await res.json();
    return new Response(
      JSON.stringify({ success: true, id: data.id }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("[send-document-status-email] Exception:", e);
    return new Response(
      JSON.stringify({ error: "Erreur interne.", detail: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
