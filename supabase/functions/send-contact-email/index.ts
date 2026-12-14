import { serve } from "https://deno.land/std@0.224.0/http/server.ts"; // Version Deno standard plus récente
import { Resend } from "npm:resend"; // Utilise l'SDK Resend pour Deno/Node.js
// Initialisation de Resend avec ta clé API.
// IMPORTANT : La clé API Resend doit être stockée en tant que SECRET dans Supabase,
// et non en dur dans le code pour la production.
// Cependant, pour cet exemple, je vais utiliser celle que tu as fournie, mais je te recommande FORTEMENT
// de la déplacer dans un secret d'environnement Supabase (Deno.env.get("RESEND_API_KEY"))
// pour toute utilisation en production.
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY"); // Préfère le secret env
const FROM_EMAIL = "noreply@wesafeapp.fr"; // Doit être une adresse d'expédition vérifiée dans Resend
const ADMIN_EMAIL = "info.wesafeapp@gmail.com"; // REMPLACE CETTE ADRESSE par l'email où tu veux recevoir les messages de contact
const LOGO_URL = "https://wesafeapp.fr/wesafe-recruitment-logo.svg";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
serve(async (req)=>{
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders
    });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: corsHeaders
    });
  }
  try {
    // 1. Récupération des données du corps de la requête
    const { name, email, phone, subject, message, user_id, is_company, is_profile, contact_message_id, created_at// Le timestamp de création (optionnel)
     } = await req.json();
    // 2. Validation basique des données
    if (!name || !email || !subject || !message) {
      return new Response(JSON.stringify({
        error: "Missing required fields: name, email, subject, message."
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    // 3. Initialisation de l'instance Resend (avec la clé de l'environnement ou en dur pour le test)
    const resend = new Resend(RESEND_API_KEY);
    // 4. Préparation du contenu de l'email (HTML et texte brut)
    const emailHtmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
          <style>
              body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
              .container { max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 8px; background-color: #fff; }
              .logo { display: block; margin: 0 0 20px; max-width: 160px; height: auto; }
              h1 { color: #3498db; }
              p { margin-bottom: 10px; }
              strong { color: #555; }
              .message-box { background-color: #f9f9f9; border-left: 4px solid #3498db; padding: 15px; margin: 15px 0; white-space: pre-wrap; word-wrap: break-word; }
              .footer { font-size: 0.9em; color: #777; margin-top: 20px; border-top: 1px solid #eee; padding-top: 10px; }
          </style>
      </head>
      <body>
          <div class="container">
              <img src="${LOGO_URL}" alt="WeSafe" class="logo" />
              <h1>Nouveau message de contact via WeSafeApp</h1>
              <p>Vous avez reçu un nouveau message via le formulaire de contact de votre application.</p>
              <p><strong>De :</strong> ${name}</p>
              <p><strong>Email :</strong> <a href="mailto:${email}">${email}</a></p>
              ${phone ? `<p><strong>Téléphone :</strong> ${phone}</p>` : ''}
              <p><strong>Sujet :</strong> ${subject}</p>
              <p><strong>Type d'expéditeur :</strong> ${is_company ? 'Entreprise' : is_profile ? 'Particulier' : 'Non spécifié'}</p>
              ${user_id ? `<p><strong>ID Utilisateur (Supabase) :</strong> ${user_id}</p>` : ''}
              ${contact_message_id ? `<p><strong>ID Message (DB) :</strong> ${contact_message_id}</p>` : ''}
              <p><strong>Envoyé le :</strong> ${new Date(created_at || Date.now()).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })}</p>

              <h3>Message :</h3>
              <div class="message-box">
                  ${message}
              </div>

              <div class="footer">
                  <p>Ceci est un email automatique depuis votre application WeSafeApp.</p>
                  <p>Ne répondez pas directement à cet email pour contacter l'expéditeur.</p>
              </div>
          </div>
      </body>
      </html>
    `;
    const emailTextContent = `
      Nouveau message de contact via WeSafeApp :
      ------------------------------------------
      De : ${name}
      Email : ${email}
      ${phone ? `Téléphone : ${phone}\n` : ''}
      Sujet : ${subject}
      Type d'expéditeur : ${is_company ? 'Entreprise' : is_profile ? 'Particulier' : 'Non spécifié'}
      ${user_id ? `ID Utilisateur (Supabase) : ${user_id}\n` : ''}
      ${contact_message_id ? `ID Message (DB) : ${contact_message_id}\n` : ''}
      Envoyé le : ${new Date(created_at || Date.now()).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })}

      Message :
      ${message}

      ------------------------------------------
      Ceci est un email automatique depuis votre application WeSafeApp.
      Ne répondez pas directement à cet email pour contacter l'expéditeur.
    `;
    // 5. Envoi de l'email via Resend
    const { data: resendData, error: resendError } = await resend.emails.send({
      from: FROM_EMAIL,
      to: ADMIN_EMAIL,
      subject: `[WeSafeApp Contact] ${subject} (De: ${name})`,
      html: emailHtmlContent,
      text: emailTextContent,
      reply_to: email
    });
    if (resendError) {
      console.error("Error sending email with Resend:", resendError);
      return new Response(JSON.stringify({
        error: resendError.message || "Failed to send email."
      }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    console.log("Email sent successfully:", resendData);
    return new Response(JSON.stringify({
      message: "Email sent successfully",
      data: resendData
    }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  } catch (error) {
    console.error("Unexpected error in send-contact-email function:", error.message);
    return new Response(JSON.stringify({
      error: error.message || "An unexpected error occurred."
    }), {
      status: 500,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  }
});
