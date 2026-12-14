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

function getStatusConfig(status: string, documentLabel: string): StatusConfig {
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
        titleText: `Votre ${documentLabel} a été validé&nbsp;!`,
        introText: `Bonne nouvelle&nbsp;! Votre ${documentLabel} a été vérifié et validé par notre équipe.`,
        subjectPrefix: "✅ Votre",
        subjectSuffix: "a été validé – WeSafe",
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
        titleText: `Votre ${documentLabel} n&#39;a pas pu être validé`,
        introText: `Votre ${documentLabel} a été examiné par notre équipe mais n&#39;a pas pu être accepté en l&#39;état.`,
        subjectPrefix: "Votre",
        subjectSuffix: "n'a pas pu être validé – WeSafe",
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
        introText: `Nous avons bien reçu votre ${documentLabel}. Notre équipe est en train de le vérifier et reviendra vers vous dans les plus brefs délais.`,
        subjectPrefix: "Votre",
        subjectSuffix: "est en cours de vérification – WeSafe",
      };
  }
}

// ─── Template HTML ─────────────────────────────────────────────────────────────

function buildEmailHtml(params: {
  recipientName: string;
  documentLabel: string;
  status: string;
  statusDate: string;
  reason?: string;
}): string {
  const { recipientName, documentLabel, statusDate, reason } = params;
  const cfg = getStatusConfig(params.status, documentLabel);

  const reasonBlock =
    params.status === "rejected" && reason
      ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
      <tr>
        <td style="background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:0 8px 8px 0;padding:14px 18px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#991B1B;">Motif</p>
          <p style="margin:0;font-size:13px;color:#7F1D1D;line-height:1.55;">${reason}</p>
        </td>
      </tr>
    </table>`
      : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Statut de votre document – WeSafe</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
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

              <!-- Icône d'état -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
                <tr>
                  <td>
                    <div style="width:56px;height:56px;background-color:${cfg.iconBg};border-radius:50%;text-align:center;line-height:56px;font-size:26px;color:${cfg.iconColor};">
                      ${cfg.iconChar}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 8px;font-size:23px;font-weight:700;color:#111111;line-height:1.3;">
                ${cfg.titleText}
              </p>

              <!-- Message -->
              <p style="margin:0 0 28px;font-size:15px;color:#525252;line-height:1.65;">
                Bonjour ${recipientName},<br/><br/>
                ${cfg.introText}
              </p>

              <!-- Bloc statut -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
                <tr>
                  <td style="background-color:${cfg.blockBg};border:2px solid ${cfg.blockBorder};border-radius:14px;padding:22px 28px;">
                    <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:${cfg.blockLabelColor};letter-spacing:1.5px;text-transform:uppercase;">
                      ${cfg.blockLabel}
                    </p>
                    <p style="margin:0 0 12px;font-size:19px;font-weight:700;color:${cfg.blockTitleColor};line-height:1.2;">
                      ${documentLabel}
                    </p>
                    <p style="margin:0;font-size:13px;color:${cfg.blockSubtitleColor};line-height:1.5;">
                      Mis à jour le&nbsp;: <strong>${statusDate}</strong>
                    </p>
                  </td>
                </tr>
              </table>

              ${reasonBlock}

              <!-- Bande info -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:${cfg.infoBg};border:1px solid ${cfg.infoBorderColor};border-radius:10px;padding:14px 18px;">
                    <p style="margin:0;font-size:13px;color:${cfg.infoTextColor};line-height:1.55;">
                      <span style="font-size:14px;margin-right:6px;vertical-align:middle;">&#x2139;&#xFE0E;</span>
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
                Si vous n&rsquo;êtes pas à l&rsquo;origine de cette action ou si vous avez une question,
                contactez-nous à <a href="mailto:support@wesafeapp.fr" style="color:#16A34A;">support@wesafeapp.fr</a>.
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
                Vous recevez cet e-mail car le statut d&rsquo;un document WeSafe a été mis à jour.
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
  if (authError || !user || user.id !== SUPERADMIN_ID) {
    return new Response(
      JSON.stringify({ error: "Accès refusé." }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const { email, recipientName, documentLabel, status, reason } = await req.json() as {
      email: string;
      recipientName: string;
      documentLabel: string;
      status: string;
      reason?: string;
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

    const cfg = getStatusConfig(status, documentLabel);
    const subject = `${cfg.subjectPrefix} ${documentLabel} ${cfg.subjectSuffix}`;
    const html = buildEmailHtml({ recipientName, documentLabel, status, statusDate, reason });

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
