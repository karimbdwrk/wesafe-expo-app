import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@1.1.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

if (!RESEND_API_KEY || !SUPABASE_SERVICE_ROLE) {
  throw new Error("Missing env vars: RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY");
}

const resend = new Resend(RESEND_API_KEY);
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─── Template candidat ───────────────────────────────────────────────────────
function buildCandidateHtml(firstName: string, companyName: string, jobTitle: string, otp: string): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Code de signature – WeSafe</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #2563EB; text-decoration: none; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
      .otp-code { font-size: 34px !important; letter-spacing: 8px !important; }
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
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg" style="display:block;">
                      <path d="M12 20h9" stroke="#2563EB" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                      <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
                            stroke="#2563EB" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </div>
                </td>
              </tr>
            </table>
            <!-- Titre -->
            <p style="margin:0 0 8px; font-size:22px; font-weight:700;
                       color:#111111; line-height:1.3;">
              Signature de contrat
            </p>
            <p style="margin:0 0 20px; font-size:15px; color:#525252; line-height:1.6;">
              Bonjour ${firstName},<br/>
              Vous avez initié la signature d'un contrat sur WeSafe. Entrez le code
              ci-dessous dans l'application pour confirmer et apposer votre signature électronique.
            </p>
            <!-- Bloc mission -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F8FAFC; border: 1px solid #E2E8F0;
                            border-radius:10px; padding: 16px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="padding-right:14px; width:20px; padding-top:2px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             xmlns="http://www.w3.org/2000/svg">
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"
                                stroke="#64748B" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                          <polyline points="14 2 14 8 20 8" stroke="#64748B" stroke-width="2"
                                    stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Contrat</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${jobTitle}</p>
                        <p style="margin:4px 0 0; font-size:13px; color:#64748B;
                                   line-height:1.4;">${companyName}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <!-- Code OTP -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:24px;">
              <tr>
                <td align="center">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center"
                          style="background-color:#EFF6FF; border: 2px solid #BFDBFE;
                                 border-radius:14px; padding: 22px 40px;">
                        <p style="margin:0 0 6px; font-size:11px; font-weight:600;
                                   color:#2563EB; letter-spacing:1.5px; text-transform:uppercase;">
                          Code de signature
                        </p>
                        <p class="otp-code"
                           style="margin:0; font-family:'Courier New',Courier,monospace;
                                  font-size:42px; font-weight:700; letter-spacing:14px;
                                  color:#1D4ED8; line-height:1.1; padding-left:14px;">
                          ${otp}
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <!-- Validité -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:24px;">
              <tr>
                <td style="background-color:#FFFBEB; border-left:3px solid #F59E0B;
                            border-radius:0 8px 8px 0; padding:12px 16px;">
                  <p style="margin:0; font-size:13px; color:#92400E; line-height:1.5;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg"
                         style="display:inline-block;vertical-align:middle;margin-right:5px;">
                      <circle cx="12" cy="12" r="10" stroke="#92400E" stroke-width="2"/>
                      <polyline points="12 6 12 12 16 14" stroke="#92400E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    Ce code est valable pendant <strong>5 minutes</strong>. Ne le partagez avec personne.
                  </p>
                </td>
              </tr>
            </table>
            <!-- Sécurité -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#FEF2F2; border-left:3px solid #EF4444;
                            border-radius:0 8px 8px 0; padding:12px 16px;">
                  <p style="margin:0; font-size:13px; color:#991B1B; line-height:1.5;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg"
                         style="display:inline-block;vertical-align:middle;margin-right:5px;">
                      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                            stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                      <line x1="12" y1="9" x2="12" y2="13" stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round"/>
                      <line x1="12" y1="17" x2="12.01" y2="17" stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round"/>
                    </svg>
                    Si vous n'êtes pas à l'origine de cette demande de signature,
                    <strong>ne saisissez pas ce code</strong> et contactez-nous immédiatement.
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
              Une question sur ce contrat ?
              Contactez-nous à <a href="mailto:support@wesafeapp.fr"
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
              Vous recevez cet e-mail car une signature électronique a été initiée sur l'application WeSafe.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Template pro ─────────────────────────────────────────────────────────────
function buildProHtml(
  firstName: string,
  companyName: string,
  jobTitle: string,
  candidateName: string,
  otp: string,
): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Code de signature – WeSafe Pro</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; background-color: #F5F5F5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }
    a { color: #2563EB; text-decoration: none; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; }
      .email-card { padding: 28px 20px !important; }
      .otp-code { font-size: 34px !important; letter-spacing: 8px !important; }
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
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg" style="display:block;">
                      <path d="M12 20h9" stroke="#2563EB" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                      <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
                            stroke="#2563EB" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </div>
                </td>
              </tr>
            </table>
            <!-- Titre -->
            <p style="margin:0 0 8px; font-size:22px; font-weight:700;
                       color:#111111; line-height:1.3;">
              Signature et tamponnage du contrat
            </p>
            <p style="margin:0 0 20px; font-size:15px; color:#525252; line-height:1.6;">
              Bonjour ${firstName},<br/>
              Vous avez initié la signature et le tamponnage d'un contrat au nom de votre entreprise.
              Entrez le code ci-dessous dans l'application pour confirmer cette action.
            </p>
            <!-- Bloc entreprise + contrat -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F8FAFC; border: 1px solid #E2E8F0;
                            border-radius:10px; padding: 16px 20px;">
                  <!-- Entreprise -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                         style="margin-bottom:14px; padding-bottom:14px; border-bottom:1px solid #E2E8F0;">
                    <tr>
                      <td valign="top" style="padding-right:14px; width:20px; padding-top:2px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             xmlns="http://www.w3.org/2000/svg">
                          <path d="M3 21h18M3 7l9-5 9 5M4 21V7M20 21V7M9 21v-4h6v4"
                                stroke="#64748B" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Entreprise</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${companyName}</p>
                      </td>
                    </tr>
                  </table>
                  <!-- Contrat -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="padding-right:14px; width:20px; padding-top:2px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             xmlns="http://www.w3.org/2000/svg">
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"
                                stroke="#64748B" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                          <polyline points="14 2 14 8 20 8" stroke="#64748B" stroke-width="2"
                                    stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </td>
                      <td>
                        <p style="margin:0 0 2px; font-size:11px; font-weight:600; color:#64748B;
                                   letter-spacing:1px; text-transform:uppercase;">Contrat</p>
                        <p style="margin:0; font-size:14px; font-weight:600; color:#1E293B;
                                   line-height:1.4;">${jobTitle}</p>
                        <p style="margin:4px 0 0; font-size:13px; color:#64748B;
                                   line-height:1.4;">Candidat&nbsp;: ${candidateName}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <!-- Ce que cette action engage -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#F0F9FF; border-left:3px solid #0EA5E9;
                            border-radius:0 8px 8px 0; padding:14px 16px;">
                  <p style="margin:0 0 10px; font-size:12px; font-weight:700; color:#0C4A6E;
                             letter-spacing:0.5px; text-transform:uppercase;">
                    Cette action va apposer
                  </p>
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0"
                         style="margin-bottom:8px;">
                    <tr>
                      <td style="padding-right:10px; vertical-align:middle;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                             xmlns="http://www.w3.org/2000/svg">
                          <path d="M12 20h9" stroke="#0C4A6E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                          <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
                                stroke="#0C4A6E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </td>
                      <td>
                        <p style="margin:0; font-size:13px; color:#0C4A6E; line-height:1.5;">
                          La <strong>signature électronique</strong> de votre entreprise
                        </p>
                      </td>
                    </tr>
                  </table>
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding-right:10px; vertical-align:middle;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                             xmlns="http://www.w3.org/2000/svg">
                          <path d="M20 19H4a1 1 0 01-1-1v-1a4 4 0 014-4h10a4 4 0 014 4v1a1 1 0 01-1 1z"
                                stroke="#0C4A6E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                          <rect x="8" y="3" width="8" height="8" rx="1"
                                stroke="#0C4A6E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </td>
                      <td>
                        <p style="margin:0; font-size:13px; color:#0C4A6E; line-height:1.5;">
                          Le <strong>tampon officiel</strong> de votre entreprise
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <!-- Code OTP -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:24px;">
              <tr>
                <td align="center">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center"
                          style="background-color:#EFF6FF; border: 2px solid #BFDBFE;
                                 border-radius:14px; padding: 22px 40px;">
                        <p style="margin:0 0 6px; font-size:11px; font-weight:600;
                                   color:#2563EB; letter-spacing:1.5px; text-transform:uppercase;">
                          Code de signature
                        </p>
                        <p class="otp-code"
                           style="margin:0; font-family:'Courier New',Courier,monospace;
                                  font-size:42px; font-weight:700; letter-spacing:14px;
                                  color:#1D4ED8; line-height:1.1; padding-left:14px;">
                          ${otp}
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <!-- Validité -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:24px;">
              <tr>
                <td style="background-color:#FFFBEB; border-left:3px solid #F59E0B;
                            border-radius:0 8px 8px 0; padding:12px 16px;">
                  <p style="margin:0; font-size:13px; color:#92400E; line-height:1.5;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg"
                         style="display:inline-block;vertical-align:middle;margin-right:5px;">
                      <circle cx="12" cy="12" r="10" stroke="#92400E" stroke-width="2"/>
                      <polyline points="12 6 12 12 16 14" stroke="#92400E" stroke-width="2"
                                stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    Ce code est valable pendant <strong>5 minutes</strong>. Ne le partagez avec personne.
                  </p>
                </td>
              </tr>
            </table>
            <!-- Sécurité -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="margin-bottom:28px;">
              <tr>
                <td style="background-color:#FEF2F2; border-left:3px solid #EF4444;
                            border-radius:0 8px 8px 0; padding:12px 16px;">
                  <p style="margin:0; font-size:13px; color:#991B1B; line-height:1.5;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                         xmlns="http://www.w3.org/2000/svg"
                         style="display:inline-block;vertical-align:middle;margin-right:5px;">
                      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                            stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round"/>
                      <line x1="12" y1="9" x2="12" y2="13" stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round"/>
                      <line x1="12" y1="17" x2="12.01" y2="17" stroke="#991B1B" stroke-width="2"
                            stroke-linecap="round"/>
                    </svg>
                    Si vous n'êtes pas à l'origine de cette demande,
                    <strong>ne saisissez pas ce code</strong> et contactez-nous immédiatement.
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
              Une question sur ce contrat ?
              Contactez-nous à <a href="mailto:support@wesafeapp.fr"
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
              Vous recevez cet e-mail car une signature de contrat a été initiée sur l'application WeSafe.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Handler ──────────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const {
      candidate_email,
      candidate_name,
      company_name,
      contract_id,
      role = "candidat", // "candidat" | "pro"
      job_title = "",
      candidate_display_name = "", // utilisé dans le template pro
    } = body;

    if (!candidate_email || !candidate_name || !company_name || !contract_id) {
      return new Response(
        JSON.stringify({
          error: "Missing: candidate_email, candidate_name, company_name, contract_id",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 1. Générer OTP 6 chiffres
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpId = crypto.randomUUID();

    // 2. Sauvegarder OTP (5 min)
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { error: insertError } = await supabase.from("contract_otps").insert({
      id: otpId,
      otp,
      candidate_email,
      expires_at: expiresAt,
      created_at: new Date().toISOString(),
      attempts: 0,
      contract_id,
    });

    if (insertError) {
      throw new Error(`Failed to save OTP: ${insertError.message}`);
    }

    // 3. Choisir le template selon le rôle
    const isPro = role === "pro";
    const subject = isPro
      ? "Signature et tamponnage du contrat – Code à 6 chiffres"
      : "Signature de votre contrat – Code à 6 chiffres";

    const html = isPro
      ? buildProHtml(candidate_name, company_name, job_title, candidate_display_name, otp)
      : buildCandidateHtml(candidate_name, company_name, job_title, otp);

    // 4. Envoyer l'email
    const { data: emailData, error: emailError } = await resend.emails.send({
      from: "WeSafe <noreply@wesafeapp.fr>",
      to: [candidate_email],
      subject,
      html,
    });

    if (emailError) {
      return new Response(JSON.stringify({ error: `Failed to send email: ${emailError.message}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("✅ OTP envoyé:", emailData);

    return new Response(
      JSON.stringify({
        success: true,
        otp_id: otpId,
        message: "OTP envoyé avec succès",
        otp_sent_at: new Date().toISOString(),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("💥 ERREUR FATALE:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
