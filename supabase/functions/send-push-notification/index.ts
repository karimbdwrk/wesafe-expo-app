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

  // Appelée par le webhook de la table notifications, sans session : on ne
  // fait pas confiance au payload, on relit la notification en base (créée
  // il y a moins de 10 minutes) et on envoie son contenu réel.
  if (!record.id) {
    return new Response("missing notification id", { status: 400 });
  }
  const { data: stored, error: storedError } = await supabase
    .from("notifications")
    .select("id, recipient_id, title, body, type, entity_type, entity_id, metadata, created_at")
    .eq("id", record.id)
    .gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString())
    .maybeSingle();
  if (storedError || !stored) {
    console.warn("⛔ Notification introuvable ou trop ancienne:", record.id);
    return new Response("unknown notification", { status: 403 });
  }
  Object.assign(record, stored);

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

  // Tous les appareils de l'utilisateur (un jeton par appareil)
  const { data: tokenRows, error: tokenError } = await supabase
    .from("push_tokens")
    .select("token")
    .eq("user_id", recipient_id);

  if (tokenError) {
    console.error("❌ Erreur lookup push_tokens:", JSON.stringify(tokenError));
    return new Response("token lookup error", { status: 500 });
  }

  const tokens = [...new Set((tokenRows ?? []).map((r) => r.token).filter(Boolean))];
  if (!tokens.length) {
    console.warn("⚠️ Aucun token trouvé pour user:", recipient_id);
    return new Response("no token found", { status: 200 });
  }

  const data = {
    entity_type: record.entity_type ?? null,
    entity_id: record.entity_id ?? null,
    type: record.type ?? null,
    ...(record.metadata ?? {}),
  };
  // Un message par appareil, envoyés en un seul appel (Expo accepte 100 messages)
  const messages = tokens.map((to) => ({ to, sound: "default", title, body: notifBody, data }));
  console.log(`🚀 Envoi Expo Push à ${messages.length} appareil(s)`);

  const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(messages),
  });

  const expoJson = await expoRes.json();
  console.log("📊 Réponse Expo:", JSON.stringify(expoJson));

  // Jetons d'appareils désinstallés ou déconnectés : on les retire
  const tickets: Array<{ status?: string; message?: string; details?: { error?: string } }> =
    Array.isArray(expoJson?.data) ? expoJson.data : [];
  const deadTokens = tickets
    .map((t, i) => (t?.status === "error" && t.details?.error === "DeviceNotRegistered" ? tokens[i] : null))
    .filter((t): t is string => !!t);
  tickets.forEach((t) => {
    if (t?.status === "error") console.error("❌ Expo error:", t.message);
  });
  if (deadTokens.length) {
    const { error: delError } = await supabase.from("push_tokens").delete().in("token", deadTokens);
    if (delError) console.error("❌ Suppression des jetons invalides:", JSON.stringify(delError));
    else console.log(`🧹 ${deadTokens.length} jeton(s) invalide(s) supprimé(s)`);
  }

  return new Response(JSON.stringify(expoJson), { status: 200 });
});