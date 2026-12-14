// supabase/functions/create-stripe-payment.ts

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import Stripe from 'npm:stripe';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') as string, { // Ajout du type assertion
  apiVersion: '2023-10-16'
});

const supabase = createClient(Deno.env.get('SUPABASE_URL') as string, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string); // Ajout des types assertions

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const { company_id, amount_in_cents, payment_type } = await req.json();

    console.log(`ℹ️ Requête reçue: company_id=${company_id}, amount=${amount_in_cents}, type=${payment_type}`);

    if (!company_id || typeof amount_in_cents !== 'number' || amount_in_cents <= 0 || !payment_type) {
      console.error('❌ Paramètres manquants ou invalides:', { company_id, amount_in_cents, payment_type });
      return new Response(JSON.stringify({
        error: 'Missing or invalid fields: company_id, amount_in_cents, payment_type'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let description: string;
    const paymentMetadata = {
      company_id: company_id,
      payment_type: payment_type
    };

    if (payment_type === 'credits_pack') {
      description = `Achat pack crédits Last Minute (${amount_in_cents / 100} EUR)`;
    } else if (payment_type === 'oneshot_ad') {
      description = `Paiement unique annonce Last Minute (${amount_in_cents / 100} EUR)`;
    } else if (payment_type === 'sponsored_job') {
      description = `Sponsoring d'annonce (${amount_in_cents / 100} EUR)`;
    } else if (payment_type === 'last_minute_oneshot') {
      description = `Paiement one-shot annonce Last Minute (${amount_in_cents / 100} EUR)`;
    } else {
      console.error('❌ Type de paiement invalide:', payment_type);
      return new Response(JSON.stringify({
        error: 'Invalid payment_type provided'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let stripeCustomerId: string | null = null;
    let companyEmail: string | null = null;
    let companyName: string | null = null; // <-- NOUVEAU: Pour stocker le nom de la compagnie

    // Récupérer l'ID Stripe Customer, l'email ET le nom de la compagnie
    console.log(`🔍 Recherche des détails de la compagnie (ID: ${company_id}) dans Supabase.`);
    const { data: companyData, error: companyError } = await supabase
      .from('companies')
      .select('stripe_customer_id, email, name') // <-- NOUVEAU: On sélectionne aussi le 'name'
      .eq('id', company_id)
      .single();

    if (companyError && companyError.code !== 'PGRST116') { // PGRST116 = "No rows found" (pas une erreur critique ici si on crée après)
      console.error('❌ Erreur Supabase lors de la récupération des détails de la compagnie:', companyError);
      throw new Error('Failed to fetch company details for payment.');
    }

    stripeCustomerId = companyData?.stripe_customer_id || null;
    companyEmail = companyData?.email || null;
    companyName = companyData?.name || null; // <-- NOUVEAU: Récupération du nom

    if (!companyEmail) { // L'email est essentiel pour Stripe Customer
      console.error(`❌ Email de la compagnie manquant dans Supabase pour l'ID: ${company_id}`);
      return new Response(JSON.stringify({
        error: 'Company email not found in your database. Cannot create/update Stripe customer.'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let customerNeedsUpdate = false;
    let existingStripeCustomer: Stripe.Customer | undefined;

    if (!stripeCustomerId) {
      console.log(`➕ Pas d'ID Stripe Customer pour la compagnie ${company_id}. Création d'un nouveau client Stripe.`);
      const customer = await stripe.customers.create({
        email: companyEmail,
        name: companyName || undefined, // <-- NOUVEAU: Utilise le nom de la compagnie
        metadata: {
          company_id: company_id
        }
      });
      stripeCustomerId = customer.id;
      // Mettre à jour votre table 'companies' avec ce nouvel ID client Stripe
      console.log(`💾 Mise à jour de Supabase avec le nouvel ID Stripe Customer: ${stripeCustomerId}`);
      await supabase.from('companies').update({
        stripe_customer_id: stripeCustomerId
      }).eq('id', company_id);
    } else {
      console.log(`✅ ID Stripe Customer existant trouvé: ${stripeCustomerId}. Vérification de la mise à jour.`);
      try {
        existingStripeCustomer = await stripe.customers.retrieve(stripeCustomerId);
        if (existingStripeCustomer && !existingStripeCustomer.deleted) {
          // Vérifier si l'email ou le nom doivent être mis à jour sur Stripe
          if (existingStripeCustomer.email !== companyEmail || existingStripeCustomer.name !== companyName) {
            customerNeedsUpdate = true;
          }
        } else {
          // Si le client Stripe n'existe pas ou a été supprimé malgré l'ID en DB
          console.warn(`⚠️ Client Stripe ${stripeCustomerId} introuvable ou supprimé. Création d'un nouveau.`);
          const customer = await stripe.customers.create({
            email: companyEmail,
            name: companyName || undefined, // <-- Utilise le nom de la compagnie
            metadata: {
              company_id: company_id
            }
          });
          stripeCustomerId = customer.id;
          // Mettre à jour votre table 'companies' avec ce nouvel ID client Stripe
          console.log(`💾 Mise à jour de Supabase avec le nouvel ID Stripe Customer (après recréation): ${stripeCustomerId}`);
          await supabase.from('companies').update({
            stripe_customer_id: stripeCustomerId
          }).eq('id', company_id);
          customerNeedsUpdate = false; // Pas besoin de mise à jour supplémentaire car c'est un nouveau
        }
      } catch (retrieveError: any) {
        // L'ID pourrait être invalide ou non existant
        console.warn(`⚠️ Erreur lors de la récupération du client Stripe ${stripeCustomerId}: ${retrieveError.message}. Création d'un nouveau.`);
        const customer = await stripe.customers.create({
          email: companyEmail,
          name: companyName || undefined, // <-- Utilise le nom de la compagnie
          metadata: {
            company_id: company_id
          }
        });
        stripeCustomerId = customer.id;
        // Mettre à jour votre table 'companies' avec ce nouvel ID client Stripe
        console.log(`💾 Mise à jour de Supabase avec le nouvel ID Stripe Customer (après erreur de récupération): ${stripeCustomerId}`);
        await supabase.from('companies').update({
          stripe_customer_id: stripeCustomerId
        }).eq('id', company_id);
        customerNeedsUpdate = false;
      }
    }

    if (customerNeedsUpdate && stripeCustomerId) {
      console.log(`🔄 Mise à jour du client Stripe ${stripeCustomerId} avec l'email et/ou le nom.`);
      try {
        await stripe.customers.update(stripeCustomerId, {
          email: companyEmail,
          name: companyName || undefined, // <-- Met à jour le nom
        });
        console.log(`✅ Client Stripe ${stripeCustomerId} mis à jour.`);
      } catch (updateError: any) {
        console.warn(`⚠️ Impossible de mettre à jour le client Stripe ${stripeCustomerId} : ${updateError.message}. Le paiement va continuer.`);
      }
    }

    // Création du Payment Intent
    console.log(`📦 Création du Payment Intent pour le client ${stripeCustomerId}.`);
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount_in_cents,
      currency: 'eur',
      customer: stripeCustomerId,
      setup_future_usage: 'off_session', // Utile pour les abonnements futurs, même pour des achats uniques
      description: description,
      metadata: paymentMetadata,
      automatic_payment_methods: {
        enabled: true
      }
    });

    // Création de la clé éphémère (nécessaire pour certains SDK frontend, comme React Native Stripe)
    console.log(`🔑 Création de la clé éphémère pour le client ${stripeCustomerId}.`);
    const ephemeralKey = await stripe.ephemeralKeys.create({
      customer: stripeCustomerId
    }, {
      apiVersion: '2023-10-16'
    });

    console.log('✅ Payment Intent et clé éphémère créés avec succès.');

    return new Response(JSON.stringify({
      paymentIntentClientSecret: paymentIntent.client_secret,
      ephemeralKeySecret: ephemeralKey.secret,
      customerId: stripeCustomerId,
      publishableKey: Deno.env.get('STRIPE_PUBLISHABLE_KEY') // Assure-toi que cette variable est définie dans Supabase
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('❌ Erreur inattendue dans create-stripe-payment:', error.message);
    if (error.raw) {
      console.error('Détails de l\'erreur Stripe API:', error.raw);
    }
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
});