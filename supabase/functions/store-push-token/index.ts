// supabase/functions/store-push-token/index.ts
// Enregistre le token Expo de l'appareil pour l'utilisateur de la session.
// L'identité vient du jeton de session, jamais du corps de la requête :
// sinon n'importe qui pourrait recevoir les notifications d'un autre compte.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAuthUser, json } from "../_shared/guards.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  try {
    const auth = await getAuthUser(req);
    if (!auth) return json({ error: "Non authentifié" }, 401);

    const { user_id, company_id, token } = await req.json();
    if (!token || typeof token !== "string" || token.length > 200) {
      return json({ error: "Missing token" }, 400);
    }
    if (user_id && user_id !== auth.id) {
      return json({ error: "Forbidden" }, 403);
    }
    // companies.id = auth.users.id : une entreprise ne peut être que celle du compte
    const ownCompanyId = company_id && company_id === auth.id ? auth.id : null;

    const { error } = await supabase.from("push_tokens").upsert(
      { user_id: auth.id, company_id: ownCompanyId, token },
      { onConflict: "token" },
    );
    if (error) {
      console.error("Error storing push token:", error);
      return json({ error: error.message }, 500);
    }
    return json({ message: "Token stored successfully." });
  } catch (error) {
    console.error("Unexpected error in store-push-token function:", error.message);
    return json({ error: error.message }, 500);
  }
});
