---
name: wesafe-design
description: Moderniser le design et les animations de l'app mobile WeSafe Recruitment (Expo / React Native) dans l'esprit Apple — mouvements à ressort interruptibles, retours tactiles immédiats, gestes 1:1, profondeur, typographie et accessibilité — en respectant les tokens, composants et conventions du projet. À utiliser dès qu'on refait, polit ou relit l'UI d'un écran ou d'un composant de l'app, qu'on ajoute une animation, un geste (swipe, drag, sheet), un état pressé, ou qu'on demande de « mettre l'app au goût du jour ». Complète le skill apple-design (principes, pensé pour le web) avec leur traduction React Native.
---

# WeSafe Design — l'esprit Apple, version React Native

Ce skill applique les principes du skill **`apple-design`** à cette app. `apple-design` explique le *pourquoi* et donne les valeurs de référence, mais il est écrit pour le web (CSS, Pointer Events, Framer Motion). Ce fichier donne le *comment* dans ce projet. **Lis `apple-design` en premier** pour les principes : ressorts, interruptibilité, transmission de vélocité, projection d'élan, rubber-banding, matériaux, mouvement réduit, typographie. N'applique ensuite que ce qui suit pour le code.

Objectif : une app qui paraît vivante et soignée, pas une app « animée partout ». La retenue fait partie du style.

## Règles du projet (non négociables)

- **Pas de nouvelle dépendance sans accord de l'utilisateur.** Déjà installés : `react-native-reanimated` 4, `react-native-worklets`, `react-native-gesture-handler`, `@gorhom/bottom-sheet`, `react-native-safe-area-context`, `@shopify/react-native-skia`, `lucide-react-native`. **Non installés** : `expo-haptics`, `expo-blur`, `expo-linear-gradient`. Pour utiliser l'un d'eux, propose-le en expliquant le gain, puis attends l'accord. Un module natif impose un nouveau dev build et une release store.
- **Couleurs** : uniquement les tokens de `constants/Colors.ts` (`text`, `background`, `cardBackground`, `tint`, `border`, `muted`, `success`, `warning`, `danger`, `info` et leurs variantes `70/50/20`), via le pattern `const { isDark } = useTheme()`. Violet de marque : `tint` (#6D5EF8 clair / #8B7DFF sombre). Ne change pas la palette sans le demander.
- **Composants** : gluestack de `components/ui/` (Button, Text, Heading, VStack, HStack, Card…). Ne modifie pas `components/ui/` : enveloppe ou stylise depuis l'écran.
- **Police** : Inter (`Inter_400Regular`, `500Medium`, `600SemiBold`…). On la garde, on ne passe pas aux polices système.
- **Logique métier intacte** : un chantier design ne touche ni aux appels Supabase, ni aux états métier, ni à la navigation. Les écrans sont très volumineux (ex. `postjob.jsx`) : modifie de façon ciblée, pas de grand refactor.
- **Cohérence locale** : reste dans le style du fichier (styles inline, tabulations, guillemets doubles en JS, simples dans les attributs JSX). Textes et commentaires en français.
- **Un écran à la fois.** Propose d'abord, puis applique.

## Traduction web → React Native

| Principe `apple-design` | Dans ce projet |
|---|---|
| Ressort par défaut (amortissement 1.0, réponse ~0.4 s) | `withSpring(v, { duration: 400, dampingRatio: 1 })` |
| Ressort avec élan (amortissement ~0.8, réponse ~0.3 s) | `withSpring(v, { duration: 300, dampingRatio: 0.8, velocity })`, uniquement après un geste lancé |
| Partir de la valeur affichée | Les shared values Reanimated reprennent naturellement de la valeur courante : ne jamais remettre `.value` à la valeur de départ avant d'animer |
| Ne jamais bloquer l'entrée pendant une transition | Pas de `disabled` ni de flag `isAnimating` pendant une animation ; les gestes peuvent attraper un élément en mouvement (`cancelAnimation` au `onBegin`) |
| Pointer Events + capture | `Gesture.Pan()` / `Gesture.Tap()` de gesture-handler dans un `<GestureDetector>` ; worklets sur le thread UI |
| Seuil ~10 px avant d'engager une direction | `Gesture.Pan().activeOffsetX([-10, 10])` ou `activeOffsetY`, `failOffsetY` pour laisser scroller |
| Suivi 1:1 en conservant l'offset de prise | `onStart` mémorise la position ; `onUpdate` : `x.value = start + e.translationX` |
| Transmission de vélocité | `e.velocityX` / `e.velocityY` (px/s) passés dans `velocity` de `withSpring` |
| Projection d'élan | même formule que `apple-design` (d ≈ 0.998), calculée dans `onEnd`, puis aimantation vers la cible la plus proche |
| Rubber-banding (constante 0.55) | même formule, dans `onUpdate`, au-delà des bornes |
| Press state au toucher (échelle ~0.97) | `Pressable` + `onPressIn` / `onPressOut` qui animent `scale` (voir le composant ci-dessous) |
| Animer seulement transform / opacity | idem : `useAnimatedStyle` sur `transform` et `opacity`, jamais `width`, `height`, `top` ou `margin` pendant un geste |
| Entrées / sorties sur le même chemin | `entering` / `exiting` Reanimated symétriques (`FadeInDown` ↔ `FadeOutDown`), ancrés vers leur déclencheur |
| Sheets / tiroirs | `@gorhom/bottom-sheet` (déjà là) plutôt qu'un modal maison ; scrim seulement si la tâche est bloquante |
| Matériaux translucides (backdrop-filter) | sans `expo-blur` : surfaces opaques `cardBackground` + bordure `border` ; les variantes `70/50` restent pour les calques secondaires. Proposer `expo-blur` si la translucidité apporte vraiment quelque chose (barre d'onglets, header au scroll) |
| Retour multimodal | sans `expo-haptics`, pas de vibration. Si l'utilisateur l'accepte : haptique légère sur les validations importantes (candidature envoyée, contrat signé, scan QR réussi), jamais sur chaque tap |
| `prefers-reduced-motion` | `useReducedMotion()` de Reanimated → fondu court (~200 ms) ou état final direct, sans ressort ni glissement ; ou `reduceMotion: ReduceMotion.System` dans la config d'animation |
| `prefers-reduced-transparency` | `AccessibilityInfo.isReduceTransparencyEnabled()` (iOS) → fonds pleins |
| Taille de texte dynamique | garder `allowFontScaling` ; plafonner avec `maxFontSizeMultiplier` (~1.3–1.5) seulement là où la mise en page casse |

### Composant de base : bouton pressable

Réutilise ce pattern, par exemple dans `components/PressableScale.jsx` s'il n'existe pas encore, plutôt que de réécrire une animation de pression dans chaque écran :

```jsx
import { Pressable } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING = { duration: 250, dampingRatio: 1 };

export default function PressableScale({ children, style, onPressIn, onPressOut, ...props }) {
	const scale = useSharedValue(1);
	const reduceMotion = useReducedMotion();
	const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

	return (
		<AnimatedPressable
			{...props}
			style={[style, animatedStyle]}
			onPressIn={(e) => {
				if (!reduceMotion) scale.value = withSpring(0.97, SPRING);
				onPressIn?.(e);
			}}
			onPressOut={(e) => {
				scale.value = withSpring(1, SPRING);
				onPressOut?.(e);
			}}>
			{children}
		</AnimatedPressable>
	);
}
```

Le retour démarre au **toucher**, pas au relâcher. L'action se déclenche au relâcher (`onPress`), et glisser hors du bouton annule.

## Typographie (Inter)

React Native n'a pas d'unité `em` : `letterSpacing` et `lineHeight` sont en points absolus.

| Rôle | Taille | Graisse | lineHeight | letterSpacing |
|---|---|---|---|---|
| Titre d'écran | 28–34 | SemiBold / Bold | ~1.1 × taille | ≈ −0.02 × taille (−0.6 à −0.7) |
| Titre de section / carte | 18–22 | SemiBold | ~1.2 × taille | ≈ −0.01 × taille |
| Corps | 15–17 | Regular | ~1.45 × taille | 0 |
| Secondaire / légende | 12–13 | Medium | ~1.35 × taille | +0.1 à +0.2 |

La hiérarchie vient de la combinaison taille + graisse + couleur (`text` puis `muted`), pas d'une seule de ces variables. Une hiérarchie claire par écran : un titre, puis des sections.

## Mise en page et retenue

- **Espacements** sur une grille de 4 : 4 / 8 / 12 / 16 / 20 / 24 / 32. Marge d'écran de 20 (déjà la norme dans l'app). Chaque valeur doit pouvoir se justifier.
- **Rayons** cohérents : 8 (boutons, champs), 12 (cartes), 20 et plus (badges pilules, sheets). Pas de mélange au hasard sur un même écran.
- **Séparateurs** : préférer l'espace et les fonds de carte aux bordures de 1 px empilées.
- **Chaque écran répond à** : où suis-je, que puis-je faire, comment sortir. Libellés précis (« Mes candidatures » plutôt que « Liste »).
- **Retours d'état** : quatre types seulement (statut, succès, avertissement, erreur) avec les tokens `info` / `success` / `warning` / `danger`, et validation des formulaires en ligne plutôt qu'en `Alert` à la soumission.
- **Annuler plutôt que confirmer** quand c'est possible : toast avec « Annuler » plutôt qu'une boîte « Êtes-vous sûr ? », sauf pour les actions irréversibles (suppression de compte, signature de contrat).
- **États vides et de chargement** soignés : squelettes ou spinners sobres, jamais d'écran blanc.

## Où ça rapporte le plus dans WeSafe

Par ordre de priorité quand on demande de « moderniser l'app » :
1. **Boutons et cartes pressables** : `JobCard`, `ApplyCard`, boutons d'action → `PressableScale`.
2. **Listes d'offres et de candidatures** : apparition douce des éléments (`entering`, sans cascade lente), pull-to-refresh natif.
3. **Sheets** (filtres de `JobsList`, actions sur une candidature) → `@gorhom/bottom-sheet` avec ressort par défaut.
4. **Gestes utiles** : swipe sur une carte de candidature (pro) pour sélectionner ou refuser, avec seuil, rubber-banding et retour à sa place par ressort si le geste est annulé.
5. **Moments clés** (candidature envoyée, contrat signé, QR scanné) : un retour visuel net, et haptique si `expo-haptics` est accepté.
6. **Typographie et espacements** des écrans principaux (`tab1`, `tab2`, `HomePro`, `dashboard`, `job`, `application`).

Les animations existantes en API `Animated` de React Native (une vingtaine de fichiers, ex. `CropPreview.jsx`) peuvent rester. Ne migre vers Reanimated que le fichier que tu modifies déjà, et seulement si ça apporte quelque chose (geste, interruptibilité).

## Méthode

1. **Audit** de l'écran demandé, à présenter à l'utilisateur : ce qui fait daté (retours absents, transitions bloquantes, hiérarchie floue, couleurs en dur, espacements incohérents), avec 3 à 6 changements proposés par ordre d'impact.
2. **Validation** de l'utilisateur, et accord explicite pour toute nouvelle dépendance.
3. **Implémentation** ciblée, sans toucher à la logique métier.
4. **Vérification** : `npx expo export --platform ios` doit compiler. Puis demander à l'utilisateur de tester sur le dev build (pas Expo Go) :
   - thèmes clair et sombre ;
   - iOS et Android ;
   - option « Réduire les animations » activée ;
   - texte agrandi dans les réglages d'accessibilité.
5. **Commit** seulement si l'utilisateur le demande, en Conventional Commits français, par exemple `feat(JobCard): ajouter un retour tactile à ressort`.

## À éviter

- Animations décoratives sans fonction (rebonds partout, parallaxe, boucles infinies).
- Durées fixes avec easing pour ce que l'utilisateur manipule : utiliser un ressort.
- Bloquer l'interface pendant une animation, ou ignorer la vélocité au relâcher.
- Couleurs en dur, nouvelles polices, modification de `components/ui/`.
- Refonte complète d'un écran géant en une passe.
