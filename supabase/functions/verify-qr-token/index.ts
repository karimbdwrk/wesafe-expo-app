// supabase/functions/verify-qr-token/index.ts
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
    const { token } = await req.json();

    if (!token) {
      return new Response(
        JSON.stringify({ success: false, error: "token requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    // Chercher le token
    const { data: rows, error } = await supabase
      .from("qr_tokens")
      .select("user_id, expires_at")
      .eq("token", token)
      .limit(1);

    if (error) {
      console.error("[verify-qr-token] db error:", error);
      return new Response(
        JSON.stringify({ success: false, error: "Erreur base de données" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!rows || rows.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "Token invalide" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const row = rows[0];

    // Vérifier l'expiration
    if (new Date(row.expires_at) < new Date()) {
      // Supprimer le token expiré
      await supabase.from("qr_tokens").delete().eq("token", token);
      return new Response(
        JSON.stringify({ success: false, expired: true, error: "Token expiré" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Récupérer le profil de l'utilisateur
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, firstname, lastname, avatar_url")
      .eq("id", row.user_id)
      .single();

    console.log("[verify-qr-token] user_id:", row.user_id);
    console.log("[verify-qr-token] profile:", JSON.stringify(profile));
    console.log("[verify-qr-token] profileError:", JSON.stringify(profileError));

    return new Response(
      JSON.stringify({ success: true, profile, _debug: { user_id: row.user_id, profileError } }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[verify-qr-token] unexpected error:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Erreur serveur" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
