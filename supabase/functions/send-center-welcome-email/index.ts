/**
 * Email de bienvenue d'un centre de formation, envoyé juste après sa création
 * (app : createtrainingcenter, site : createMyCenter). Pendant de
 * send-company-validation-email pour les entreprises.
 *
 * Rien n'est lu dans le corps de la requête : le centre est celui de la
 * session (Authorization), l'email part à l'adresse du compte, et seulement
 * pour un centre créé il y a moins d'une heure (pas de renvoi à volonté).
 */
import { goLink, button, callout, esc, heading, paragraph, renderEmail, steps } from "../_shared/email.ts";
import { getAuthUser, json, minutesAgo, restSelect } from "../_shared/guards.ts";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function buildHtml(centerName: string): string {
	return renderEmail({
		preheader: "Votre centre est créé : envoyez vos documents légaux pour le faire vérifier.",
		eyebrow: { label: "Centre de formation", tone: "brand" },
		title: `Bienvenue sur WeSafe, ${centerName}`,
		blocks: [
			paragraph(
				`Le centre de formation <strong>${esc(centerName)}</strong> est créé. Notre équipe vérifie chaque centre avant que ses formations soient visibles des candidats : c'est ce qui garantit leur confiance.`,
			),
			callout(
				"info",
				"La vérification commence dès que vos 4 documents légaux sont envoyés. Vous recevrez un email à chaque décision.",
				"Centre en cours de validation",
			),
			heading("Documents à envoyer"),
			steps([
				"Déclaration d'activité (NDA)",
				"Extrait K-BIS de moins de 3 mois",
				"Attestation de vigilance URSSAF de moins de 6 mois",
				"Attestation d'assurance RC PRO en cours de validité",
			]),
			button("Envoyer mes documents", goLink("documents")),
		],
		footerNote: "Vous recevez cet email car vous venez de créer un centre de formation sur WeSafe.",
	});
}

Deno.serve(async (req) => {
	if (req.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	try {
		const user = await getAuthUser(req);
		if (!user?.email) return json({ error: "Session requise" }, 401);

		const [center] = await restSelect<{ name: string }>(
			"training_centers",
			`id=eq.${encodeURIComponent(user.id)}&created_at=gte.${encodeURIComponent(minutesAgo(60))}&select=name&limit=1`,
		);
		if (!center) return json({ error: "Aucun centre créé récemment pour ce compte" }, 404);

		const emailRes = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
			},
			body: JSON.stringify({
				from: "WeSafe <noreply@wesafeapp.fr>",
				to: [user.email],
				subject: "Bienvenue sur WeSafe : votre centre de formation est créé",
				html: buildHtml(center.name),
			}),
		});

		if (!emailRes.ok) {
			console.error("Erreur Resend:", await emailRes.text());
			return json({ error: "Erreur lors de l'envoi de l'email" }, 500);
		}

		return json({ success: true });
	} catch (error) {
		console.error("Erreur:", error);
		return json({ error: error instanceof Error ? error.message : String(error) }, 500);
	}
});
