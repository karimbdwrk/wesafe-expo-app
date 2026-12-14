import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { code, note, paragraph, renderEmail } from "../_shared/email.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { email, name } = await req.json();

    if (!email) {
      return new Response(
        JSON.stringify({ error: "Email requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Vérifier si l'email est déjà utilisé
    const { data: emailExists, error: rpcError } = await supabaseAdmin
      .rpc("email_exists", { p_email: email });

    if (rpcError) {
      console.error("Erreur RPC email_exists:", rpcError);
    } else if (emailExists) {
      return new Response(
        JSON.stringify({ error: "Un compte existe déjà avec cet email." }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 5);

    const { error: dbError } = await supabaseAdmin
      .from("signup_otps")
      .insert({ email, otp, expires_at: expiresAt.toISOString(), attempts: 0 });

    if (dbError) {
      console.error("Erreur DB:", dbError);
      return new Response(
        JSON.stringify({ error: "Erreur lors de l'enregistrement de l'OTP" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [email],
        subject: "Code de vérification WeSafe",
        html: renderEmail({
          preheader: `Votre code de vérification : ${otp}`,
          eyebrow: { label: "Inscription", tone: "brand" },
          title: name ? `Bienvenue ${name}` : "Vérifiez votre adresse email",
          blocks: [
            paragraph("Saisissez ce code dans l'app pour confirmer votre adresse email et finaliser votre inscription sur WeSafe."),
            code(otp, "Valable 5 minutes"),
            note("Si vous n'êtes pas à l'origine de cette inscription, ignorez cet email."),
          ],
          transactional: true,
        }),
      }),
    });

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Erreur Resend:", errorText);
      return new Response(
        JSON.stringify({ error: "Erreur lors de l'envoi de l'email" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true, message: "OTP envoyé avec succès" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Erreur:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
