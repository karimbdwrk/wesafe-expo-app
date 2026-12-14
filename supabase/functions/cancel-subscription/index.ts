import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import Stripe from "npm:stripe";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY"), {
  apiVersion: "2023-10-16"
});
const supabase = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
serve(async (req)=>{
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405
    });
  }
  try {
    const { subscriptionId, cancelImmediately } = await req.json();
    if (!subscriptionId) {
      return new Response("Missing subscriptionId", {
        status: 400
      });
    }
    let canceledSubscription;
    if (cancelImmediately) {
      canceledSubscription = await stripe.subscriptions.cancel(subscriptionId, {
        cancel_at_period_end: true
      });
      console.log(`Abonnement ${subscriptionId} annulé immédiatement.`);
    } else {
      canceledSubscription = await stripe.subscriptions.cancel(subscriptionId);
      console.log(`Abonnement ${subscriptionId} annulé en fin de période.`);
    }
    return new Response(JSON.stringify({
      status: canceledSubscription.status,
      subscriptionId: canceledSubscription.id
    }), {
      headers: {
        "Content-Type": "application/json"
      },
      status: 200
    });
  } catch (error) {
    console.error("Error canceling subscription:", error);
    const errorMessage = error.raw?.message || error.message || "Une erreur inconnue est survenue.";
    return new Response(JSON.stringify({
      error: errorMessage,
      type: error.type,
      code: error.code
    }), {
      status: error.statusCode || 500
    });
  }
});
