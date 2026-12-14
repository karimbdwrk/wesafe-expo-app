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

const PLANS: Record<PlanKey, {
  label: string;
  subtitle: string;
  color: string;
  bgBorder: string;
  bgBody: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  gridLabel: string;
  gridPrimary: string;
  gridDark: string;
  accentColor: string;
  priceMonthly: number;
  priceYearly: number;
  features: string[];
}> = {
  standard_plus: {
    label: "Standard+",
    subtitle: "Le plus populaire",
    color: "#6D28D9",
    bgBorder: "#C4B5FD",
    bgBody: "#F5F3FF",
    badgeBg: "#EDE9FE",
    badgeBorder: "#C4B5FD",
    badgeText: "#5B21B6",
    gridLabel: "#7C3AED",
    gridPrimary: "#4C1D95",
    gridDark: "#3B0764",
    accentColor: "#7C3AED",
    priceMonthly: 19,
    priceYearly: 199,
    features: [
      "Tout Standard inclus",
      "Annonces Last Minute",
      "Statistiques avanc&eacute;es",
      "Publications illimit&eacute;es",
      "Badge entreprise v&eacute;rifi&eacute;",
    ],
  },
  premium: {
    label: "Premium",
    subtitle: "Le meilleur de WeSafe",
    color: "#D97706",
    bgBorder: "#FCD34D",
    bgBody: "#FFFBEB",
    badgeBg: "#FEF3C7",
    badgeBorder: "#FCD34D",
    badgeText: "#92400E",
    gridLabel: "#D97706",
    gridPrimary: "#78350F",
    gridDark: "#451A03",
    accentColor: "#D97706",
    priceMonthly: 25,
    priceYearly: 249,
    features: [
      "Tout Standard+ inclus",
      "Support prioritaire 7j/7",
      "Mise en avant des annonces",
      "Tableau de bord analytique",
      "Acc&egrave;s API",
    ],
  },
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function nextRenewalDate(interval: Interval): string {
  const d = new Date();
  if (interval === "monthly") {
    d.setMonth(d.getMonth() + 1);
  } else {
    d.setFullYear(d.getFullYear() + 1);
  }
  const months = [
    "janvier", "f\u00e9vrier", "mars", "avril", "mai", "juin",
    "juillet", "ao\u00fbt", "septembre", "octobre", "novembre", "d\u00e9cembre",
  ];
  return `${d.getDate()}\u00a0${months[d.getMonth()]}\u00a0${d.getFullYear()}`;
}

function intervalLabel(interval: Interval): string {
  return interval === "monthly" ? "Mensuel" : "Annuel";
}

function priceLabel(cfg: typeof PLANS[PlanKey], interval: Interval): string {
  if (interval === "monthly") {
    return `${cfg.priceMonthly}\u202f\u20ac<span style="font-size:13px; font-weight:400; color:${cfg.color};">&nbsp;/ mois</span>`;
  }
  const saving = Math.round((1 - cfg.priceYearly / (cfg.priceMonthly * 12)) * 100);
  return `${cfg.priceYearly}\u202f\u20ac<span style="font-size:13px; font-weight:400; color:${cfg.color};">&nbsp;/ an</span><span style="margin-left:8px; font-size:12px; font-weight:700; color:#16A34A;">&#8722;${saving}\u202f%</span>`;
}

// ─── HTML résiliation ─────────────────────────────────────────────────────────

function buildCancelHtml(p: Payload): string {
  const { firstName, companyName, plan, interval, periodEnd } = p;
  const cfg = PLANS[plan];
  const greeting = firstName || companyName;
  const intLabel = intervalLabel(interval);

  // Date de fin d'accès
  let endDateStr = "&ndash;";
  if (periodEnd) {
    const d = new Date(periodEnd);
    const months = [
      "janvier", "f\u00e9vrier", "mars", "avril", "mai", "juin",
      "juillet", "ao\u00fbt", "septembre", "octobre", "novembre", "d\u00e9cembre",
    ];
    endDateStr = `${d.getDate()}\u00a0${months[d.getMonth()]}\u00a0${d.getFullYear()}`;
  }

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Votre abonnement a &eacute;t&eacute; r&eacute;sili&eacute; &ndash; WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #6B7280; text-decoration: none; }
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

              <!-- Icône annulation -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td>
                    <div style="width:56px; height:56px; background-color:#FEE2E2;
                                border-radius:50%; text-align:center; line-height:56px;
                                font-size:26px; color:#DC2626;">
                      &#x2715;&#xFE0E;
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 6px; font-size:23px; font-weight:700;
                         color:#111111; line-height:1.3;">
                Votre abonnement a &eacute;t&eacute; r&eacute;sili&eacute;
              </p>
              <p style="margin:0 0 32px; font-size:15px; color:#525252; line-height:1.65;">
                Bonjour ${greeting},<br/><br/>
                Votre abonnement <strong>${cfg.label}</strong> (${intLabel.toLowerCase()}) a bien &eacute;t&eacute;
                r&eacute;sili&eacute;. Votre acc&egrave;s aux fonctionnalit&eacute;s premium reste actif
                jusqu&rsquo;&agrave; la fin de la p&eacute;riode d&eacute;j&agrave; pay&eacute;e.
              </p>

              <!-- Bloc r&eacute;cap -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="background-color:#FEF2F2; border:2px solid #FECACA;
                              border-radius:14px; padding:22px 26px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:14px;">
                      <tr>
                        <td valign="middle">
                          <p style="margin:0 0 2px; font-size:11px; font-weight:600;
                                     color:#991B1B; letter-spacing:1.2px; text-transform:uppercase;">
                            Abonnement r&eacute;sili&eacute;
                          </p>
                          <p style="margin:0; font-size:20px; font-weight:800;
                                     color:#DC2626; line-height:1.2;">
                            ${cfg.label}
                          </p>
                        </td>
                        <td valign="middle" align="right">
                          <span style="display:inline-block; background-color:#FEE2E2;
                                       border:1px solid #FECACA; border-radius:20px;
                                       padding:4px 12px; font-size:12px; font-weight:600;
                                       color:#991B1B;">
                            ${intLabel}
                          </span>
                        </td>
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:14px;">
                      <tr>
                        <td style="border-top:1px solid #FECACA; font-size:0; line-height:0;">&nbsp;</td>
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="50%" valign="top" style="padding-right:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:#DC2626; letter-spacing:0.8px; text-transform:uppercase;">
                            Acc&egrave;s actif jusqu&rsquo;au
                          </p>
                          <p style="margin:0; font-size:14px; font-weight:700; color:#991B1B;">
                            ${endDateStr}
                          </p>
                        </td>
                        <td width="50%" valign="top">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:#DC2626; letter-spacing:0.8px; text-transform:uppercase;">
                            Formule de repli
                          </p>
                          <p style="margin:0; font-size:14px; font-weight:700; color:#991B1B;">
                            Standard (gratuit)
                          </p>
                        </td>
                      </tr>
                      ${companyName ? `
                      <tr>
                        <td colspan="2" valign="top" style="padding-top:14px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:#DC2626; letter-spacing:0.8px; text-transform:uppercase;">
                            Entreprise
                          </p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#991B1B;">
                            ${companyName}
                          </p>
                        </td>
                      </tr>` : ""}
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Bande info -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#FFF7ED; border:1px solid #FED7AA;
                              border-radius:10px; padding:14px 18px;">
                    <p style="margin:0; font-size:13px; color:#92400E; line-height:1.55;">
                      <span style="font-size:14px; margin-right:6px; vertical-align:middle;">&#x2139;&#xFE0E;</span>
                      Vous pouvez souscrire &agrave; nouveau &agrave; tout moment depuis l&rsquo;application WeSafe.
                      Votre historique et vos donn&eacute;es sont conserv&eacute;s.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- S&eacute;parateur -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
                Une question ? Contactez-nous &agrave;
                <a href="mailto:support@wesafeapp.fr" style="color:#6B7280;">support@wesafeapp.fr</a>.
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
                         style="color:#6B7280; text-decoration:none;">support@wesafeapp.fr</a>
                    </p>
                    <p style="margin:0; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      <a href="https://www.wesafeapp.fr"
                         style="color:#6B7280; text-decoration:none;">www.wesafeapp.fr</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>

        <!-- Mention l&eacute;gale -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px; margin-top:20px;">
          <tr>
            <td align="center" style="padding: 0 16px;">
              <p style="margin:0; font-size:11px; color:#A3A3A3; line-height:1.6; text-align:center;">
                &copy; 2026 WeSafe. Tous droits r&eacute;serv&eacute;s.<br/>
                Vous recevez cet e-mail car vous venez de r&eacute;silier votre abonnement WeSafe.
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

// ─── Construction HTML ─────────────────────────────────────────────────────────

function buildHtml(p: Payload): string {
  const { firstName, companyName, plan, interval } = p;
  const cfg = PLANS[plan];
  const greeting = firstName || companyName;
  const renewal = nextRenewalDate(interval);
  const intLabel = intervalLabel(interval);
  const price = priceLabel(cfg, interval);

  const featuresHtml = cfg.features.map((feat) => `
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:8px;">
                      <tr>
                        <td valign="top" style="padding-right:10px; padding-top:2px;">
                          <span style="font-size:13px; color:${cfg.accentColor};">&#x2713;&#xFE0E;</span>
                        </td>
                        <td><p style="margin:0; font-size:13px; color:#374151; line-height:1.5;">${feat}</p></td>
                      </tr>
                    </table>`).join("");

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Votre abonnement est activ&eacute; &ndash; WeSafe</title>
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
    a { color: ${cfg.accentColor}; text-decoration: none; }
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

              <!-- Icône succès -->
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
                Votre abonnement est activ&eacute;&nbsp;!
              </p>
              <p style="margin:0 0 32px; font-size:15px; color:#525252; line-height:1.65;">
                Bonjour ${greeting},<br/><br/>
                Merci pour votre confiance. Votre abonnement <strong>${cfg.label}</strong>
                a &eacute;t&eacute; activ&eacute; avec succ&egrave;s. Votre compte b&eacute;n&eacute;ficie
                d&egrave;s maintenant de toutes les fonctionnalit&eacute;s incluses.
              </p>

              <!-- ─── Bloc plan ─── -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="background-color:${cfg.bgBody}; border:2px solid ${cfg.bgBorder};
                              border-radius:14px; padding:22px 26px;">

                    <!-- En-tête plan name + badge récurrence -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:16px;">
                      <tr>
                        <td valign="middle">
                          <p style="margin:0 0 2px; font-size:11px; font-weight:600;
                                     color:${cfg.badgeText}; letter-spacing:1.2px; text-transform:uppercase;">
                            Formule activ&eacute;e
                          </p>
                          <p style="margin:0; font-size:22px; font-weight:800;
                                     color:${cfg.color}; line-height:1.2;">
                            ${cfg.label}
                          </p>
                        </td>
                        <td valign="middle" align="right">
                          <span style="display:inline-block; background-color:${cfg.badgeBg};
                                       border:1px solid ${cfg.badgeBorder}; border-radius:20px;
                                       padding:4px 12px; font-size:12px; font-weight:600;
                                       color:${cfg.badgeText};">
                            ${intLabel}
                          </span>
                        </td>
                      </tr>
                    </table>

                    <!-- Séparateur interne -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:16px;">
                      <tr>
                        <td style="border-top:1px solid ${cfg.bgBorder}; font-size:0; line-height:0;">&nbsp;</td>
                      </tr>
                    </table>

                    <!-- Grille détails -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="50%" valign="top" style="padding-bottom:14px; padding-right:12px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:${cfg.gridLabel}; letter-spacing:0.8px; text-transform:uppercase;">
                            Montant
                          </p>
                          <p style="margin:0; font-size:18px; font-weight:800; color:${cfg.gridPrimary};">
                            ${price}
                          </p>
                        </td>
                        <td width="50%" valign="top" style="padding-bottom:14px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:${cfg.gridLabel}; letter-spacing:0.8px; text-transform:uppercase;">
                            Prochain renouvellement
                          </p>
                          <p style="margin:0; font-size:14px; font-weight:700; color:${cfg.gridPrimary};">
                            ${renewal}
                          </p>
                        </td>
                      </tr>
                      ${companyName ? `
                      <tr>
                        <td colspan="2" valign="top">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:${cfg.gridLabel}; letter-spacing:0.8px; text-transform:uppercase;">
                            Entreprise
                          </p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:${cfg.gridPrimary};">
                            ${companyName}
                          </p>
                        </td>
                      </tr>` : ""}
                    </table>
                  </td>
                </tr>
              </table>

              <!-- ─── Fonctionnalités incluses ─── -->
              <p style="margin:0 0 12px; font-size:13px; font-weight:600; color:#374151;
                         letter-spacing:0.5px; text-transform:uppercase;">
                Fonctionnalit&eacute;s incluses
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#F9FAFB; border:1px solid #E5E7EB;
                              border-radius:10px; padding:16px 20px;">
                    ${featuresHtml}
                  </td>
                </tr>
              </table>

              <!-- Bande info renouvellement automatique -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#EEF2FF; border:1px solid #C7D2FE;
                              border-radius:10px; padding:14px 18px;">
                    <p style="margin:0; font-size:13px; color:#3730A3; line-height:1.55;">
                      <span style="font-size:14px; margin-right:6px; vertical-align:middle;">&#x2139;&#xFE0E;</span>
                      Votre abonnement se renouvelle automatiquement le <strong>${renewal}</strong>.
                      Vous pouvez le g&eacute;rer ou le r&eacute;silier &agrave; tout moment depuis l&rsquo;application.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Séparateur -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
                Une question ? Contactez-nous &agrave;
                <a href="mailto:support@wesafeapp.fr" style="color:${cfg.accentColor};">support@wesafeapp.fr</a>.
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
                         style="color:${cfg.accentColor}; text-decoration:none;">support@wesafeapp.fr</a>
                    </p>
                    <p style="margin:0; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      <a href="https://www.wesafeapp.fr"
                         style="color:${cfg.accentColor}; text-decoration:none;">www.wesafeapp.fr</a>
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
                Vous recevez cet e-mail car vous venez de souscrire &agrave; un abonnement WeSafe.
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
    const { email, plan, interval, action = "subscribe" } = payload;

    if (!email || !plan || !interval) {
      return new Response(
        JSON.stringify({ error: "email, plan et interval sont requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const validPlans: PlanKey[] = ["standard_plus", "premium"];
    if (!validPlans.includes(plan)) {
      return new Response(
        JSON.stringify({ error: "plan doit être : standard_plus | premium" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const validIntervals: Interval[] = ["monthly", "yearly"];
    if (!validIntervals.includes(interval)) {
      return new Response(
        JSON.stringify({ error: "interval doit être : monthly | yearly" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const cfg = PLANS[plan];
    const isCancellation = action === "cancel";
    const html = isCancellation ? buildCancelHtml(payload) : buildHtml(payload);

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
