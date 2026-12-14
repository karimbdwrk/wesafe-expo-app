// Import standard Deno HTTP handler
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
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
      html: `<p>Bonjour ${name || "👤"},<br> Ceci est un email de test depuis Supabase + Resend.</p>`
    })
  });
  const data = await emailRes.json();
  return new Response(JSON.stringify(data), {
    headers: {
      "Content-Type": "application/json"
    }
  });
});
