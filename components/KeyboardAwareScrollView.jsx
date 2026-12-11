/**
 * ScrollView qui garde le champ actif visible au-dessus du clavier (et de la
 * barre d'action fixe, puisque la zone visible est celle du ScrollView).
 * - À l'ouverture du clavier : défile jusqu'au champ focalisé s'il est masqué.
 * - Clavier déjà ouvert : les RowInput (FormKit) signalent leur focus via le
 *   contexte et le défilement se refait pour le nouveau champ.
 * À placer dans un KeyboardAvoidingContainer (ci-dessous).
 */
import React, {
	createContext,
	forwardRef,
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Keyboard,
	LayoutAnimation,
	Platform,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const KeyboardAwareContext = createContext(null);

/**
 * Android en edge-to-edge : React Native envoie une hauteur de clavier sans la
 * barre de navigation, un screenY incohérent, et measureInWindow retire la
 * barre d'état. On évite donc tout calcul de coordonnées : hauteur totale du
 * clavier = hauteur envoyée + barre de navigation (insets.bottom).
 */
const androidKeyboardHeight = (e, bottomInset) =>
	Math.round(e.endCoordinates.height + bottomInset);

/** { onInputFocus, scrollIntoView } si on est dans un KeyboardAwareScrollView, sinon null. */
export const useKeyboardAware = () => useContext(KeyboardAwareContext);

/**
 * Clavier ouvert ? Sert aux barres d'action fixes, qui retirent la marge de
 * la zone d'accueil (masquée par le clavier) pour rester collées au clavier.
 */
export const useKeyboardVisible = () => {
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		// iOS : « will » pour suivre l'animation du clavier
		const showEvent =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const hideEvent =
			Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
		const show = Keyboard.addListener(showEvent, () => setVisible(true));
		const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	return visible;
};

/**
 * Remplace KeyboardAvoidingView : ajoute en bas la hauteur recouverte par le
 * clavier. iOS : mesurée à partir de la position réelle du conteneur (pas de
 * décalage de header à deviner). Android (edge-to-edge, adjustResize sans
 * effet) : hauteur totale du clavier, le conteneur allant jusqu'en bas.
 */
export const KeyboardAvoidingContainer = ({ style, children }) => {
	const ref = useRef(null);
	const [bottom, setBottom] = useState(0);
	const insets = useSafeAreaInsets();
	// Valeur courante lue dans les écouteurs clavier
	const bottomInset = useRef(insets.bottom);
	bottomInset.current = insets.bottom;

	useEffect(() => {
		const apply = (next, e) => {
			if (Platform.OS === "ios" && e?.duration) {
				// Suivre l'animation du clavier
				LayoutAnimation.configureNext({
					duration: e.duration,
					update: {
						duration: e.duration,
						type: LayoutAnimation.Types.keyboard,
					},
				});
			}
			setBottom(next);
		};
		const onShow = (e) => {
			if (!e?.endCoordinates || !ref.current) return;
			if (Platform.OS === "android") {
				// Le conteneur descend jusqu'en bas de l'écran (edge-to-edge)
				apply(androidKeyboardHeight(e, bottomInset.current), e);
				return;
			}
			const keyboardY = e.endCoordinates.screenY;
			ref.current.measureInWindow((_x, y, _w, h) => {
				apply(Math.max(0, Math.round(y + h - keyboardY)), e);
			});
		};
		const subs =
			Platform.OS === "ios"
				? [
						Keyboard.addListener("keyboardWillChangeFrame", onShow),
						Keyboard.addListener("keyboardWillHide", (e) =>
							apply(0, e),
						),
					]
				: [
						Keyboard.addListener("keyboardDidShow", onShow),
						Keyboard.addListener("keyboardDidHide", () => apply(0)),
					];
		return () => subs.forEach((sub) => sub.remove());
	}, []);

	return (
		<View
			ref={ref}
			collapsable={false}
			style={[{ flex: 1 }, style, { paddingBottom: bottom }]}>
			{children}
		</View>
	);
};

// Marge entre le bas du champ et le haut du clavier / de la barre d'action
const MARGIN = 24;

const KeyboardAwareScrollView = forwardRef(function KeyboardAwareScrollView(
	{ children, onScroll, scrollEventThrottle, ...props },
	ref,
) {
	const scrollRef = useRef(null);
	const scrollY = useRef(0);
	// Ordonnée écran du haut du clavier (iOS), Infinity sur Android où seule
	// la zone du ScrollView (déjà réduite par le conteneur) fait foi
	const keyboardTop = useRef(null);
	const timer = useRef(null);

	useImperativeHandle(ref, () => scrollRef.current);

	// target : vue à rendre visible (par défaut, le champ focalisé)
	const ensureVisible = useCallback((delay = 0, target = null) => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => {
			const view =
				target?.current || TextInput.State.currentlyFocusedInput?.();
			const scroll = scrollRef.current;
			if (!view || !scroll || keyboardTop.current == null) return;
			scroll.measureInWindow((_sx, sy, _sw, sh) => {
				view.measureInWindow((_x, y, _w, h) => {
					// Zone visible : bas du ScrollView (au-dessus de la barre
					// d'action) sans dépasser le haut du clavier
					const visibleBottom = Math.min(
						sy + sh,
						keyboardTop.current,
					);
					const overflow = y + h + MARGIN - visibleBottom;
					// Vue cachée au-dessus (rare) : la ramener en haut, sans
					// faire sortir le haut d'un bloc plus grand que l'écran
					const underflow = sy + MARGIN - y;
					if (overflow > 0) {
						scroll.scrollTo({
							y: scrollY.current + Math.min(overflow, y - sy),
							animated: true,
						});
					} else if (underflow > 0) {
						scroll.scrollTo({
							y: Math.max(0, scrollY.current - underflow),
							animated: true,
						});
					}
				});
			});
		}, delay);
	}, []);

	useEffect(() => {
		// didShow : le KeyboardAvoidingView a fini de réduire la zone visible
		const show = Keyboard.addListener("keyboardDidShow", (e) => {
			keyboardTop.current =
				Platform.OS === "android" ? Infinity : e.endCoordinates.screenY;
			ensureVisible(Platform.OS === "android" ? 150 : 0);
		});
		const hide = Keyboard.addListener("keyboardDidHide", () => {
			keyboardTop.current = null;
		});
		return () => {
			show.remove();
			hide.remove();
			clearTimeout(timer.current);
		};
	}, [ensureVisible]);

	// Changement de champ clavier ouvert (sinon keyboardDidShow s'en charge)
	const context = useMemo(
		() => ({
			onInputFocus: () => ensureVisible(80),
			// Bloc apparu sous un champ (ex. suggestions d'adresse)
			scrollIntoView: (viewRef) => ensureVisible(50, viewRef),
		}),
		[ensureVisible],
	);

	return (
		<KeyboardAwareContext.Provider value={context}>
			<ScrollView
				ref={scrollRef}
				keyboardShouldPersistTaps='handled'
				scrollEventThrottle={scrollEventThrottle ?? 16}
				onScroll={(e) => {
					scrollY.current = e.nativeEvent.contentOffset.y;
					onScroll?.(e);
				}}
				{...props}>
				{children}
			</ScrollView>
		</KeyboardAwareContext.Provider>
	);
});

export default KeyboardAwareScrollView;
