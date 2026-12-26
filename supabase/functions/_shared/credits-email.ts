/**
 * Email « WeSafe vous offre des crédits Last Minute », envoyé par
 * send-training-email à partir de la notification « credits_gifted » insérée
 * par credit_grant (registre des crédits, migration 20270205090000). Le texte
 * vient de la notification relue en base (titre, corps avec l'échéance).
 */
import { button, callout, esc, goLink, paragraph, renderEmail } from "./email.ts";

type CreditsNotification = { title?: string | null; body?: string | null };

export function creditsGiftedEmail(n: CreditsNotification): { subject: string; html: string } {
	const title = String(n.title ?? "WeSafe vous offre des crédits Last Minute");
	const body = String(n.body ?? "Ils sont disponibles pour publier vos annonces urgentes.");
	return {
		subject: title,
		html: renderEmail({
			preheader: body,
			eyebrow: { label: "Crédits Last Minute", tone: "success" },
			title,
			blocks: [
				paragraph(esc(body)),
				callout(
					"info",
					"Un crédit = une annonce Last Minute, mise en avant auprès des agents disponibles tout de suite. Il est utilisé à la publication de l'annonce.",
				),
				button("Voir mes crédits", goLink("abonnement")),
			],
			footerNote: "Vous recevez cet email car vous avez un compte entreprise WeSafe.",
		}),
	};
}
