import {
	AlphaType,
	ColorType,
	FilterMode,
	ImageFormat,
	MipmapMode,
	Skia,
	type SkImage,
	type SkSurface,
} from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";

import {
	LUMA_B,
	LUMA_G,
	LUMA_R,
	STAMP_FALLBACK_THRESHOLD,
	autoThresholdFromMeanLuma,
	buildStampMatrix,
} from "@/lib/stampMatrix";

export type StampOutput = "uri" | "base64";

export interface StampToBWOptions {
	/** Seuil normalisé 0–1, ou "auto" (équivalent Railway, calculé d'après la luminance moyenne). */
	threshold?: number | "auto";
	/** "uri" : fichier PNG local (file://…) ; "base64" : PNG encodé en base64 sans préfixe. */
	output?: StampOutput;
}

/** Taille de la vignette utilisée pour mesurer la luminance moyenne. */
const MEAN_SAMPLE_SIZE = 128;

const makeSurface = (width: number, height: number): SkSurface | null =>
	Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);

/** Charge une image (file://, content://, https://…) en SkImage. */
export const loadSkImage = async (uri: string): Promise<SkImage> => {
	const data = await Skia.Data.fromURI(uri);
	const image = Skia.Image.MakeImageFromEncoded(data);
	if (!image) {
		throw new Error("Impossible de décoder l'image du tampon");
	}
	return image;
};

/**
 * Luminance moyenne (0–1) de l'image, mesurée sur une vignette réduite.
 * Renvoie null si la mesure échoue.
 */
export const measureMeanLuma = (image: SkImage): number | null => {
	const size = MEAN_SAMPLE_SIZE;
	const surface = makeSurface(size, size);
	if (!surface) return null;

	const canvas = surface.getCanvas();
	canvas.clear(Skia.Color("white"));
	canvas.drawImageRectOptions(
		image,
		Skia.XYWHRect(0, 0, image.width(), image.height()),
		Skia.XYWHRect(0, 0, size, size),
		FilterMode.Linear,
		MipmapMode.Linear,
	);
	surface.flush();

	const pixels = surface
		.makeImageSnapshot()
		.makeNonTextureImage()
		.readPixels(0, 0, {
			width: size,
			height: size,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		});
	if (!pixels || pixels.length < size * size * 4) return null;

	let sum = 0;
	for (let i = 0; i < size * size * 4; i += 4) {
		sum += LUMA_R * pixels[i] + LUMA_G * pixels[i + 1] + LUMA_B * pixels[i + 2];
	}
	return sum / (size * size * 255);
};

/** Seuil automatique (équivalent Railway) pour une image déjà chargée. */
export const computeAutoThreshold = (image: SkImage): number => {
	const mean = measureMeanLuma(image);
	return mean === null ? STAMP_FALLBACK_THRESHOLD : autoThresholdFromMeanLuma(mean);
};

/**
 * Convertit la photo d'un tampon en encre noire sur fond transparent (PNG),
 * à la taille d'origine, entièrement sur l'appareil.
 */
export async function stampToBW(
	inputUri: string,
	{ threshold = "auto", output = "uri" }: StampToBWOptions = {},
): Promise<string> {
	const image = await loadSkImage(inputUri);
	const width = image.width();
	const height = image.height();

	const resolvedThreshold =
		threshold === "auto" ? computeAutoThreshold(image) : threshold;

	const surface = makeSurface(width, height);
	if (!surface) {
		throw new Error("Impossible de créer la surface de rendu Skia");
	}

	const canvas = surface.getCanvas();
	canvas.clear(Skia.Color("transparent"));
	const paint = Skia.Paint();
	paint.setColorFilter(
		Skia.ColorFilter.MakeMatrix(buildStampMatrix(resolvedThreshold)),
	);
	canvas.drawImage(image, 0, 0, paint);
	surface.flush();

	const base64 = surface
		.makeImageSnapshot()
		.makeNonTextureImage()
		.encodeToBase64(ImageFormat.PNG, 100);
	if (!base64) {
		throw new Error("Échec de l'encodage PNG du tampon");
	}

	if (output === "base64") {
		return base64;
	}

	if (!FileSystem.cacheDirectory) {
		throw new Error("Répertoire de cache indisponible");
	}
	const fileUri = `${FileSystem.cacheDirectory}stamp-${Date.now()}.png`;
	await FileSystem.writeAsStringAsync(fileUri, base64, {
		encoding: FileSystem.EncodingType.Base64,
	});
	return fileUri;
}
