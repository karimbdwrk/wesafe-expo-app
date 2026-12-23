/**
 * Synchronise public.newsletter_subscribers avec les contacts Resend
 * (segment « Newsletter WeSafe », propriété « role »), pour envoyer la
 * newsletter avec les Broadcasts de Resend (désinscription gérée par Resend).
 *
 * Trois appels possibles, tous en POST :
 *   1. trigger pg_net de la table (migration 20270121090000), en-tête
 *      x-webhook-secret = WEBHOOK_SECRET, corps { type, record, old_record } :
 *        INSERT / UPDATE → contact créé ou mis à jour, ajouté au segment ;
 *        DELETE          → contact supprimé de Resend.
 *   2. reprise des abonnés existants : même en-tête, corps
 *      { "action": "backfill", "offset": 0 } ; traite 200 lignes par appel et
 *      renvoie next_offset tant qu'il en reste (rappeler avec cette valeur).
 *   3. webhook Resend (en-têtes svix-*, signé avec RESEND_WEBHOOK_SECRET) :
 *      contact désinscrit (lien de désinscription d'un Broadcast) ou supprimé
 *      dans Resend → la ligne est supprimée de newsletter_subscribers.
 *
 * Secrets : RESEND_CONTACTS_API_KEY (clé Resend « Full access » : la clé
 * d'envoi RESEND_API_KEY ne peut pas gérer les contacts), WEBHOOK_SECRET, RESEND_WEBHOOK_SECRET (whsec_…,
 * webhook Resend « contact.updated » + « contact.deleted » vers cette fonction).
 * Déploiement : supabase functions deploy sync-newsletter-contact --no-verify-jwt --workdir .
 */

// Clé « Full access » réservée aux contacts : RESEND_API_KEY ne sert qu'à l'envoi
const RESEND_API_KEY = Deno.env.get("RESEND_CONTACTS_API_KEY") ?? Deno.env.get("RESEND_API_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const RESEND_WEBHOOK_SECRET = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const SEGMENT_NAME = "Newsletter WeSafe";
const ROLE_PROPERTY = "role";
const BACKFILL_PAGE = 200;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── API Resend ───────────────────────────────────────────────────────────────

/** Appel de l'API Resend ; une nouvelle tentative après 1 s si la limite (10 req/s) est atteinte. */
const resend = async (method: string, path: string, body?: unknown): Promise<Response> => {
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(`https://api.resend.com${path}`, {
			method,
			headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		if (res.status !== 429 || attempt >= 2) return res;
		await sleep(1000);
	}
};

const fail = async (what: string, res: Response) => {
	throw new Error(`${what} : ${res.status} ${await res.text()}`);
};

let segmentId: string | null = null;

/** Identifiant du segment de la newsletter, créé au premier appel s'il n'existe pas. */
const getSegmentId = async (): Promise<string> => {
	if (segmentId) return segmentId;
	const list = await resend("GET", "/segments");
	if (!list.ok) await fail("Liste des segments", list);
	const found = ((await list.json())?.data ?? []).find((s: { name: string }) => s.name === SEGMENT_NAME);
	if (found?.id) return (segmentId = found.id as string);
	const created = await resend("POST", "/segments", { name: SEGMENT_NAME });
	if (!created.ok) await fail("Création du segment", created);
	return (segmentId = (await created.json()).id as string);
};

let propertyReady = false;

/** Crée la propriété de contact « role » si elle n'existe pas encore. */
const ensureRoleProperty = async () => {
	if (propertyReady) return;
	const list = await resend("GET", "/contact-properties");
	if (!list.ok) await fail("Liste des propriétés", list);
	const exists = ((await list.json())?.data ?? []).some((p: { key: string }) => p.key === ROLE_PROPERTY);
	if (!exists) {
		const created = await resend("POST", "/contact-properties", { key: ROLE_PROPERTY, type: "string" });
		if (!created.ok) await fail("Création de la propriété role", created);
	}
	propertyReady = true;
};

const normalize = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase() : "");

/** Contact abonné, dans le segment, avec son profil (« Je suis… » du formulaire). */
const upsertContact = async (email: string, role: string | null) => {
	const [segment] = await Promise.all([getSegmentId(), ensureRoleProperty()]);
	const properties = { [ROLE_PROPERTY]: role ?? "" };
	const path = `/contacts/${encodeURIComponent(email)}`;

	// Réinscription sur le site = nouveau consentement : unsubscribed repasse à false
	const updated = await resend("PATCH", path, { unsubscribed: false, properties });
	if (updated.status === 404) {
		const created = await resend("POST", "/contacts", {
			email,
			unsubscribed: false,
			properties,
			segments: [{ id: segment }],
		});
		if (!created.ok) await fail(`Création du contact ${email}`, created);
		return;
	}
	if (!updated.ok) await fail(`Mise à jour du contact ${email}`, updated);
	const added = await resend("POST", `${path}/segments/${segment}`);
	// Déjà dans le segment : pas une erreur
	if (!added.ok && ![409, 422].includes(added.status)) await fail(`Ajout au segment de ${email}`, added);
};

const deleteContact = async (email: string) => {
	const res = await resend("DELETE", `/contacts/${encodeURIComponent(email)}`);
	if (!res.ok && res.status !== 404) await fail(`Suppression du contact ${email}`, res);
};

// ── Base (clé service role) ─────────────────────────────────────────────────

const db = (path: string, init: RequestInit = {}) =>
	fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
		...init,
		headers: {
			apikey: SERVICE_KEY,
			Authorization: `Bearer ${SERVICE_KEY}`,
			"Content-Type": "application/json",
			...(init.headers ?? {}),
		},
	});

// ── Webhook Resend (signature Svix) ─────────────────────────────────────────

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const bytesToB64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

const verifySvix = async (req: Request, payload: string): Promise<boolean> => {
	const id = req.headers.get("svix-id");
	const timestamp = req.headers.get("svix-timestamp");
	const signatures = req.headers.get("svix-signature");
	if (!id || !timestamp || !signatures || !RESEND_WEBHOOK_SECRET) return false;
	// Rejeu : au plus 5 minutes d'écart
	if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
	const key = await crypto.subtle.importKey(
		"raw",
		b64ToBytes(RESEND_WEBHOOK_SECRET.replace(/^whsec_/, "")),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const expected = bytesToB64(
		await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${payload}`)),
	);
	return signatures.split(" ").some((s) => s.split(",")[1] === expected);
};

const handleResendWebhook = async (req: Request, payload: string) => {
	if (!(await verifySvix(req, payload))) return json({ error: "Signature invalide" }, 401);
	const event = JSON.parse(payload);
	const email = normalize(event?.data?.email);
	const leaves =
		(event?.type === "contact.updated" && event?.data?.unsubscribed === true) || event?.type === "contact.deleted";
	if (!email || !leaves) return json({ ignored: event?.type ?? null });
	const res = await db(`newsletter_subscribers?email=eq.${encodeURIComponent(email)}`, {
		method: "DELETE",
		headers: { Prefer: "return=minimal" },
	});
	if (!res.ok) await fail("Suppression de l'abonné", res);
	return json({ removed: email });
};

// ── Reprise des abonnés existants ───────────────────────────────────────────

const backfill = async (offset: number) => {
	const res = await db(
		`newsletter_subscribers?select=email,role&order=created_at.asc,id.asc&limit=${BACKFILL_PAGE}&offset=${offset}`,
	);
	if (!res.ok) await fail("Lecture des abonnés", res);
	const rows: { email: string; role: string | null }[] = await res.json();
	const errors: string[] = [];
	for (const row of rows) {
		try {
			await upsertContact(normalize(row.email), row.role);
		} catch (e) {
			errors.push(e instanceof Error ? e.message : String(e));
		}
		await sleep(250); // jusqu'à 2 appels par abonné : reste sous 10 req/s
	}
	return json({
		processed: rows.length,
		errors,
		next_offset: rows.length === BACKFILL_PAGE ? offset + rows.length : null,
	});
};

Deno.serve(async (req) => {
	if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
	const payload = await req.text();

	try {
		if (req.headers.get("svix-signature")) return await handleResendWebhook(req, payload);

		if (!WEBHOOK_SECRET || req.headers.get("x-webhook-secret") !== WEBHOOK_SECRET) {
			return json({ error: "Non autorisé" }, 401);
		}
		const body = JSON.parse(payload || "{}");

		if (body?.action === "backfill") return await backfill(Math.max(0, Number(body.offset) || 0));

		const email = normalize(body?.record?.email);
		const oldEmail = normalize(body?.old_record?.email);
		switch (body?.type) {
			case "INSERT":
				if (email) await upsertContact(email, body.record.role ?? null);
				break;
			case "UPDATE":
				if (oldEmail && oldEmail !== email) await deleteContact(oldEmail);
				if (email) await upsertContact(email, body.record.role ?? null);
				break;
			case "DELETE":
				if (oldEmail) await deleteContact(oldEmail);
				break;
			default:
				return json({ error: "Événement inconnu" }, 400);
		}
		return json({ ok: true });
	} catch (error) {
		console.error("sync-newsletter-contact :", error);
		return json({ error: error instanceof Error ? error.message : String(error) }, 500);
	}
});
