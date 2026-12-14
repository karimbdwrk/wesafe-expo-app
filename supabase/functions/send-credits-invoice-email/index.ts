import { APP_LINK, button, callout, details, esc, note, paragraph, renderEmail } from "../_shared/email.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ─── Types ─────────────────────────────────────────────────────────────────────

interface Payload {
  firstName: string;
  email: string;
  companyName: string;
  quantity: number;      // ex: 10
  unitPrice: number;     // ex: 3  (€)
  totalAmount: number;   // ex: 30 (€)
  purchaseDate?: string; // ISO date (optionnel, fallback = now)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const months = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
  ];
  return `${d.getDate()}\u00a0${months[d.getMonth()]}\u00a0${d.getFullYear()}`;
}

function formatPrice(n: number): string {
  return n % 1 === 0 ? `${n}\u00a0€` : `${n.toFixed(2)}\u00a0€`;
}

// ─── HTML (gabarit commun) ────────────────────────────────────────────────────

function buildHtml(p: Payload): string {
  const { firstName, companyName, quantity, unitPrice, totalAmount, purchaseDate } = p;
  const dateStr = formatDate(purchaseDate);
  const savings = (5 - unitPrice) * quantity;

  return renderEmail({
    preheader: `${quantity} crédits Last Minute ajoutés à votre compte.`,
    eyebrow: { label: "Achat confirmé", tone: "success" },
    title: `${quantity} crédits Last Minute ajoutés`,
    blocks: [
      paragraph(`Bonjour ${esc(firstName || companyName)},`),
      paragraph(`Votre achat est confirmé. Vos <strong>${esc(quantity)} crédits Last Minute</strong> sont disponibles dès maintenant : chaque annonce Last Minute en utilise un.`),
      details([
        ["Article", `Pack de ${quantity} crédits Last Minute`],
        ["Prix unitaire", `${formatPrice(unitPrice)} / crédit`],
        ["Total payé", formatPrice(totalAmount)],
        ["Date", dateStr],
        ["Entreprise", companyName],
      ]),
      savings > 0 ? callout("success", `Vous économisez <strong>${esc(formatPrice(savings))}</strong> par rapport à l'achat à l'unité.`) : "",
      button("Publier une annonce Last Minute", APP_LINK),
      note("Votre facture est disponible dans votre espace sur wesafeapp.fr."),
    ],
    footerNote: "Vous recevez cet email suite à un achat de crédits sur WeSafe.",
    transactional: true,
  });
}

// ─── Handler ─────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const payload: Payload = await req.json();
    const { email, quantity, unitPrice, totalAmount } = payload;

    if (!email || quantity == null || unitPrice == null || totalAmount == null) {
      return new Response(
        JSON.stringify({ error: "email, quantity, unitPrice et totalAmount sont requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const html = buildHtml(payload);
    const subject = `Votre achat de ${quantity}\u00a0cr\u00e9dits Last\u00a0Minute est confirm\u00e9 \u2013 WeSafe`;

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [email],
        subject,
        html,
      }),
    });

    if (!resendRes.ok) {
      const errBody = await resendRes.text();
      console.error("Resend error:", errBody);
      return new Response(
        JSON.stringify({ error: "Échec d'envoi de l'email", details: errBody }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const resendData = await resendRes.json();
    console.log("✅ Email crédits envoyé:", resendData.id);

    return new Response(
      JSON.stringify({ success: true, emailId: resendData.id }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Handler error:", err);
    return new Response(
      JSON.stringify({ error: "Erreur interne", details: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
