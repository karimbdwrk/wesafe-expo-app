import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";
const MAX_ATTEMPTS = 5;
const PURGE_DELAY_DAYS = 30;

function buildConfirmationEmailHtml(purgeDateLabel: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Compte supprimé – WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #DC2626; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F5F5F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F5F5F5;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" class="email-wrapper" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border-radius:16px;box-shadow:0 2px 12px rgba(0,0,0,0.08);overflow:hidden;">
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
          <tr>
            <td class="email-card" style="padding:44px 48px 36px;">
              <div style="width:56px;height:56px;background-color:#FEE2E2;border-radius:50%;text-align:center;line-height:56px;margin-bottom:24px;">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:inline-block;vertical-align:middle;">
                  <polyline points="3 6 5 6 21 6" stroke="#DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke="#DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>
              <p style="margin:0 0 8px;font-size:23px;font-weight:700;color:#111111;line-height:1.3;">Votre compte a été supprimé</p>
              <p style="margin:0 0 28px;font-size:15px;color:#525252;line-height:1.65;">
                Bonjour,<br/><br/>
                La suppression de votre compte WeSafe a bien été confirmée. Votre compte est désormais désactivé et inaccessible.
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#FEF2F2;border:2px solid #FECACA;border-radius:14px;padding:22px 28px;">
                    <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:#991B1B;letter-spacing:1.5px;text-transform:uppercase;">Suppression définitive</p>
                    <p style="margin:0;font-size:15px;color:#7F1D1D;line-height:1.5;">
                      Vos données personnelles seront définitivement et irréversiblement effacées le <strong>${purgeDateLabel}</strong>.
                    </p>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#F0F9FF;border:1px solid #BAE6FD;border-radius:10px;padding:14px 18px;">
                    <p style="margin:0;font-size:13px;color:#0C4A6E;line-height:1.55;">
                      Vous avez changé d'avis ? Contactez-nous avant cette date à
                      <a href="mailto:support@wesafeapp.fr" style="color:#0EA5E9;">support@wesafeapp.fr</a> pour annuler la suppression.
                    </p>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr><td style="border-top:1px solid #E5E5E5;font-size:0;line-height:0;">&nbsp;</td></tr>
              </table>
              <p style="margin:0;font-size:13px;color:#737373;line-height:1.6;">
                Une question ? <a href="mailto:support@wesafeapp.fr" style="color:#DC2626;">support@wesafeapp.fr</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F5F5F5;padding:24px 48px;border-top:1px solid #E5E5E5;">
              <p style="margin:0 0 4px;font-size:12px;color:#A3A3A3;line-height:1.6;">Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre.</p>
              <p style="margin:0;font-size:12px;color:#A3A3A3;line-height:1.6;"><a href="https://www.wesafeapp.fr" style="color:#DC2626;text-decoration:none;">www.wesafeapp.fr</a></p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin-top:20px;">
          <tr>
            <td align="center" style="padding:0 16px;">
              <p style="margin:0;font-size:11px;color:#A3A3A3;line-height:1.6;text-align:center;">&copy; ${new Date().getFullYear()} WeSafe. Tous droits réservés.</p>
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
    const { email: rawEmail, otp } = await req.json();
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    if (!email || !otp) {
      return new Response(JSON.stringify({ error: "Email et code requis" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    const { data: record, error: fetchError } = await supabaseAdmin
      .from("account_deletion_otps")
      .select("*")
      .eq("email", email)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchError || !record) {
      return new Response(JSON.stringify({ success: false, error: "Aucune demande de suppression en cours pour cet email." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (new Date(record.expires_at) < new Date()) {
      await supabaseAdmin.from("account_deletion_otps").delete().eq("id", record.id);
      return new Response(JSON.stringify({ success: false, error: "Code expiré. Recommencez la demande." }), {
        status: 410,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (record.attempts >= MAX_ATTEMPTS) {
      await supabaseAdmin.from("account_deletion_otps").delete().eq("id", record.id);
      return new Response(JSON.stringify({ success: false, error: "Trop de tentatives. Recommencez la demande." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (record.otp !== otp) {
      const attempts = record.attempts + 1;
      await supabaseAdmin.from("account_deletion_otps").update({ attempts }).eq("id", record.id);
      return new Response(JSON.stringify({ success: false, error: "Code incorrect.", attemptsLeft: MAX_ATTEMPTS - attempts }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Code valide : passage en statut "deleted" (soft delete, purge différée)
    const nowIso = new Date().toISOString();
    const table = record.account_type === "company" ? "companies" : "profiles";
    const statusColumn = record.account_type === "company" ? "company_status" : "profile_status";

    const { error: updateError } = await supabaseAdmin
      .from(table)
      .update({ [statusColumn]: "deleted", deleted_at: nowIso })
      .eq("id", record.user_id);

    if (updateError) {
      console.error("Erreur mise à jour statut:", updateError);
      return new Response(JSON.stringify({ success: false, error: "Erreur lors de la suppression du compte." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await supabaseAdmin.from("account_deletion_otps").delete().eq("email", email);

    const purgeDate = new Date();
    purgeDate.setDate(purgeDate.getDate() + PURGE_DELAY_DAYS);
    const purgeDateLabel = purgeDate.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        subject: "Votre compte WeSafe a été supprimé",
        html: buildConfirmationEmailHtml(purgeDateLabel),
      }),
    });

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Erreur Resend (confirmation suppression):", errorText);
      // On ne fait pas échouer la requête : le compte est déjà marqué "deleted".
    }

    return new Response(JSON.stringify({ success: true, purgeDate: purgeDate.toISOString() }), {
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
