/**
 * Navigation depuis une notification de la feature « formation »
 * (décisions de vérification, expirations, rappels, invitations, réservations).
 * Fonctionne avec une notification de la table (type, metadata) comme avec
 * les data d'un push, qui peuvent ne contenir que entity_type / entity_id.
 */

const TRAINING_ENTITY_TYPES = new Set([
	"training_center_document",
	"trainer_document",
	"trainer_category",
	"training_center",
	"trainer_invitation",
	"training_booking",
	"trainer_job_application",
	"training_booking_message",
	"training_recycling",
]);

/** Est-ce une notification « formation » ? */
export const isTrainingNotification = (n) =>
	!!n && TRAINING_ENTITY_TYPES.has(n.entity_type);

/** Route expo-router ({ pathname, params }) ou null. */
export const getTrainingNotificationRoute = (n) => {
	if (!isTrainingNotification(n)) return null;
	const meta = n.metadata || {};
	switch (n.entity_type) {
		case "training_center_document":
			return meta.doc_type
				? {
						pathname: "/trainingcenterdocument",
						params: { type: meta.doc_type },
					}
				: { pathname: "/trainingcenterdocuments" };
		case "trainer_document":
			if (!meta.doc_type) return { pathname: "/trainerspace" };
			return meta.category_code
				? {
						pathname: "/trainercategory",
						params: { code: meta.category_code },
					}
				: {
						pathname: "/trainerdocument",
						params: { type: meta.doc_type },
					};
		case "trainer_category":
			return meta.category_code
				? {
						pathname: "/trainercategory",
						params: { code: meta.category_code },
					}
				: { pathname: "/trainerspace" };
		case "training_center":
			return { pathname: "/trainingcenter" };
		case "trainer_invitation":
			return { pathname: "/trainerspace" };
		case "training_booking_message":
			// Messagerie centre ↔ inscrit d'une réservation
			return n.entity_id
				? { pathname: "/bookingchat", params: { id: n.entity_id } }
				: { pathname: "/trainingbookings" };
		case "training_recycling":
			// Recyclage à prévoir : fiche de la formation Premium s'il n'y en a qu'une,
			// sinon catalogue filtré sur la catégorie
			if (meta.training_id)
				return { pathname: "/training", params: { id: meta.training_id } };
			return meta.category_code
				? {
						pathname: "/trainings",
						params: { category: meta.category_code },
					}
				: { pathname: "/trainings" };
		case "training_booking":
			// Même route pour le candidat et le centre (contenu selon le rôle)
			return { pathname: "/trainingbookings" };
		case "trainer_job_application":
			if (!meta.offer_id)
				// Sans détail (push) : la liste redirige un centre vers ses offres
				return {
					pathname: "/trainerjoboffers",
					params: { tab: "applications" },
				};
			return {
				pathname:
					meta.audience === "center"
						? "/centerjoboffer"
						: "/trainerjoboffer",
				params: { id: meta.offer_id },
			};
		default:
			return null;
	}
};
