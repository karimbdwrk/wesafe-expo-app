import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@1.1.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { callout, code, details, esc, paragraph, renderEmail } from "../_shared/email.ts";
import { contractParty, getAuthUser } from "../_shared/guards.ts";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

if (!RESEND_API_KEY || !SUPABASE_SERVICE_ROLE) {
  throw new Error("Missing env vars: RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY");
}

const resend = new Resend(RESEND_API_KEY);
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─── Template candidat ───────────────────────────────────────────────────────
function buildCandidateHtml(firstName: string, companyName: string, jobTitle: string, otp: string): string {
  return renderEmail({
    preheader: `Votre code de signature : ${otp}`,
    eyebrow: { label: "Signature du contrat", tone: "brand" },
    title: "Votre code de signature",
    blocks: [
      paragraph(`Bonjour ${esc(firstName)},`),
      paragraph("Saisissez ce code dans l'app WeSafe pour signer électroniquement votre contrat."),
      code(otp, "Valable 5 minutes"),
      details([
        ["Poste", jobTitle],
        ["Entreprise", companyName],
      ]),
      callout("warning", "Si vous n'êtes pas à l'origine de cette demande, ne saisissez pas ce code et contactez-nous."),
    ],
    footerNote: "Vous recevez cet email car une signature de contrat a été demandée sur WeSafe.",
    transactional: true,
  });
}

// ─── Template pro ─────────────────────────────────────────────────────────────
function buildProHtml(
  firstName: string,
  companyName: string,
  jobTitle: string,
  candidateName: string,
  otp: string,
): string {
  return renderEmail({
    preheader: `Votre code de signature : ${otp}`,
    eyebrow: { label: "Signature et tampon", tone: "brand" },
    title: "Votre code de signature",
    blocks: [
      paragraph(`Bonjour ${esc(firstName)},`),
      paragraph("Saisissez ce code dans l'app WeSafe pour apposer votre <strong>signature électronique</strong> et votre <strong>tampon</strong> sur le contrat."),
      code(otp, "Valable 5 minutes"),
      details([
        ["Entreprise", companyName],
        ["Poste", jobTitle],
        ["Candidat", candidateName],
      ]),
      callout("warning", "Si vous n'êtes pas à l'origine de cette demande, ne saisissez pas ce code et contactez-nous."),
    ],
    footerNote: "Vous recevez cet email car une signature de contrat a été demandée sur WeSafe.",
    transactional: true,
  });
}

// ─── Handler ──────────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  // Le code part toujours à l'utilisateur connecté, et seulement s'il est partie au contrat :
  // sinon n'importe qui pourrait obtenir un code valide pour le contrat d'un autre.
  const auth = await getAuthUser(req);
  if (!auth?.email) {
    return new Response(JSON.stringify({ error: "Non authentifié" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const {
      candidate_name,
      company_name,
      contract_id,
      job_title = "",
      candidate_display_name = "", // utilisé dans le template pro
    } = body;

    if (!candidate_name || !company_name || !contract_id) {
      return new Response(
        JSON.stringify({
          error: "Missing: candidate_name, company_name, contract_id",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Rôle déduit du contrat, destinataire = email du compte connecté
    const role = await contractParty(String(contract_id), auth.id);
    if (!role) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const candidate_email = auth.email;

    // 1. Générer OTP 6 chiffres
    const otp = (100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)).toString();
    const otpId = crypto.randomUUID();

    // 2. Sauvegarder OTP (5 min)
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { error: insertError } = await supabase.from("contract_otps").insert({
      id: otpId,
      otp,
      candidate_email,
      expires_at: expiresAt,
      created_at: new Date().toISOString(),
      attempts: 0,
      contract_id,
    });

    if (insertError) {
      throw new Error(`Failed to save OTP: ${insertError.message}`);
    }

    // 3. Choisir le template selon le rôle
    const isPro = role === "pro";
    const subject = isPro
      ? "Signature et tamponnage du contrat – Code à 6 chiffres"
      : "Signature de votre contrat – Code à 6 chiffres";

    const html = isPro
      ? buildProHtml(candidate_name, company_name, job_title, candidate_display_name, otp)
      : buildCandidateHtml(candidate_name, company_name, job_title, otp);

    // 4. Envoyer l'email
    const { data: emailData, error: emailError } = await resend.emails.send({
      from: "WeSafe <noreply@wesafeapp.fr>",
      to: [candidate_email],
      subject,
      html,
    });

    if (emailError) {
      return new Response(JSON.stringify({ error: `Failed to send email: ${emailError.message}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("✅ OTP envoyé:", emailData);

    return new Response(
      JSON.stringify({
        success: true,
        otp_id: otpId,
        message: "OTP envoyé avec succès",
        otp_sent_at: new Date().toISOString(),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("💥 ERREUR FATALE:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
