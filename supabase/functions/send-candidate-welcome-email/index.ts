import { goLink, button, callout, esc, heading, paragraph, renderEmail, steps } from "../_shared/email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function buildHtml(firstName: string): string {
  return renderEmail({
    preheader: "Votre compte candidat est créé : faites vérifier votre profil pour postuler.",
    eyebrow: { label: "Bienvenue", tone: "brand" },
    title: `Bienvenue sur WeSafe, ${firstName}`,
    blocks: [
      paragraph("Votre compte candidat est créé. Vous pouvez dès maintenant consulter les offres de missions en sécurité privée et les formations près de chez vous."),
      callout("info", "Notre équipe vérifie chaque profil avant qu'il puisse postuler. C'est ce qui rassure les recruteurs et accélère votre embauche.", "Votre profil est en cours de validation"),
      heading("Pour accélérer la validation"),
      steps([
        "Ajoutez une photo de profil : c'est la première chose que voient les recruteurs",
        "Ajoutez votre pièce d'identité (CNI ou passeport)",
        "Ajoutez votre justificatif de sécurité sociale",
        "Ajoutez votre carte professionnelle CNAPS, vos diplômes et certifications",
        "Créez votre signature manuscrite dans l'app WeSafe (Mon compte, puis Signature) : elle sert à signer vos contrats",
      ]),
      button("Compléter mon profil", goLink("profil")),
    ],
    footerNote: "Vous recevez cet email car vous venez de créer un compte candidat sur WeSafe.",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { firstName, candidateEmail } = await req.json();

    if (!candidateEmail || !firstName) {
      return json({ error: "Email et prénom du candidat requis" }, 400);
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [candidateEmail],
        subject: "Bienvenue sur WeSafe : votre compte candidat est créé",
        html: buildHtml(firstName),
      }),
    });

    if (!emailRes.ok) {
      console.error("Erreur Resend:", await emailRes.text());
      return json({ error: "Erreur lors de l'envoi de l'email" }, 500);
    }

    return json({ success: true, message: "Email de bienvenue candidat envoyé avec succès" });
  } catch (error) {
    console.error("Erreur:", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
