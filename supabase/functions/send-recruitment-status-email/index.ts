import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { restSelect, userIdByEmail } from "../_shared/guards.ts";
import { BRAND, button, goLink, callout, details, esc, paragraph, renderEmail, type Tone, emailOptedOut } from "../_shared/email.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type RecipientType = "candidate" | "company";

interface StatusConfig {
  subject: string;
  title: string;
  intro: string;
  iconSvg: Tone;
  iconBg: string;
  activeStep: number; // 0 = pas de timeline, 1/2/3 = étape active
  bannerHtml: string;
  actorLabel: string;
}

// ─── Timeline candidat ───────────────────────────────────────────────────────
const TIMELINE_STEPS = ["Sélectionné", "Contrat envoyé", "Mission confirmée"];

function buildTimeline(activeStep: number): string {
  const done = activeStep >= 3;
  const color = done ? "#16A34A" : BRAND.primary;
  const cells = TIMELINE_STEPS.map((label, i) => {
    const n = i + 1;
    const reached = n <= activeStep;
    return `
      <td align="center" valign="top" width="33%" style="padding:0 4px;">
        <div style="width:28px;height:28px;margin:0 auto 8px;border-radius:14px;background:${reached ? color : "#E5E7EB"};color:${reached ? "#FFFFFF" : "#94A3B8"};font-family:Inter,Arial,sans-serif;font-size:13px;line-height:28px;font-weight:700;text-align:center;">${reached ? "&#10003;" : n}</div>
        <p style="margin:0;font-family:Inter,Arial,sans-serif;font-size:12px;line-height:16px;font-weight:${reached ? 600 : 500};color:${reached ? color : "#94A3B8"};">${label}</p>
      </td>`;
  }).join("");
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="margin:0 0 24px;padding:18px 8px;background:#F8FAFC;border-radius:12px;">
      <tr>${cells}</tr>
    </table>`;
}

// ─── Encadrés ─────────────────────────────────────────────────────────────────
const blueBanner = (text: string) => callout("info", text);
const greenBanner = (text: string) => callout("success", text);

// ─── Ton de la pastille (remplace les anciennes icônes) ───────────────────────
const ICON_CHECK_BLUE: Tone = "brand";
const ICON_USER_PLUS: Tone = "brand";
const ICON_FILE: Tone = "brand";
const ICON_SIGNATURE: Tone = "brand";
const ICON_CHECK_GREEN: Tone = "success";
const ICON_X: Tone = "warning";

const EYEBROWS: Record<string, string> = {
  applied: "Nouvelle candidature",
  selected: "Candidature sélectionnée",
  contract_sent: "Contrat",
  contract_signed_candidate: "Contrat signé",
  contract_signed_pro: "Mission confirmée",
  rejected: "Candidature",
};

// ─── Config par statut ────────────────────────────────────────────────────────
function getConfig(
  status: string,
  recipientType: RecipientType,
  actorName: string,
  jobTitle: string,
): StatusConfig {
  const actorLabel = recipientType === "candidate" ? "Entreprise" : "Candidat";
  // Valeurs saisies par les utilisateurs : échappées dans le HTML
  const a = esc(actorName);
  const j = esc(jobTitle);

  const configs: Record<string, Partial<Record<RecipientType, StatusConfig>>> = {
    applied: {
      company: {
        subject: `Nouvelle candidature reçue – ${jobTitle}`,
        title: "Nouvelle candidature reçue",
        intro: `<strong>${a}</strong> vient de postuler à votre offre <strong>${j}</strong>. Consultez son profil dans l'application pour l'évaluer.`,
        iconSvg: ICON_USER_PLUS,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    selected: {
      candidate: {
        subject: `Votre profil a été sélectionné – ${jobTitle}`,
        title: "Votre profil a été sélectionné\u00a0!",
        intro: `Votre profil a été retenu par <strong>${a}</strong> pour le poste <strong>${j}</strong>. Consultez l'application pour suivre l'avancement de votre candidature.`,
        iconSvg: ICON_CHECK_BLUE,
        iconBg: "#EFF6FF",
        activeStep: 1,
        bannerHtml: "",
        actorLabel,
      },
      company: {
        subject: `Candidat sélectionné – ${jobTitle}`,
        title: "Candidat sélectionné",
        intro: `Vous avez sélectionné le profil de <strong>${a}</strong> pour le poste <strong>${j}</strong>. Le candidat a été notifié.`,
        iconSvg: ICON_CHECK_BLUE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_sent: {
      candidate: {
        subject: `Un contrat vous attend – ${jobTitle}`,
        title: "Un contrat vous attend",
        intro: `<strong>${a}</strong> vous a envoyé un contrat pour le poste <strong>${j}</strong>. Ouvrez l'application pour le consulter et le signer.`,
        iconSvg: ICON_FILE,
        iconBg: "#EFF6FF",
        activeStep: 2,
        bannerHtml: blueBanner("Le contrat est disponible dans l'application. Votre signature est attendue pour poursuivre le processus."),
        actorLabel,
      },
      company: {
        subject: `Contrat transmis au candidat – ${jobTitle}`,
        title: "Contrat transmis",
        intro: `Vous avez envoyé un contrat à <strong>${a}</strong> pour le poste <strong>${j}</strong>. En attente de sa signature.`,
        iconSvg: ICON_FILE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_signed_candidate: {
      company: {
        subject: `Le candidat a signé le contrat – ${jobTitle}`,
        title: "Le candidat a signé le contrat",
        intro: `<strong>${a}</strong> a signé le contrat pour le poste <strong>${j}</strong>. Il ne manque plus que votre signature et votre tampon pour finaliser la mission.`,
        iconSvg: ICON_SIGNATURE,
        iconBg: "#EFF6FF",
        activeStep: 0,
        bannerHtml: blueBanner("Connectez-vous à l'application pour apposer votre signature et votre tampon."),
        actorLabel,
      },
      candidate: {
        subject: `Votre signature a été enregistrée – ${jobTitle}`,
        title: "Contrat signé",
        intro: `Vous avez signé le contrat pour le poste <strong>${j}</strong> chez <strong>${a}</strong>. En attente de la signature de l'entreprise.`,
        iconSvg: ICON_SIGNATURE,
        iconBg: "#EFF6FF",
        activeStep: 2,
        bannerHtml: "",
        actorLabel,
      },
    },
    contract_signed_pro: {
      candidate: {
        subject: `Mission confirmée – ${jobTitle}`,
        title: "Mission confirm\u00e9e\u00a0!",
        intro: `<strong>${a}</strong> a signé et tamponné le contrat pour le poste <strong>${j}</strong>. La mission est maintenant confirmée des deux côtés.`,
        iconSvg: ICON_CHECK_GREEN,
        iconBg: "#F0FDF4",
        activeStep: 3,
        bannerHtml: greenBanner("Le contrat est finalis\u00e9. Les deux parties ont appos\u00e9 leur signature. Félicitations\u00a0!"),
        actorLabel,
      },
      company: {
        subject: `Contrat finalisé – ${jobTitle}`,
        title: "Mission confirmée",
        intro: `Vous avez signé et tamponné le contrat avec <strong>${a}</strong> pour le poste <strong>${j}</strong>. La mission est confirmée.`,
        iconSvg: ICON_CHECK_GREEN,
        iconBg: "#F0FDF4",
        activeStep: 0,
        bannerHtml: greenBanner("Le contrat est finalisé et la mission confirmée."),
        actorLabel,
      },
    },
    rejected: {
      candidate: {
        subject: `Mise à jour de votre candidature – ${jobTitle}`,
        title: "Candidature non retenue",
        intro: `Votre candidature pour le poste <strong>${j}</strong> chez <strong>${a}</strong> n'a pas été retenue. D'autres opportunités vous attendent sur WeSafe.`,
        iconSvg: ICON_X,
        iconBg: "#F5F5F5",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
      company: {
        subject: `Candidature refusée – ${jobTitle}`,
        title: "Candidature refusée",
        intro: `Vous avez refusé la candidature de <strong>${a}</strong> pour le poste <strong>${j}</strong>. Le candidat a été notifié.`,
        iconSvg: ICON_X,
        iconBg: "#F5F5F5",
        activeStep: 0,
        bannerHtml: "",
        actorLabel,
      },
    },
  };

  return configs[status]?.[recipientType] ?? {
    subject: `Mise à jour WeSafe – ${jobTitle}`,
    title: "Mise à jour",
    intro: `Une mise à jour est disponible concernant le poste <strong>${j}</strong>.`,
    iconSvg: ICON_CHECK_BLUE,
    iconBg: "#EFF6FF",
    activeStep: 0,
    bannerHtml: "",
    actorLabel,
  };
}

// ─── HTML Builder ─────────────────────────────────────────────────────────────
function buildHtml(
  config: StatusConfig,
  recipientName: string,
  actorName: string,
  jobTitle: string,
  status: string,
  link: string,
): string {
  return renderEmail({
    preheader: config.subject,
    eyebrow: { label: EYEBROWS[status] ?? "Recrutement", tone: config.iconSvg },
    title: config.title,
    blocks: [
      paragraph(`Bonjour ${esc(recipientName)},`),
      paragraph(config.intro),
      details([
        ["Poste", jobTitle],
        [config.actorLabel, actorName],
      ]),
      config.bannerHtml,
      config.activeStep > 0 ? buildTimeline(config.activeStep) : "",
      button("Suivre la candidature", link),
    ],
    footerNote: "Vous recevez cet email car vous suivez un recrutement sur WeSafe.",
  });
}

/**
 * Lien vers la candidature concernée. Les versions de l'app n'envoient pas
 * son identifiant : c'est la dernière candidature modifiée du destinataire
 * pour cette offre (le statut vient de changer). À défaut, la liste.
 */
async function applicationLink(
  recipientEmail: string,
  recipientType: RecipientType,
  jobTitle: string,
  applicationId?: string,
): Promise<string> {
  if (applicationId && /^[0-9a-f-]{36}$/i.test(applicationId)) return goLink(`candidature/${applicationId}`);
  try {
    const userId = await userIdByEmail(recipientEmail);
    if (!userId) return goLink("candidatures");
    const column = recipientType === "company" ? "company_id" : "candidate_id";
    const rows = await restSelect<{ id: string }>(
      "applications",
      `${column}=eq.${userId}&jobs.title=eq.${encodeURIComponent(jobTitle)}&select=id,jobs!inner(title)&order=updated_at.desc&limit=1`,
    );
    return rows[0]?.id ? goLink(`candidature/${rows[0].id}`) : goLink("candidatures");
  } catch (e) {
    console.warn("Lien de candidature introuvable :", e);
    return goLink("candidatures");
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const {
      recipientEmail,
      recipientName,
      actorName,
      status,
      jobTitle,
      recipientType,
      applicationId,
    }: {
      recipientEmail: string;
      recipientName: string;
      actorName: string;
      status: string;
      jobTitle: string;
      recipientType: RecipientType;
      applicationId?: string;
    } = await req.json();

    console.log("Envoi email statut:", { recipientEmail, status, recipientType });

    const config = getConfig(status, recipientType, actorName, jobTitle);
    const html = buildHtml(config, recipientName, actorName, jobTitle, status, await applicationLink(recipientEmail, recipientType, jobTitle, applicationId));

    // Le destinataire a coupé les emails (Paramètres > Notifications)
    if (await emailOptedOut(recipientEmail)) {
      return new Response(JSON.stringify({ success: true, skipped: "opted-out" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [recipientEmail],
        subject: config.subject,
        html,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(`Erreur Resend: ${JSON.stringify(data)}`);
    }

    console.log("Email envoyé:", data);

    return new Response(JSON.stringify({ success: true, data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Erreur:", error);
    return new Response(
      JSON.stringify({ error: error.message, success: false }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      },
    );
  }
});
