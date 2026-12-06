/**
 * Construction partagée de la matrice de couleur du tampon.
 * Utilisée à la fois par l'aperçu temps réel (StampPreview) et par le rendu
 * final (stampToBW) : ne jamais dupliquer ces calculs ailleurs.
 *
 * Rendu : encre noire opaque, fond transparent.
 *   luminance < seuil  → noir opaque
 *   luminance > seuil  → transparent
 * avec une rampe douce de largeur 1/k autour du seuil (anti-crénelage léger).
 */

/** Pente de la rampe de seuillage (plus k est grand, plus la bascule est nette). */
export const STAMP_K = 50;

/** Pondérations de luminance (ITU-R BT.601, identiques à PIL `convert("L")`). */
export const LUMA_R = 0.299;
export const LUMA_G = 0.587;
export const LUMA_B = 0.114;

/** Bornes du réglage manuel du seuil (slider). */
export const STAMP_THRESHOLD_MIN = 0.2;
export const STAMP_THRESHOLD_MAX = 0.95;

/** Seuil utilisé si la luminance moyenne de l'image ne peut pas être mesurée. */
export const STAMP_FALLBACK_THRESHOLD = 0.6;

/**
 * Matrice 4×5 (ordre ligne : R, G, B, A ; dernière colonne = offset normalisé 0–1).
 * RGB forcés à 0 (noir) ; alpha = clamp(0.5 − k·(lum − seuil)).
 */
export const buildStampMatrix = (threshold: number, k: number = STAMP_K): number[] => [
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	-k * LUMA_R, -k * LUMA_G, -k * LUMA_B, 0, 0.5 + k * threshold,
];

/**
 * Seuil automatique équivalent à l'ancienne API Railway (Python/PIL) :
 * `ImageEnhance.Contrast(gris).enhance(5)` puis seuil à 128, soit
 * « blanc si L > 0.8 · moyenne + 25.4 » (valeurs 0–255).
 * Relevé empiriquement le 06/12/2026 (99,99 % de pixels identiques sur 9 images de test).
 *
 * @param meanLuma luminance moyenne de l'image, normalisée 0–1
 * @returns seuil normalisé 0–1
 */
export const autoThresholdFromMeanLuma = (meanLuma: number): number => {
	const mean255 = Math.round(meanLuma * 255);
	return (0.8 * mean255 + 25.4) / 255;
};

export const clampThreshold = (t: number): number =>
	Math.min(STAMP_THRESHOLD_MAX, Math.max(STAMP_THRESHOLD_MIN, t));
