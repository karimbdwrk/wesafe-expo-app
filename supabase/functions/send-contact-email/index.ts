import { callout, details, esc, heading, note, renderEmail } from "../_shared/email.ts";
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
    // 2 bis. Formulaire public : formats et longueurs bornés (anti-abus)
    const tooLong = String(name).length > 120 || String(email).length > 254 || String(subject).length > 200
      || String(message).length > 5000 || (phone && String(phone).length > 30);
    if (tooLong || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
      return new Response(JSON.stringify({ error: "Invalid fields." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 3. Initialisation de l'instance Resend (avec la clé de l'environnement ou en dur pour le test)
    const resend = new Resend(RESEND_API_KEY);
    // 4. Préparation du contenu de l'email (HTML et texte brut)
    const sentAt = new Date(created_at || Date.now()).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const emailHtmlContent = renderEmail({
      preheader: `${name} : ${subject}`,
      eyebrow: { label: 'Message de contact', tone: 'info' },
      title: String(subject),
      blocks: [
        details([
          ['De', name],
          ['Email', email],
          ['Téléphone', phone],
          ['Type', is_company ? 'Entreprise' : is_profile ? 'Particulier' : 'Non spécifié'],
          ['Envoyé le', sentAt],
          ['ID utilisateur', user_id],
          ['ID message', contact_message_id],
        ]),
        heading('Message'),
        callout('brand', esc(message).replace(/\n/g, '<br />')),
        note('Répondez directement à cet email : la réponse part vers l\'expéditeur.'),
      ],
      footerNote: 'Message envoyé depuis le formulaire de contact WeSafe.',
      transactional: true,
    });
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
