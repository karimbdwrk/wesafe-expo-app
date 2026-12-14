// supabase/functions/on_signup/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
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
        subject: "Bienvenue sur WeSafe App 👋",
        html: `
          <h1>Bienvenue !</h1>
          <p>Merci de t’être inscrit sur notre plateforme.</p>
        `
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
