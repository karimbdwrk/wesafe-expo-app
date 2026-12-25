/**
 * Déverrouillage des documents sensibles (pièce d'identité, sécurité sociale)
 * par Face ID / Touch ID / empreinte, ou le code du téléphone à défaut.
 *
 * État partagé entre les écrans : déverrouillé 5 minutes, reverrouillé dès que
 * l'app quitte le premier plan (sélecteur d'apps, écran verrouillé…). Un
 * téléphone sans aucun verrouillage ne permet rien d'exiger : accès direct.
 */
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";

const UNLOCK_DURATION_MS = 5 * 60 * 1000;

let unlockedUntil = 0;
let relockTimer = null;
let authenticating = false;
const listeners = new Set();

const isUnlocked = () => Date.now() < unlockedUntil;
const emit = () => listeners.forEach((fn) => fn(isUnlocked()));

export const lockSensitive = () => {
	unlockedUntil = 0;
	clearTimeout(relockTimer);
	relockTimer = null;
	emit();
};

const setUnlocked = () => {
	unlockedUntil = Date.now() + UNLOCK_DURATION_MS;
	clearTimeout(relockTimer);
	relockTimer = setTimeout(lockSensitive, UNLOCK_DURATION_MS);
	emit();
};

// La fenêtre Face ID rend l'app « inactive » : ne pas reverrouiller pendant
// l'authentification.
AppState.addEventListener("change", (state) => {
	if (state !== "active" && !authenticating && isUnlocked()) lockSensitive();
});

/** Nom de la méthode proposée, pour les libellés (« Face ID », « empreinte »…). */
export const getUnlockMethodLabel = async () => {
	try {
		const level = await LocalAuthentication.getEnrolledLevelAsync();
		if (level === LocalAuthentication.SecurityLevel.NONE) return null;
		if (level === LocalAuthentication.SecurityLevel.SECRET) {
			return "le code du téléphone";
		}
		const types =
			await LocalAuthentication.supportedAuthenticationTypesAsync();
		const { FACIAL_RECOGNITION, FINGERPRINT } =
			LocalAuthentication.AuthenticationType;
		if (Platform.OS === "ios") {
			if (types.includes(FACIAL_RECOGNITION)) return "Face ID";
			if (types.includes(FINGERPRINT)) return "Touch ID";
		} else if (types.includes(FINGERPRINT)) {
			return "votre empreinte";
		} else if (types.includes(FACIAL_RECOGNITION)) {
			return "la reconnaissance faciale";
		}
		return "le code du téléphone";
	} catch {
		return null;
	}
};

/**
 * Demande l'authentification. → true si déverrouillé (ou si le téléphone n'a
 * aucun verrouillage), false si annulé / refusé.
 */
export const unlockSensitive = async () => {
	if (isUnlocked()) return true;
	try {
		const level = await LocalAuthentication.getEnrolledLevelAsync();
		if (level === LocalAuthentication.SecurityLevel.NONE) {
			setUnlocked();
			return true;
		}
		authenticating = true;
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage: "Afficher vos documents",
			cancelLabel: "Annuler",
			fallbackLabel: "Utiliser le code",
			disableDeviceFallback: false,
		});
		if (result.success) setUnlocked();
		return result.success;
	} catch {
		return false;
	} finally {
		// L'app redevient « active » juste après la fenêtre système
		setTimeout(() => {
			authenticating = false;
		}, 800);
	}
};

/** true tant que les documents sensibles sont déverrouillés. */
export const useSensitiveUnlocked = () => {
	const [unlocked, setState] = useState(isUnlocked);
	useEffect(() => {
		listeners.add(setState);
		setState(isUnlocked());
		return () => listeners.delete(setState);
	}, []);
	return unlocked;
};
