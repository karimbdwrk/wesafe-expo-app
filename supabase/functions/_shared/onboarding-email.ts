/**
 * Email de relance d'un dossier d'inscription incomplet (notification
 * « onboarding_reminder », migration 20270119090000_onboarding_reminders).
 * Envoyé par send-training-email, qui reçoit déjà toutes les notifications.
 * metadata : { audience, step, items: [{ label, state, reason }], go }.
 */
import { button, callout, details, esc, goLink, note, paragraph, renderEmail } from "./email.ts";

type Item = { label?: string; state?: string; reason?: string | null };

const INTRO: Record<string, string> = {
	candidate:
		"Pour que l'équipe WeSafe vérifie votre profil et que vous puissiez postuler aux offres, il reste à compléter :",
	company:
		"Pour que l'équipe WeSafe valide votre entreprise et que vous puissiez publier vos offres, il reste à compléter :",
	center:
		"Pour que l'équipe WeSafe valide votre centre et que vous puissiez publier vos formations, il reste à compléter :",
};

const STATE: Record<string, string> = {
	missing: "À compléter",
	rejected: "Refusé, à renvoyer",
	expired: "Expiré, à renouveler",
};

export const onboardingReminderEmail = (notification: Record<string, unknown>) => {
	const meta = (notification.metadata ?? {}) as Record<string, unknown>;
	const items = (Array.isArray(meta.items) ? meta.items : []) as Item[];
	const audience = String(meta.audience ?? "candidate");
	const step = Number(meta.step ?? 0);
	const title = String(notification.title ?? "Il manque des éléments à votre dossier");
	const reasons = items.filter((i) => i.state === "rejected" && i.reason);

	const html = renderEmail({
		preheader: `${items.length} élément${items.length > 1 ? "s" : ""} à compléter pour finaliser votre inscription.`,
		eyebrow: { label: "Votre dossier", tone: step === 3 ? "warning" : "brand" },
		title,
		blocks: [
			paragraph(esc(INTRO[audience] ?? INTRO.candidate)),
			details(items.map((i) => [String(i.label ?? ""), STATE[String(i.state)] ?? STATE.missing])),
			reasons.length
				? callout(
						"warning",
						reasons.map((i) => `<strong>${esc(i.label)}</strong> : ${esc(i.reason)}`).join("<br>"),
						reasons.length > 1 ? "Motifs du refus" : "Motif du refus",
					)
				: "",
			button("Compléter mon dossier", goLink(String(meta.go ?? "profil"))),
			note(esc("Quelques minutes suffisent, depuis l'app WeSafe ou le site. Une fois tout envoyé, l'équipe vérifie votre dossier et vous prévient.")),
		],
		footerNote:
			"Vous recevez cet email car votre inscription sur WeSafe n'est pas terminée. Trois rappels automatiques au plus, et plus rien une fois le dossier complet.",
	});
	return { subject: title, html };
};
