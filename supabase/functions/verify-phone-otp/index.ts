import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { phone, code, profile_id } = await req.json();

    if (!phone || !code || !profile_id) {
      return new Response(
        JSON.stringify({ success: false, error: "phone, code et profile_id requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    // Récupérer le dernier OTP non-utilisé pour ce profil
    const { data: rows, error } = await supabase
      .from("phone_otps")
      .select("id, code, expires_at, phone")
      .eq("profile_id", profile_id)
      .eq("used", false)
      .order("created_at", { ascending: false })
      .limit(1);

    if (error) {
      console.error("[verify-phone-otp] db error:", error);
      return new Response(
        JSON.stringify({ success: false, error: "Erreur base de données" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!rows || rows.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "Aucun code envoyé" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const otp = rows[0];

    // Vérifier que le numéro correspond
    if (otp.phone !== phone) {
      return new Response(
        JSON.stringify({ success: false, error: "wrong_code" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Vérifier l'expiration
    if (new Date(otp.expires_at) < new Date()) {
      return new Response(
        JSON.stringify({ success: false, expired: true, error: "expired" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Vérifier le code
    if (otp.code !== code.trim()) {
      return new Response(
        JSON.stringify({ success: false, error: "wrong_code" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Marquer comme utilisé
    await supabase.from("phone_otps").update({ used: true }).eq("id", otp.id);

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[verify-phone-otp] unexpected error:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Erreur serveur" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
