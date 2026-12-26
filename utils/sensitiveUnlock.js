/**
 * Déverrouillage des contenus sensibles (pièce d'identité, sécurité sociale,
 * contrats, signature, tampon, K-BIS, documents pro) par Face ID / Touch ID /
 * empreinte, ou le code du téléphone à défaut.
 *
 * État partagé entre les écrans :
 * - déverrouillé 5 minutes, prolongé tant qu'un écran protégé reste ouvert
 *   (keepSensitiveUnlocked) ;
 * - contenu caché dès que l'app n'est plus au premier plan (sélecteur d'apps) ;
 * - reverrouillé si l'app reste plus de 30 s en arrière-plan (le choix d'une
 *   photo dans la galerie Android, qui fait passer l'app en arrière-plan, ne
 *   reverrouille donc pas) et à la déconnexion.
 * Un téléphone sans aucun verrouillage ne permet rien d'exiger : accès direct.
 */
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";

const UNLOCK_DURATION_MS = 5 * 60 * 1000;
const BACKGROUND_GRACE_MS = 30 * 1000;

let unlockedUntil = 0;
let relockTimer = null;
let authenticating = false;
let backgroundedAt = null;
let appActive = AppState.currentState === "active";
const listeners = new Set();
const activeListeners = new Set();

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

/** Prolonge le déverrouillage en cours (écran protégé encore ouvert). */
export const keepSensitiveUnlocked = () => {
	if (isUnlocked() && appActive) setUnlocked();
};

// La fenêtre Face ID rend l'app « inactive » : ni cache ni reverrouillage
// pendant l'authentification.
AppState.addEventListener("change", (state) => {
	if (authenticating) return;
	const active = state === "active";
	if (!active && backgroundedAt === null) backgroundedAt = Date.now();
	if (active) {
		if (
			backgroundedAt !== null &&
			Date.now() - backgroundedAt > BACKGROUND_GRACE_MS
		) {
			lockSensitive();
		}
		backgroundedAt = null;
	}
	if (active !== appActive) {
		appActive = active;
		activeListeners.forEach((fn) => fn(active));
	}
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

/** Libellé de bouton : « Afficher avec Face ID », « Déverrouiller avec … »… */
export const unlockButtonLabel = (verb, method) =>
	method && method !== "le code du téléphone" ? `${verb} avec ${method}` : verb;

/**
 * Demande l'authentification. → true si déverrouillé (ou si le téléphone n'a
 * aucun verrouillage), false si annulé / refusé.
 */
export const unlockSensitive = async (promptMessage = "Afficher vos documents") => {
	if (isUnlocked()) return true;
	if (authenticating) return false;
	try {
		const level = await LocalAuthentication.getEnrolledLevelAsync();
		if (level === LocalAuthentication.SecurityLevel.NONE) {
			setUnlocked();
			return true;
		}
		authenticating = true;
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage,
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
			backgroundedAt = null;
			const active = AppState.currentState === "active";
			if (active !== appActive) {
				appActive = active;
				activeListeners.forEach((fn) => fn(active));
			}
		}, 800);
	}
};

/**
 * Confirmation d'une action (candidature…) : Face ID / empreinte / code
 * demandé à chaque fois, sans tenir compte ni modifier le déverrouillage des
 * documents. → true si confirmé (ou téléphone sans verrouillage).
 */
export const confirmWithBiometrics = async (promptMessage) => {
	if (authenticating) return false;
	try {
		const level = await LocalAuthentication.getEnrolledLevelAsync();
		if (level === LocalAuthentication.SecurityLevel.NONE) return true;
		authenticating = true;
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage,
			cancelLabel: "Annuler",
			fallbackLabel: "Utiliser le code",
			disableDeviceFallback: false,
		});
		return result.success;
	} catch {
		return false;
	} finally {
		setTimeout(() => {
			authenticating = false;
			backgroundedAt = null;
			const active = AppState.currentState === "active";
			if (active !== appActive) {
				appActive = active;
				activeListeners.forEach((fn) => fn(active));
			}
		}, 800);
	}
};

/** true tant que les contenus sensibles sont déverrouillés. */
export const useSensitiveUnlocked = () => {
	const [unlocked, setState] = useState(isUnlocked);
	useEffect(() => {
		listeners.add(setState);
		setState(isUnlocked());
		return () => listeners.delete(setState);
	}, []);
	return unlocked;
};

/** true quand l'app est au premier plan (hors fenêtre Face ID). */
export const useAppActive = () => {
	const [active, setState] = useState(appActive);
	useEffect(() => {
		activeListeners.add(setState);
		setState(appActive);
		return () => activeListeners.delete(setState);
	}, []);
	return active;
};
