/**
 * Hook : `afterKeyboard(fn)` lance `fn` une fois le clavier affiché (la zone
 * visible a alors rétréci, un défilement calculé avant tomberait à côté),
 * ou tout de suite s'il est déjà ouvert. Sert à faire défiler un formulaire
 * au focus d'un champ (mot de passe + bouton au-dessus du clavier).
 */
import { useCallback, useEffect, useRef } from "react";
import { Keyboard, Platform } from "react-native";

export default function useAfterKeyboard() {
	const subRef = useRef(null);

	const clear = () => {
		subRef.current?.remove();
		subRef.current = null;
	};

	useEffect(() => clear, []);

	return useCallback((fn) => {
		// Android : l'écran se redimensionne juste après l'ouverture du clavier
		const run = () => setTimeout(fn, Platform.OS === "android" ? 80 : 0);
		clear();
		if (Keyboard.isVisible()) {
			run();
			return;
		}
		subRef.current = Keyboard.addListener("keyboardDidShow", () => {
			clear();
			run();
		});
	}, []);
}
