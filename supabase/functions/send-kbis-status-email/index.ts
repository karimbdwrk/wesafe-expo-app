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

type KbisStatusConfig = {
  iconBg: string;
  iconSvg: string;
  blockBg: string;
  blockBorder: string;
  blockLabelColor: string;
  blockTitleColor: string;
  blockSubtitleColor: string;
  blockLabel: string;
  blockTitle: string;
  infoBg: string;
  infoBorderColor: string;
  infoTextColor: string;
  infoText: string;
  reasonBg?: string;
  reasonBorderColor?: string;
  reasonTitleColor?: string;
  reasonBodyColor?: string;
  emailSubject: string;
  introTitle: string;
  introBody: string;
};

const STATUS_CONFIG: Record<string, KbisStatusConfig> = {
  verified: {
    iconBg: "#DCFCE7",
    iconSvg: `<polyline points="20 6 9 17 4 12" stroke="#16A34A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    blockBg: "#F0FDF4",
    blockBorder: "#BBF7D0",
    blockLabelColor: "#16A34A",
    blockTitleColor: "#15803D",
    blockSubtitleColor: "#166534",
    blockLabel: "Document validé",
    blockTitle: "KBIS vérifié",
    infoBg: "#F0F9FF",
    infoBorderColor: "#0EA5E9",
    infoTextColor: "#0C4A6E",
    infoText: "Votre dossier est maintenant complet. Retrouvez l'état de vos documents dans l'application WeSafe.",
    emailSubject: "✅ Votre KBIS a été validé – WeSafe",
    introTitle: "Votre document a été validé",
    introBody: "Bonne nouvelle&nbsp;! Votre KBIS vient d'être vérifié et validé par notre équipe. Votre dossier entreprise est maintenant à jour.",
  },
  pending: {
    iconBg: "#FEF9C3",
    iconSvg: `<circle cx="12" cy="12" r="10" stroke="#CA8A04" stroke-width="2"/><line x1="12" y1="8" x2="12" y2="12" stroke="#CA8A04" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="16" x2="12.01" y2="16" stroke="#CA8A04" stroke-width="2" stroke-linecap="round"/>`,
    blockBg: "#FEFCE8",
    blockBorder: "#FDE047",
    blockLabelColor: "#854D0E",
    blockTitleColor: "#854D0E",
    blockSubtitleColor: "#713F12",
    blockLabel: "En cours d'examen",
    blockTitle: "KBIS en cours de vérification",
    infoBg: "#FEFCE8",
    infoBorderColor: "#EAB308",
    infoTextColor: "#713F12",
    infoText: "La vérification de votre KBIS peut prendre 24 à 48h ouvrées. Vous serez notifié dès qu'elle sera terminée.",
    emailSubject: "Votre KBIS est en cours de vérification – WeSafe",
    introTitle: "Votre document est en cours d'examen",
    introBody: "Nous avons bien reçu votre KBIS. Notre équipe est en train de le vérifier et reviendra vers vous dans les plus brefs délais.",
  },
  rejected: {
    iconBg: "#FEE2E2",
    iconSvg: `<line x1="18" y1="6" x2="6" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/><line x1="6" y1="6" x2="18" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/>`,
    blockBg: "#FEF2F2",
    blockBorder: "#FECACA",
    blockLabelColor: "#991B1B",
    blockTitleColor: "#991B1B",
    blockSubtitleColor: "#7F1D1D",
    blockLabel: "Document refusé",
    blockTitle: "KBIS non accepté",
    infoBg: "#FFF7ED",
    infoBorderColor: "#F97316",
    infoTextColor: "#7C2D12",
    infoText: "Rendez-vous sur l'application WeSafe pour soumettre un KBIS corrigé ou à jour et relancer la vérification.",
    reasonBg: "#FEF2F2",
    reasonBorderColor: "#DC2626",
    reasonTitleColor: "#991B1B",
    reasonBodyColor: "#7F1D1D",
    emailSubject: "Votre KBIS n'a pas pu être validé – WeSafe",
    introTitle: "Votre document n'a pas pu être validé",
    introBody: "Votre KBIS a été examiné par notre équipe mais n'a pas pu être accepté en l'état. Veuillez le corriger et le soumettre à nouveau depuis l'application.",
  },
};

// ─── Template HTML ─────────────────────────────────────────────────────────────

const KBIS_TONES: Record<string, Tone> = { verified: "success", pending: "warning", rejected: "danger" };

function buildEmailHtml(params: {
  companyName: string;
  status: string;
  validatedAt: string;
  reason?: string;
  cfg: KbisStatusConfig;
}): string {
  const { companyName, status, validatedAt, reason, cfg } = params;
  const tone = KBIS_TONES[status] ?? "brand";
  return renderEmail({
    preheader: plain(cfg.introTitle),
    eyebrow: { label: plain(cfg.blockLabel), tone },
    title: plain(cfg.introTitle),
    blocks: [
      paragraph(`Bonjour ${esc(companyName)},`),
      paragraph(cfg.introBody),
      details([
        ["Document", "Extrait K-bis"],
        ["Statut", plain(cfg.blockTitle)],
        ["Mis à jour le", validatedAt],
      ]),
      reason && status === "rejected" ? callout("danger", esc(reason), "Motif du refus") : "",
      callout(status === "rejected" ? "warning" : "info", cfg.infoText),
      button(status === "rejected" ? "Envoyer un nouveau K-bis" : "Ouvrir WeSafe", goLink(status === "rejected" ? "documents" : "accueil")),
    ],
    footerNote: "Vous recevez cet email car vous avez envoyé un document sur WeSafe.",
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
  if (authError || !user || !(await canSendDecisionEmail(supabaseClient, user.id, ["companies"]))) {
    return new Response(
      JSON.stringify({ error: "Accès refusé." }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const { email, companyName, status, reason } = await req.json() as {
      email: string;
      companyName: string;
      status: string;
      reason?: string;
    };

    if (!email || !companyName || !status) {
      return new Response(
        JSON.stringify({ error: "Paramètres manquants : email, companyName, status requis." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const cfg = STATUS_CONFIG[status];
    if (!cfg) {
      return new Response(
        JSON.stringify({ error: `Statut inconnu : ${status}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const validatedAt = new Date().toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const html = buildEmailHtml({ companyName, status, validatedAt, reason, cfg });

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
        subject: cfg.emailSubject,
        html,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[send-kbis-status-email] Resend error:", err);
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
    console.error("[send-kbis-status-email] Exception:", e);
    return new Response(
      JSON.stringify({ error: "Erreur interne.", detail: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
