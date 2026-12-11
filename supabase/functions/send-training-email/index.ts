/**
 * Edge Function send-training-email — emails de la feature « formation ».
 *
 * Déclenchée par deux Database Webhooks (Supabase > Database > Webhooks),
 * méthode POST, avec l'en-tête x-webhook-secret = WEBHOOK_SECRET :
 *   1. table public.notifications, événement INSERT
 *      → email au destinataire pour les décisions de vérification, les
 *        expirations, les rappels et les réservations (types ci-dessous) ;
 *   2. table public.trainer_invitations, événement INSERT
 *      → email d'invitation à l'adresse invitée, même sans compte WeSafe.
 *
 * Variables d'environnement (Edge Functions > Secrets) :
 *   RESEND_API_KEY, EMAIL_FROM (ex. « WeSafe <noreply@domaine.fr> »),
 *   WEBHOOK_SECRET, APP_URL (lien vers l'app ou le site, facultatif).
 *   SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournies par Supabase.
 *
 * Déploiement : supabase functions deploy send-training-email --no-verify-jwt
 * (l'appel vient du webhook, authentifié par le secret partagé).
 */
import { createClient } from "npm:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "";

const supabase = createClient(
	Deno.env.get("SUPABASE_URL") ?? "",
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
	{ auth: { persistSession: false } },
);

/** Types de notifications qui donnent lieu à un email. */
const EMAIL_NOTIFICATION_TYPES = new Set([
	"training_document_review",
	"training_document_expiring",
	"trainer_category_review",
	"training_center_review",
	"training_booking_created",
	"training_booking_update",
	"trainer_job_application",
	"trainer_job_application_update",
]);
// trainer_invitation : l'email part du webhook trainer_invitations (couvre
// aussi les adresses sans compte), pas de doublon ici.

type WebhookPayload = {
	type: "INSERT" | "UPDATE" | "DELETE";
	table: string;
	schema: string;
	record: Record<string, unknown>;
};

const escapeHtml = (v: string) =>
	v
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

/** Gabarit sobre, lisible dans tous les clients mail. */
const layout = (title: string, paragraphs: string[], cta?: string) => `
<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:24px;background:#F5F5F7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1C1C1E;">
	<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:12px;padding:32px;">
		<tr><td>
			<p style="margin:0 0 4px;font-size:13px;font-weight:600;color:#6D5EF8;">WeSafe Recruitment</p>
			<h1 style="margin:0 0 16px;font-size:22px;line-height:28px;">${escapeHtml(title)}</h1>
			${paragraphs
				.map(
					(p) =>
						`<p style="margin:0 0 12px;font-size:15px;line-height:22px;">${escapeHtml(p)}</p>`,
				)
				.join("")}
			${
				cta && APP_URL
					? `<p style="margin:24px 0 0;"><a href="${APP_URL}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#6D5EF8;color:#FFFFFF;font-weight:600;text-decoration:none;">${escapeHtml(cta)}</a></p>`
					: ""
			}
		</td></tr>
	</table>
	<p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#8E8E93;text-align:center;">
		Vous recevez cet email car vous avez un compte WeSafe ou une invitation d'un centre de formation.
	</p>
</body>
</html>`;

const sendEmail = async (to: string, subject: string, html: string) => {
	const res = await fetch("https://api.resend.com/emails", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${RESEND_API_KEY}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html }),
	});
	if (!res.ok) throw new Error(`Resend ${res.status} : ${await res.text()}`);
};

/**
 * Le destinataire a-t-il coupé les emails (Paramètres > Notifications par
 * e-mail) ? La préférence est dans profiles, companies ou training_centers
 * selon le compte.
 */
const emailsDisabled = async (userId: string) => {
	const rows = await Promise.all(
		["profiles", "companies", "training_centers"].map((table) =>
			supabase
				.from(table)
				.select("email_notifications")
				.eq("id", userId)
				.maybeSingle(),
		),
	);
	return rows.some((r) => r.data?.email_notifications === false);
};

/** Email d'une notification de vérification / expiration. */
const handleNotification = async (record: Record<string, unknown>) => {
	if (!EMAIL_NOTIFICATION_TYPES.has(String(record.type))) return "ignored";
	if (await emailsDisabled(String(record.recipient_id))) return "opted-out";
	const { data, error } = await supabase.auth.admin.getUserById(
		String(record.recipient_id),
	);
	if (error || !data?.user?.email) return "no-email";

	const title = String(record.title ?? "WeSafe");
	await sendEmail(
		data.user.email,
		title,
		layout(title, [String(record.body ?? "")], "Ouvrir WeSafe"),
	);
	return "sent";
};

/** Email d'invitation d'un formateur par un centre. */
const handleInvitation = async (record: Record<string, unknown>) => {
	if (record.status !== "pending") return "ignored";
	const { data: center } = await supabase
		.from("training_centers")
		.select("name, city")
		.eq("id", record.center_id)
		.single();
	const centerName = center?.name ?? "Un centre de formation";
	const paragraphs = [
		`${centerName}${center?.city ? ` (${center.city})` : ""} vous invite à rejoindre son équipe de formateurs sur WeSafe Recruitment.`,
	];
	if (record.message) paragraphs.push(`« ${String(record.message)} »`);
	paragraphs.push(
		`Pour répondre, connectez-vous à l'app WeSafe avec cette adresse (${String(record.email)}), puis ouvrez Compte > Espace formateur. Pas encore de compte ? Créez un profil candidat avec cette même adresse. L'invitation est valable 30 jours.`,
	);
	await sendEmail(
		String(record.email),
		`${centerName} vous invite à rejoindre son équipe`,
		layout(
			"Invitation d'un centre de formation",
			paragraphs,
			"Ouvrir WeSafe",
		),
	);
	return "sent";
};

Deno.serve(async (req) => {
	if (req.method !== "POST")
		return new Response("Method not allowed", { status: 405 });
	if (
		!WEBHOOK_SECRET ||
		req.headers.get("x-webhook-secret") !== WEBHOOK_SECRET
	)
		return new Response("Unauthorized", { status: 401 });

	try {
		const payload = (await req.json()) as WebhookPayload;
		if (payload.type !== "INSERT" || payload.schema !== "public")
			return Response.json({ result: "ignored" });

		let result = "ignored";
		if (payload.table === "notifications")
			result = await handleNotification(payload.record);
		else if (payload.table === "trainer_invitations")
			result = await handleInvitation(payload.record);

		return Response.json({ result });
	} catch (e) {
		console.error("send-training-email :", e);
		return Response.json(
			{ error: e instanceof Error ? e.message : String(e) },
			{ status: 500 },
		);
	}
});
