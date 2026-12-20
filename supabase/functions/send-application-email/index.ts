import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { Resend } from 'https://esm.sh/resend@1.1.0';
import { minutesAgo, restSelect, userIdByEmail } from '../_shared/guards.ts';
import { button, goLink, details, esc, note, paragraph, renderEmail, emailOptedOut } from '../_shared/email.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
if (!RESEND_API_KEY) {
  throw new Error('RESEND_API_KEY is not set');
}

const resend = new Resend(RESEND_API_KEY);

function buildHtml(
  applicantName: string,
  applicantEmail: string,
  offerTitle: string,
  companyName: string,
  applicationId: string,
): string {
  return renderEmail({
    preheader: `${applicantName} a postulé à « ${offerTitle} »`,
    eyebrow: { label: 'Nouvelle candidature', tone: 'brand' },
    title: 'Un candidat a postulé à votre offre',
    blocks: [
      paragraph(`Bonjour ${esc(companyName)},`),
      paragraph('Un candidat vient de postuler à l\'une de vos offres sur WeSafe. Consultez son profil et ses documents vérifiés dans l\'application.'),
      details([
        ['Offre', offerTitle],
        ['Candidat', applicantName],
        ['Email', applicantEmail],
      ]),
      button('Voir la candidature', goLink(`candidature/${applicationId}`)),
      note('Sélectionnez, refusez ou échangez avec le candidat depuis l\'app WeSafe ou votre espace sur le site.'),
    ],
    footerNote: 'Vous recevez cet email car un candidat a postulé à l\'une de vos offres sur WeSafe.',
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const { applicantName, applicantEmail, offerTitle, companyEmail, companyName } =
      await req.json();

    if (!applicantName || !applicantEmail || !offerTitle || !companyEmail || !companyName) {
      return new Response(
        JSON.stringify({
          error: 'Missing required fields: applicantName, applicantEmail, offerTitle, companyEmail, companyName',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // Appelable sans session (anciennes versions de l'app) : on n'envoie que
    // si une candidature de ce candidat vers cette entreprise vient d'être créée.
    const [companyId, candidateId] = await Promise.all([
      userIdByEmail(companyEmail),
      userIdByEmail(applicantEmail),
    ]);
    const recent = companyId && candidateId
      ? await restSelect(
          'applications',
          `candidate_id=eq.${candidateId}&company_id=eq.${companyId}&updated_at=gte.${encodeURIComponent(minutesAgo(30))}&select=id&limit=1`,
        )
      : [];
    if (!recent.length) {
      console.warn('send-application-email : aucune candidature récente correspondante, envoi refusé');
      return new Response(JSON.stringify({ error: 'Candidature introuvable' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Le destinataire a coupé les emails (Paramètres > Notifications)
    if (await emailOptedOut(companyEmail)) {
      return new Response(JSON.stringify({ success: true, skipped: "opted-out" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data, error } = await resend.emails.send({
      from: 'WeSafe <noreply@wesafeapp.fr>',
      to: [companyEmail],
      subject: `Nouvelle candidature pour : ${offerTitle}`,
      html: buildHtml(applicantName, applicantEmail, offerTitle, companyName, String(recent[0].id)),
    });

    if (error) {
      console.error('Erreur Resend :', error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    console.log('Email de candidature envoyé :', data);
    return new Response(JSON.stringify({ message: 'Email sent successfully', data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Erreur inattendue :', error);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
