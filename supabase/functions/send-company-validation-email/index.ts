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

function buildHtml(companyName: string): string {
  return renderEmail({
    preheader: "Votre compte entreprise est créé : notre équipe le vérifie avant publication des offres.",
    eyebrow: { label: "Compte entreprise", tone: "brand" },
    title: `Bienvenue sur WeSafe, ${companyName}`,
    blocks: [
      paragraph(`Le compte entreprise <strong>${esc(companyName)}</strong> est créé. Notre équipe vérifie chaque entreprise avant qu'elle puisse publier des offres : c'est ce qui garantit la confiance des candidats.`),
      callout("info", "La vérification prend en général 24 à 48 h ouvrées. Vous recevrez un email dès qu'elle sera terminée.", "Compte en cours de validation"),
      heading("En attendant"),
      steps([
        "Vérifiez que votre extrait K-bis est bien envoyé",
        "Complétez la fiche de votre entreprise : logo, description, coordonnées",
        "Préparez votre première offre en brouillon",
      ]),
      button("Ouvrir WeSafe", goLink("accueil")),
    ],
    footerNote: "Vous recevez cet email car vous venez de créer un compte entreprise sur WeSafe.",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { companyName, companyEmail } = await req.json();

    if (!companyEmail || !companyName) {
      return json({ error: "Email et nom de l'entreprise requis" }, 400);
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
        to: [companyEmail],
        subject: "Bienvenue sur WeSafe : votre compte entreprise est en cours de validation",
        html: buildHtml(companyName),
      }),
    });

    if (!emailRes.ok) {
      console.error("Erreur Resend:", await emailRes.text());
      return json({ error: "Erreur lors de l'envoi de l'email" }, 500);
    }

    return json({ success: true, message: "Email de création du compte entreprise envoyé" });
  } catch (error) {
    console.error("Erreur:", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
