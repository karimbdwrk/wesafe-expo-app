/**
 * Envoi et lecture des justificatifs « formation » dans le bucket privé
 * training-documents (centers/<id>/… et trainers/<id>/…).
 * Même méthode d'envoi que prodocs (lecture base64 : fetch→blob renvoie
 * 0 octet en React Native), mais lecture par URL signée, jamais publique.
 */
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";

import { createSupabaseClient } from "@/lib/supabase";
import { TRAINING_DOCUMENTS_BUCKET } from "@/constants/trainingRequirements";

/** Type MIME d'un fichier choisi (ImagePicker ou DocumentPicker). */
const resolveMime = (file) => {
	if (file.mimeType) return file.mimeType;
	const rawName =
		file.name || file.fileName || file.uri.split("/").pop() || "";
	const ext = (/\.(\w+)$/.exec(rawName)?.[1] || "jpg").toLowerCase();
	if (ext === "pdf") return "application/pdf";
	return `image/${ext === "jpg" ? "jpeg" : ext}`;
};

/**
 * Envoie un fichier et renvoie son chemin dans le bucket (à stocker en base).
 * @param {object} p
 * @param {string} p.accessToken JWT de l'utilisateur
 * @param {"centers"|"trainers"} p.folder dossier racine
 * @param {string} p.ownerId identifiant du compte (= dossier autorisé par la RLS)
 * @param {string} p.prefix préfixe du nom de fichier (ex. type de document)
 * @param {{uri: string, mimeType?: string, name?: string}} p.file
 */
export const uploadTrainingFile = async ({
	accessToken,
	folder,
	ownerId,
	prefix,
	file,
}) => {
	let mime = resolveMime(file);
	let sourceUri = file.uri;

	// HEIC/HEIF → JPEG (lisible partout, accepté par le bucket)
	if (mime === "image/heic" || mime === "image/heif") {
		const converted = await ImageManipulator.manipulateAsync(
			sourceUri,
			[],
			{
				compress: 0.85,
				format: ImageManipulator.SaveFormat.JPEG,
			},
		);
		sourceUri = converted.uri;
		mime = "image/jpeg";
	}

	const ext =
		mime === "application/pdf"
			? "pdf"
			: mime === "image/jpeg"
				? "jpg"
				: mime.split("/")[1] || "jpg";
	const path = `${folder}/${ownerId}/${prefix}_${Date.now()}.${ext}`;

	const base64 = await FileSystem.readAsStringAsync(sourceUri, {
		encoding: "base64",
	});
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

	const supabase = createSupabaseClient(accessToken);
	const { error } = await supabase.storage
		.from(TRAINING_DOCUMENTS_BUCKET)
		.upload(path, bytes, { contentType: mime, upsert: false });
	if (error) throw error;
	return path;
};

/** URL de lecture temporaire (10 min par défaut) d'un justificatif privé. */
export const getTrainingFileUrl = async (
	accessToken,
	path,
	expiresIn = 600,
) => {
	const supabase = createSupabaseClient(accessToken);
	const { data, error } = await supabase.storage
		.from(TRAINING_DOCUMENTS_BUCKET)
		.createSignedUrl(path, expiresIn);
	if (error) throw error;
	return data.signedUrl;
};
