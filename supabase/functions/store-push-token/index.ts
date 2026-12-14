// supabase/functions/store-push-token/index.ts
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const supabase = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
serve(async (req)=>{
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405
    });
  }
  try {
    console.log("📩 Received body:", await req.clone().json());
    const { user_id, company_id, token } = await req.json();
    if (!user_id || !token) {
      return new Response(JSON.stringify({
        error: "Missing user_id, company_id, or token"
      }), {
        status: 400
      });
    }
    // Upsert (insert or update) the token in the push_tokens table
    const { data, error } = await supabase.from("push_tokens").upsert({
      user_id,
      company_id,
      token
    }, {
      onConflict: 'token'
    });
    if (error) {
      console.error("Error storing push token:", error);
      return new Response(JSON.stringify({
        error: error.message
      }), {
        status: 500
      });
    }
    console.log(`Push token stored successfully for user ${user_id}.`);
    return new Response(JSON.stringify({
      message: "Token stored successfully."
    }), {
      status: 200
    });
  } catch (error) {
    console.error("Unexpected error in store-push-token function:", error.message);
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 500
    });
  }
});
