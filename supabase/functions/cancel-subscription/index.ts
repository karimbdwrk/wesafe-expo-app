// Résiliation d'un abonnement Stripe par son titulaire.
// - L'appelant est identifié par son jeton de session et doit être le titulaire
//   de l'abonnement (métadonnées Stripe, client Stripe ou table company_subscriptions,
//   tenue par le webhook du site).
// - Par défaut, la résiliation prend effet en fin de période : l'accès payé
//   reste actif jusqu'à current_period_end, puis le webhook repasse en Standard.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import Stripe from "npm:stripe";
import { getAuthUser, json, restSelect } from "../_shared/guards.ts";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY"), {
  apiVersion: "2023-10-16"
});

/** L'abonnement appartient-il à l'utilisateur (entreprise ou centre, id = auth.users.id) ? */
const ownsSubscription = async (sub: Stripe.Subscription, userId: string) => {
  const meta = sub.metadata ?? {};
  if ([meta.company_id, meta.companyId, meta.center_id].includes(userId)) return true;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  const [byTable, byCompany, byCenter] = await Promise.all([
    restSelect("company_subscriptions", `stripe_subscription_id=eq.${encodeURIComponent(sub.id)}&company_id=eq.${userId}&select=company_id&limit=1`).catch(() => []),
    customerId
      ? restSelect("companies", `id=eq.${userId}&stripe_customer_id=eq.${encodeURIComponent(customerId)}&select=id&limit=1`).catch(() => [])
      : Promise.resolve([]),
    customerId
      ? restSelect("training_center_billing", `center_id=eq.${userId}&stripe_customer_id=eq.${encodeURIComponent(customerId)}&select=center_id&limit=1`).catch(() => [])
      : Promise.resolve([]),
  ]);
  return byTable.length > 0 || byCompany.length > 0 || byCenter.length > 0;
};

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  try {
    const auth = await getAuthUser(req);
    if (!auth) return json({ error: "Non authentifié" }, 401);

    const { subscriptionId, cancelImmediately } = await req.json();
    if (!subscriptionId || typeof subscriptionId !== "string") {
      return json({ error: "Missing subscriptionId" }, 400);
    }

    let sub: Stripe.Subscription;
    try {
      sub = await stripe.subscriptions.retrieve(subscriptionId);
    } catch {
      return json({ error: "Abonnement introuvable" }, 404);
    }
    if (!(await ownsSubscription(sub, auth.id))) {
      return json({ error: "Forbidden" }, 403);
    }

    const result = cancelImmediately
      ? await stripe.subscriptions.cancel(sub.id)
      : await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
    console.log(`Abonnement ${sub.id} résilié ${cancelImmediately ? "immédiatement" : "en fin de période"} par ${auth.id}.`);

    return json({
      status: result.status,
      subscriptionId: result.id,
      cancel_at_period_end: result.cancel_at_period_end,
      current_period_end: result.current_period_end
    });
  } catch (error) {
    console.error("Error canceling subscription:", error);
    const errorMessage = error.raw?.message || error.message || "Une erreur inconnue est survenue.";
    return json({ error: errorMessage, type: error.type, code: error.code }, error.statusCode || 500);
  }
});
