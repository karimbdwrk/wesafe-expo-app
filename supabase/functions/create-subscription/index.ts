// supabase/functions/create-subscription/index.ts
import Stripe from "https://esm.sh/stripe@14";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", {
  apiVersion: "2023-10-16",
});

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);

const PRICE_IDS: Record<string, string> = {
  standard_plus_monthly: Deno.env.get("PRICE_ID_STANDARD_PLUS_MONTHLY") ?? "",
  standard_plus_yearly:  Deno.env.get("PRICE_ID_STANDARD_PLUS_YEARLY") ?? "",
  premium_monthly:       Deno.env.get("PRICE_ID_PREMIUM_MONTHLY") ?? "",
  premium_yearly:        Deno.env.get("PRICE_ID_PREMIUM_YEARLY") ?? "",
};

Deno.serve(async (req) => {
  try {
    const { company_id, email, plan, interval } = await req.json();

    const priceKey = `${plan}_${interval}`;
    const priceId = PRICE_IDS[priceKey];
    if (!priceId) {
      return new Response(JSON.stringify({ error: `Unknown plan: ${priceKey}` }), { status: 400 });
    }

    // 1. Récupérer ou créer le customer Stripe
    const { data: company } = await supabase
      .from("companies")
      .select("stripe_customer_id")
      .eq("id", company_id)
      .single();

    let customerId = company?.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({ email, metadata: { company_id } });
      customerId = customer.id;
      await supabase.from("companies").update({ stripe_customer_id: customerId }).eq("id", company_id);
    }

    // 2. Annuler tout abonnement Stripe actif existant pour ce customer
    const existingSubs = await stripe.subscriptions.list({
      customer: customerId,
      status: "active",
      limit: 10,
    });
    for (const sub of existingSubs.data) {
      await stripe.subscriptions.cancel(sub.id);
      // Mettre à jour le statut dans la table subscriptions
      await supabase
        .from("subscriptions")
        .update({ status: "canceled", canceled_at: new Date().toISOString() })
        .eq("stripe_subscription_id", sub.id);
    }

    // 3. Créer le nouvel abonnement en mode paiement différé (PaymentSheet)
    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: "default_incomplete",
      payment_settings: { save_default_payment_method: "on_subscription" },
      expand: ["latest_invoice.payment_intent"],
    });

    const invoice = subscription.latest_invoice as Stripe.Invoice;
    const paymentIntent = invoice.payment_intent as Stripe.PaymentIntent;

    // 4. Insérer le nouvel abonnement en base
    await supabase.from("subscriptions").insert({
      company_id,
      stripe_subscription_id: subscription.id,
      stripe_customer_id: customerId,
      status: subscription.status,
      plan,
      interval,
      current_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
      current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
    });

    return new Response(
      JSON.stringify({
        clientSecret: paymentIntent.client_secret,
        subscriptionId: subscription.id,
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("create-subscription error:", err);
    return new Response(JSON.stringify({ error: "Subscription creation failed", detail: err.message }), { status: 500 });
  }
});