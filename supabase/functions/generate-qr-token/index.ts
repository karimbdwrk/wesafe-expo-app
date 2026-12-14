// supabase/functions/generate-qr-token/index.ts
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
    // Récupérer le JWT depuis le header Authorization
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Non authentifié" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    const jwt = authHeader.replace("Bearer ", "");

    // Vérifier le JWT et récupérer l'utilisateur
    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(jwt);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: "Token invalide" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const profileId = user.id;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    // Supprimer les anciens tokens non expirés pour ce profil
    await supabase
      .from("qr_tokens")
      .delete()
      .eq("user_id", profileId);

    // Générer un token unique
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 1000).toISOString(); // 30 secondes

    // Insérer en base
    const { error: insertError } = await supabase
      .from("qr_tokens")
      .insert({ user_id: profileId, token, expires_at: expiresAt });

    if (insertError) {
      console.error("[generate-qr-token] INSERT FAILED:", JSON.stringify(insertError));
      return new Response(
        JSON.stringify({ success: false, error: "Erreur insert", detail: insertError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true, token }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[generate-qr-token] unexpected error:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Erreur serveur" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
