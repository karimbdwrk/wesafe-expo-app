import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

import { button, callout, details, esc, note, paragraph, renderEmail } from "../_shared/email.ts";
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
			role === "pro"
				? "compte professionnel"
				: role === "center"
					? "compte de centre de formation"
					: "compte candidat";

		const html = renderEmail({
			preheader: `Suppression définitive prévue le ${formattedDate}`,
			eyebrow: { label: "Suppression du compte", tone: "danger" },
			title: "Demande de suppression reçue",
			blocks: [
				paragraph(`Nous avons bien reçu la demande de suppression de votre <strong>${accountType}</strong> WeSafe associé à l'adresse <strong>${esc(email)}</strong>.`),
				details([
					["Suppression définitive le", formattedDate],
					["Délai", "30 jours à compter d'aujourd'hui"],
				]),
				paragraph("Durant cette période, votre compte est désactivé et n'est plus visible. Votre profil, vos documents et votre historique seront <strong>définitivement supprimés</strong> à l'issue de ce délai."),
				callout("info", `Contactez-nous avant le <strong>${esc(formattedDate)}</strong> pour annuler la suppression.`, "Vous avez changé d'avis ?"),
				button("Contacter le support", `mailto:${SUPPORT_EMAIL}`),
				note("Si vous n'êtes pas à l'origine de cette demande, contactez immédiatement notre support."),
			],
			transactional: true,
		});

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
