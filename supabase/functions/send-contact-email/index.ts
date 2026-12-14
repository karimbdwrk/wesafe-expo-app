import { callout, details, esc, heading, note, paragraph, renderEmail } from "../_shared/email.ts";
import { minutesAgo, restInsert, restSelect } from "../_shared/guards.ts";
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
// Limites anti-abus (formulaire public) :
// - messages transmis à la boîte de contact : 5 par adresse et par heure
// - accusé de réception : 1 par adresse et par 24 h, 30 par heure au total
const MAX_ADMIN_PER_EMAIL_HOUR = 5;
const MAX_ACK_PER_EMAIL_DAY = 1;
const MAX_ACK_PER_HOUR = 30;

/** Nombre d'envois journalisés depuis `minutes`, ou null si le journal est illisible. */
const countSent = async (kind: "admin" | "ack", minutes: number, email?: string) => {
  try {
    const byEmail = email ? `&email=eq.${encodeURIComponent(email)}` : "";
    const rows = await restSelect("contact_email_log", `kind=eq.${kind}${byEmail}&sent_at=gte.${encodeURIComponent(minutesAgo(minutes))}&select=id&limit=100`);
    return rows.length;
  } catch (e) {
    console.error("Journal contact_email_log illisible :", e);
    return null;
  }
};

const logSent = async (kind: "admin" | "ack", email: string) => {
  try {
    await restInsert("contact_email_log", { kind, email });
  } catch (e) {
    console.error("Journal contact_email_log : écriture impossible :", e);
  }
};

/** Accusé de réception au texte fixe : rien de ce qu'a saisi l'expéditeur n'y figure. */
const ACK_HTML = renderEmail({
  preheader: "Nous avons bien reçu votre message.",
  eyebrow: { label: "Contact", tone: "info" },
  title: "Message bien reçu",
  blocks: [
    paragraph("Bonjour,"),
    paragraph("Merci d'avoir contacté WeSafe. Nous avons bien reçu votre message et nous vous répondrons sous 48 heures ouvrées, à cette adresse email."),
    note("Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement cet email : aucune action n'est nécessaire."),
  ],
  footerNote: "Cet email confirme la réception d'un message envoyé depuis le formulaire de contact WeSafe.",
  transactional: true,
});
const ACK_TEXT = `Bonjour,

Merci d'avoir contacté WeSafe. Nous avons bien reçu votre message et nous vous répondrons sous 48 heures ouvrées, à cette adresse email.

Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement cet email : aucune action n'est nécessaire.

L'équipe WeSafe`;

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

    // 2 ter. Limite par expéditeur (journal indisponible : on laisse passer le message admin)
    const sender = String(email).trim().toLowerCase();
    const adminCount = await countSent("admin", 60, sender);
    if (adminCount !== null && adminCount >= MAX_ADMIN_PER_EMAIL_HOUR) {
      return new Response(JSON.stringify({ error: "Too many messages, try again later." }), {
        status: 429,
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
    await logSent("admin", sender);

    // 6. Accusé de réception à l'expéditeur, seulement si le journal confirme les limites
    const [ackForEmail, ackTotal] = await Promise.all([
      countSent("ack", 24 * 60, sender),
      countSent("ack", 60),
    ]);
    let acknowledged = false;
    if (ackForEmail !== null && ackTotal !== null && ackForEmail < MAX_ACK_PER_EMAIL_DAY && ackTotal < MAX_ACK_PER_HOUR) {
      const { error: ackError } = await resend.emails.send({
        from: FROM_EMAIL,
        to: sender,
        subject: "Nous avons bien reçu votre message",
        html: ACK_HTML,
        text: ACK_TEXT,
        reply_to: ADMIN_EMAIL
      });
      if (ackError) console.error("Accusé de réception non envoyé :", ackError);
      else {
        acknowledged = true;
        await logSent("ack", sender);
      }
    }
    return new Response(JSON.stringify({
      message: "Email sent successfully",
      data: resendData,
      acknowledged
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
