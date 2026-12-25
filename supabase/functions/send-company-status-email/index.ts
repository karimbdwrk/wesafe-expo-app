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
  iconSvg: string;
  badgeBg: string;
  badgeBorder: string;
  badgeLabel: string;
  badgeLabelColor: string;
  titleColor: string;
  titleText: string;
  subtitleColor: string;
  reasonBg: string;
  reasonBorderColor: string;
  reasonTitleColor: string;
  reasonBodyColor: string;
  appMessage: string;
  infoBg: string;
  infoBorder: string;
  infoTextColor: string;
  infoIconStroke: string;
  infoText: string;
  emailSubject: string;
};

const STATUS_CONFIG: Record<string, StatusConfig> = {
  active: {
    iconBg: "#DCFCE7",
    iconSvg: `<polyline points="20 6 9 17 4 12" stroke="#16A34A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    badgeBg: "#F0FDF4",
    badgeBorder: "#BBF7D0",
    badgeLabel: "Entreprise active",
    badgeLabelColor: "#15803D",
    titleColor: "#15803D",
    titleText: "Compte entreprise actif",
    subtitleColor: "#166534",
    reasonBg: "",
    reasonBorderColor: "",
    reasonTitleColor: "",
    reasonBodyColor: "",
    appMessage: "Ouvrez l'application WeSafe pour publier vos offres de mission et accéder à notre vivier de candidats qualifiés.",
    infoBg: "#F0F9FF",
    infoBorder: "#BAE6FD",
    infoTextColor: "#0C4A6E",
    infoIconStroke: "#0EA5E9",
    infoText: "Votre entreprise est maintenant visible par les candidats. Complétez votre profil pour maximiser vos recrutements.",
    emailSubject: "🎉 Votre compte entreprise WeSafe est maintenant actif !",
  },
  pending: {
    iconBg: "#FEF9C3",
    iconSvg: `<circle cx="12" cy="12" r="10" stroke="#CA8A04" stroke-width="2"/><line x1="12" y1="8" x2="12" y2="12" stroke="#CA8A04" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="16" x2="12.01" y2="16" stroke="#CA8A04" stroke-width="2" stroke-linecap="round"/>`,
    badgeBg: "#FEFCE8",
    badgeBorder: "#FDE047",
    badgeLabel: "En cours d'examen",
    badgeLabelColor: "#854D0E",
    titleColor: "#854D0E",
    titleText: "Dossier en cours de vérification",
    subtitleColor: "#713F12",
    reasonBg: "",
    reasonBorderColor: "",
    reasonTitleColor: "",
    reasonBodyColor: "",
    appMessage: "Vous serez notifié dès que notre équipe aura terminé l'examen de votre dossier. Assurez-vous que tous vos documents sont à jour sur l'application.",
    infoBg: "#FEFCE8",
    infoBorder: "#FDE047",
    infoTextColor: "#713F12",
    infoIconStroke: "#EAB308",
    infoText: "La vérification de votre dossier peut prendre 24 à 48h ouvrées.",
    emailSubject: "Votre dossier WeSafe est en cours de vérification",
  },
  rejected: {
    iconBg: "#FEE2E2",
    iconSvg: `<line x1="18" y1="6" x2="6" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/><line x1="6" y1="6" x2="18" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/>`,
    badgeBg: "#FEF2F2",
    badgeBorder: "#FECACA",
    badgeLabel: "Dossier refusé",
    badgeLabelColor: "#991B1B",
    titleColor: "#991B1B",
    titleText: "Action requise",
    subtitleColor: "#7F1D1D",
    reasonBg: "#FEF2F2",
    reasonBorderColor: "#DC2626",
    reasonTitleColor: "#991B1B",
    reasonBodyColor: "#7F1D1D",
    appMessage: "Rendez-vous sur l'application WeSafe pour mettre à jour vos documents refusés et soumettre à nouveau votre dossier.",
    infoBg: "#FFF7ED",
    infoBorder: "#FED7AA",
    infoTextColor: "#7C2D12",
    infoIconStroke: "#F97316",
    infoText: "Corrigez les documents signalés et soumettez à nouveau votre dossier pour que notre équipe puisse le réexaminer.",
    emailSubject: "Votre dossier WeSafe n'a pas pu être validé",
  },
  suspended: {
    iconBg: "#FEF3C7",
    iconSvg: `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="#D97706" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" stroke="#D97706" stroke-width="2" stroke-linecap="round"/>`,
    badgeBg: "#FFFBEB",
    badgeBorder: "#FDE68A",
    badgeLabel: "Compte suspendu",
    badgeLabelColor: "#92400E",
    titleColor: "#92400E",
    titleText: "Compte temporairement suspendu",
    subtitleColor: "#78350F",
    reasonBg: "#FFFBEB",
    reasonBorderColor: "#D97706",
    reasonTitleColor: "#92400E",
    reasonBodyColor: "#78350F",
    appMessage: "Ouvrez l'application WeSafe et contactez le support depuis l'onglet Aide pour régulariser votre situation.",
    infoBg: "#FFFBEB",
    infoBorder: "#FDE68A",
    infoTextColor: "#78350F",
    infoIconStroke: "#F59E0B",
    infoText: "Pour obtenir plus d'informations et régulariser la situation de votre compte, notre équipe support est disponible à support@wesafeapp.fr",
    emailSubject: "Information importante concernant votre compte WeSafe",
  },
};

// ─── Intro texts ──────────────────────────────────────────────────────────────

const INTRO_CONTENT: Record<string, { title: string; body: string }> = {
  active: {
    title: "Votre compte entreprise<br/>est maintenant actif&nbsp;!",
    body: "Félicitations&nbsp;! Votre dossier a été vérifié et validé par notre équipe WeSafe. Vous avez désormais accès à toutes les fonctionnalités de la plateforme pour recruter vos agents.",
  },
  pending: {
    title: "Votre dossier est<br/>en cours d'examen",
    body: "Notre équipe WeSafe examine actuellement votre dossier. Vous serez notifié dès que la vérification sera terminée.",
  },
  rejected: {
    title: "Votre dossier n'a pas<br/>pu être validé",
    body: "Votre dossier a été examiné par notre équipe, mais certains documents n'ont pas pu être acceptés en l'état. Merci de les corriger depuis l'application et de soumettre à nouveau.",
  },
  suspended: {
    title: "Votre compte est<br/>temporairement suspendu",
    body: "Votre compte entreprise a été suspendu suite à un examen de votre dossier. Pour obtenir plus d'informations et régulariser votre situation, veuillez contacter notre équipe support.",
  },
};

// ─── Template HTML (gabarit commun) ───────────────────────────────────────────

const COMPANY_TONES: Record<string, Tone> = { active: "success", pending: "warning", rejected: "danger", suspended: "warning" };

function buildEmailHtml(params: {
  companyName: string;
  status: string;
  statusDate: string;
  reason?: string;
  cfg: StatusConfig;
  introTitle: string;
  introBody: string;
}): string {
  const { companyName, status, statusDate, reason, cfg, introTitle, introBody } = params;
  const tone = COMPANY_TONES[status] ?? "brand";
  return renderEmail({
    preheader: plain(introTitle),
    eyebrow: { label: plain(cfg.badgeLabel), tone },
    title: plain(introTitle),
    blocks: [
      paragraph(`Bonjour ${esc(companyName)},`),
      paragraph(introBody),
      details([
        ["Statut", plain(cfg.titleText)],
        ["Mis à jour le", statusDate],
      ]),
      reason ? callout(status === "rejected" ? "danger" : "warning", esc(reason), status === "suspended" ? "Motif de la suspension" : "Motif") : "",
      callout(status === "active" ? "info" : "warning", esc(cfg.infoText)),
      button(status === "active" ? "Publier une offre" : "Ouvrir WeSafe", goLink(status === "active" ? "publier" : "accueil")),
    ],
    footerNote: "Vous recevez cet email car le statut de votre compte entreprise WeSafe a changé.",
  });
}

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // ── Vérification JWT + rôle admin ──────────────────────────────────────────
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
  // ──────────────────────────────────────────────────────────────────────────

  try {
    const { email, companyName, status, statusDate, reason } = await req.json() as {
      email: string;
      companyName: string;
      status: string;
      statusDate: string;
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

    const intro = INTRO_CONTENT[status] ?? {
      title: "Votre compte a été mis à jour",
      body: "Le statut de votre compte WeSafe a été modifié par notre équipe.",
    };

    const formattedDate = statusDate
      ? new Date(statusDate).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : new Date().toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
        });

    const html = buildEmailHtml({
      companyName,
      status,
      statusDate: formattedDate,
      reason,
      cfg,
      introTitle: intro.title,
      introBody: intro.body,
    });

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
      console.error("[send-company-status-email] Resend error:", err);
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
    console.error("[send-company-status-email] Exception:", e);
    return new Response(
      JSON.stringify({ error: "Erreur interne.", detail: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
