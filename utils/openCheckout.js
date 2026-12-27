/**
 * Paiement d'un achat choisi dans l'app (formule, crédits Last Minute, sponsoring),
 * dans une feuille de l'app : page /paiement-app du site, connectée automatiquement,
 * sans menu ni choix à refaire. Stripe reste sur le site (pas d'achat intégré).
 *
 * La page rend la main par le lien wesafe-app://paiement?statut=ok|programme|annule :
 * la feuille se ferme seule (iOS : session éphémère, sans la fenêtre « … souhaite
 * utiliser wesafeapp.fr pour se connecter » ; Android : Custom Tab). Ce lien est
 * ignoré par la navigation de l'app (app/+native-intent.tsx).
 *
 * Seul l'access token part dans le hash (comme utils/openWebsite.js).
 */
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";

import { freshAccessToken } from "@/utils/openWebsite";

const { WEBSITE_URL = "https://wesafeapp.fr" } = Constants.expoConfig.extra;

export const CHECKOUT_RETURN_URL = "wesafe-app://paiement";

/**
 * @param {object} args
 * @param {string|null} args.accessToken
 * @param {() => Promise<string>} [args.refreshToken]
 * @param {Record<string, string|number>} args.params  ex. { achat: "credits", type: "pack" }
 * @returns {Promise<"paid"|"scheduled"|"cancelled">}
 */
export async function openCheckout({ accessToken, refreshToken, params }) {
	const token = await freshAccessToken(accessToken, refreshToken);
	const query = new URLSearchParams(
		Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""),
	).toString();
	let url = `${WEBSITE_URL}/paiement-app?${query}`;
	if (token) {
		url += `#access_token=${encodeURIComponent(token)}&token_type=bearer&from=app`;
	}

	try {
		const result = await WebBrowser.openAuthSessionAsync(url, CHECKOUT_RETURN_URL, {
			preferEphemeralSession: true,
		});
		if (result.type !== "success" || !result.url) return "cancelled";
		const status = new URL(result.url).searchParams.get("statut");
		return status === "ok" ? "paid" : status === "programme" ? "scheduled" : "cancelled";
	} catch (e) {
		console.error("Paiement :", e);
		return "cancelled";
	}
}

/** Le webhook Stripe met la base à jour quelques secondes après le paiement : relectures. */
export function reloadAfterPayment(reload) {
	for (const delay of [0, 2500, 6000, 12000]) {
		setTimeout(() => {
			Promise.resolve(reload()).catch(() => {});
		}, delay);
	}
}
