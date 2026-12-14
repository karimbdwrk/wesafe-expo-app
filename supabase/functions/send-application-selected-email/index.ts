import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@1.1.0";
import { APP_LINK, button, details, esc, note, paragraph, renderEmail, emailOptedOut } from "../_shared/email.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
if (!RESEND_API_KEY) {
  throw new Error("RESEND_API_KEY is not set");
}

const resend = new Resend(RESEND_API_KEY);

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const {
      candidateName,
      candidateEmail,
      offerTitle,
      companyName,
    } = await req.json();

    console.log(candidateName, candidateEmail, offerTitle,companyName)

    if (!candidateName || !candidateEmail || !offerTitle || !companyName) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Le destinataire a coupé les emails (Paramètres > Notifications)
    if (await emailOptedOut(candidateEmail)) {
      return new Response(JSON.stringify({ success: true, skipped: "opted-out" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data, error } = await resend.emails.send({
      from: "Notifications <onboarding@wesafeapp.fr>",
      to: [candidateEmail],
      subject: `Votre candidature a été sélectionnée 🎉`,
      html: renderEmail({
        preheader: `${companyName} souhaite poursuivre avec vous pour « ${offerTitle} »`,
        eyebrow: { label: 'Candidature sélectionnée', tone: 'success' },
        title: `Bonne nouvelle, ${candidateName}`,
        blocks: [
          paragraph(`Votre candidature a été <strong>sélectionnée</strong> par <strong>${esc(companyName)}</strong>. Le recruteur souhaite poursuivre le processus avec vous.`),
          details([
            ['Offre', offerTitle],
            ['Entreprise', companyName],
          ]),
          button('Voir les prochaines étapes', APP_LINK),
          note('Gardez un œil sur vos notifications : le recruteur peut vous écrire ou vous envoyer un contrat à signer dans l\'app.'),
        ],
        footerNote: 'Vous recevez cet email car vous avez postulé à une offre sur WeSafe.',
      }),
    });

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ message: "Email sent", data }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Internal Server Error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
