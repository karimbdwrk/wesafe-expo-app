import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID")!;
const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN")!;
const TWILIO_FROM_NUMBER = Deno.env.get("TWILIO_FROM_NUMBER")!; // +1XXXXXXXXXX

// Supabase injecte automatiquement ces variables dans les edge functions
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { phone, profile_id } = await req.json();

    if (!phone || !profile_id) {
      return new Response(
        JSON.stringify({ success: false, error: "phone et profile_id requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!/^\+33[67]\d{8}$/.test(phone)) {
      return new Response(
        JSON.stringify({ success: false, error: "Format de numéro invalide" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    // Supprimer les anciens OTP non utilisés pour ce profil
    await supabase
      .from("phone_otps")
      .delete()
      .eq("profile_id", profile_id)
      .eq("used", false);

    // Insérer le nouveau OTP
    const { error: insertError } = await supabase
      .from("phone_otps")
      .insert({ profile_id, phone, code, expires_at: expiresAt });

    if (insertError) {
      console.error("[send-phone-otp] insert error:", insertError);
      return new Response(
        JSON.stringify({ success: false, error: "Erreur base de données" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Envoyer le SMS via Twilio Messaging API
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
    const credentials = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
    const smsBody = `Votre code de vérification WeSafe : ${code}\n\nValable 10 minutes. Ne le partagez avec personne.`;

    const twilioRes = await fetch(twilioUrl, {
      method: "POST",
      headers: {
        "Authorization": `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: phone, From: TWILIO_FROM_NUMBER, Body: smsBody }).toString(),
    });

    const twilioData = await twilioRes.json();

    if (!twilioRes.ok) {
      console.error("[send-phone-otp] Twilio error:", twilioData);
      // Supprimer l'OTP inséré si l'envoi SMS échoue
      await supabase.from("phone_otps").delete().eq("profile_id", profile_id).eq("code", code);
      return new Response(
        JSON.stringify({ success: false, error: "Impossible d'envoyer le SMS", detail: twilioData.message }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    console.log("[send-phone-otp] SMS envoyé à", phone, "SID:", twilioData.sid);
    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[send-phone-otp] unexpected error:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Erreur serveur" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
