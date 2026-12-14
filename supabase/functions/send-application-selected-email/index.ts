import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@1.1.0";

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

    const { data, error } = await resend.emails.send({
      from: "Notifications <onboarding@wesafeapp.fr>",
      to: [candidateEmail],
      subject: `Votre candidature a été sélectionnée 🎉`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: Arial, sans-serif; color: #333;">
            <div style="max-width:600px;margin:auto;padding:20px;border:1px solid #ddd;border-radius:8px;">
              <h2 style="color:#16a34a;">Bonne nouvelle ${candidateName} 🎉</h2>
              <p>
                Votre candidature pour le poste :
                <strong>${offerTitle}</strong>
                a été sélectionnée par <strong>${companyName}</strong>.
              </p>
              <p>
                Le recruteur souhaite poursuivre le processus avec vous.
                Connectez-vous à l’application pour consulter les prochaines étapes.
              </p>
              <p style="margin-top:20px;">
                À très bientôt,<br />
                L’équipe WeSafe
              </p>
              <hr />
              <p style="font-size:12px;color:#777;">
                Ceci est un e-mail automatique, merci de ne pas y répondre.
              </p>
            </div>
          </body>
        </html>
      `,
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
