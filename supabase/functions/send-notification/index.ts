import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(supabaseUrl, serviceRoleKey);

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const {
      recipientId,
      actorId,
      type,
      title,
      body,
      entityType = null,
      entityId = null,
      metadata = null,
    } = await req.json();

    // Session obligatoire : l'appelant ne peut notifier qu'en son nom
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = token ? await supabase.auth.getUser(token) : { data: { user: null } };
    if (!auth?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }
    if (actorId !== auth.user.id) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }

    if (!recipientId || !actorId || !type || !title || !body) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400 },
      );
    }

    // 1️⃣ Insert DB
    const { data: notification, error } = await supabase
      .from("notifications")
      .insert({
        recipient_id: recipientId,
        actor_id: actorId,
        type,
        title,
        body,
        entity_type: entityType,
        entity_id: entityId,
        metadata,
      })
      .select()
      .single();

    if (error) {
      console.error("Insert error:", error);
      throw error;
    }

    // 2️⃣ REALTIME BROADCAST (API CORRECTE)
    const channel = supabase.channel(
      `user:${recipientId}:notifications`,
    );

    await channel.send({
      type: "broadcast",
      event: "new_notification",
      payload: notification,
    });

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200 },
    );
  } catch (error) {
    console.error("send-notification error:", error);
    return new Response(
      JSON.stringify({ error: "Internal Server Error" }),
      { status: 500 },
    );
  }
});