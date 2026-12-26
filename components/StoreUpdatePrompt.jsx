/**
 * Popup « Nouvelle version disponible » : une version plus récente de l'app
 * est sur l'App Store / Google Play (table app_release_config, réglée par le
 * super admin sur le site, /dashboard/version-app).
 *
 * - version installée < latest_version → popup, « Plus tard » la repousse
 *   jusqu'à la version suivante (AsyncStorage) ;
 * - version installée < min_version → popup sans « Plus tard » (obligatoire).
 * Vérifié au lancement puis au retour dans l'app, au plus toutes les 12 h.
 * La version comparée est celle du build installé (une mise à jour OTA ne
 * vise qu'un build de même empreinte native, donc de même version).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import Constants from "expo-constants";
import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Download } from "lucide-react-native";

import ConfirmDialog from "@/components/ConfirmDialog";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig?.extra || {};
const DISMISSED_KEY = "@wesafe_store_update_dismissed";
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

const STORE_LINKS = {
	ios: {
		app: "itms-apps://apps.apple.com/app/id6737527469",
		web: "https://apps.apple.com/fr/app/wesafe-recruitment/id6737527469",
	},
	android: {
		app: "market://details?id=com.aizensecu.wesafe",
		web: "https://play.google.com/store/apps/details?id=com.aizensecu.wesafe",
	},
};

/** -1 si a < b, 0 si égales, 1 si a > b (« 2.1.10 » > « 2.1.9 »). */
export const compareVersions = (a, b) => {
	const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
	const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] || 0) - (pb[i] || 0);
		if (d) return d < 0 ? -1 : 1;
	}
	return 0;
};

const openStore = async () => {
	const links = STORE_LINKS[Platform.OS];
	if (!links) return;
	try {
		await Linking.openURL(links.app);
	} catch {
		Linking.openURL(links.web).catch(() => {});
	}
};

export default function StoreUpdatePrompt() {
	const [prompt, setPrompt] = useState(null); // { version, message, forced }
	const lastCheck = useRef(0);

	const check = useCallback(async () => {
		const installed = Constants.expoConfig?.version;
		if (!installed || !STORE_LINKS[Platform.OS] || !SUPABASE_URL) return;
		if (Date.now() - lastCheck.current < CHECK_INTERVAL_MS) return;
		lastCheck.current = Date.now();
		try {
			const { data } = await axios.get(
				`${SUPABASE_URL}/rest/v1/app_release_config?platform=eq.${Platform.OS}&select=latest_version,min_version,message`,
				{
					headers: { apikey: SUPABASE_API_KEY },
					timeout: 8000,
				},
			);
			const row = data?.[0];
			if (!row?.latest_version) return;
			const forced =
				!!row.min_version && compareVersions(installed, row.min_version) < 0;
			if (!forced && compareVersions(installed, row.latest_version) >= 0) {
				return;
			}
			if (!forced) {
				const dismissed = await AsyncStorage.getItem(DISMISSED_KEY);
				if (dismissed === row.latest_version) return;
			}
			setPrompt({
				version: row.latest_version,
				message: row.message,
				forced,
			});
		} catch {
			// Pas de réseau, table absente… : réessayé au prochain retour dans l'app
			lastCheck.current = 0;
		}
	}, []);

	useEffect(() => {
		check();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") check();
		});
		return () => sub.remove();
	}, [check]);

	const later = async () => {
		if (!prompt || prompt.forced) return;
		await AsyncStorage.setItem(DISMISSED_KEY, prompt.version).catch(() => {});
		setPrompt(null);
	};

	const update = () => {
		openStore();
		// Obligatoire : la popup reste affichée au retour dans l'app
		if (!prompt?.forced) setPrompt(null);
	};

	return (
		<ConfirmDialog
			isOpen={!!prompt}
			onClose={later}
			icon={Download}
			accent='tint'
			title={
				prompt?.forced ? "Mise à jour nécessaire" : "Nouvelle version disponible"
			}
			message={
				prompt
					? [
							prompt.forced
								? `Installez la version ${prompt.version} de WeSafe pour continuer à utiliser l'app.`
								: `La version ${prompt.version} de WeSafe est disponible sur ${
										Platform.OS === "ios" ? "l'App Store" : "Google Play"
									}.`,
							prompt.message,
						]
							.filter(Boolean)
							.join("\n\n")
					: null
			}
			confirmLabel='Mettre à jour'
			cancelLabel={prompt?.forced ? null : "Plus tard"}
			onConfirm={update}
			stacked
		/>
	);
}
