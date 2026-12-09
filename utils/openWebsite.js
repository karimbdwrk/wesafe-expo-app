/**
 * Ouvre le site WeSafe (achat d'abonnements / crédits) sans redemander la
 * connexion.
 *
 * Seul l'access token part dans le hash de l'URL : le site l'échange contre sa
 * propre session (page /auth/app du dashboard). Le refresh token de l'app n'est
 * jamais transmis : si le site le renouvelait, l'app serait déconnectée.
 * `returnTo` = route de l'app à rouvrir via le bouton « Retourner dans l'app »
 * du site (lien wesafe-app://<returnTo>).
 */
import { Linking } from "react-native";
import Constants from "expo-constants";

const { WEBSITE_URL = "https://wesafeapp.fr" } = Constants.expoConfig.extra;

/** Secondes avant expiration du JWT (0 si illisible). */
const secondsLeft = (token) => {
	try {
		let payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
		payload += "=".repeat((4 - (payload.length % 4)) % 4);
		const { exp } = JSON.parse(globalThis.atob(payload));
		return exp - Date.now() / 1000;
	} catch {
		return 0;
	}
};

/**
 * @param {string|null} accessToken  jeton courant (useAuth)
 * @param {string} path              page du site, ex. "/dashboard/billing"
 * @param {{ refreshToken?: () => Promise<string>, returnTo?: string }} options
 *        refreshToken : useAuth().refreshToken, pour ne pas envoyer un jeton expiré
 */
export const openWebsite = async (
	accessToken,
	path = "/abonnements",
	{ refreshToken, returnTo } = {},
) => {
	const url = `${WEBSITE_URL}${path}`;
	let token = accessToken;

	// Le site a besoin d'un jeton encore valide le temps d'ouvrir le navigateur
	if (token && refreshToken && secondsLeft(token) < 120) {
		try {
			token = await refreshToken();
		} catch {
			token = null;
		}
	}

	if (!token) {
		await Linking.openURL(url);
		return;
	}

	let hash = `access_token=${encodeURIComponent(token)}&token_type=bearer&from=app`;
	if (returnTo) hash += `&return=${encodeURIComponent(returnTo)}`;
	await Linking.openURL(`${url}#${hash}`);
};
