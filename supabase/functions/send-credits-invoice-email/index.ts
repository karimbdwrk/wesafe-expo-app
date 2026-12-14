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

// ─── HTML ─────────────────────────────────────────────────────────────────────

function buildHtml(p: Payload): string {
  const { firstName, companyName, quantity, unitPrice, totalAmount, purchaseDate } = p;
  const greeting = firstName || companyName;
  const dateStr = formatDate(purchaseDate);
  const savings = (5 - unitPrice) * quantity;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Votre achat de cr&eacute;dits &ndash; WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #D97706; text-decoration: none; }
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
                    <div style="width:56px; height:56px; background-color:#FEF3C7;
                                border-radius:50%; text-align:center; line-height:56px;
                                font-size:26px; color:#D97706;">
                      &#x26A1;&#xFE0E;
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Titre -->
              <p style="margin:0 0 6px; font-size:23px; font-weight:700;
                         color:#111111; line-height:1.3;">
                Votre achat de cr&eacute;dits est confirm&eacute;&nbsp;!
              </p>
              <p style="margin:0 0 32px; font-size:15px; color:#525252; line-height:1.65;">
                Bonjour ${greeting},<br/><br/>
                Votre achat a bien &eacute;t&eacute; trait&eacute;. Vos ${quantity}&nbsp;cr&eacute;dits Last&nbsp;Minute
                sont imm&eacute;diatement disponibles dans votre espace WeSafe.
              </p>

              <!-- Bloc facture -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="background-color:#FFFBEB; border:2px solid #FCD34D;
                              border-radius:14px; padding:22px 26px;">

                    <!-- En-tête facture -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:18px;">
                      <tr>
                        <td valign="middle">
                          <p style="margin:0 0 2px; font-size:11px; font-weight:600;
                                     color:#92400E; letter-spacing:1.2px; text-transform:uppercase;">
                            R&eacute;cap de commande
                          </p>
                          <p style="margin:0; font-size:20px; font-weight:800;
                                     color:#D97706; line-height:1.2;">
                            Pack de ${quantity}&nbsp;cr&eacute;dits
                          </p>
                        </td>
                        <td valign="middle" align="right">
                          <span style="display:inline-block; background-color:#FEF3C7;
                                       border:1px solid #FCD34D; border-radius:20px;
                                       padding:4px 12px; font-size:12px; font-weight:600;
                                       color:#92400E;">
                            ${dateStr}
                          </span>
                        </td>
                      </tr>
                    </table>

                    <!-- Séparateur -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:18px;">
                      <tr>
                        <td style="border-top:1px solid #FCD34D; font-size:0; line-height:0;">&nbsp;</td>
                      </tr>
                    </table>

                    <!-- Ligne article -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-bottom:8px;">
                      <tr>
                        <td valign="top" style="padding-bottom:10px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:#D97706; letter-spacing:0.8px; text-transform:uppercase;">
                            D&eacute;tail
                          </p>
                        </td>
                      </tr>
                      <tr>
                        <td width="60%" valign="middle">
                          <p style="margin:0; font-size:14px; font-weight:600; color:#78350F;">
                            Cr&eacute;dit Last&nbsp;Minute &times;&nbsp;${quantity}
                          </p>
                          <p style="margin:2px 0 0; font-size:12px; color:#D97706;">
                            ${formatPrice(unitPrice)}&nbsp;/ cr&eacute;dit
                          </p>
                        </td>
                        <td width="40%" valign="middle" align="right">
                          <p style="margin:0; font-size:16px; font-weight:700; color:#78350F;">
                            ${formatPrice(totalAmount)}
                          </p>
                        </td>
                      </tr>
                    </table>

                    <!-- Séparateur -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                           style="margin-top:14px; margin-bottom:14px;">
                      <tr>
                        <td style="border-top:1px dashed #FCD34D; font-size:0; line-height:0;">&nbsp;</td>
                      </tr>
                    </table>

                    <!-- Total TTC -->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle">
                          <p style="margin:0; font-size:13px; font-weight:700;
                                     color:#92400E; text-transform:uppercase; letter-spacing:0.6px;">
                            Total TTC
                          </p>
                        </td>
                        <td valign="middle" align="right">
                          <p style="margin:0; font-size:22px; font-weight:800; color:#D97706;">
                            ${formatPrice(totalAmount)}
                          </p>
                        </td>
                      </tr>
                      ${companyName ? `
                      <tr>
                        <td colspan="2" valign="top" style="padding-top:14px;">
                          <p style="margin:0 0 2px; font-size:10px; font-weight:600;
                                     color:#D97706; letter-spacing:0.8px; text-transform:uppercase;">
                            Entreprise
                          </p>
                          <p style="margin:0; font-size:13px; font-weight:600; color:#92400E;">
                            ${companyName}
                          </p>
                        </td>
                      </tr>` : ""}
                    </table>

                  </td>
                </tr>
              </table>

              <!-- Bande économie -->
              ${savings > 0 ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:24px;">
                <tr>
                  <td style="background-color:#DCFCE7; border:1px solid #86EFAC;
                              border-radius:10px; padding:14px 18px;">
                    <p style="margin:0; font-size:13px; color:#166534; line-height:1.55;">
                      <span style="font-size:14px; margin-right:6px; vertical-align:middle;">&#x1F4B0;</span>
                      Vous avez &eacute;conomis&eacute; <strong>${formatPrice(savings)}</strong> par rapport au tarif unitaire standard
                      (5&nbsp;€&nbsp;/ cr&eacute;dit).
                    </p>
                  </td>
                </tr>
              </table>` : ""}

              <!-- Bande info utilisation -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="margin-bottom:32px;">
                <tr>
                  <td style="background-color:#FFF7ED; border:1px solid #FED7AA;
                              border-radius:10px; padding:14px 18px;">
                    <p style="margin:0; font-size:13px; color:#92400E; line-height:1.55;">
                      <span style="font-size:14px; margin-right:6px; vertical-align:middle;">&#x2139;&#xFE0E;</span>
                      Vos cr&eacute;dits sont utilisables pour publier des annonces en mode
                      <strong>Last&nbsp;Minute</strong> depuis l&rsquo;application WeSafe. Ils n&rsquo;ont pas de date
                      d&rsquo;expiration.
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
                <a href="mailto:support@wesafeapp.fr" style="color:#D97706;">support@wesafeapp.fr</a>.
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
                         style="color:#D97706; text-decoration:none;">support@wesafeapp.fr</a>
                    </p>
                    <p style="margin:0; font-size:12px; color:#A3A3A3; line-height:1.6;">
                      <a href="https://www.wesafeapp.fr"
                         style="color:#D97706; text-decoration:none;">www.wesafeapp.fr</a>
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
                Vous recevez cet e-mail car vous venez d&rsquo;effectuer un achat sur WeSafe.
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
