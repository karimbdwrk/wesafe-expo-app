/**
 * Edge Function send-training-email — emails de la feature « formation ».
 *
 * Déclenchée par deux triggers pg_net (migration 20270119090200 : le projet
 * n'a pas les anciens Database Webhooks), méthode POST, avec l'en-tête
 * x-webhook-secret = WEBHOOK_SECRET :
 *   1. table public.notifications, événement INSERT
 *      → email au destinataire pour les décisions de vérification, les
 *        expirations, les rappels, les réservations et les relances des
 *        dossiers d'inscription incomplets (types ci-dessous) ;
 *      + « credits_gifted » (crédits Last Minute offerts par l'équipe) ;
 *      + « training_center_created » (notification de l'admin à la création
 *        d'un centre) → email de bienvenue au centre lui-même ;
 *   2. table public.trainer_invitations, événement INSERT
 *      → email d'invitation à l'adresse invitée, même sans compte WeSafe.
 *
 * Variables d'environnement (Edge Functions > Secrets) :
 *   RESEND_API_KEY, EMAIL_FROM (ex. « WeSafe <noreply@domaine.fr> »),
 *   WEBHOOK_SECRET. Les boutons pointent vers /go/… (app si installée, sinon site).
 *   SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournies par Supabase.
 *
 * Déploiement : supabase functions deploy send-training-email --no-verify-jwt
 * (l'appel vient du webhook, authentifié par le secret partagé).
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import {
	button,
	goLink,
	emailsDisabled as sharedEmailsDisabled,
	esc,
	paragraph,
	renderEmail,
} from "../_shared/email.ts";
import { centerWelcomeEmail } from "../_shared/center-welcome-email.ts";
import { creditsGiftedEmail } from "../_shared/credits-email.ts";
import { onboardingReminderEmail } from "../_shared/onboarding-email.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";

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
	// Relance d'un dossier d'inscription incomplet (candidat, entreprise, centre)
	"onboarding_reminder",
	// Crédits Last Minute offerts par l'équipe (registre des crédits)
	"credits_gifted",
]);
// trainer_invitation : l'email part du webhook trainer_invitations (couvre
// aussi les adresses sans compte), pas de doublon ici.

type WebhookPayload = {
	type: "INSERT" | "UPDATE" | "DELETE";
	table: string;
	schema: string;
	record: Record<string, unknown>;
};

/** Gabarit commun WeSafe : un titre, des paragraphes (texte brut) et un bouton. */
const layout = (title: string, paragraphs: string[], cta?: string, url = goLink("accueil")) =>
	renderEmail({
		preheader: paragraphs[0],
		eyebrow: { label: "Formation", tone: "brand" },
		title,
		blocks: [
			...paragraphs.map((p) => paragraph(esc(p))),
			cta ? button(cta, url) : "",
		],
		footerNote:
			"Vous recevez cet email car vous avez un compte WeSafe ou une invitation d'un centre de formation.",
	});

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

const emailsDisabled = (userId: string) => sharedEmailsDisabled(supabase, userId);

/**
 * Email de bienvenue d'un centre, à partir de la notification envoyée à
 * l'admin à sa création (app et site, toutes versions). Tout est relu en
 * base : la notification, puis un centre créé il y a moins d'une heure dont
 * l'id est l'auteur de la notification. L'email part à l'adresse du compte.
 */
const handleCenterWelcome = async (record: Record<string, unknown>) => {
	const { data: stored } = await supabase
		.from("notifications")
		.select("type, actor_id")
		.eq("id", record.id)
		.maybeSingle();
	if (stored?.type !== "training_center_created" || !stored.actor_id) return "unknown";
	const { data: center } = await supabase
		.from("training_centers")
		.select("name")
		.eq("id", stored.actor_id)
		.gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
		.maybeSingle();
	if (!center) return "no-recent-center";
	const { data, error } = await supabase.auth.admin.getUserById(String(stored.actor_id));
	if (error || !data?.user?.email) return "no-email";
	const { subject, html } = centerWelcomeEmail(String(center.name));
	await sendEmail(data.user.email, subject, html);
	return "sent";
};

/** Email d'une notification de vérification / expiration. */
const handleNotification = async (record: Record<string, unknown>) => {
	if (record.type === "training_center_created") return handleCenterWelcome(record);
	if (!EMAIL_NOTIFICATION_TYPES.has(String(record.type))) return "ignored";
	if (await emailsDisabled(String(record.recipient_id))) return "opted-out";
	const { data, error } = await supabase.auth.admin.getUserById(
		String(record.recipient_id),
	);
	if (error || !data?.user?.email) return "no-email";

	if (record.type === "onboarding_reminder") {
		// Contenu relu en base (le payload du webhook n'est pas une source sûre)
		const { data: stored } = await supabase
			.from("notifications")
			.select("id, type, title, metadata")
			.eq("id", record.id)
			.maybeSingle();
		if (!stored || stored.type !== "onboarding_reminder") return "unknown";
		const { subject, html } = onboardingReminderEmail(stored);
		await sendEmail(data.user.email, subject, html);
		return "sent";
	}

	if (record.type === "credits_gifted") {
		const { data: stored } = await supabase
			.from("notifications")
			.select("id, type, title, body")
			.eq("id", record.id)
			.maybeSingle();
		if (!stored || stored.type !== "credits_gifted") return "unknown";
		const { subject, html } = creditsGiftedEmail(stored);
		await sendEmail(data.user.email, subject, html);
		return "sent";
	}

	const title = String(record.title ?? "WeSafe");
	await sendEmail(
		data.user.email,
		title,
		layout(title, [String(record.body ?? "")], "Voir le détail", goLink(`notification/${String(record.id)}`)),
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
		`Pour répondre, connectez-vous à WeSafe (app ou site) avec cette adresse (${String(record.email)}) : l'invitation vous attend dans votre Espace formateur. Pas encore de compte ? Créez un profil candidat avec cette même adresse. L'invitation est valable 30 jours.`,
	);
	await sendEmail(
		String(record.email),
		`${centerName} vous invite à rejoindre son équipe`,
		layout(
			"Invitation d'un centre de formation",
			paragraphs,
			"Voir l'invitation",
			goLink("formateur"),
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
