/**
 * URL signée (temporaire) d'un fichier Supabase Storage à partir de l'URL
 * enregistrée en base. Les documents pro sont dans un bucket privé
 * (pro-documents) : l'URL « publique » stockée par prodocs ne s'ouvre pas.
 * Même extraction bucket + chemin que le dashboard admin (getSignedUrl).
 */
import { createSupabaseClient } from "@/lib/supabase";

const STORAGE_URL_RE = /storage\/v1\/object\/[^/]+\/([^/]+)\/([^?#]+)/;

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
