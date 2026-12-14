import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { APP_LINK, button, paragraph, renderEmail } from "../_shared/email.ts";
serve(async (req)=>{
  const payload = await req.json();
  // Access new user's email
  const email = payload.record.email;
  // Call email provider (SendGrid/Resend/etc)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: "WeSafe <hello@wesafeapp.fr>",
      to: email,
      subject: "Bienvenue !",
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
  return new Response(JSON.stringify({
    status: "email sent"
  }), {
    headers: {
      "Content-Type": "application/json"
    }
  });
});
