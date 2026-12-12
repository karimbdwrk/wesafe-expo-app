/**
 * Quota d'offres de formateur publiées sur 30 jours glissants
 * (migration 20261221090000, appliqué en base par trigger).
 * Ces helpers ne servent qu'à l'affichage dans l'app.
 */
import { TRAINER_OFFERS_WINDOW_DAYS } from "@/constants/centerPlans";

/**
 * Quota du centre connecté : { used, max } ou null si illimité.
 * Renvoie null en cas d'erreur : la base reste juge à la publication.
 */
export const fetchTrainerOfferQuota = async (supabase) => {
	const { data, error } = await supabase.rpc("center_subscription_usage");
	if (error) {
		console.warn("Quota d'offres de formateur :", error);
		return null;
	}
	const row = Array.isArray(data) ? data[0] : data;
	if (row?.max_trainer_offers == null) return null;
	return { used: row.trainer_offers_30d ?? 0, max: row.max_trainer_offers };
};

/** Republier une offre publiée dans les 30 derniers jours ne consomme pas de place. */
export const isRecentlyPublished = (offer) =>
	!!offer?.published_at &&
	Date.now() - new Date(offer.published_at).getTime() <
		TRAINER_OFFERS_WINDOW_DAYS * 24 * 3600 * 1000;

/** Le quota empêche-t-il de publier cette offre ? */
export const trainerOfferQuotaReached = (quota, offer) =>
	!!quota && quota.used >= quota.max && !isRecentlyPublished(offer);
