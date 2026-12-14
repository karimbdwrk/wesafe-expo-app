// supabase/functions/stripe-webhook.ts
// ... (imports remain the same)
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'npm:stripe';
// Initialisation de Stripe
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY'), {
  apiVersion: '2023-10-16',
  typescript: true
});
// Initialisation de Supabase
const supabase = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
// Clé secrète du webhook Stripe
const stripeWebhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
serve(async (req)=>{
  // ... (validation de signature remain the same)
  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    console.error('❌ Signature Stripe manquante dans les headers.');
    return new Response('No Stripe signature found', {
      status: 400
    });
  }
  let event;
  try {
    const body = await req.text();
    if (!stripeWebhookSecret) {
      console.error('❌ STRIPE_WEBHOOK_SECRET n\'est pas défini. La validation du webhook échoue.');
      return new Response('Stripe Webhook Secret not configured.', {
        status: 500
      });
    }
    event = await stripe.webhooks.constructEventAsync(body, signature, stripeWebhookSecret);
  } catch (err) {
    console.error(`❌ Erreur de validation de la signature du webhook: ${err.message}`);
    return new Response(`Webhook Error: ${err.message}`, {
      status: 400
    });
  }
  console.log(`✅ Stripe Webhook triggered, Event Type: ${event.type}`);
  try {
    switch(event.type){
      case 'payment_intent.succeeded':
        {
          const paymentIntent = event.data.object;
          const companyIdFromPiMetadata = paymentIntent.metadata?.company_id;
          const paymentTypeFromPiMetadata = paymentIntent.metadata?.payment_type;
          const amountPaid = paymentIntent.amount;
          const currency = paymentIntent.currency.toUpperCase();
          const paymentIntentId = paymentIntent.id;
          const stripeCustomerId = paymentIntent.customer; // <-- NOUVEAU: Récupérer le stripe_customer_id
          console.log(`Handling payment_intent.succeeded for Payment Intent ID: ${paymentIntentId}`);
          console.log(`  company_id: ${companyIdFromPiMetadata}, payment_type: ${paymentTypeFromPiMetadata}, stripe_customer_id: ${stripeCustomerId}`); // Nouveau log
          if (paymentTypeFromPiMetadata === 'credits_pack' || paymentTypeFromPiMetadata === 'oneshot_ad') {
            if (!companyIdFromPiMetadata) {
              console.warn(`⚠️ payment_intent.succeeded: company_id manquant dans les métadonnées pour PI ID ${paymentIntentId} avec type ${paymentTypeFromPiMetadata}.`);
              return new Response(JSON.stringify({
                error: 'Missing company_id in metadata for this specific payment_intent type.'
              }), {
                status: 400
              });
            }
            if (paymentTypeFromPiMetadata === 'credits_pack') {
              const { error: transactionError } = await supabase.from('transactions').insert({
                company_id: companyIdFromPiMetadata,
                amount: amountPaid / 100,
                currency: currency,
                transaction_type: 'credit_purchase',
                credits_added: 10,
                description: `Achat pack 10 crédits Last Minute (Stripe PI ID: ${paymentIntentId})`,
                event_type: event.type,
                stripe_customer_id: stripeCustomerId
              });
              if (transactionError) {
                console.error('❌ Erreur lors de l\'insertion de la transaction d\'achat de crédits:', transactionError);
              } else {
                console.log('✅ Transaction d\'achat de crédits insérée avec succès.');
              }
            } else if (paymentTypeFromPiMetadata === 'oneshot_ad') {
              const { error: transactionError } = await supabase.from('transactions').insert({
                company_id: companyIdFromPiMetadata,
                amount: amountPaid / 100,
                currency: currency,
                transaction_type: 'job_post_oneshot',
                description: `Paiement unique pour annonce Last Minute (Stripe PI ID: ${paymentIntentId})`,
                event_type: event.type,
                stripe_customer_id: stripeCustomerId
              });
              if (transactionError) {
                console.error('❌ Erreur lors de l\'insertion de la transaction de paiement unique:', transactionError);
              } else {
                console.log('✅ Transaction de paiement unique insérée avec succès.');
              }
            }
          } else if (paymentTypeFromPiMetadata === 'subscription') {
            console.log(`ℹ️ Paiement initial pour abonnement (PI ID: ${paymentIntentId}). L'enregistrement de l'abonnement sera géré par 'customer.subscription.created'.`);
            if (companyIdFromPiMetadata) {
              const { error: transactionError } = await supabase.from('transactions').insert({
                company_id: companyIdFromPiMetadata,
                amount: amountPaid / 100,
                currency: currency,
                transaction_type: 'subscription_initial_payment',
                description: `Paiement initial d'abonnement (Stripe PI ID: ${paymentIntentId})`,
                event_type: event.type,
                stripe_customer_id: stripeCustomerId
              });
              if (transactionError) {
                console.error('❌ Erreur lors de l\'insertion de la transaction initiale d\'abonnement:', transactionError);
              } else {
                console.log('✅ Transaction initiale d\'abonnement insérée avec succès.');
              }
            }
          } else {
            console.log(`ℹ️ Payment Intent non catégorisé (PI ID: ${paymentIntentId}, Type: ${paymentTypeFromPiMetadata || 'N/A'}).`);
          }
          break;
        }
      case 'customer.subscription.created':
        // ... (le reste du code pour customer.subscription.created reste identique)
        {
          const subscription = event.data.object;
          console.log(`Handling customer.subscription.created for Subscription ID: ${subscription.id}`);
          let companyId = null;
          const stripeCustomerId = subscription.customer;
          try {
            const customer = await stripe.customers.retrieve(stripeCustomerId);
            if (customer && !customer.deleted && customer.metadata?.company_id) {
              companyId = customer.metadata.company_id;
              console.log(`Found company_id ${companyId} for Stripe Customer ${stripeCustomerId}.`);
            } else {
              console.warn(`⚠️ customer.subscription.created: company_id manquant dans les métadonnées du client Stripe ${stripeCustomerId}.`);
            }
          } catch (customerErr) {
            console.error(`❌ Erreur lors de la récupération du client Stripe ${stripeCustomerId}: ${customerErr.message}`);
          }
          if (!companyId) {
            console.error('❌ Insertion d\'abonnement annulée: company_id introuvable pour la création de l\'abonnement.');
            return new Response(JSON.stringify({
              error: 'Missing company_id for subscription creation.'
            }), {
              status: 400
            });
          }
          const stripeSubscriptionId = subscription.id;
          const status = subscription.status;
          const stripePriceId = subscription.items.data[0]?.price?.id;
          const productId = subscription.items.data[0]?.price?.product;
          let currentPeriodEndISO = null;
          const today = new Date();
          const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate());
          if (typeof subscription.current_period_end === 'number' && subscription.current_period_end > 0) {
            try {
              currentPeriodEndISO = new Date(subscription.current_period_end * 1000).toISOString();
              console.log(`✅ current_period_end: Utilisation de la valeur valide de Stripe: ${currentPeriodEndISO}`);
            } catch (e) {
              console.error(`❌ Erreur de conversion de current_period_end Stripe (${subscription.current_period_end}): ${e.message}. Fallback sur la date calculée.`);
              currentPeriodEndISO = nextMonth.toISOString();
              console.log(`ℹ️ current_period_end: Calculée localement (Aujourd'hui + 1 mois): ${currentPeriodEndISO}`);
            }
          } else {
            console.warn(`⚠️ current_period_end de Stripe n'est pas valide ou est 0 pour la souscription ${subscription.id}. Utilisation de la date calculée.`);
            currentPeriodEndISO = nextMonth.toISOString();
            console.log(`ℹ️ current_period_end: Calculée localement (Aujourd'hui + 1 mois): ${currentPeriodEndISO}`);
          }
          let planName = 'Unknown Plan';
          if (productId) {
            try {
              const product = await stripe.products.retrieve(productId);
              planName = product.name;
            } catch (productErr) {
              console.error('❌ Erreur lors de la récupération du produit Stripe:', productErr.message);
            }
          }
          const subscriptionDataToInsert = {
            company_id: companyId,
            stripe_customer_id: stripeCustomerId,
            stripe_subscription_id: stripeSubscriptionId,
            status: status,
            current_period_end: currentPeriodEndISO,
            stripe_price_id: stripePriceId,
            product_id: productId,
            plan_name: planName,
            event_type: event.type,
            last_invoice_id: null
          };
          console.log('Attempting to insert subscription with data:', subscriptionDataToInsert);
          const { data: insertedSubscription, error: insertError } = await supabase.from('subscriptions').insert(subscriptionDataToInsert).select();
          if (insertError) {
            console.error('❌ Erreur lors de l\'insertion de l\'abonnement dans la base de données:', insertError);
            console.error('Supabase insert error details:', insertError.details);
            console.error('Supabase insert error message:', insertError.message);
            console.error('Supabase insert error hint:', insertError.hint);
            return new Response(JSON.stringify({
              error: 'Failed to insert subscription into DB.'
            }), {
              status: 500
            });
          } else {
            console.log('✅ Abonnement inséré avec succès dans la base de données:', insertedSubscription);
          }
          break;
        }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        // ... (le reste du code pour customer.subscription.updated/deleted reste identique)
        {
          const stripeSubscriptionObject = event.data.object;
          console.log(`Handling ${event.type} for Subscription ID: ${stripeSubscriptionObject.id}`);
          let finalCurrentPeriodEndISO = null;
          if (typeof stripeSubscriptionObject.current_period_end === 'number' && stripeSubscriptionObject.current_period_end > 0) {
            try {
              finalCurrentPeriodEndISO = new Date(stripeSubscriptionObject.current_period_end * 1000).toISOString();
              console.log(`✅ ${event.type}: current_period_end: Utilisation de la valeur valide de Stripe: ${finalCurrentPeriodEndISO}`);
            } catch (e) {
              console.error(`❌ ${event.type}: Erreur de conversion de current_period_end Stripe (${stripeSubscriptionObject.current_period_end}): ${e.message}. Tentative de récupération depuis la DB.`);
            }
          } else {
            console.warn(`⚠️ ${event.type}: current_period_end de Stripe n'est pas valide ou est 0 pour la souscription ${stripeSubscriptionObject.id}. Tentative de récupération depuis la DB.`);
          }
          if (!finalCurrentPeriodEndISO) {
            try {
              const { data: previousSubscriptionEntry, error: fetchError } = await supabase.from("subscriptions").select("current_period_end").eq("stripe_subscription_id", stripeSubscriptionObject.id).order("created_at", {
                ascending: false
              }).limit(1).maybeSingle();
              if (fetchError) {
                console.error(`❌ ${event.type}: Erreur lors de la récupération de la précédente entrée d'abonnement pour ${stripeSubscriptionObject.id}:`, fetchError);
              } else if (previousSubscriptionEntry && previousSubscriptionEntry.current_period_end) {
                finalCurrentPeriodEndISO = previousSubscriptionEntry.current_period_end;
                console.log(`✅ ${event.type}: current_period_end: Récupérée de la DB précédente: ${finalCurrentPeriodEndISO}`);
              } else {
                console.warn(`⚠️ ${event.type}: Pas de current_period_end précédente trouvée dans la DB pour ${stripeSubscriptionObject.id}. La date sera NULL.`);
              }
            } catch (dbFetchError) {
              console.error(`❌ ${event.type}: Erreur inattendue lors de l'accès à la DB pour current_period_end:`, dbFetchError.message);
            }
          }
          const updateData = {
            event_type: event.type
          };
          if (event.type === 'customer.subscription.deleted') {
            updateData.status = 'canceled';
            updateData.current_period_end = finalCurrentPeriodEndISO;
          } else {
            updateData.status = stripeSubscriptionObject.status;
            updateData.current_period_end = finalCurrentPeriodEndISO;
          }
          const { error: updateError } = await supabase.from('subscriptions').update(updateData).eq('stripe_subscription_id', stripeSubscriptionObject.id);
          if (updateError) {
            console.error(`❌ Erreur lors de la mise à jour de l'abonnement dans la base de données pour ${event.type}:`, updateError);
            console.error('Supabase update error details:', updateError.details);
            console.error('Supabase update error message:', updateError.message);
            console.error('Supabase update error hint:', updateError.hint);
            return new Response(JSON.stringify({
              error: `Failed to update subscription in DB for ${event.type}.`
            }), {
              status: 500
            });
          } else {
            console.log(`✅ Abonnement mis à jour avec succès dans la base de données pour ${event.type}.`);
          }
          break;
        }
      case 'invoice.payment_succeeded':
        // ... (le reste du code pour invoice.payment_succeeded reste identique)
        {
          const invoice = event.data.object;
          console.log(`Handling invoice.payment_succeeded for Invoice ID: ${invoice.id}`);
          const stripeCustomerId = invoice.customer;
          let companyId = null;
          if (stripeCustomerId) {
            try {
              const customer = await stripe.customers.retrieve(stripeCustomerId);
              if (customer && !customer.deleted && customer.metadata?.company_id) {
                companyId = customer.metadata.company_id;
                console.log(`Found company_id ${companyId} for Stripe Customer ${stripeCustomerId} from invoice.`);
              }
            } catch (customerErr) {
              console.error(`❌ Erreur lors de la récupération du client Stripe ${stripeCustomerId} pour la facture: ${customerErr.message}`);
            }
          }
          if (companyId && invoice.subscription && invoice.total) {
            const { error: transactionError } = await supabase.from('transactions').insert({
              company_id: companyId,
              amount: invoice.total / 100,
              currency: invoice.currency.toUpperCase(),
              transaction_type: 'subscription_payment',
              description: `Paiement de facture d'abonnement (Stripe Invoice ID: ${invoice.id})`,
              event_type: event.type,
              stripe_subscription_id: invoice.subscription,
              stripe_invoice_id: invoice.id,
              stripe_customer_id: stripeCustomerId
            });
            if (transactionError) {
              console.error('❌ Erreur lors de l\'insertion de la transaction de facture:', transactionError);
            } else {
              console.log('✅ Transaction de facture insérée avec succès.');
            }
            const { error: updateSubError } = await supabase.from('subscriptions').update({
              last_invoice_id: invoice.id
            }).eq('stripe_subscription_id', invoice.subscription);
            if (updateSubError) {
              console.error('❌ Erreur lors de la mise à jour de last_invoice_id pour l\'abonnement:', updateSubError);
            } else {
              console.log('✅ last_invoice_id de l\'abonnement mis à jour avec succès.');
            }
          } else {
            console.log(`ℹ️ Facture non liée à un abonnement avec company_id ou montant valide: ${invoice.id}`);
          }
          break;
        }
      default:
        console.log(`Unhandled event type ${event.type}. No action taken.`);
    }
    return new Response(JSON.stringify({
      received: true
    }), {
      status: 200
    });
  } catch (err) {
    console.error(`❌ Erreur générale de traitement du webhook: ${err.message}`);
    return new Response(JSON.stringify({
      error: err.message
    }), {
      status: 500
    });
  }
});
