import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";
const SUPERADMIN_ID = "c5f72d6f-7ab4-4e19-8b3b-12714740efad";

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

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildIconBlock(cfg: StatusConfig): string {
  return `
    <div style="width:56px;height:56px;background-color:${cfg.iconBg};border-radius:50%;text-align:center;line-height:56px;margin-bottom:24px;">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"
           style="display:inline-block;vertical-align:middle;">
        ${cfg.iconSvg}
      </svg>
    </div>`;
}

function buildReasonBlock(cfg: StatusConfig, reason: string): string {
  if (!reason || !cfg.reasonBg) return "";
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
      <tr>
        <td style="background-color:${cfg.reasonBg};border-left:4px solid ${cfg.reasonBorderColor};border-radius:0 8px 8px 0;padding:14px 18px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:${cfg.reasonTitleColor};">Motif</p>
          <p style="margin:0;font-size:13px;color:${cfg.reasonBodyColor};line-height:1.5;">${reason}</p>
        </td>
      </tr>
    </table>`;
}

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

// ─── Template HTML ─────────────────────────────────────────────────────────────

function buildEmailHtml(params: {
  companyName: string;
  status: string;
  statusDate: string;
  reason?: string;
  cfg: StatusConfig;
  introTitle: string;
  introBody: string;
}): string {
  const { companyName, statusDate, reason, cfg, introTitle, introBody } = params;

  const iconBlock = buildIconBlock(cfg);
  const reasonBlock = reason ? buildReasonBlock(cfg, reason) : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Statut de votre compte – WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #16A34A; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F5F5F5;">

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:#F5F5F5;padding:40px 16px;">
    <tr>
      <td align="center">

        <table role="presentation" class="email-wrapper" width="600" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px;width:100%;background-color:#FFFFFF;border-radius:16px;box-shadow:0 2px 12px rgba(0,0,0,0.08);overflow:hidden;">

          <!-- HEADER -->
          <tr>
            <td align="center" style="background:linear-gradient(135deg,#1a1a1a 0%,#2d2d2d 100%);padding:32px 40px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" valign="middle" style="padding-right:14px;">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85" width="48" height="54" style="display:block;">
                      <path fill="rgba(255,255,255,0.12)" d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                      <path fill="white" d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85h6.86v-54.85h20.57v54.85h6.86Z"/>
                      <path fill="white" d="M211.7,133.22h-75.42v-20.57h75.42v20.57ZM211.7,160.65h-75.42v-20.57h75.42v20.57ZM211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                    </svg>
                  </td>
                  <td align="left" valign="middle">
                    <span style="font-family:'Inter',-apple-system,Arial,sans-serif;font-size:26px;font-weight:700;color:#FFFFFF;letter-spacing:-0.5px;line-height:1;">WeSafe</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY -->
          <tr>
            <td class="email-card" style="padding:44px 48px 36px;">

              ${iconBlock}

              <p style="margin:0 0 8px;font-size:23px;font-weight:700;color:#111111;line-height:1.3;">
                ${introTitle}
              </p>
              <p style="margin:0 0 28px;font-size:15px;color:#525252;line-height:1.65;">
                Bonjour ${companyName},<br/><br/>
                ${introBody}
              </p>

              <!-- Bloc statut -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:${cfg.badgeBg};border:2px solid ${cfg.badgeBorder};border-radius:14px;padding:22px 28px;">
                    <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:${cfg.badgeLabelColor};letter-spacing:1.5px;text-transform:uppercase;">
                      ${cfg.badgeLabel}
                    </p>
                    <p style="margin:0 0 12px;font-size:19px;font-weight:700;color:${cfg.titleColor};line-height:1.2;">
                      ${cfg.titleText}
                    </p>
                    <p style="margin:0;font-size:13px;color:${cfg.subtitleColor};line-height:1.5;">
                      Mis à jour le&nbsp;: <strong>${statusDate}</strong>
                    </p>
                  </td>
                </tr>
              </table>

              ${reasonBlock}

              <!-- Message app -->
              <p style="margin:0 0 28px;font-size:14px;color:#404040;line-height:1.65;">
                ${cfg.appMessage}
              </p>

              <!-- Bande info -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:${cfg.infoBg};border:1px solid ${cfg.infoBorder};border-radius:10px;padding:14px 18px;">
                    <p style="margin:0;font-size:13px;color:${cfg.infoTextColor};line-height:1.55;">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"
                           style="display:inline-block;vertical-align:middle;margin-right:6px;">
                        <circle cx="12" cy="12" r="10" stroke="${cfg.infoIconStroke}" stroke-width="2"/>
                        <line x1="12" y1="8" x2="12" y2="8.5" stroke="${cfg.infoIconStroke}" stroke-width="2" stroke-linecap="round"/>
                        <line x1="12" y1="12" x2="12" y2="16" stroke="${cfg.infoIconStroke}" stroke-width="2" stroke-linecap="round"/>
                      </svg>
                      ${cfg.infoText}
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Séparateur -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td style="border-top:1px solid #E5E5E5;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;color:#737373;line-height:1.6;">
                Si vous avez une question, contactez-nous à
                <a href="mailto:support@wesafeapp.fr" style="color:#16A34A;">support@wesafeapp.fr</a>.
              </p>

            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td style="background-color:#F5F5F5;padding:24px 48px;border-top:1px solid #E5E5E5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
                      <tr>
                        <td valign="middle" style="padding-right:8px;">
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85" width="22" height="25" style="display:block;">
                            <path fill="#9CA3AF" d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                            <path fill="white" d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85h6.86v-54.85h20.57v54.85h6.86Z"/>
                            <path fill="white" d="M211.7,133.22h-75.42v-20.57h75.42v20.57ZM211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                          </svg>
                        </td>
                        <td valign="middle">
                          <span style="font-family:'Inter',-apple-system,Arial,sans-serif;font-size:13px;font-weight:600;color:#737373;">WeSafe</span>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0 0 4px;font-size:12px;color:#A3A3A3;line-height:1.6;">Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre.</p>
                    <p style="margin:0 0 4px;font-size:12px;color:#A3A3A3;line-height:1.6;">
                      Une question ? <a href="mailto:support@wesafeapp.fr" style="color:#16A34A;text-decoration:none;">support@wesafeapp.fr</a>
                    </p>
                    <p style="margin:0;font-size:12px;color:#A3A3A3;line-height:1.6;">
                      <a href="https://www.wesafeapp.fr" style="color:#16A34A;text-decoration:none;">www.wesafeapp.fr</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>

        <!-- Mention légale -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin-top:20px;">
          <tr>
            <td align="center" style="padding:0 16px;">
              <p style="margin:0;font-size:11px;color:#A3A3A3;line-height:1.6;text-align:center;">
                &copy; 2026 WeSafe. Tous droits réservés.<br/>
                Vous recevez cet e-mail car le statut de votre compte WeSafe a été mis à jour.
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>

</body>
</html>`;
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
  if (authError || !user || user.id !== SUPERADMIN_ID) {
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
