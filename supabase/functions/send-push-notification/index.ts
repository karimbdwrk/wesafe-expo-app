import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushDisabled } from "../_shared/preferences.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

serve(async (req) => {
  const body = await req.json();
  console.log("📥 Payload reçu:", JSON.stringify(body));

  const record = body.record;
  if (!record) {
    console.error("❌ Pas de 'record' dans le payload");
    return new Response("missing record", { status: 400 });
  }

  const { recipient_id, title, body: notifBody } = record;
  console.log("👤 recipient_id:", recipient_id);
  console.log("📌 title:", title);
  console.log("📝 body:", notifBody);

  if (!recipient_id) {
    console.warn("⚠️ recipient_id manquant, on skip");
    return new Response("no recipient_id", { status: 200 });
  }

  // Le destinataire a coupé les push (Paramètres > Notifications)
  if (await pushDisabled(recipient_id)) {
    console.log("🔕 Push désactivées par l'utilisateur:", recipient_id);
    return new Response("push disabled by user", { status: 200 });
  }

  // Chercher le token
  const { data: tokenRow, error: tokenError } = await supabase
    .from("push_tokens")
    .select("token")
    .eq("user_id", recipient_id)
    .single();

  if (tokenError) {
    console.error("❌ Erreur lookup push_tokens:", JSON.stringify(tokenError));
    return new Response("token lookup error", { status: 500 });
  }

  if (!tokenRow?.token) {
    console.warn("⚠️ Aucun token trouvé pour user:", recipient_id);
    return new Response("no token found", { status: 200 });
  }

  console.log("🔑 Token trouvé:", tokenRow.token);

  // Envoyer via Expo Push API
const expoPayload = {
    to: tokenRow.token,
    title,
    body: notifBody,
    data: {
        entity_type: record.entity_type ?? null,
        entity_id: record.entity_id ?? null,
        type: record.type ?? null,
        ...(record.metadata ?? {}),
    },
};
  console.log("🚀 Envoi Expo Push:", JSON.stringify(expoPayload));

  const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(expoPayload),
  });

  const expoJson = await expoRes.json();
  console.log("📊 Réponse Expo:", JSON.stringify(expoJson));

  if (expoJson?.data?.status === "error") {
    console.error("❌ Expo error:", expoJson.data.message);
  } else {
    console.log("✅ Push envoyé avec succès");
  }

  return new Response(JSON.stringify(expoJson), { status: 200 });
});