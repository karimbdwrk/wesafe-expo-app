import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";
const OTP_TTL_MINUTES = 10;

function buildEmailHtml(otp: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Suppression de compte WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #DC2626; text-decoration: none; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
      .otp-code { font-size: 34px !important; letter-spacing: 8px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F5F5F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F5F5F5; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" class="email-wrapper" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:16px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); overflow:hidden;">
          <tr>
            <td align="center" style="background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%); padding: 32px 40px 28px;">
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
                    <span style="font-family:'Inter',-apple-system,Arial,sans-serif; font-size:26px; font-weight:700; color:#FFFFFF; letter-spacing:-0.5px; line-height:1;">WeSafe</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-card" style="padding: 44px 48px 36px;">
              <p style="margin:0 0 8px; font-size:22px; font-weight:700; color:#111111; line-height:1.3;">Confirmez la suppression de votre compte</p>
              <p style="margin:0 0 32px; font-size:15px; color:#525252; line-height:1.6;">Vous avez demandé la suppression de votre compte WeSafe. Entrez le code ci-dessous sur le site pour confirmer. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre compte ne sera pas affecté.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="background-color:#FEF2F2; border: 2px solid #FECACA; border-radius:14px; padding: 22px 40px;">
                          <p style="margin:0 0 6px; font-size:11px; font-weight:600; color:#DC2626; letter-spacing:1.5px; text-transform:uppercase;">Code de suppression</p>
                          <p class="otp-code" style="margin:0; font-family:'Courier New',Courier,monospace; font-size:42px; font-weight:700; letter-spacing:14px; color:#991B1B; line-height:1.1; padding-left:14px;">${otp}</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#FFFBEB; border-left:3px solid #F59E0B; border-radius:0 8px 8px 0; padding:12px 16px;">
                    <p style="margin:0; font-size:13px; color:#92400E; line-height:1.5;">⏱ Ce code est valable pendant <strong>${OTP_TTL_MINUTES} minutes</strong>. Ne le partagez avec personne.</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr><td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td></tr>
              </table>
              <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">Une question ? <a href="mailto:support@wesafeapp.fr" style="color:#DC2626;">support@wesafeapp.fr</a></p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F5F5F5; padding: 24px 48px; border-top:1px solid #E5E5E5;">
              <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3;">Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre.</p>
              <p style="margin:0; font-size:12px; color:#A3A3A3;"><a href="https://www.wesafeapp.fr" style="color:#DC2626;">www.wesafeapp.fr</a></p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; margin-top:20px;">
          <tr>
            <td align="center">
              <p style="margin:0; font-size:11px; color:#A3A3A3; text-align:center;">&copy; ${new Date().getFullYear()} WeSafe. Tous droits réservés.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { email: rawEmail } = await req.json();
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    if (!email) {
      return new Response(JSON.stringify({ error: "Email requis" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    // Résout l'email vers l'id auth.users correspondant (même principe que email_exists)
    const { data: userId, error: rpcError } = await supabaseAdmin.rpc("get_user_id_by_email", { p_email: email });

    if (rpcError) {
      console.error("Erreur RPC get_user_id_by_email:", rpcError);
      return new Response(JSON.stringify({ error: "Erreur interne." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!userId) {
      return new Response(JSON.stringify({ error: "Aucun compte associé à cet email." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Détermine le type de compte (entreprise ou candidat) et son statut actuel
    const [{ data: company }, { data: profile }] = await Promise.all([
      supabaseAdmin.from("companies").select("id, company_status").eq("id", userId).maybeSingle(),
      supabaseAdmin.from("profiles").select("id, profile_status").eq("id", userId).maybeSingle(),
    ]);

    let accountType: "company" | "candidate" | null = null;
    let currentStatus: string | null = null;

    if (company) {
      accountType = "company";
      currentStatus = company.company_status;
    } else if (profile) {
      accountType = "candidate";
      currentStatus = profile.profile_status;
    }

    if (!accountType) {
      return new Response(JSON.stringify({ error: "Compte introuvable." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (currentStatus === "deleted") {
      return new Response(JSON.stringify({ error: "Ce compte est déjà en cours de suppression." }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Purge les anciens codes non utilisés pour cet email avant d'en émettre un nouveau
    await supabaseAdmin.from("account_deletion_otps").delete().eq("email", email);

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + OTP_TTL_MINUTES);

    const { error: dbError } = await supabaseAdmin.from("account_deletion_otps").insert({
      email,
      user_id: userId,
      account_type: accountType,
      otp,
      expires_at: expiresAt.toISOString(),
      attempts: 0,
    });

    if (dbError) {
      console.error("Erreur DB:", dbError);
      return new Response(JSON.stringify({ error: "Erreur lors de l'enregistrement du code." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        subject: "Confirmez la suppression de votre compte WeSafe",
        html: buildEmailHtml(otp),
      }),
    });

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Erreur Resend:", errorText);
      return new Response(JSON.stringify({ error: "Erreur lors de l'envoi de l'email" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Erreur:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
