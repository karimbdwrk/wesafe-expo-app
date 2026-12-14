// Import standard Deno HTTP handler
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { APP_LINK, button, esc, paragraph, renderEmail } from "../_shared/email.ts";
// Chargement de la clé Resend (depuis les variables d'env Supabase)
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const FROM_EMAIL = "noreply@wesafeapp.fr"; // doit être validé dans Resend
serve(async (req)=>{
  const { to, name } = await req.json();
  const emailRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to,
      subject: "Test d'envoi d'email via Resend 🎉",
      html: renderEmail({
        eyebrow: { label: "Test", tone: "info" },
        title: "Email de test",
        blocks: [
          paragraph(name ? `Bonjour ${esc(name)},` : "Bonjour,"),
          paragraph("Ceci est un email de test envoyé depuis Supabase et Resend, avec le gabarit WeSafe."),
          button("Ouvrir WeSafe", APP_LINK),
        ],
        transactional: true,
      })
    })
  });
  const data = await emailRes.json();
  return new Response(JSON.stringify(data), {
    headers: {
      "Content-Type": "application/json"
    }
  });
});
