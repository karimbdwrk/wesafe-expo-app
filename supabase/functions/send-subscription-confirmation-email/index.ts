import { goLink, SITE_URL, bullets, button, callout, details, esc, heading, note, paragraph, renderEmail } from "../_shared/email.ts";
import { getAuthUser, restSelect } from "../_shared/guards.ts";

/*
 * Confirmation de souscription ou de résiliation, envoyée à l'entreprise elle-même.
 * L'appelant doit être connecté (jeton de session) et être une entreprise :
 * destinataire, nom, formule, rythme et fin de période sont lus en base,
 * jamais repris de la requête (sinon n'importe qui pourrait écrire à n'importe qui).
 */
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ─── Types ─────────────────────────────────────────────────────────────────────

type PlanKey = "standard_plus" | "premium";
type Interval = "monthly" | "yearly";
type Action = "subscribe" | "cancel";

interface Payload {
  firstName: string;
  email: string;
  companyName: string;
  plan: PlanKey;
  interval: Interval;
  action?: Action;         // défaut : "subscribe"
  periodEnd?: string;      // ISO date — fin de la période payée (annulation)
}

// ─── Config des plans ─────────────────────────────────────────────────────────
// Libellés alignés sur wesafe-dashboard/src/lib/pricing-data.ts (COMPANY_PLAN_FEATURES).
// Prix : lus dans la grille du site (GET /api/billing/plans, prix HT), jamais écrits ici.

const PLANS: Record<PlanKey, { label: string; features: string[] }> = {
  standard_plus: {
    label: "Standard+",
    features: [
      "10 offres publiées sur 30 jours",
      "Annonces prioritaires",
      "Messagerie avec les candidats",
      "Répertoire des candidats scannés",
      "Support prioritaire",
    ],
  },
  premium: {
    label: "Premium",
    features: [
      "Offres illimitées",
      "5 crédits Last Minute offerts chaque mois",
      "Génération et signature de contrats",
      "Annonces en tête des résultats",
      "Messagerie avec les candidats, répertoire et support prioritaire",
    ],
  },
};

type GridPlan = { key: string; monthlyHT: number; yearlyHT: number };

/** Prix HT de la formule depuis la grille du site (null si le site ne répond pas). */
async function gridPrices(plan: PlanKey): Promise<GridPlan | null> {
  try {
    const res = await fetch(`${SITE_URL}/api/billing/plans`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const grid = await res.json();
    return (grid?.companyPlans ?? []).find((p: GridPlan) => p.key === plan) ?? null;
  } catch {
    return null;
  }
}

const euros = (n: number) =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} €`;
const ttc = (ht: number) => Math.round(ht * 1.2 * 100) / 100;

// ─── Helpers ───────────────────────────────────────────────────────────────────

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const formatDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

function nextRenewalDate(interval: Interval): string {
  const d = new Date();
  if (interval === "monthly") d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return formatDate(d);
}

function intervalLabel(interval: Interval): string {
  return interval === "monthly" ? "Mensuel" : "Annuel";
}

function priceLabel(prices: GridPlan | null, interval: Interval): string {
  if (!prices) return "";
  const ht = interval === "monthly" ? prices.monthlyHT : prices.yearlyHT;
  return `${euros(ht)} HT / ${interval === "monthly" ? "mois" : "an"} (${euros(ttc(ht))} TTC)`;
}

// ─── HTML résiliation ─────────────────────────────────────────────────────────

function buildCancelHtml(p: Payload): string {
  const { firstName, companyName, plan, interval, periodEnd } = p;
  const cfg = PLANS[plan];
  const endDate = periodEnd ? formatDate(new Date(periodEnd)) : "";

  return renderEmail({
    preheader: `Votre abonnement ${cfg.label} est résilié.`,
    eyebrow: { label: "Abonnement résilié", tone: "warning" },
    title: `Votre abonnement ${cfg.label} est résilié`,
    blocks: [
      paragraph(`Bonjour ${esc(firstName || companyName)},`),
      paragraph(
        endDate
          ? `Nous confirmons la résiliation de votre abonnement. Vous gardez tous ses avantages jusqu'au <strong>${esc(endDate)}</strong>, puis votre compte repassera à l'offre Standard gratuite.`
          : "Nous confirmons la résiliation de votre abonnement. Votre compte repassera à l'offre Standard gratuite à la fin de la période en cours.",
      ),
      details([
        ["Offre", cfg.label],
        ["Formule", intervalLabel(interval)],
        ["Accès jusqu'au", endDate],
      ]),
      callout("info", "Vos offres, candidatures et contrats restent accessibles. Vous pouvez vous réabonner à tout moment depuis le site."),
      button("Voir les offres", `${SITE_URL}/tarifs`),
    ],
    footerNote: "Vous recevez cet email suite à la résiliation de votre abonnement WeSafe.",
    transactional: true,
  });
}

// ─── HTML souscription ────────────────────────────────────────────────────────

function buildHtml(p: Payload, prices: GridPlan | null): string {
  const { firstName, companyName, plan, interval } = p;
  const cfg = PLANS[plan];

  return renderEmail({
    preheader: `Votre abonnement ${cfg.label} est actif.`,
    eyebrow: { label: "Abonnement actif", tone: "success" },
    title: `Bienvenue dans l'offre ${cfg.label}`,
    blocks: [
      paragraph(`Bonjour ${esc(firstName || companyName)},`),
      paragraph(`Merci ! L'abonnement <strong>${esc(cfg.label)}</strong> de <strong>${esc(companyName)}</strong> est actif. Ses avantages sont disponibles dès maintenant dans l'app et sur le site.`),
      details([
        ["Offre", cfg.label],
        ["Formule", intervalLabel(interval)],
        ["Tarif", priceLabel(prices, interval)],
        ["Prochain renouvellement", nextRenewalDate(interval)],
      ]),
      heading("Inclus dans votre offre"),
      bullets(cfg.features),
      button("Voir mon abonnement", goLink("abonnement")),
      note("Gérez votre abonnement et vos factures depuis votre espace sur wesafeapp.fr."),
    ],
    footerNote: "Vous recevez cet email suite à la souscription d'un abonnement WeSafe.",
    transactional: true,
  });
}

// ─── Handler principal ─────────────────────────────────────────────────────────

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const validPlans: PlanKey[] = ["standard_plus", "premium"];
const validIntervals: Interval[] = ["monthly", "yearly"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Méthode non autorisée" }, 405);

  try {
    const auth = await getAuthUser(req);
    if (!auth?.email) return jsonResponse({ error: "Non authentifié" }, 401);

    const body = await req.json().catch(() => ({}));
    const action: Action = body?.action === "cancel" ? "cancel" : "subscribe";

    // L'entreprise de l'appelant (companies.id = auth.users.id)
    const [company] = await restSelect<{
      name: string | null;
      legal_representative_firstname: string | null;
      subscription_status: string | null;
      company_status: string | null;
    }>(
      "companies",
      `id=eq.${auth.id}&select=name,legal_representative_firstname,subscription_status,company_status&limit=1`,
    );
    if (!company || company.company_status === "deleted") {
      return jsonResponse({ error: "Réservé aux entreprises" }, 403);
    }

    // Formule en cours : à la résiliation, l'accès payé reste actif jusqu'à la fin de période
    const plan = company.subscription_status as PlanKey;
    if (!validPlans.includes(plan)) {
      return jsonResponse({ error: "Aucun abonnement payant en cours" }, 409);
    }

    // Abonnement Stripe tenu par le webhook du site : rythme et fin de période
    const [sub] = await restSelect<{
      billing_cycle: string | null;
      current_period_end: string | null;
      cancel_at: string | null;
    }>(
      "company_subscriptions",
      `company_id=eq.${auth.id}&select=billing_cycle,current_period_end,cancel_at&limit=1`,
    ).catch(() => []);
    const interval: Interval = validIntervals.includes(sub?.billing_cycle as Interval)
      ? (sub?.billing_cycle as Interval)
      : "monthly";

    const payload: Payload = {
      firstName: company.legal_representative_firstname ?? "",
      email: auth.email,
      companyName: company.name ?? "",
      plan,
      interval,
      action,
      periodEnd: sub?.cancel_at ?? sub?.current_period_end ?? undefined,
    };
    const { email } = payload;

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const cfg = PLANS[plan];
    const isCancellation = action === "cancel";
    const html = isCancellation ? buildCancelHtml(payload) : buildHtml(payload, await gridPrices(plan));

    const intLabel = interval === "monthly" ? "mensuel" : "annuel";
    const subject = isCancellation
      ? `Votre abonnement ${cfg.label} a été résilié – WeSafe`
      : `Votre abonnement ${cfg.label} (${intLabel}) est activé – WeSafe`;

    const emailRes = await fetch("https://api.resend.com/emails", {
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

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Resend error:", errorText);
      return new Response(
        JSON.stringify({ error: "Échec envoi email" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await emailRes.json();
    return new Response(JSON.stringify({ success: true, id: data.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Unexpected error:", err);
    return new Response(
      JSON.stringify({ error: "Erreur serveur" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
