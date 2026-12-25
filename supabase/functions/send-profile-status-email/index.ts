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
  iconStroke: string;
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
  verified: {
    iconBg: "#DCFCE7",
    iconStroke: "#16A34A",
    iconSvg: `<polyline points="20 6 9 17 4 12" stroke="#16A34A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    badgeBg: "#F0FDF4",
    badgeBorder: "#BBF7D0",
    badgeLabel: "Profil vérifié",
    badgeLabelColor: "#15803D",
    titleColor: "#15803D",
    titleText: "Compte candidat actif",
    subtitleColor: "#166534",
    reasonBg: "",
    reasonBorderColor: "",
    reasonTitleColor: "",
    reasonBodyColor: "",
    appMessage: "Ouvrez l'application WeSafe pour découvrir les offres disponibles et compléter votre profil.",
    infoBg: "#F0F9FF",
    infoBorder: "#BAE6FD",
    infoTextColor: "#0C4A6E",
    infoIconStroke: "#0EA5E9",
    infoText: "Votre profil est maintenant visible des recruteurs. Complétez-le pour maximiser vos chances d'être sélectionné.",
    emailSubject: "🎉 Votre profil WeSafe est maintenant vérifié !",
  },
  rejected: {
    iconBg: "#FEE2E2",
    iconStroke: "#DC2626",
    iconSvg: `<line x1="18" y1="6" x2="6" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/><line x1="6" y1="6" x2="18" y2="18" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/>`,
    badgeBg: "#FEF2F2",
    badgeBorder: "#FECACA",
    badgeLabel: "Profil refusé",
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
    infoText: "Rendez-vous dans votre espace personnel pour corriger les documents refusés et soumettre à nouveau votre dossier.",
    emailSubject: "Votre profil WeSafe n'a pas pu être validé",
  },
  suspended: {
    iconBg: "#FEF3C7",
    iconStroke: "#D97706",
    iconSvg: `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="#D97706" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" stroke="#D97706" stroke-width="2" stroke-linecap="round"/>`,
    badgeBg: "#FFFBEB",
    badgeBorder: "#FDE68A",
    badgeLabel: "Profil suspendu",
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
    infoText: "Pour obtenir plus d'informations et régulariser votre situation, notre équipe support est disponible à support@wesafeapp.fr",
    emailSubject: "Information importante concernant votre profil WeSafe",
  },
};

// ─── Template HTML (gabarit commun) ───────────────────────────────────────────

const PROFILE_TONES: Record<string, Tone> = { verified: "success", rejected: "danger", suspended: "warning" };

function buildEmailHtml(params: {
  firstName: string;
  status: string;
  statusDate: string;
  reason?: string;
  cfg: StatusConfig;
  introTitle: string;
  introBody: string;
}): string {
  const { firstName, status, statusDate, reason, cfg, introTitle, introBody } = params;
  const tone = PROFILE_TONES[status] ?? "brand";
  return renderEmail({
    preheader: plain(introTitle),
    eyebrow: { label: plain(cfg.badgeLabel), tone },
    title: plain(introTitle),
    blocks: [
      paragraph(`Bonjour ${esc(firstName)},`),
      paragraph(introBody),
      details([
        ["Statut", plain(cfg.titleText)],
        ["Mis à jour le", statusDate],
      ]),
      reason ? callout(tone === "warning" ? "warning" : "danger", esc(reason), status === "suspended" ? "Motif de la suspension" : "Motif du refus") : "",
      callout(status === "verified" ? "info" : "warning", esc(cfg.infoText)),
      button(status === "verified" ? "Voir les offres" : "Voir mes documents", goLink(status === "verified" ? "offres" : "documents")),
    ],
    footerNote: "Vous recevez cet email car le statut de votre profil WeSafe a changé.",
  });
}

// ─── Intro texts par statut ───────────────────────────────────────────────────

const INTRO_CONTENT: Record<string, { title: string; body: string }> = {
  verified: {
    title: "Votre profil candidat<br/>est maintenant vérifié&nbsp;!",
    body: "Félicitations&nbsp;! Votre identité et vos documents ont été vérifiés par notre équipe WeSafe. Vous avez désormais pleinement accès à toutes les offres de mission disponibles sur la plateforme.",
  },
  rejected: {
    title: "Votre profil n'a pas<br/>pu être validé",
    body: "Votre dossier a été examiné par notre équipe, mais certains documents n'ont pas pu être acceptés en l'état. Merci de les corriger depuis votre espace personnel et de soumettre à nouveau votre dossier.",
  },
  suspended: {
    title: "Votre profil est<br/>temporairement suspendu",
    body: "Votre compte a été suspendu suite à un examen de votre dossier. Pour obtenir plus d'informations et régulariser votre situation, veuillez contacter notre équipe support.",
  },
};

// ─── Handler principal ────────────────────────────────────────────────────────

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
  if (authError || !user || !(await canSendDecisionEmail(supabaseClient, user.id, ["candidates"]))) {
    return new Response(
      JSON.stringify({ error: "Accès refusé." }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  // ──────────────────────────────────────────────────────────────────────────

  try {
    const { email, firstName, status, statusDate, reason } = await req.json() as {
      email: string;
      firstName: string;
      status: string;
      statusDate: string;
      reason?: string;
    };

    if (!email || !firstName || !status) {
      return new Response(
        JSON.stringify({ error: "Paramètres manquants : email, firstName, status requis." }),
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
      title: "Votre profil a été mis à jour",
      body: "Le statut de votre profil a été modifié par notre équipe.",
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
      firstName,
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
      console.error("[send-profile-status-email] Resend error:", err);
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
    console.error("[send-profile-status-email] Exception:", e);
    return new Response(
      JSON.stringify({ error: "Erreur interne.", detail: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
