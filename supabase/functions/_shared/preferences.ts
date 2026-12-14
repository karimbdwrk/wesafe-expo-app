/**
 * Préférences de notification des utilisateurs (Paramètres > Notifications).
 * Colonnes push_notifications / email_notifications de profiles, companies
 * ou training_centers selon le compte. Lecture via PostgREST avec la clé
 * service role, sans dépendance. En cas d'erreur, l'envoi est maintenu.
 */

type Pref = "push_notifications" | "email_notifications";

/** Le réglage est-il explicitement désactivé pour cet utilisateur ? */
export const notificationPrefDisabled = async (
	userId: string | null | undefined,
	pref: Pref,
): Promise<boolean> => {
	const url = Deno.env.get("SUPABASE_URL");
	const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	if (!userId || !url || !key) return false;
	const headers = { apikey: key, Authorization: `Bearer ${key}` };
	try {
		const rows = await Promise.all(
			["profiles", "companies", "training_centers"].map(async (table) => {
				const res = await fetch(
					`${url}/rest/v1/${table}?id=eq.${encodeURIComponent(userId)}&select=${pref}`,
					{ headers },
				);
				return res.ok ? ((await res.json()) as Array<Record<string, unknown>>) : [];
			}),
		);
		return rows.some((list) => list.some((r) => r[pref] === false));
	} catch (e) {
		console.warn(`Préférence ${pref} illisible, envoi maintenu :`, e);
		return false;
	}
};

/** L'utilisateur a-t-il coupé les notifications push ? */
export const pushDisabled = (userId: string | null | undefined) =>
	notificationPrefDisabled(userId, "push_notifications");
