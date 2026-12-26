/**
 * Catalogue public des formations (côté candidat) : formations publiées et
 * réellement visibles (colonne calculée is_publishable), avec au moins une
 * session ouverte à la réservation. Les centres Premium sont mis en avant
 * (en tête), puis tri par prochaine session.
 */
import { createSupabaseClient } from "@/lib/supabase";
import { getOpenSessions } from "@/constants/trainingCatalog";
import { isHighlightedCenter } from "@/constants/centerPlans";

export const PUBLIC_TRAINING_SELECT =
	"id, title, category_code, price_cents, funding_options, location_type, city, postcode, duration_hours, training_centers(name, city, subscription_status, status), training_sessions(id, start_date, end_date, capacity, seats_taken, status, registration_deadline)";

export const fetchPublicTrainings = async (
	accessToken,
	{ categoryCode = null, centerId = null, limit = null } = {},
) => {
	let query = createSupabaseClient(accessToken)
		.from("trainings")
		.select(PUBLIC_TRAINING_SELECT)
		.eq("status", "published")
		.eq("is_publishable", true);
	if (categoryCode) query = query.eq("category_code", categoryCode);
	if (centerId) query = query.eq("center_id", centerId);
	const { data, error } = await query;
	if (error) throw error;

	const withSessions = (data || [])
		.map((t) => ({
			...t,
			openSessions: getOpenSessions(t.training_sessions),
		}))
		.filter((t) => t.openSessions.length > 0)
		.sort(
			(a, b) =>
				isHighlightedCenter(b.training_centers?.subscription_status) -
					isHighlightedCenter(
						a.training_centers?.subscription_status,
					) ||
				a.openSessions[0].start_date.localeCompare(
					b.openSessions[0].start_date,
				),
		);
	return limit ? withSessions.slice(0, limit) : withSessions;
};
