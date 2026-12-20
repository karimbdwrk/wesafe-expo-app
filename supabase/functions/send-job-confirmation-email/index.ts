import { goLink, button, callout, details, esc, paragraph, renderEmail, emailOptedOut } from "../_shared/email.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ─── Types ─────────────────────────────────────────────────────────────────────

type SponsorshipDuration = "1w" | "2w" | "1m";
type LastMinuteMode = "credit" | "oneshot";

interface JobData {
  title: string;
  category?: string;       // déjà formaté côté client (ex: "APS – Agent de Prévention...")
  city?: string;
  contractType?: string;   // "cdi" | "cdd"
  workTime?: string;       // "fulltime" | "parttime"
  startDate?: string | null;  // "YYYY-MM-DD" ou null
  endDate?: string | null;
  salary?: string | null;
  isLastMinute: boolean;
}

interface Payload {
  firstName: string;
  email: string;
  companyName: string;
  job: JobData;
  lastMinuteMode?: LastMinuteMode;   // défini seulement si job.isLastMinute === true
  isSponsored: boolean;
  sponsorshipDuration?: SponsorshipDuration;
  sponsorshipDate?: string | null;   // "YYYY-MM-DD"
}

// ─── Données de sponsoring ─────────────────────────────────────────────────────

const SPONSORSHIP = {
  "1w": { label: "1 semaine",   price: "9,99\u202f\u20ac" },
  "2w": { label: "2 semaines",  price: "17,99\u202f\u20ac" },
  "1m": { label: "1 mois",      price: "29,99\u202f\u20ac" },
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

/** "YYYY-MM-DD" → "12 mars 2027" (texte brut, échappé par le gabarit). */
function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return "";
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function contractLabel(ct: string | undefined): string {
  if (ct === "cdi") return "CDI";
  if (ct === "cdd") return "CDD";
  return ct ?? "";
}

function workTimeLabel(wt: string | undefined): string {
  if (wt === "fulltime") return "Temps plein";
  if (wt === "parttime") return "Temps partiel";
  return wt ?? "";
}

// ─── Construction HTML (gabarit commun) ────────────────────────────────────────

function buildHtml(p: Payload): string {
  const { firstName, companyName, job, lastMinuteMode, isSponsored, sponsorshipDuration, sponsorshipDate } = p;
  const sp = isSponsored && sponsorshipDuration ? SPONSORSHIP[sponsorshipDuration] : null;

  return renderEmail({
    preheader: `« ${job.title} » est en ligne et visible par les candidats.`,
    eyebrow: job.isLastMinute
      ? { label: "Annonce Last Minute publiée", tone: "warning" }
      : { label: "Annonce publiée", tone: "success" },
    title: "Votre annonce est en ligne",
    blocks: [
      paragraph(`Bonjour ${esc(firstName || companyName)},`),
      paragraph(`L'annonce <strong>${esc(job.title)}</strong> est maintenant visible par les candidats vérifiés de WeSafe. Vous serez notifié à chaque nouvelle candidature.`),
      details([
        ["Poste", job.title],
        ["Qualification", job.category],
        ["Lieu", job.city],
        ["Contrat", contractLabel(job.contractType)],
        ["Temps de travail", workTimeLabel(job.workTime)],
        ["Début", formatDate(job.startDate)],
        ["Fin", formatDate(job.endDate)],
        ["Rémunération", job.salary],
      ]),
      job.isLastMinute
        ? callout(
            "warning",
            lastMinuteMode === "credit"
              ? "1 crédit Last Minute utilisé. Votre annonce est mise en avant auprès des candidats disponibles rapidement."
              : "Votre annonce est mise en avant auprès des candidats disponibles rapidement.",
            "Last Minute",
          )
        : "",
      sp
        ? callout(
            "brand",
            `Annonce sponsorisée ${esc(sp.label)}${sponsorshipDate ? ` à partir du ${esc(formatDate(sponsorshipDate))}` : ""}.`,
            "Sponsoring",
          )
        : "",
      button("Suivre mes candidatures", goLink("candidatures")),
    ],
    footerNote: "Vous recevez cet email car vous avez publié une offre sur WeSafe.",
  });
}

// ─── Handler principal ─────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const payload: Payload = await req.json();
    const { firstName, email, companyName, job, lastMinuteMode, isSponsored, sponsorshipDuration, sponsorshipDate } = payload;

    if (!email || !job?.title) {
      return new Response(
        JSON.stringify({ error: "email et job.title requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const html = buildHtml(payload);

    // Le destinataire a coupé les emails (Paramètres > Notifications)
    if (await emailOptedOut(email)) {
      return new Response(JSON.stringify({ success: true, skipped: "opted-out" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [email],
        subject: `Votre annonce "${job.title}" a été publiée – WeSafe`,
        html,
      }),
    });

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Resend error:", errorText);
      return new Response(
        JSON.stringify({ error: "Échec envoi email", details: errorText }),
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
