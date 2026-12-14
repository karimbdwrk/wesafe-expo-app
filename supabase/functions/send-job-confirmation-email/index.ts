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

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "&ndash;";
  // iso = "YYYY-MM-DD"
  const [year, month, day] = iso.split("-").map(Number);
  const months = [
    "janvier", "f&eacute;vrier", "mars", "avril", "mai", "juin",
    "juillet", "ao&ucirc;t", "septembre", "octobre", "novembre", "d&eacute;cembre",
  ];
  return `${day}\u00a0${months[month - 1]}\u00a0${year}`;
}

function contractLabel(ct: string | undefined): string {
  if (ct === "cdi") return "CDI";
  if (ct === "cdd") return "CDD";
  return ct ?? "&ndash;";
}

function workTimeLabel(wt: string | undefined): string {
  if (wt === "fulltime")  return "Temps plein";
  if (wt === "parttime")  return "Temps partiel";
  return wt ?? "&ndash;";
}

// ─── Construction HTML ─────────────────────────────────────────────────────────

function buildHtml(p: Payload): string {
  const { firstName, companyName, job, lastMinuteMode, isSponsored, sponsorshipDuration, sponsorshipDate } = p;

  // ── Bloc Last Minute ──
  const lastMinuteBlock = job.isLastMinute
    ? `
          <!-- Bloc Last Minute -->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                 style="margin-bottom:16px;">
            <tr>
              <td style="background-color:#FFF7ED; border:1px solid #FED7AA;
                          border-radius:12px; padding:16px 20px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="top" style="padding-right:14px; width:36px;">
                      <div style="width:32px; height:32px; background-color:#FFEDD5;
                                  border-radius:50%; text-align:center; line-height:32px;
                                  font-size:16px; color:#EA580C;">
                        &#x26A1;&#xFE0E;
                      </div>
                    </td>
                    <td valign="top">
                      <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#9A3412;
                                 letter-spacing:1px; text-transform:uppercase;">
                        Annonce Derni&egrave;re Minute
                      </p>
                      ${lastMinuteMode === "credit"
                        ? `<p style="margin:0 0 6px; font-size:14px; font-weight:700; color:#C2410C;">
                             1 cr&eacute;dit Last Minute utilis&eacute; &ndash; <strong>Gratuit</strong>
                           </p>`
                        : `<p style="margin:0 0 6px; font-size:14px; font-weight:700; color:#C2410C;">
                             Paiement one-shot &ndash; <strong>6,00\u202f&euro;</strong>
                           </p>`
                      }
                      <p style="margin:0; font-size:13px; color:#EA580C; line-height:1.5;">
                        Votre annonce b&eacute;n&eacute;ficie d&rsquo;une visibilit&eacute; prioritaire
                        aupr&egrave;s des candidats disponibles rapidement.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>`
    : "";

  // ── Bloc Sponsoring ──
  const sponsoBlock = (isSponsored && sponsorshipDuration && SPONSORSHIP[sponsorshipDuration])
    ? (() => {
        const sp = SPONSORSHIP[sponsorshipDuration];
        return `
          <!-- Bloc Sponsoring -->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                 style="margin-bottom:32px;">
            <tr>
              <td style="background-color:#EEF2FF; border:1px solid #C7D2FE;
                          border-radius:12px; padding:16px 20px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="top" style="padding-right:14px; width:36px;">
                      <div style="width:32px; height:32px; background-color:#E0E7FF;
                                  border-radius:50%; text-align:center; line-height:32px;
                                  font-size:16px; color:#4338CA;">
                        &#x2605;&#xFE0E;
                      </div>
                    </td>
                    <td valign="top">
                      <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#3730A3;
                                 letter-spacing:1px; text-transform:uppercase;">
                        Annonce sponsor&eacute;e
                      </p>
                      <p style="margin:0 0 12px; font-size:14px; font-weight:700; color:#4338CA;">
                        ${sp.label} &ndash; <strong>${sp.price}</strong>
                      </p>
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                             style="width:100%;">
                        <tr>
                          <td width="33%" valign="top" style="padding-right:8px;">
                            <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                       color:#6366F1; letter-spacing:0.8px; text-transform:uppercase;">
                              Dur&eacute;e
                            </p>
                            <p style="margin:0; font-size:13px; font-weight:600; color:#3730A3;">
                              ${sp.label}
                            </p>
                          </td>
                          <td width="33%" valign="top" style="padding-right:8px;">
                            <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                       color:#6366F1; letter-spacing:0.8px; text-transform:uppercase;">
                              Montant
                            </p>
                            <p style="margin:0; font-size:13px; font-weight:600; color:#3730A3;">
                              ${sp.price}
                            </p>
                          </td>
                          <td width="34%" valign="top">
                            <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                       color:#6366F1; letter-spacing:0.8px; text-transform:uppercase;">
                              Valable jusqu&rsquo;au
                            </p>
                            <p style="margin:0; font-size:13px; font-weight:600; color:#3730A3;">
                              ${formatDate(sponsorshipDate)}
                            </p>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>`;
      })()
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
               style="margin-bottom:32px;"><tr><td></td></tr></table>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Votre annonce a &eacute;t&eacute; publi&eacute;e &ndash; WeSafe</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #2563EB; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F5F5F5;">

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:#F5F5F5; padding: 40px 16px;">
    <tr>
      <td align="center">

        <!-- Card -->
        <table role="presentation" class="email-wrapper" width="600" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:16px;
                      box-shadow: 0 2px 12px rgba(0,0,0,0.08); overflow:hidden;">

          <!-- HEADER -->
          <tr>
            <td align="center" style="background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%); padding: 32px 40px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" valign="middle" style="padding-right:14px;">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85"
                         width="48" height="54" style="display:block;">
                      <path fill="rgba(255,255,255,0.12)"
                            d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08
                               c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02
                               l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7
                               c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29
                               c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                      <path fill="white"
                            d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85
                               h6.86v-54.85h20.57v54.85h6.86Z"/>
                      <path fill="white"
                            d="M211.7,133.22h-75.42v-20.57h75.42v20.57Z
                               M211.7,160.65h-75.42v-20.57h75.42v20.57Z
                               M211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                    </svg>
                  </td>
                  <td align="left" valign="middle">
                    <span style="font-family:'Inter',-apple-system,Arial,sans-serif;
                                 font-size:26px; font-weight:700; color:#FFFFFF;
                                 letter-spacing:-0.5px; line-height:1;">WeSafe</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY -->
          <tr>
            <td class="email-card" style="padding: 44px 48px 36px;">

              <!-- Icône succès (Gmail-safe) -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td>
                    <div style="width:56px; height:56px; background-color:#DCFCE7;
                                border-radius:50%; text-align:center; line-height:56px;
                                font-size:26px; color:#16A34A;">
                      &#x2713;&#xFE0E;
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 6px; font-size:23px; font-weight:700;
                         color:#111111; line-height:1.3;">
                Votre annonce a &eacute;t&eacute; publi&eacute;e&nbsp;!
              </p>
              <p style="margin:0 0 32px; font-size:15px; color:#525252; line-height:1.65;">
                Bonjour ${firstName ? firstName : companyName},<br/><br/>
                L&rsquo;annonce <strong>${job.title}</strong> est maintenant en ligne
                et visible par les candidats WeSafe.
              </p>

              <!-- ─── Récap offre ─── -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:20px;">
                <tr>
                  <td style="background-color:#EFF6FF; border:1px solid #BFDBFE;
                              border-radius:12px; padding:20px 24px;">

                    <p style="margin:0 0 4px; font-size:11px; font-weight:600; color:#1D4ED8;
                               letter-spacing:1.2px; text-transform:uppercase;">
                      Annonce publi&eacute;e
                    </p>
                    <p style="margin:0 0 16px; font-size:18px; font-weight:700;
                               color:#1E40AF; line-height:1.2;">
                      ${job.title}
                    </p>

                    <!-- Séparateur interne -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:16px;">
                      <tr>
                        <td style="border-top:1px solid #BFDBFE; font-size:0; line-height:0;">&nbsp;</td>
                      </tr>
                    </table>

                    <!-- Grille infos -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

                      ${job.category ? `
                      <!-- Catégorie (pleine largeur) -->
                      <tr>
                        <td colspan="2" valign="top" style="padding-bottom:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">Cat&eacute;gorie</p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${job.category}
                          </p>
                        </td>
                      </tr>` : ""}

                      <!-- Ville + Contrat -->
                      <tr>
                        <td width="50%" valign="top" style="padding-bottom:12px; padding-right:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">Ville</p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${job.city ?? "&ndash;"}
                          </p>
                        </td>
                        <td width="50%" valign="top" style="padding-bottom:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">Contrat</p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${contractLabel(job.contractType)}
                          </p>
                        </td>
                      </tr>

                      <!-- Temps de travail + Début -->
                      <tr>
                        <td width="50%" valign="top" style="padding-bottom:12px; padding-right:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">Temps de travail</p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${workTimeLabel(job.workTime)}
                          </p>
                        </td>
                        <td width="50%" valign="top" style="padding-bottom:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">D&eacute;but</p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${formatDate(job.startDate)}
                          </p>
                        </td>
                      </tr>

                      ${job.salary ? `
                      <!-- Rémunération (pleine largeur) -->
                      <tr>
                        <td colspan="2" valign="top">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600; color:#3B82F6;
                                     letter-spacing:0.8px; text-transform:uppercase;">
                            R&eacute;mun&eacute;ration
                          </p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#1E40AF;">
                            ${job.salary}
                          </p>
                        </td>
                      </tr>` : ""}

                    </table>
                  </td>
                </tr>
              </table>

              ${lastMinuteBlock}
              ${sponsoBlock}

              <!-- Séparateur -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
                Une question ? Contactez-nous &agrave;
                <a href="mailto:support@wesafeapp.fr" style="color:#2563EB;">support@wesafeapp.fr</a>.
              </p>

            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td style="background-color:#F5F5F5; padding: 24px 48px; border-top:1px solid #E5E5E5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:12px;">
                      <tr>
                        <td valign="middle" style="padding-right:8px;">
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264.3 297.85"
                               width="22" height="25" style="display:block;">
                            <path fill="#9CA3AF"
                                  d="M123.57,2.29L9.97,67.71c-6.17,3.55-9.97,10.13-9.97,17.24v127.08
                                     c0,7.1,3.78,13.66,9.93,17.22l114.49,66.28c5.34,3.09,11.93,3.08,17.26-.02
                                     l112.74-65.66c6.12-3.56,9.88-10.11,9.88-17.2v-127.7
                                     c0-7.12-3.8-13.69-9.97-17.24L140.73,2.29
                                     c-5.31-3.06-11.84-3.06-17.15,0Z"/>
                            <path fill="white"
                                  d="M108.85,167.5v-54.85h20.57v75.42H54v-75.42h20.57v54.85
                                     h6.86v-54.85h20.57v54.85h6.86Z"/>
                            <path fill="white"
                                  d="M211.7,133.22h-75.42v-20.57h75.42v20.57Z
                                     M211.7,160.65h-75.42v-20.57h75.42v20.57Z
                                     M211.7,188.07h-75.42v-20.57h75.42v20.57Z"/>
                          </svg>
                        </td>
                        <td valign="middle">
                          <span style="font-family:'Inter',-apple-system,Arial,sans-serif;
                                       font-size:13px; font-weight:600; color:#737373;">WeSafe</span>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      Cet e-mail a &eacute;t&eacute; envoy&eacute; automatiquement. Merci de ne pas y r&eacute;pondre.
                    </p>
                    <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      Une question&nbsp;?
                      <a href="mailto:support@wesafeapp.fr"
                         style="color:#2563EB; text-decoration:none;">support@wesafeapp.fr</a>
                    </p>
                    <p style="margin:0; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      <a href="https://www.wesafeapp.fr"
                         style="color:#2563EB; text-decoration:none;">www.wesafeapp.fr</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>

        <!-- Mention légale -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px; margin-top:20px;">
          <tr>
            <td align="center" style="padding: 0 16px;">
              <p style="margin:0; font-size:11px; color:#A3A3A3; line-height:1.6; text-align:center;">
                &copy; 2026 WeSafe. Tous droits r&eacute;serv&eacute;s.<br/>
                Vous recevez cet e-mail car vous venez de publier une annonce sur WeSafe.
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>

</body>
</html>`;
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
