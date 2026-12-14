import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { contractParty, getAuthUser } from "../_shared/guards.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const { contract_id, otp } = await req.json();

    if (!contract_id || !otp || otp.length !== 6 || !/^\d{6}$/.test(otp)) {
      return new Response(JSON.stringify({ error: "Invalid contract_id or otp format" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Seule une partie au contrat peut vérifier, et uniquement le code qui lui a été envoyé
    const auth = await getAuthUser(req);
    if (!auth?.email) {
      return new Response(JSON.stringify({ error: "Non authentifié" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!(await contractParty(String(contract_id), auth.id))) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // VÉRIFIER OTP - prendre le plus récent envoyé à cet utilisateur
    const { data: otpData, error: fetchError } = await supabase
      .from("contract_otps")
      .select("id, otp, expires_at, attempts, candidate_email")
      .eq("contract_id", contract_id)
      .eq("candidate_email", auth.email)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (fetchError || !otpData) {
      console.error("OTP fetch error:", fetchError);
      return new Response(JSON.stringify({ error: "OTP non trouvé pour ce contrat" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const now = new Date();
    if (now > new Date(otpData.expires_at)) {
      return new Response(JSON.stringify({ error: "OTP expiré" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (otpData.attempts >= 3) {
      return new Response(JSON.stringify({ error: "Trop de tentatives" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (otpData.otp !== otp) {
      // Incrémenter tentatives
      await supabase
        .from("contract_otps")
        .update({ attempts: otpData.attempts + 1 })
        .eq("id", otpData.id);

      return new Response(JSON.stringify({ error: "Code incorrect" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // OTP VALIDE - supprimer TOUS les OTPs pour ce contrat
    await supabase.from("contract_otps").delete().eq("contract_id", contract_id).eq("candidate_email", auth.email);

    return new Response(
      JSON.stringify({
        success: true,
        message: "OTP vérifié avec succès",
        candidate_email: otpData.candidate_email,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Verify OTP error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
