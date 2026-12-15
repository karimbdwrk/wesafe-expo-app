/**
 * URL signée (temporaire) d'un fichier Supabase Storage à partir de l'URL
 * enregistrée en base. Les documents pro sont dans un bucket privé
 * (pro-documents) : l'URL « publique » stockée par prodocs ne s'ouvre pas.
 * Même extraction bucket + chemin que le dashboard admin (getSignedUrl).
 */
import { createSupabaseClient } from "@/lib/supabase";

// …/storage/v1/object/[public|sign|authenticated/]<bucket>/<chemin> (les
// tampons sont enregistrés sans « public/ »)
const STORAGE_URL_RE =
	/storage\/v1\/object\/(?:(?:public|sign|authenticated)\/)?([^/]+)\/([^?#]+)/;

/** { bucket, path } d'une URL Supabase Storage, ou null. */
export const parseStorageUrl = (url) => {
	const match = String(url || "").match(STORAGE_URL_RE);
	return match
		? { bucket: match[1], path: decodeURIComponent(match[2]) }
		: null;
};

/**
 * @param {string} accessToken JWT de l'utilisateur (la RLS du bucket s'applique)
 * @param {string} url URL enregistrée (publique ou déjà signée)
 * @param {number} expiresIn durée de validité en secondes
 * @returns {Promise<string>} URL signée
 */
export const getSignedStorageUrl = async (accessToken, url, expiresIn = 600) => {
	const parsed = parseStorageUrl(url);
	if (!parsed) return url;
	const { data, error } = await createSupabaseClient(accessToken)
		.storage.from(parsed.bucket)
		.createSignedUrl(parsed.path, expiresIn);
	if (error) throw error;
	return data.signedUrl;
};

/**
 * Comme getSignedStorageUrl, mais renvoie l'URL d'origine si la signature
 * échoue (bucket encore public sans règle de lecture, fichier absent…).
 * Pour les signatures, tampons et contrats, qui passent en bucket privé.
 */
export const signedOrOriginal = async (accessToken, url, expiresIn = 3600) => {
	if (!url) return url;
	try {
		return await getSignedStorageUrl(accessToken, url, expiresIn);
	} catch {
		return url;
	}
};

/** Copie de `obj` dont les champs `keys` (URLs Storage) sont signés. */
export const withSignedUrls = async (accessToken, obj, keys) => {
	if (!obj) return obj;
	const signed = await Promise.all(
		keys.map((k) => signedOrOriginal(accessToken, obj[k])),
	);
	return {
		...obj,
		...Object.fromEntries(keys.map((k, i) => [k, signed[i] ?? obj[k]])),
	};
};
