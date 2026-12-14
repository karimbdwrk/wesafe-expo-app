/**
 * Contrôles côté serveur pour les fonctions appelables sans session
 * (anciennes versions de l'app, webhooks) : au lieu de faire confiance au
 * contenu de la requête, on vérifie en base qu'il correspond à un
 * événement réel. Lecture via PostgREST avec la clé service role.
 */

const env = () => {
	const url = Deno.env.get("SUPABASE_URL");
	const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	if (!url || !key) throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant");
	return { url, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
};

/** Identifiant auth.users d'une adresse email (RPC get_user_id_by_email). */
export const userIdByEmail = async (email: string | null | undefined): Promise<string | null> => {
	if (!email) return null;
	const { url, headers } = env();
	const res = await fetch(`${url}/rest/v1/rpc/get_user_id_by_email`, {
		method: "POST",
		headers,
		body: JSON.stringify({ p_email: email.trim().toLowerCase() }),
	});
	if (!res.ok) return null;
	const id = await res.json();
	return typeof id === "string" && id ? id : null;
};

/** Lignes d'une table, filtres PostgREST bruts (ex. "id=eq.x&select=id"). */
export const restSelect = async <T = Record<string, unknown>>(table: string, query: string): Promise<T[]> => {
	const { url, headers } = env();
	const res = await fetch(`${url}/rest/v1/${table}?${query}`, { headers });
	if (!res.ok) throw new Error(`Lecture ${table} : ${res.status} ${await res.text()}`);
	return (await res.json()) as T[];
};

/** Date ISO d'il y a n minutes. */
export const minutesAgo = (n: number) => new Date(Date.now() - n * 60 * 1000).toISOString();

/** Insère une ligne dans une table (clé service role). */
export const restInsert = async (table: string, row: Record<string, unknown>): Promise<void> => {
	const { url, headers } = env();
	const res = await fetch(`${url}/rest/v1/${table}`, {
		method: "POST",
		headers: { ...headers, Prefer: "return=minimal" },
		body: JSON.stringify(row),
	});
	if (!res.ok) throw new Error(`Insertion ${table} : ${res.status} ${await res.text()}`);
};
