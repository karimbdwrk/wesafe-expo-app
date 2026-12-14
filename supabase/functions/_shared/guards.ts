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

/**
 * Utilisateur de la session (jeton « Authorization: Bearer … »), ou null.
 * La clé anon est aussi un JWT valide : verify_jwt ne suffit pas à identifier l'appelant.
 */
export const getAuthUser = async (req: Request): Promise<{ id: string; email: string | null } | null> => {
	const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
	if (!token) return null;
	const url = Deno.env.get("SUPABASE_URL");
	const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	if (!url || !anon) return null;
	const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
	if (!res.ok) return null;
	const user = await res.json();
	return user?.id ? { id: user.id, email: user.email ?? null } : null;
};

/** Côté de l'utilisateur dans un contrat : "candidat", "pro" ou null s'il n'y est pas partie. */
export const contractParty = async (contractId: string, userId: string): Promise<"candidat" | "pro" | null> => {
	const rows = await restSelect<{ candidate_id: string; company_id: string }>(
		"contracts",
		`id=eq.${encodeURIComponent(contractId)}&select=candidate_id,company_id&limit=1`,
	);
	const c = rows[0];
	if (!c) return null;
	if (c.candidate_id === userId) return "candidat";
	if (c.company_id === userId) return "pro";
	return null;
};

/** Réponse JSON avec en-têtes CORS. */
export const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			"Access-Control-Allow-Origin": "*",
			"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
			"Content-Type": "application/json",
		},
	});
