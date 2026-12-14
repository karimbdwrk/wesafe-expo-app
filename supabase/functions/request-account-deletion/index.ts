import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { callout, code, note, paragraph, renderEmail } from "../_shared/email.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = "WeSafe <noreply@wesafeapp.fr>";
const OTP_TTL_MINUTES = 10;

function buildEmailHtml(otp: string): string {
  return renderEmail({
    preheader: `Code de confirmation : ${otp}`,
    eyebrow: { label: "Suppression du compte", tone: "danger" },
    title: "Confirmez la suppression de votre compte",
    blocks: [
      paragraph("Saisissez ce code pour confirmer la suppression de votre compte WeSafe."),
      code(otp, `Valable ${OTP_TTL_MINUTES} minutes`),
      callout("warning", "Après confirmation, votre compte est désactivé immédiatement et vos données sont définitivement effacées au bout de 30 jours."),
      note("Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre compte reste actif."),
    ],
    transactional: true,
  });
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
