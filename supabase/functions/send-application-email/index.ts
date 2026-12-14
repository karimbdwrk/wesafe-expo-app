import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { Resend } from 'https://esm.sh/resend@1.1.0';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
if (!RESEND_API_KEY) {
  throw new Error('RESEND_API_KEY is not set');
}

const resend = new Resend(RESEND_API_KEY);

function buildHtml(
  applicantName: string,
  applicantEmail: string,
  offerTitle: string,
  companyName: string,
): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nouvelle candidature – WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #2563EB; text-decoration: none; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F5F5F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:#F5F5F5; padding: 40px 16px;">
    <tr><td align="center">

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
                  <div style="width:52px; height:52px; background-color:#EFF6FF;
                              border-radius:50%; text-align:center; padding:13px;">
                    <span style="display:block;line-height:26px;font-size:26px;font-weight:300;
                                 color:#2563EB;text-align:center;">+</span>
                  </div>
                </td>
              </tr>
            </table>

            <!-- Titre -->
            <p style="margin:0 0 8px; font-size:22px; font-weight:700;
                       color:#111111; line-height:1.3;">
              Nouvelle candidature
            </p>
            <p style="margin:0 0 28px; font-size:15px; color:#525252; line-height:1.6;">
              Bonjour ${companyName},<br/>
              Un candidat vient de postuler à l'une de vos offres sur WeSafe. Vous pouvez
              consulter son profil directement depuis l'application.
            </p>

            <!-- Bloc offre + candidat -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F8FAFC; border:1px solid #E2E8F0;
                            border-radius:10px; padding:16px 20px;">

                  <!-- Offre -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                         style="margin-bottom:14px; padding-bottom:14px; border-bottom:1px solid #E2E8F0;">
                    <tr>
                      <td valign="top" style="padding-right:10px; width:16px; padding-top:2px;
                                             font-size:14px; color:#64748B; line-height:1;">&#x25AA;&#xFE0E;</td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Offre</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${offerTitle}</p>
                      </td>
                    </tr>
                  </table>

                  <!-- Candidat -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="padding-right:10px; width:16px; padding-top:2px;
                                             font-size:14px; color:#64748B; line-height:1;">&#x25AA;&#xFE0E;</td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Candidat</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${applicantName}</p>
                        <p style="margin:4px 0 0; font-size:13px; color:#64748B; line-height:1.4;">
                          <a href="mailto:${applicantEmail}"
                             style="color:#2563EB; text-decoration:none;">${applicantEmail}</a>
                        </p>
                      </td>
                    </tr>
                  </table>

                </td>
              </tr>
            </table>

            <!-- Bannière info -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F0F9FF; border-left:3px solid #0EA5E9;
                            border-radius:0 8px 8px 0; padding:12px 16px;">
                  <p style="margin:0; font-size:13px; color:#0C4A6E; line-height:1.5;">
                    Consultez le profil complet du candidat et gérez sa candidature
                    directement depuis l'application WeSafe.
                  </p>
                </td>
              </tr>
            </table>

            <!-- Séparateur -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="border-top:1px solid #E5E5E5; font-size:0; line-height:0;">&nbsp;</td>
              </tr>
            </table>

            <p style="margin:0; font-size:13px; color:#737373; line-height:1.6;">
              Une question ? Contactez-nous à
              <a href="mailto:support@wesafeapp.fr"
                 style="color:#2563EB;">support@wesafeapp.fr</a>.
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
              &copy; ${year} WeSafe. Tous droits réservés.<br/>
              Vous recevez cet e-mail car un candidat a postulé à l'une de vos offres sur WeSafe.
            </p>
          </td>
        </tr>
      </table>

    </td></tr>
  </table>
</body>
</html>`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const { applicantName, applicantEmail, offerTitle, companyEmail, companyName } =
      await req.json();

    if (!applicantName || !applicantEmail || !offerTitle || !companyEmail || !companyName) {
      return new Response(
        JSON.stringify({
          error: 'Missing required fields: applicantName, applicantEmail, offerTitle, companyEmail, companyName',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const { data, error } = await resend.emails.send({
      from: 'WeSafe <noreply@wesafeapp.fr>',
      to: [companyEmail],
      subject: `Nouvelle candidature pour : ${offerTitle}`,
      html: buildHtml(applicantName, applicantEmail, offerTitle, companyName),
    });

    if (error) {
      console.error('Erreur Resend :', error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    console.log('Email de candidature envoyé :', data);
    return new Response(JSON.stringify({ message: 'Email sent successfully', data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Erreur inattendue :', error);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
