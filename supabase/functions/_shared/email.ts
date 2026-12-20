/**
 * Gabarit commun des emails WeSafe (nouvelle DA de l'app et du site).
 *
 * Chaque Edge Function ne fournit que son contenu :
 *
 *   const html = renderEmail({
 *     preheader: "Texte d'aperçu dans la boîte de réception",
 *     eyebrow: { label: "Candidature", tone: "success" },
 *     title: "Bonne nouvelle, Karim",
 *     blocks: [
 *       paragraph("Votre candidature a été <strong>sélectionnée</strong>."),
 *       details([["Offre", "Agent SSIAP 1"], ["Entreprise", "Acme"]]),
 *       button("Ouvrir WeSafe", APP_LINK),
 *     ],
 *   });
 *
 * Règles :
 * - mise en page en tableaux et styles en ligne (Gmail, Outlook, Apple Mail) ;
 * - toute valeur venant d'un utilisateur passe par esc() ;
 * - paragraph() et note() acceptent du HTML simple (<strong>, <br>, <a>) :
 *   n'y insérer que des valeurs déjà échappées.
 * Le logo est servi par le site (wesafe-dashboard/public/email/wesafe-logo.png).
 */

export const SITE_URL = "https://wesafeapp.fr";
export const APP_LINK = SITE_URL;

/**
 * Lien d'email vers une page précise : ouvre l'app si elle est installée
 * (lien universel), sinon la page équivalente du site, après connexion si
 * besoin. Cibles : wesafe-app/utils/goLinks.js et wesafe-dashboard/src/lib/go-links.js
 * (candidature/<id>, candidatures, offre/<id>, offres, publier, documents,
 * profil, abonnement, formations, formateur, notification/<id>, accueil).
 */
export const goLink = (target: string) => `${SITE_URL}/go/${target}`;
const LOGO_URL = `${SITE_URL}/email/wesafe-logo.png`;
const SUPPORT_EMAIL = "support@wesafeapp.fr";

/** Couleurs de la DA (constants/Colors.ts de l'app, globals.css du site). */
export const BRAND = {
	primary: "#6D5EF8",
	primarySoft: "#F1EFFF",
	text: "#0F172A",
	body: "#334155",
	muted: "#64748B",
	border: "#E5E7EB",
	background: "#F4F4F7",
	card: "#FFFFFF",
};

export type Tone = "brand" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, { fg: string; bg: string; border: string }> = {
	brand: { fg: "#5B4BE0", bg: "#F1EFFF", border: "#DCD7FF" },
	success: { fg: "#15803D", bg: "#ECFDF3", border: "#BBF7D0" },
	warning: { fg: "#B45309", bg: "#FFFBEB", border: "#FDE68A" },
	danger: { fg: "#B91C1C", bg: "#FEF2F2", border: "#FECACA" },
	info: { fg: "#0369A1", bg: "#F0F9FF", border: "#BAE6FD" },
};

const FONT =
	"'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Échappe une valeur pour l'insérer dans le HTML. */
export const esc = (value: unknown): string =>
	String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

/** Convertit les entités HTML courantes d'un ancien texte en texte brut (titres). */
export const plain = (value: string) =>
	value
		.replace(/<br\s*\/?>/gi, " ")
		.replace(/&nbsp;/g, "\u00a0")
		.replace(/&#39;|&rsquo;|&apos;/g, "’")
		.replace(/&amp;/g, "&");

// ─── Blocs ─────────────────────────────────────────────────────────────────

/** Paragraphe de texte (HTML simple autorisé, valeurs déjà échappées). */
export const paragraph = (html: string) =>
	`<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${BRAND.body};">${html}</p>`;

/** Petit texte secondaire. */
export const note = (html: string) =>
	`<p style="margin:0 0 16px;font-family:${FONT};font-size:13px;line-height:20px;color:${BRAND.muted};">${html}</p>`;

/** Sous-titre de section. */
export const heading = (text: string) =>
	`<p style="margin:8px 0 12px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.4px;text-transform:uppercase;color:${BRAND.muted};">${esc(text)}</p>`;

/** Bouton principal (compatible Outlook). */
export const button = (label: string, url: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
	<tr>
		<td align="center" bgcolor="${BRAND.primary}" style="border-radius:12px;">
			<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:12px;">${esc(label)}</a>
		</td>
	</tr>
</table>`;

/** Encadré coloré (titre facultatif, corps en HTML simple). */
export const callout = (tone: Tone, bodyHtml: string, title?: string) => {
	const t = TONES[tone];
	return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
	<tr>
		<td style="padding:16px 18px;background:${t.bg};border:1px solid ${t.border};border-radius:12px;font-family:${FONT};">
			${title ? `<p style="margin:0 0 4px;font-size:15px;line-height:22px;font-weight:600;color:${t.fg};">${esc(title)}</p>` : ""}
			<p style="margin:0;font-size:14px;line-height:22px;color:${BRAND.body};">${bodyHtml}</p>
		</td>
	</tr>
</table>`;
};

/** Code à usage unique (OTP), en grand. */
export const code = (value: string, caption?: string) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;">
	<tr>
		<td align="center" style="padding:22px 16px;background:${BRAND.primarySoft};border-radius:14px;">
			<p style="margin:0;font-family:'SF Mono', Menlo, Consolas, monospace;font-size:34px;line-height:40px;font-weight:700;letter-spacing:10px;color:${BRAND.primary};">${esc(value)}</p>
			${caption ? `<p style="margin:8px 0 0;font-family:${FONT};font-size:13px;line-height:18px;color:${BRAND.muted};">${esc(caption)}</p>` : ""}
		</td>
	</tr>
</table>`;

/** Liste libellé / valeur (valeurs échappées ici). */
export const details = (rows: Array<[string, unknown] | null | false | undefined>) => {
	const visible = rows.filter(
		(r): r is [string, unknown] =>
			!!r && r[1] !== null && r[1] !== undefined && String(r[1]).trim() !== "",
	);
	if (!visible.length) return "";
	return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid ${BRAND.border};border-radius:12px;border-collapse:separate;">
	${visible
		.map(
			([label, value], i) => `
	<tr>
		<td style="padding:12px 16px;${i ? `border-top:1px solid ${BRAND.border};` : ""}font-family:${FONT};font-size:13px;line-height:20px;color:${BRAND.muted};width:40%;vertical-align:top;">${esc(label)}</td>
		<td style="padding:12px 16px;${i ? `border-top:1px solid ${BRAND.border};` : ""}font-family:${FONT};font-size:14px;line-height:20px;color:${BRAND.text};font-weight:500;vertical-align:top;">${esc(value)}</td>
	</tr>`,
		)
		.join("")}
</table>`;
};

/** Liste à puces (éléments échappés ici). */
export const bullets = (items: unknown[]) =>
	`<ul style="margin:0 0 20px;padding:0 0 0 20px;font-family:${FONT};font-size:15px;line-height:24px;color:${BRAND.body};">${items
		.filter(Boolean)
		.map((item) => `<li style="margin:0 0 6px;">${esc(item)}</li>`)
		.join("")}</ul>`;

/** Étapes numérotées (texte échappé ici). */
export const steps = (items: string[]) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
	${items
		.map(
			(item, i) => `
	<tr>
		<td width="36" style="padding:0 0 12px;vertical-align:top;">
			<div style="width:26px;height:26px;border-radius:13px;background:${BRAND.primarySoft};color:${BRAND.primary};font-family:${FONT};font-size:13px;line-height:26px;font-weight:700;text-align:center;">${i + 1}</div>
		</td>
		<td style="padding:3px 0 12px;font-family:${FONT};font-size:15px;line-height:22px;color:${BRAND.body};">${esc(item)}</td>
	</tr>`,
		)
		.join("")}
</table>`;

/** Séparateur fin. */
export const divider = () =>
	`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td style="border-top:1px solid ${BRAND.border};font-size:0;line-height:0;">&nbsp;</td></tr></table>`;

// ─── Gabarit ───────────────────────────────────────────────────────────────

export type EmailOptions = {
	/** Texte d'aperçu affiché dans la boîte de réception. */
	preheader?: string;
	/** Pastille au-dessus du titre. */
	eyebrow?: { label: string; tone?: Tone };
	title: string;
	blocks: string[];
	/** Mention sous la carte (raison de l'envoi). */
	footerNote?: string;
	/** Email transactionnel (OTP, mot de passe…) : pas de lien vers les réglages. */
	transactional?: boolean;
};

export const renderEmail = ({
	preheader,
	eyebrow,
	title,
	blocks,
	footerNote,
	transactional,
}: EmailOptions) => {
	const tone = TONES[eyebrow?.tone ?? "brand"];
	return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<meta name="color-scheme" content="light" />
	<meta name="supported-color-schemes" content="light" />
	<title>${esc(title)}</title>
	<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
	<style>
		@media (max-width: 620px) {
			.ws-card { padding: 28px 22px !important; border-radius: 0 !important; }
			.ws-outer { padding: 0 !important; }
		}
		a { color: ${BRAND.primary}; }
	</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.background};-webkit-text-size-adjust:100%;">
	${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>` : ""}
	<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.background};">
		<tr>
			<td class="ws-outer" align="center" style="padding:32px 16px;">
				<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
					<tr>
						<td style="padding:0 4px 20px;">
							<a href="${SITE_URL}" target="_blank" style="text-decoration:none;">
								<img src="${LOGO_URL}" width="132" height="45" alt="WeSafe Recruitment" style="display:block;border:0;outline:none;height:45px;width:132px;" />
							</a>
						</td>
					</tr>
					<tr>
						<td class="ws-card" style="padding:36px 36px 20px;background:${BRAND.card};border:1px solid ${BRAND.border};border-radius:20px;">
							${
								eyebrow
									? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;"><tr><td style="padding:4px 10px;background:${tone.bg};border-radius:999px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;color:${tone.fg};">${esc(eyebrow.label)}</td></tr></table>`
									: ""
							}
							<h1 style="margin:0 0 16px;font-family:${FONT};font-size:24px;line-height:31px;font-weight:700;letter-spacing:-0.4px;color:${BRAND.text};">${esc(title)}</h1>
							${blocks.filter(Boolean).join("\n")}
						</td>
					</tr>
					<tr>
						<td style="padding:24px 12px 0;font-family:${FONT};font-size:12px;line-height:19px;color:${BRAND.muted};text-align:center;">
							${footerNote ? `<p style="margin:0 0 8px;">${esc(footerNote)}</p>` : ""}
							<p style="margin:0 0 8px;">
								${
									transactional
										? "Email automatique, merci de ne pas y répondre."
										: "Gérez vos emails dans l'app : Paramètres &gt; Notifications."
								}
								Une question ? <a href="mailto:${SUPPORT_EMAIL}" style="color:${BRAND.muted};text-decoration:underline;">${SUPPORT_EMAIL}</a>
							</p>
							<p style="margin:0;">
								<a href="${SITE_URL}" style="color:${BRAND.muted};text-decoration:none;font-weight:600;">WeSafe Recruitment</a>
								· Emploi et formation en sécurité privée
							</p>
						</td>
					</tr>
				</table>
			</td>
		</tr>
	</table>
</body>
</html>`;
};

// ─── Préférences ───────────────────────────────────────────────────────────

type SupabaseLike = {
	from: (table: string) => {
		select: (cols: string) => {
			eq: (col: string, value: string) => {
				maybeSingle: () => PromiseLike<{ data: Record<string, unknown> | null }>;
			};
		};
	};
};

/**
 * Le destinataire a-t-il coupé les emails (Paramètres > Notifications par
 * e-mail) ? La préférence est dans profiles, companies ou training_centers.
 * Ne s'applique pas aux emails transactionnels (OTP, contrat, facture…).
 */
export const emailsDisabled = async (supabase: SupabaseLike, userId?: string | null) => {
	if (!userId) return false;
	const rows = await Promise.all(
		["profiles", "companies", "training_centers"].map((table) =>
			supabase.from(table).select("email_notifications").eq("id", userId).maybeSingle(),
		),
	);
	return rows.some((r) => r.data?.email_notifications === false);
};

/**
 * Préférence email du destinataire, retrouvé par son adresse (les fonctions
 * reçoivent l'email, pas l'identifiant). Utilise la clé service role via
 * PostgREST, sans dépendance. En cas d'erreur, l'email part (on ne bloque
 * jamais un envoi sur une panne de lecture).
 * À n'utiliser que pour les emails de notification : jamais pour un code,
 * un mot de passe, une facture ou une suppression de compte.
 */
export const emailOptedOut = async (email?: string | null): Promise<boolean> => {
	const url = Deno.env.get("SUPABASE_URL");
	const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	if (!email || !url || !key) return false;
	const headers = {
		apikey: key,
		Authorization: `Bearer ${key}`,
		"Content-Type": "application/json",
	};
	try {
		const idRes = await fetch(`${url}/rest/v1/rpc/get_user_id_by_email`, {
			method: "POST",
			headers,
			body: JSON.stringify({ p_email: email.trim().toLowerCase() }),
		});
		if (!idRes.ok) return false;
		const userId = await idRes.json();
		if (!userId || typeof userId !== "string") return false;
		const rows = await Promise.all(
			["profiles", "companies", "training_centers"].map(async (table) => {
				const res = await fetch(
					`${url}/rest/v1/${table}?id=eq.${encodeURIComponent(userId)}&select=email_notifications`,
					{ headers },
				);
				return res.ok ? ((await res.json()) as Array<{ email_notifications?: boolean | null }>) : [];
			}),
		);
		return rows.some((list) => list.some((r) => r.email_notifications === false));
	} catch (e) {
		console.warn("Préférence email illisible, envoi maintenu :", e);
		return false;
	}
};
