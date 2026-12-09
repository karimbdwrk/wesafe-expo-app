/**
 * Ouvre le dashboard web (achat d'abonnements / crédits) en transmettant la
 * session dans le hash, comme l'écran Abonnement des entreprises.
 */
import { Linking } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const {
	WEBSITE_URL = "https://wesafe-dashboard-gxat3vt1m-infowesafeapp-8042s-projects.vercel.app",
} = Constants.expoConfig.extra;

export const openWebsite = async (accessToken, path = "/abonnements") => {
	const refreshToken = await SecureStore.getItemAsync("refresh_token");
	const base = `${WEBSITE_URL}${path}`;
	if (accessToken && refreshToken) {
		await Linking.openURL(
			`${base}#access_token=${accessToken}&refresh_token=${refreshToken}&token_type=bearer`,
		);
	} else {
		await Linking.openURL(base);
	}
};
