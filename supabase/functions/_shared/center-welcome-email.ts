/**
 * Email de bienvenue d'un centre de formation, envoyé par send-training-email
 * à la création du centre (notification « training_center_created » insérée
 * par l'app et le site, puis trigger pg_net). Pendant de
 * send-company-validation-email pour les entreprises.
 */
import { goLink, button, callout, esc, heading, paragraph, renderEmail, steps } from "./email.ts";

/** Email de bienvenue d'un centre de formation (sujet + HTML). */
export function centerWelcomeEmail(centerName: string): { subject: string; html: string } {
	return { subject: "Bienvenue sur WeSafe : votre centre de formation est créé", html: buildHtml(centerName) };
}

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
