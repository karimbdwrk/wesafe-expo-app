import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { callout, details, esc, paragraph, renderEmail } from "../_shared/email.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";
const MAX_ATTEMPTS = 5;
const PURGE_DELAY_DAYS = 30;

function buildConfirmationEmailHtml(purgeDateLabel: string): string {
  return renderEmail({
    preheader: `Vos données seront effacées le ${purgeDateLabel}`,
    eyebrow: { label: "Compte supprimé", tone: "danger" },
    title: "Votre compte a été supprimé",
    blocks: [
      paragraph("La suppression de votre compte WeSafe est confirmée. Votre compte est désactivé et n'est plus accessible."),
      details([["Effacement définitif des données", purgeDateLabel]]),
      callout("info", `Vous avez changé d'avis ? Écrivez-nous avant le <strong>${esc(purgeDateLabel)}</strong> à <a href="mailto:support@wesafeapp.fr">support@wesafeapp.fr</a>.`),
      paragraph("Merci d'avoir utilisé WeSafe."),
    ],
    transactional: true,
  });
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
