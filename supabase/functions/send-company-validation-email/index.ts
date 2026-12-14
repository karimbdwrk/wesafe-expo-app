const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { firstName, candidateEmail } = await req.json();

    if (!candidateEmail || !firstName) {
      return new Response(
        JSON.stringify({ error: "Email et prénom du candidat requis" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "WeSafe <noreply@wesafeapp.fr>",
        to: [candidateEmail],
        subject: "Bienvenue sur WeSafe - Votre compte candidat est créé",
        html: `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Bienvenue sur WeSafe</title>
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

              <!-- Icône -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td>
                    <div style="width:52px; height:52px; background-color:#F0FDF4;
                                border-radius:50%; text-align:center; padding:13px;">
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <circle cx="12" cy="7" r="4" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M16 11l2 2 4-4" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 8px; font-size:22px; font-weight:700;
                         color:#111111; line-height:1.3;">
                Bienvenue sur WeSafe,<br/>${firstName} !
              </p>
              <p style="margin:0 0 28px; font-size:15px; color:#525252; line-height:1.6;">
                Votre compte candidat a bien été créé. Vous pouvez dès maintenant accéder aux offres de mission de sécurité et gérer votre profil professionnel en toute simplicité.
              </p>

              <!-- Encart validation en cours -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#F0F9FF; border:1px solid #BAE6FD;
                              border-radius:10px; padding:16px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" style="padding-right:12px; padding-top:2px;">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="12" cy="12" r="10" stroke="#0EA5E9" stroke-width="2"/>
                            <line x1="12" y1="8" x2="12" y2="12" stroke="#0EA5E9" stroke-width="2" stroke-linecap="round"/>
                            <line x1="12" y1="16" x2="12.01" y2="16" stroke="#0EA5E9" stroke-width="2" stroke-linecap="round"/>
                          </svg>
                        </td>
                        <td>
                          <p style="margin:0 0 6px; font-size:13px; font-weight:600; color:#0C4A6E; line-height:1.3;">
                            Votre compte est en cours de validation
                          </p>
                          <p style="margin:0 0 10px; font-size:12px; color:#0369A1; line-height:1.5;">
                            Votre compte est actuellement en cours de validation par notre équipe. Cette étape nous permet de garantir la sécurité et la qualité de notre plateforme.
                          </p>
                          <p style="margin:0 0 6px; font-size:12px; font-weight:600; color:#0C4A6E; line-height:1.3;">
                            Pour accélérer la validation, déposez dès maintenant :
                          </p>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:4px;">
                            <tr>
                              <td valign="top" style="padding-right:7px; padding-top:3px;">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><polyline points="20 6 9 17 4 12" stroke="#0EA5E9" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                              </td>
                              <td><p style="margin:0; font-size:12px; color:#0369A1; line-height:1.5;">Votre pièce d'identité (CNI ou passeport)</p></td>
                            </tr>
                          </table>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:4px;">
                            <tr>
                              <td valign="top" style="padding-right:7px; padding-top:3px;">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><polyline points="20 6 9 17 4 12" stroke="#0EA5E9" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                              </td>
                              <td><p style="margin:0; font-size:12px; color:#0369A1; line-height:1.5;">Votre justificatif de sécurité sociale</p></td>
                            </tr>
                          </table>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
                            <tr>
                              <td valign="top" style="padding-right:7px; padding-top:3px;">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><polyline points="20 6 9 17 4 12" stroke="#0EA5E9" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                              </td>
                              <td><p style="margin:0; font-size:12px; color:#0369A1; line-height:1.5;">Votre carte professionnelle CNAPS et diplômes</p></td>
                            </tr>
                          </table>
                          <p style="margin:0; font-size:12px; color:#0369A1; line-height:1.5;">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:inline-block;vertical-align:middle;margin-right:4px;"><circle cx="12" cy="12" r="10" stroke="#0EA5E9" stroke-width="2"/><polyline points="12 6 12 12 16 14" stroke="#0EA5E9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                            La validation peut prendre jusqu'à <strong>24 heures</strong>. Vous recevrez une notification dès que votre compte sera activé.
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Étapes suivantes -->
              <p style="margin:0 0 14px; font-size:13px; font-weight:600; color:#374151;
                         letter-spacing:0.5px; text-transform:uppercase;">
                Prochaines étapes
              </p>

              <!-- Étape 1 -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:10px;">
                <tr>
                  <td style="background-color:#F9FAFB; border:1px solid #E5E7EB;
                              border-radius:10px; padding:14px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" style="padding-right:14px; padding-top:1px;">
                          <div style="width:28px; height:28px; background-color:#F0FDF4;
                                      border-radius:50%; text-align:center; padding:6px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                              <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                              <circle cx="12" cy="7" r="4" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                          </div>
                        </td>
                        <td>
                          <p style="margin:0 0 2px; font-size:14px; font-weight:600; color:#111827; line-height:1.3;">
                            Complétez votre profil
                          </p>
                          <p style="margin:0; font-size:13px; color:#6B7280; line-height:1.4;">
                            Ajoutez vos expériences, compétences et une photo professionnelle.
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Étape 2 -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:10px;">
                <tr>
                  <td style="background-color:#F9FAFB; border:1px solid #E5E7EB;
                              border-radius:10px; padding:14px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" style="padding-right:14px; padding-top:1px;">
                          <div style="width:28px; height:28px; background-color:#F0FDF4;
                                      border-radius:50%; text-align:center; padding:6px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                              <polyline points="14 2 14 8 20 8" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                              <line x1="16" y1="13" x2="8" y2="13" stroke="#16A34A" stroke-width="2" stroke-linecap="round"/>
                              <line x1="16" y1="17" x2="8" y2="17" stroke="#16A34A" stroke-width="2" stroke-linecap="round"/>
                              <polyline points="10 9 9 9 8 9" stroke="#16A34A" stroke-width="2" stroke-linecap="round"/>
                            </svg>
                          </div>
                        </td>
                        <td>
                          <p style="margin:0 0 8px; font-size:14px; font-weight:600; color:#111827; line-height:1.3;">
                            Ajoutez vos documents
                          </p>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:5px;">
                            <tr>
                              <td valign="top" style="padding-right:8px; padding-top:3px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <rect x="2" y="5" width="20" height="14" rx="2" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                                  <line x1="2" y1="10" x2="22" y2="10" stroke="#16A34A" stroke-width="2"/>
                                </svg>
                              </td>
                              <td>
                                <p style="margin:0; font-size:12px; color:#374151; line-height:1.5;">
                                  <strong>Document d'identité</strong> — Passeport ou carte nationale d'identité
                                </p>
                              </td>
                            </tr>
                          </table>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:5px;">
                            <tr>
                              <td valign="top" style="padding-right:8px; padding-top:3px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path d="M22 12h-4l-3 9L9 3l-3 9H2" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                              </td>
                              <td>
                                <p style="margin:0; font-size:12px; color:#374151; line-height:1.5;">
                                  <strong>Sécurité sociale</strong> — Carte Vitale ou attestation de droits
                                </p>
                              </td>
                            </tr>
                          </table>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:5px;">
                            <tr>
                              <td valign="top" style="padding-right:8px; padding-top:3px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <rect x="2" y="5" width="20" height="14" rx="2" stroke="#16A34A" stroke-width="2"/>
                                  <circle cx="12" cy="12" r="3" stroke="#16A34A" stroke-width="2"/>
                                </svg>
                              </td>
                              <td>
                                <p style="margin:0; font-size:12px; color:#374151; line-height:1.5;">
                                  <strong>Carte professionnelle CNAPS</strong> — ADS, surveillance, gardiennage…
                                </p>
                              </td>
                            </tr>
                          </table>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td valign="top" style="padding-right:8px; padding-top:3px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <circle cx="12" cy="8" r="6" stroke="#16A34A" stroke-width="2"/>
                                  <path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                              </td>
                              <td>
                                <p style="margin:0; font-size:12px; color:#374151; line-height:1.5;">
                                  <strong>Certifications et diplômes</strong> — SSIAP, CQP APS et autres qualifications
                                </p>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Étape 3 -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#F9FAFB; border:1px solid #E5E7EB;
                              border-radius:10px; padding:14px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" style="padding-right:14px; padding-top:1px;">
                          <div style="width:28px; height:28px; background-color:#F0FDF4;
                                      border-radius:50%; text-align:center; padding:6px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                              <circle cx="11" cy="11" r="8" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                              <line x1="21" y1="21" x2="16.65" y2="16.65" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                          </div>
                        </td>
                        <td>
                          <p style="margin:0 0 2px; font-size:14px; font-weight:600; color:#111827; line-height:1.3;">
                            Explorez les offres disponibles
                          </p>
                          <p style="margin:0; font-size:13px; color:#6B7280; line-height:1.4;">
                            Parcourez les missions correspondant à votre profil et postulez en un clic.
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Separator -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
                Une question ? Contactez-nous à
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
                                       font-size:13px; font-weight:600; color:#737373;">
                            WeSafe
                          </span>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre.
                    </p>
                    <p style="margin:0 0 4px; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      Une question ?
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

        <!-- Legal -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px; margin-top:20px;">
          <tr>
            <td align="center" style="padding: 0 16px;">
              <p style="margin:0; font-size:11px; color:#A3A3A3; line-height:1.6; text-align:center;">
                &copy; ${new Date().getFullYear()} WeSafe. Tous droits réservés.<br/>
                Vous recevez cet e-mail car vous venez de créer un compte candidat sur WeSafe.
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>

</body>
</html>`,
      }),
    });

    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      console.error("Erreur Resend:", errorText);
      return new Response(
        JSON.stringify({ error: "Erreur lors de l'envoi de l'email" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Email de bienvenue candidat envoyé avec succès",
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("Erreur:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
