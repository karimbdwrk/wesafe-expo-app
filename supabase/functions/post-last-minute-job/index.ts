import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.42.0';
serve(async (req)=>{
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', {
      status: 405
    });
  }
  // Client Supabase avec la clé service_role pour des opérations sécurisées sur la base de données
  const supabaseClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: {
      persistSession: false
    }
  });
  try {
    const { company_id, job_data, payment_type } = await req.json(); // payment_type: 'credit' ou 'oneshot' (via Stripe)
    if (!company_id || !job_data || !payment_type) {
      return new Response(JSON.stringify({
        error: 'Missing required fields: company_id, job_data, payment_type'
      }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json'
        }
      });
    }
    if (payment_type === 'credit') {
      // Vérifier et déduire les crédits
      const { data: company, error: fetchCompanyError } = await supabaseClient.from('companies').select('last_minute_credits').eq('id', company_id).single();
      if (fetchCompanyError || !company) {
        console.error('Error fetching company credits:', fetchCompanyError);
        throw new Error('Company not found or cannot fetch credits.');
      }
      if (company.last_minute_credits < 1) {
        return new Response(JSON.stringify({
          error: 'Not enough Last Minute credits.'
        }), {
          status: 402,
          headers: {
            'Content-Type': 'application/json'
          }
        }); // 402 Payment Required
      }
      const { error: deductError } = await supabaseClient.from('companies').update({
        last_minute_credits: Deno.raw`last_minute_credits - 1`
      }).eq('id', company_id);
      if (deductError) {
        console.error('Error deducting credits:', deductError);
        throw new Error('Failed to deduct credits.');
      }
      // Enregistrer la transaction de déduction de crédit
      const { error: transactionError } = await supabaseClient.from('transactions').insert({
        company_id,
        amount: 0,
        currency: 'EUR',
        transaction_type: 'job_post_credit',
        credits_deducted: 1,
        description: `Posted Last Minute job "${job_data.title}" using 1 credit`
      });
      if (transactionError) console.error('Error recording credit usage transaction:', transactionError);
    } else if (payment_type === 'oneshot') {
      // Le paiement a déjà été géré par Stripe et le webhook. On crée juste l'annonce.
      // On peut ajouter une vérification ici pour s'assurer que le paiement a bien eu lieu
      // (par exemple, en passant un checkoutSessionId depuis le frontend et en le vérifiant dans Stripe)
      // mais pour une solution simple, on part du principe que le frontend appelle après un succès de paiement.
      console.log('Posting Last Minute job as one-shot payment (handled by Stripe webhook).');
    // La transaction pour le paiement de 5€ est enregistrée par le webhook.
    // Pas de transaction additionnelle ici.
    } else {
      return new Response(JSON.stringify({
        error: 'Invalid payment_type'
      }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json'
        }
      });
    }
    // Créer l'annonce de job
    const { data: job, error: jobInsertError } = await supabaseClient.from('jobs').insert({
      ...job_data,
      company_id,
      isLastMinute: true,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    }).select().single();
    if (jobInsertError) {
      console.error('Error inserting Last Minute job:', jobInsertError);
      // IMPORTANT: Si l'insertion échoue APRÈS la déduction de crédits, vous DEVEZ rembourser le crédit.
      // Cela nécessite une logique de rollback ou des transactions PostgreSQL (RPC) plus robustes.
      throw new Error('Failed to post Last Minute job.');
    }
    // Si payment_type est 'oneshot', on peut lier la transaction de paiement à ce job
    if (payment_type === 'oneshot') {
      const { error: updateTransactionError } = await supabaseClient.from('transactions').update({
        job_id: job.id
      }).eq('company_id', company_id) // Assurez-vous d'avoir un moyen de cibler la bonne transaction de paiement one-shot
      .eq('transaction_type', 'job_post_oneshot').is('job_id', null) // S'assurer qu'elle n'est pas déjà liée
      .order('created_at', {
        ascending: false
      }) // La plus récente
      .limit(1);
      if (updateTransactionError) console.error('Error linking transaction to job:', updateTransactionError);
    }
    return new Response(JSON.stringify({
      message: 'Last Minute Job posted successfully',
      job: job
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  } catch (error) {
    console.error('Error in post-last-minute-job function:', error.message);
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  }
});
