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

function buildEmailHtml(params: {
  companyName: string;
  status: string;
  validatedAt: string;
  reason?: string;
  cfg: KbisStatusConfig;
}): string {
  const { companyName, validatedAt, reason, cfg } = params;

  const reasonBlock =
    reason && cfg.reasonBg
      ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
      <tr>
        <td style="background-color:${cfg.reasonBg};border-left:4px solid ${cfg.reasonBorderColor};border-radius:0 8px 8px 0;padding:14px 18px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:${cfg.reasonTitleColor};">Motif</p>
          <p style="margin:0;font-size:13px;color:${cfg.reasonBodyColor};line-height:1.5;">${reason}</p>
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
  <title>Statut KBIS – WeSafe</title>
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

              <!-- Icône -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
                <tr>
                  <td>
                    <div style="width:52px;height:52px;background-color:${cfg.iconBg};border-radius:50%;text-align:center;padding:13px;">
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                        ${cfg.iconSvg}
                      </svg>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 8px;font-size:22px;font-weight:700;color:#111111;line-height:1.3;">
                ${cfg.introTitle}
              </p>
              <p style="margin:0 0 32px;font-size:15px;color:#525252;line-height:1.6;">
                Bonjour ${companyName},<br/>
                ${cfg.introBody}
              </p>

              <!-- Bloc document -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:${cfg.blockBg};border:2px solid ${cfg.blockBorder};border-radius:14px;padding:22px 28px;">
                    <p style="margin:0 0 6px;font-size:11px;font-weight:600;color:${cfg.blockLabelColor};letter-spacing:1.5px;text-transform:uppercase;">
                      ${cfg.blockLabel}
                    </p>
                    <p style="margin:0 0 12px;font-size:18px;font-weight:700;color:${cfg.blockTitleColor};line-height:1.2;">
                      ${cfg.blockTitle}
                    </p>
                    <p style="margin:0;font-size:13px;color:${cfg.blockSubtitleColor};line-height:1.5;">
                      Mis à jour le&nbsp;: <strong>${validatedAt}</strong>
                    </p>
                  </td>
                </tr>
              </table>

              ${reasonBlock}

              <!-- Info -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:${cfg.infoBg};border-left:3px solid ${cfg.infoBorderColor};border-radius:0 8px 8px 0;padding:12px 16px;">
                    <p style="margin:0;font-size:13px;color:${cfg.infoTextColor};line-height:1.5;">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"
                           style="display:inline-block;vertical-align:middle;margin-right:5px;">
                        <circle cx="12" cy="12" r="10" stroke="${cfg.infoTextColor}" stroke-width="2"/>
                        <line x1="12" y1="8" x2="12" y2="8.5" stroke="${cfg.infoTextColor}" stroke-width="2" stroke-linecap="round"/>
                        <line x1="12" y1="12" x2="12" y2="16" stroke="${cfg.infoTextColor}" stroke-width="2" stroke-linecap="round"/>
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
                Si vous n'êtes pas à l'origine de cette action ou si vous avez une question,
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
                Vous recevez cet e-mail car vous avez soumis un document sur l'application WeSafe.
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
