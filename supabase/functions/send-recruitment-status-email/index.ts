import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type RecipientType = "candidate" | "company";

interface StatusConfig {
  subject: string;
  title: string;
  intro: string;
  iconSvg: string;
  iconBg: string;
  activeStep: number; // 0 = pas de timeline, 1/2/3 = étape active
  bannerHtml: string;
  actorLabel: string;
}

// ─── Timeline candidat ───────────────────────────────────────────────────────
function buildTimeline(activeStep: number): string {
  const allDone = activeStep >= 3;
  const activeColor = allDone ? "#16A34A" : "#2563EB";

  const stepBg = (n: number) => n <= activeStep ? activeColor : "#E5E5E5";
  const stepTextColor = (n: number) => n <= activeStep ? "#fff" : "#A3A3A3";
  const labelColor = (n: number) => n <= activeStep ? activeColor : "#A3A3A3";
  const labelWeight = (n: number) => n <= activeStep ? "600" : "normal";
  const sepBg = (n: number) => n < activeStep ? activeColor : "#E5E5E5";

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="margin-bottom:32px;">
      <tr>
        <td width="25%" align="center" style="padding:0 4px;">
          <div style="width:28px;height:28px;background-color:${stepBg(1)};border-radius:50%;
                      text-align:center;line-height:28px;font-size:12px;font-weight:700;
                      color:${stepTextColor(1)};margin:0 auto 6px;">1</div>
          <p style="margin:0;font-size:10px;font-weight:${labelWeight(1)};color:${labelColor(1)};
                    text-align:center;line-height:1.3;">Sélectionné</p>
        </td>
        <td width="8%" style="padding-bottom:20px;">
          <div style="height:2px;background-color:${sepBg(1)};"></div>
        </td>
        <td width="25%" align="center" style="padding:0 4px;">
          <div style="width:28px;height:28px;background-color:${stepBg(2)};border-radius:50%;
                      text-align:center;line-height:28px;font-size:12px;font-weight:700;
                      color:${stepTextColor(2)};margin:0 auto 6px;">2</div>
          <p style="margin:0;font-size:10px;font-weight:${labelWeight(2)};color:${labelColor(2)};
                    text-align:center;line-height:1.3;">Contrat envoyé</p>
        </td>
        <td width="8%" style="padding-bottom:20px;">
          <div style="height:2px;background-color:${sepBg(2)};"></div>
        </td>
        <td width="25%" align="center" style="padding:0 4px;">
          <div style="width:28px;height:28px;background-color:${stepBg(3)};border-radius:50%;
                      text-align:center;line-height:28px;font-size:12px;font-weight:700;
                      color:${stepTextColor(3)};margin:0 auto 6px;">3</div>
          <p style="margin:0;font-size:10px;font-weight:${labelWeight(3)};color:${labelColor(3)};
                    text-align:center;line-height:1.3;">Mission confirmée</p>
        </td>
      </tr>
    </table>`;
}

// ─── Banners ──────────────────────────────────────────────────────────────────
function blueBanner(text: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="margin-bottom:28px;">
      <tr>
        <td style="background-color:#F0F9FF;border-left:3px solid #0EA5E9;
                   border-radius:0 8px 8px 0;padding:12px 16px;">
          <p style="margin:0;font-size:13px;color:#0C4A6E;line-height:1.5;">${text}</p>
        </td>
      </tr>
    </table>`;
}

function greenBanner(text: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="margin-bottom:28px;">
      <tr>
        <td style="background-color:#F0FDF4;border-left:3px solid #16A34A;
                   border-radius:0 8px 8px 0;padding:12px 16px;">
          <p style="margin:0;font-size:13px;color:#14532D;line-height:1.5;">${text}</p>
        </td>
      </tr>
    </table>`;
}

// ─── Icons (Unicode text — SVG supprimé par Gmail) ────────────────────────────
// Caractères Unicode non-emoji, forçés en rendu texte (U+FE0E)
const ICON_CHECK_BLUE  = `<span style="display:block;line-height:26px;font-size:22px;font-weight:700;color:#2563EB;text-align:center;">&#x2713;&#xFE0E;</span>`;
const ICON_USER_PLUS   = `<span style="display:block;line-height:26px;font-size:26px;font-weight:300;color:#2563EB;text-align:center;">+</span>`;
const ICON_FILE        = `<span style="display:block;line-height:26px;font-size:18px;font-weight:700;color:#2563EB;text-align:center;">&#xBB;&#xFE0E;</span>`;
const ICON_SIGNATURE   = `<span style="display:block;line-height:26px;font-size:22px;font-weight:700;color:#2563EB;text-align:center;">&#x2713;&#xFE0E;</span>`;
const ICON_CHECK_GREEN = `<span style="display:block;line-height:26px;font-size:22px;font-weight:700;color:#16A34A;text-align:center;">&#x2713;&#xFE0E;</span>`;
const ICON_X           = `<span style="display:block;line-height:26px;font-size:20px;font-weight:700;color:#6B7280;text-align:center;">&#x2715;&#xFE0E;</span>`;

// ─── Config par statut ────────────────────────────────────────────────────────
function getConfig(
  status: string,
  recipientType: RecipientType,
  actorName: string,
  jobTitle: string,
): StatusConfig {
  const actorLabel = recipientType === "candidate" ? "Entreprise" : "Candidat";

  const configs: Record<string, Partial<Record<RecipientType, StatusConfig>>> = {
    applied: {
      company: {
        subject: `Nouvelle candidature reçue – ${jobTitle}`,
        title: "Nouvelle candidature reçue",
        intro: `<strong>${actorName}</strong> vient de postuler à votre offre <strong>${jobTitle}</strong>. Consultez son profil dans l'application pour l'évaluer.`,
        iconSvg: ICON_USER_PLUS,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    selected: {
      candidate: {
        subject: `Votre profil a été sélectionné – ${jobTitle}`,
        title: "Votre profil a été sélectionné\u00a0!",
        intro: `Votre profil a été retenu par <strong>${actorName}</strong> pour le poste <strong>${jobTitle}</strong>. Consultez l'application pour suivre l'avancement de votre candidature.`,
        iconSvg: ICON_CHECK_BLUE,
        iconBg: "#EFF6FF",
        activeStep: 1,
        bannerHtml: "",
        actorLabel,
      },
      company: {
        subject: `Candidat sélectionné – ${jobTitle}`,
        title: "Candidat sélectionné",
        intro: `Vous avez sélectionné le profil de <strong>${actorName}</strong> pour le poste <strong>${jobTitle}</strong>. Le candidat a été notifié.`,
        iconSvg: ICON_CHECK_BLUE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_sent: {
      candidate: {
        subject: `Un contrat vous attend – ${jobTitle}`,
        title: "Un contrat vous attend",
        intro: `<strong>${actorName}</strong> vous a envoyé un contrat pour le poste <strong>${jobTitle}</strong>. Ouvrez l'application pour le consulter et le signer.`,
        iconSvg: ICON_FILE,
        iconBg: "#EFF6FF",
        activeStep: 2,
        bannerHtml: blueBanner("Le contrat est disponible dans l'application. Votre signature est attendue pour poursuivre le processus."),
        actorLabel,
      },
      company: {
        subject: `Contrat transmis au candidat – ${jobTitle}`,
        title: "Contrat transmis",
        intro: `Vous avez envoyé un contrat à <strong>${actorName}</strong> pour le poste <strong>${jobTitle}</strong>. En attente de sa signature.`,
        iconSvg: ICON_FILE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_signed_candidate: {
      company: {
        subject: `Le candidat a signé le contrat – ${jobTitle}`,
        title: "Le candidat a signé le contrat",
        intro: `<strong>${actorName}</strong> a signé le contrat pour le poste <strong>${jobTitle}</strong>. Il ne manque plus que votre signature et votre tampon pour finaliser la mission.`,
        iconSvg: ICON_SIGNATURE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: blueBanner("Connectez-vous à l'application pour apposer votre signature et votre tampon."),
        actorLabel,
      },
      candidate: {
        subject: `Votre signature a été enregistrée – ${jobTitle}`,
        title: "Contrat signé",
        intro: `Vous avez signé le contrat pour le poste <strong>${jobTitle}</strong> chez <strong>${actorName}</strong>. En attente de la signature de l'entreprise.`,
        iconSvg: ICON_SIGNATURE,
        iconBg: "#EFF6FF",
        activeStep: 2,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_signed_pro: {
      candidate: {
        subject: `Mission confirmée – ${jobTitle}`,
        title: "Mission confirm\u00e9e\u00a0!",
        intro: `<strong>${actorName}</strong> a signé et tamponné le contrat pour le poste <strong>${jobTitle}</strong>. La mission est maintenant confirmée des deux côtés.`,
        iconSvg: ICON_CHECK_GREEN,
        iconBg: "#F0FDF4",
        activeStep: 3,
        bannerHtml: greenBanner("Le contrat est finalis\u00e9. Les deux parties ont appos\u00e9 leur signature. Félicitations\u00a0!"),
        actorLabel,
      },
      company: {
        subject: `Contrat finalisé – ${jobTitle}`,
        title: "Mission confirmée",
        intro: `Vous avez signé et tamponné le contrat avec <strong>${actorName}</strong> pour le poste <strong>${jobTitle}</strong>. La mission est confirmée.`,
        iconSvg: ICON_CHECK_GREEN,
        iconBg: "#F0FDF4",
        activeStep: 0,
        bannerHtml: greenBanner("Le contrat est finalisé et la mission confirmée."),
        actorLabel,
      },
    },
    rejected: {
      candidate: {
        subject: `Mise à jour de votre candidature – ${jobTitle}`,
        title: "Candidature non retenue",
        intro: `Votre candidature pour le poste <strong>${jobTitle}</strong> chez <strong>${actorName}</strong> n'a pas été retenue. D'autres opportunités vous attendent sur WeSafe.`,
        iconSvg: ICON_X,
        iconBg: "#F5F5F5",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
      company: {
        subject: `Candidature refusée – ${jobTitle}`,
        title: "Candidature refusée",
        intro: `Vous avez refusé la candidature de <strong>${actorName}</strong> pour le poste <strong>${jobTitle}</strong>. Le candidat a été notifié.`,
        iconSvg: ICON_X,
        iconBg: "#F5F5F5",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
  };

  return configs[status]?.[recipientType] ?? {
    subject: `Mise à jour WeSafe – ${jobTitle}`,
    title: "Mise à jour",
    intro: `Une mise à jour est disponible concernant le poste <strong>${jobTitle}</strong>.`,
    iconSvg: ICON_CHECK_BLUE,
    iconBg: "#EFF6FF",
    activeStep: 0,
    bannerHtml: "",
    actorLabel,
  };
}

// ─── HTML Builder ─────────────────────────────────────────────────────────────
function buildHtml(
  config: StatusConfig,
  recipientName: string,
  actorName: string,
  jobTitle: string,
): string {
  const year = new Date().getFullYear();
  const timelineHtml = config.activeStep > 0 ? buildTimeline(config.activeStep) : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${config.title} – WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #2563EB; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F5F5F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:#F5F5F5; padding: 40px 16px;">
    <tr><td align="center">
      <table role="presentation" class="email-wrapper" width="600" cellpadding="0" cellspacing="0" border="0"
             style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:16px;
                    box-shadow: 0 2px 12px rgba(0,0,0,0.08); overflow:hidden;">

        <!-- HEADER -->
        <tr>
          <td align="center" style="background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%); padding: 32px 40px 28px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" valign="middle" style="padding-right:14px;">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85"
                       width="48" height="54" style="display:block;">
                    <path fill="rgba(255,255,255,0.12)"
                          d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08
                             c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02
                             l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7
                             c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29
                             c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                    <path fill="white"
                          d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85
                             h6.86v-54.85h20.57v54.85h6.86Z"/>
                    <path fill="white"
                          d="M211.7,133.22h-75.42v-20.57h75.42v20.57Z
                             M211.7,160.65h-75.42v-20.57h75.42v20.57Z
                             M211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                  </svg>
                </td>
                <td align="left" valign="middle">
                  <span style="font-family:'Inter',-apple-system,Arial,sans-serif;
                               font-size:26px; font-weight:700; color:#FFFFFF;
                               letter-spacing:-0.5px; line-height:1;">WeSafe</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- BODY -->
        <tr>
          <td class="email-card" style="padding: 44px 48px 36px;">

            <!-- Icône -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:24px;">
              <tr>
                <td>
                  <div style="width:52px; height:52px; background-color:${config.iconBg};
                              border-radius:50%; text-align:center; padding:13px;">
                    ${config.iconSvg}
                  </div>
                </td>
              </tr>
            </table>

            <!-- Titre -->
            <p style="margin:0 0 8px; font-size:22px; font-weight:700;
                       color:#111111; line-height:1.3;">
              ${config.title}
            </p>
            <p style="margin:0 0 28px; font-size:15px; color:#525252; line-height:1.6;">
              Bonjour ${recipientName},<br/>
              ${config.intro}
            </p>

            <!-- Bloc contexte : poste + partie concernée -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F8FAFC; border: 1px solid #E2E8F0;
                            border-radius:10px; padding: 16px 20px;">
                  <!-- Poste -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                         style="margin-bottom:12px; padding-bottom:12px; border-bottom:1px solid #E2E8F0;">
                    <tr>
                      <td valign="top" style="padding-right:10px; width:16px; padding-top:2px;
                                             font-size:14px; color:#64748B; line-height:1;">&#x25AA;&#xFE0E;</td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Poste</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${jobTitle}</p>
                      </td>
                    </tr>
                  </table>
                  <!-- Partie concernée -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="padding-right:10px; width:16px; padding-top:2px;
                                             font-size:14px; color:#64748B; line-height:1;">&#x25AA;&#xFE0E;</td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">${config.actorLabel}</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${actorName}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            ${config.bannerHtml}
            ${timelineHtml}

            <!-- Séparateur -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
              </tr>
            </table>

            <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
              Des questions sur cette candidature ?
              Contactez-nous à <a href="mailto:support@wesafeapp.fr"
              style="color:#2563EB;">support@wesafeapp.fr</a>.
            </p>
          </td>
        </tr>

        <!-- FOOTER -->
        <tr>
          <td style="background-color:#F5F5F5; padding: 24px 48px; border-top:1px solid #E5E5E5;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td>
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                         style="margin-bottom:12px;">
                    <tr>
                      <td valign="middle" style="padding-right:8px;">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85"
                             width="22" height="25" style="display:block;">
                          <path fill="#9CA3AF"
                                d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08
                                   c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02
                                   l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7
                                   c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29
                                   c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                          <path fill="white"
                                d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85
                                   h6.86v-54.85h20.57v54.85h6.86Z"/>
                          <path fill="white"
                                d="M211.7,133.22h-75.42v-20.57h75.42v20.57Z
                                   M211.7,160.65h-75.42v-20.57h75.42v20.57Z
                                   M211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                        </svg>
                      </td>
                      <td valign="middle">
                        <span style="font-family:'Inter',-apple-system,Arial,sans-serif;
                                     font-size:13px; font-weight:600; color:#737373;">
                          WeSafe
                        </span>
                      </td>
                    </tr>
                  </table>
                  <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                    Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre.
                  </p>
                  <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                    Une question ?
                    <a href="mailto:support@wesafeapp.fr"
                       style="color:#2563EB; text-decoration:none;">support@wesafeapp.fr</a>
                  </p>
                  <p style="margin:0; font-size:12px; color:#A3A3A3; line-height:1.6;">
                    <a href="https://www.wesafeapp.fr"
                       style="color:#2563EB; text-decoration:none;">www.wesafeapp.fr</a>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>

      <!-- Legal -->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
             style="max-width:600px; margin-top:20px;">
        <tr>
          <td align="center" style="padding: 0 16px;">
            <p style="margin:0; font-size:11px; color:#A3A3A3; line-height:1.6; text-align:center;">
              &copy; ${year} WeSafe. Tous droits réservés.<br/>
              Vous recevez cet e-mail car vous avez une candidature active sur l'application WeSafe.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Handler ──────────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const {
      recipientEmail,
      recipientName,
      actorName,
      status,
      jobTitle,
      recipientType,
    }: {
      recipientEmail: string;
      recipientName: string;
      actorName: string;
      status: string;
      jobTitle: string;
      recipientType: RecipientType;
    } = await req.json();

    console.log("Envoi email statut:", { recipientEmail, status, recipientType });

    const config = getConfig(status, recipientType, actorName, jobTitle);
    const html = buildHtml(config, recipientName, actorName, jobTitle);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [recipientEmail],
        subject: config.subject,
        html,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(`Erreur Resend: ${JSON.stringify(data)}`);
    }

    console.log("Email envoyé:", data);

    return new Response(JSON.stringify({ success: true, data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Erreur:", error);
    return new Response(
      JSON.stringify({ error: error.message, success: false }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      },
    );
  }
});
