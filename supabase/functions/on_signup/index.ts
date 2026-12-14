// supabase/functions/on_signup/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { APP_LINK, button, paragraph, renderEmail } from "../_shared/email.ts";
serve(async (req)=>{
  try {
    const { record } = await req.json();
    const email = record.email;
    if (!email) {
      console.error("Email manquant");
      return new Response("No email provided", {
        status: 400
      });
    }
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: "WeSafe App <noreply@wesafeapp.fr>",
        to: [
          email
        ],
        subject: "Bienvenue sur WeSafe",
        html: renderEmail({
        preheader: "Votre compte WeSafe est créé.",
        eyebrow: { label: "Bienvenue", tone: "brand" },
        title: "Bienvenue sur WeSafe",
        blocks: [
          paragraph("Merci de votre inscription sur WeSafe Recruitment, la plateforme de l'emploi et de la formation en sécurité privée."),
          paragraph("Finalisez votre compte dans l'app pour accéder aux offres, aux formations et à votre espace."),
          button("Ouvrir WeSafe", APP_LINK),
        ],
      })
      })
    });
    if (!resendRes.ok) {
      const errText = await resendRes.text();
      console.error("Erreur Resend:", errText);
      return new Response("Failed to send email", {
        status: 500
      });
    }
    return new Response("Email sent", {
      status: 200
    });
  } catch (error) {
    console.error("Erreur Edge:", error);
    return new Response("Internal error", {
      status: 500
    });
  }
});
