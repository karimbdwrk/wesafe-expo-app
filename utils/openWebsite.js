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
import * as WebBrowser from "expo-web-browser";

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

/** Jeton encore valide le temps d'ouvrir le site (renouvelé s'il expire sous 2 min). */
export const freshAccessToken = async (accessToken, refreshToken) => {
	let token = accessToken;
	if (token && refreshToken && secondsLeft(token) < 120) {
		try {
			token = await refreshToken();
		} catch {
			token = null;
		}
	}
	return token;
};

/**
 * @param {string|null} accessToken  jeton courant (useAuth)
 * @param {string} path              page du site, ex. "/dashboard/billing"
 * @param {{ refreshToken?: () => Promise<string>, returnTo?: string, inApp?: boolean }} options
 *        refreshToken : useAuth().refreshToken, pour ne pas envoyer un jeton expiré
 *        inApp : page ouverte dans une feuille de l'app (factures, gestion de
 *        l'abonnement) au lieu du navigateur ; se ferme par « OK » / retour
 */
export const openWebsite = async (
	accessToken,
	path = "/abonnements",
	{ refreshToken, returnTo, inApp = false } = {},
) => {
	const url = `${WEBSITE_URL}${path}`;
	const token = await freshAccessToken(accessToken, refreshToken);
	const open = (target) =>
		inApp
			? WebBrowser.openBrowserAsync(target, {
					presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
					dismissButtonStyle: "done",
				})
			: Linking.openURL(target);

	if (!token) {
		await open(url);
		return;
	}

	let hash = `access_token=${encodeURIComponent(token)}&token_type=bearer&from=app`;
	if (returnTo && !inApp) hash += `&return=${encodeURIComponent(returnTo)}`;
	await open(`${url}#${hash}`);
};
