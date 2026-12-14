import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = "noreply@wesafeapp.fr";
const FROM_NAME = "WeSafe";
const SUPPORT_EMAIL = "support@wesafeapp.fr";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
	if (req.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	if (req.method !== "POST") {
		return new Response("Method not allowed", { status: 405 });
	}

	try {
		const { email, role } = await req.json();

		if (!email) {
			return new Response(JSON.stringify({ error: "Missing email" }), {
				status: 400,
				headers: { ...corsHeaders, "Content-Type": "application/json" },
			});
		}

		const deletionDate = new Date();
		deletionDate.setDate(deletionDate.getDate() + 30);
		const formattedDate = deletionDate.toLocaleDateString("fr-FR", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});

		const accountType =
			role === "pro" ? "compte professionnel" : "compte candidat";

		const html = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Suppression de votre compte WeSafe</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">

          <!-- Header -->
          <tr>
            <td style="background-color:#111827;border-radius:12px 12px 0 0;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:28px;font-weight:800;letter-spacing:-0.5px;">WeSafe</h1>
              <p style="margin:8px 0 0;color:#9ca3af;font-size:14px;">Sécurité & Emploi</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="background-color:#ffffff;padding:40px;">

              <!-- Alert banner -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px 20px;">
                    <p style="margin:0;color:#991b1b;font-size:15px;font-weight:700;">
                      ⚠️ Demande de suppression de compte reçue
                    </p>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 16px;color:#374151;font-size:16px;line-height:1.6;">
                Bonjour,
              </p>
              <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.7;">
                Nous avons bien reçu votre demande de suppression de votre <strong>${accountType}</strong> WeSafe associé à l'adresse <strong>${email}</strong>.
              </p>

              <!-- Countdown box -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#f9fafb;border-left:4px solid #ef4444;border-radius:0 8px 8px 0;padding:20px 24px;">
                    <p style="margin:0 0 6px;color:#6b7280;font-size:13px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">
                      Suppression définitive prévue le
                    </p>
                    <p style="margin:0;color:#111827;font-size:22px;font-weight:800;">
                      ${formattedDate}
                    </p>
                    <p style="margin:8px 0 0;color:#6b7280;font-size:13px;">
                      Soit dans 30 jours à compter d'aujourd'hui
                    </p>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 16px;color:#374151;font-size:15px;line-height:1.7;">
                Durant cette période, votre compte est désactivé et n'est plus visible. Toutes vos données (profil, documents, historique) seront <strong>définitivement supprimées</strong> à l'issue de ce délai.
              </p>

              <!-- Change of mind section -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:20px 24px;">
                    <p style="margin:0 0 8px;color:#1e40af;font-size:15px;font-weight:700;">
                      💡 Vous avez changé d'avis ?
                    </p>
                    <p style="margin:0 0 12px;color:#1e3a8a;font-size:14px;line-height:1.6;">
                      Contactez-nous avant le <strong>${formattedDate}</strong> pour annuler la suppression de votre compte.
                    </p>
                    <a href="mailto:${SUPPORT_EMAIL}?subject=Annulation%20suppression%20compte&body=Bonjour%2C%20je%20souhaite%20annuler%20la%20suppression%20de%20mon%20compte%20associ%C3%A9%20%C3%A0%20${encodeURIComponent(email)}"
                       style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600;">
                      Contacter le support →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;color:#9ca3af;font-size:13px;line-height:1.6;">
                Si vous n'êtes pas à l'origine de cette demande, contactez immédiatement notre support à <a href="mailto:${SUPPORT_EMAIL}" style="color:#2563eb;">${SUPPORT_EMAIL}</a>.
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f9fafb;border-radius:0 0 12px 12px;padding:24px 40px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 4px;color:#6b7280;font-size:12px;">
                © ${new Date().getFullYear()} WeSafe — Tous droits réservés
              </p>
              <p style="margin:0;color:#9ca3af;font-size:11px;">
                Cet email a été envoyé automatiquement, merci de ne pas y répondre directement.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

		const resendRes = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${RESEND_API_KEY}`,
			},
			body: JSON.stringify({
				from: `${FROM_NAME} <${FROM_EMAIL}>`,
				to: [email],
				subject:
					"Confirmation de suppression de votre compte WeSafe",
				html,
			}),
		});

		if (!resendRes.ok) {
			const errorText = await resendRes.text();
			console.error("Resend error:", errorText);
			return new Response(
				JSON.stringify({ error: "Email sending failed", detail: errorText }),
				{
					status: 500,
					headers: {
						...corsHeaders,
						"Content-Type": "application/json",
					},
				},
			);
		}

		const data = await resendRes.json();
		return new Response(JSON.stringify({ success: true, id: data.id }), {
			status: 200,
			headers: { ...corsHeaders, "Content-Type": "application/json" },
		});
	} catch (e) {
		console.error("Edge function error:", e);
		return new Response(JSON.stringify({ error: e.message }), {
			status: 500,
			headers: { ...corsHeaders, "Content-Type": "application/json" },
		});
	}
});
