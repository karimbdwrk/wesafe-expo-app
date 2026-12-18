/**
 * Référentiel du catalogue de formations (tables trainings, training_sessions).
 * Les codes doivent rester alignés avec les contraintes CHECK de la base
 * (voir supabase/migrations/).
 */

/** Statut d'une formation (trainings.status). */
export const TRAINING_STATUS = {
	draft: { tone: "muted", label: "Brouillon" },
	published: { tone: "success", label: "Publiée" },
	archived: { tone: "muted", label: "Archivée" },
};

/** Modalité (trainings.location_type). */
export const LOCATION_TYPES = [
	{ key: "onsite", label: "Sur place" },
	{ key: "remote", label: "À distance" },
	{ key: "hybrid", label: "Mixte" },
];

export const getLocationLabel = (key) =>
	LOCATION_TYPES.find((l) => l.key === key)?.label || "";

/** Financements acceptés, à titre informatif (trainings.funding_options). */
export const FUNDING_OPTIONS = [
	{ code: "cpf", badge: "CPF", label: "Compte personnel de formation" },
	{ code: "france_travail", badge: "FT", label: "France Travail" },
	{ code: "opco", badge: "OPCO", label: "OPCO (employeur)" },
	{ code: "self", badge: "€", label: "Autofinancement" },
];

/** Statut d'une session (training_sessions.status). */
export const SESSION_STATUS = {
	scheduled: { tone: "info", label: "Programmée" },
	cancelled: { tone: "danger", label: "Annulée" },
	completed: { tone: "muted", label: "Terminée" },
};

/** 125000 → « 1 250 € » ; null → « » */
export const formatPrice = (cents) =>
	cents == null
		? ""
		: `${(cents / 100).toLocaleString("fr-FR", {
				minimumFractionDigits: cents % 100 ? 2 : 0,
				maximumFractionDigits: 2,
			})} €`;

const toLocalDate = (iso) => new Date(`${iso}T00:00:00`);

/** « 12 janv. 2027 » ou « 12 – 16 janv. 2027 » / « 28 janv. – 3 févr. 2027 » */
export const formatSessionDates = (start, end) => {
	if (!start) return "";
	const s = toLocalDate(start);
	const e = toLocalDate(end || start);
	const full = { day: "numeric", month: "short", year: "numeric" };
	if (start === (end || start)) return s.toLocaleDateString("fr-FR", full);
	const sameMonth =
		s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
	const startPart = s.toLocaleDateString(
		"fr-FR",
		sameMonth
			? { day: "numeric" }
			: s.getFullYear() === e.getFullYear()
				? { day: "numeric", month: "short" }
				: full,
	);
	return `${startPart} – ${e.toLocaleDateString("fr-FR", full)}`;
};

/** Sessions programmées à venir (ou en cours), triées par date. */
export const getUpcomingSessions = (sessions = []) => {
	const today = new Date().toISOString().slice(0, 10);
	return sessions
		.filter((s) => s.status === "scheduled" && s.end_date >= today)
		.sort((a, b) => a.start_date.localeCompare(b.start_date));
};

/**
 * État de visibilité affiché d'une formation pour le centre, à partir de son
 * statut et du résultat de center_training_visibility() (null si inconnu).
 */
export const getTrainingVisibility = (training, visibility) => {
	if (training.status === "draft")
		return {
			tone: "muted",
			label: "Brouillon",
			message: "Visible uniquement par votre centre.",
		};
	if (training.status === "archived")
		return {
			tone: "muted",
			label: "Archivée",
			message: "Retirée du catalogue.",
		};
	if (!visibility || visibility.publishable)
		return {
			tone: "success",
			label: "En ligne",
			message: "Visible par les candidats.",
		};
	if (!visibility.center_verified)
		return {
			tone: "warning",
			label: "Non visible",
			message:
				"Publiée, mais invisible tant que votre centre n'est pas vérifié.",
		};
	const count = visibility.blocking_trainers?.length || 0;
	return {
		tone: "warning",
		label: "Non visible",
		message:
			count > 1
				? `Publiée, mais invisible : ${count} formateurs assignés ne sont pas vérifiés pour cette formation.`
				: "Publiée, mais invisible : un formateur assigné n'est pas vérifié pour cette formation.",
	};
};

// ─── Réservations ───────────────────────────────────────────────────────────

/** Statut d'une réservation (training_bookings.status). */
export const BOOKING_STATUS = {
	pending: { tone: "warning", label: "En attente" },
	confirmed: { tone: "success", label: "Confirmée" },
	rejected: { tone: "danger", label: "Non retenue" },
	cancelled: { tone: "muted", label: "Annulée" },
};

/**
 * Règlement d'une inscription (training_bookings.payment_status), renseigné
 * par le centre : suivi déclaratif, aucun paiement ne passe par l'app.
 * Miroir de booking_payment_status_label en base.
 */
export const PAYMENT_STATUS = {
	unpaid: { tone: "muted", label: "À régler" },
	funding_pending: { tone: "warning", label: "Financement en cours" },
	funding_refused: { tone: "danger", label: "Financement refusé" },
	partially_paid: { tone: "info", label: "Partiellement réglé" },
	paid: { tone: "success", label: "Payé" },
	funded: { tone: "success", label: "Financé" },
};

/** Ordre d'affichage des statuts de règlement dans la feuille du centre. */
export const PAYMENT_STATUS_ORDER = [
	"unpaid",
	"funding_pending",
	"funding_refused",
	"partially_paid",
	"paid",
	"funded",
];

/** Statuts qui concernent un financeur (libellé « Financeur » plutôt que « Réglé par »). */
export const FUNDING_PAYMENT_STATUSES = [
	"funding_pending",
	"funding_refused",
	"funded",
];

/**
 * Moyen de règlement / financeur (training_bookings.payment_method).
 * `label` côté centre, `candidateLabel` côté candidat.
 */
export const PAYMENT_METHODS = [
	{ code: "self", label: "Le candidat (autofinancement)", candidateLabel: "Vous-même" },
	{ code: "cpf", label: "CPF", candidateLabel: "CPF" },
	{ code: "france_travail", label: "France Travail", candidateLabel: "France Travail" },
	{ code: "opco", label: "OPCO", candidateLabel: "OPCO" },
	{ code: "employer", label: "Employeur du candidat", candidateLabel: "Votre employeur" },
	{ code: "region", label: "Région / collectivité", candidateLabel: "Région / collectivité" },
	{ code: "other", label: "Autre financeur", candidateLabel: "Autre financeur" },
];

export const paymentMethodLabel = (code, { candidate = false } = {}) => {
	const m = PAYMENT_METHODS.find((x) => x.code === code);
	if (!m) return null;
	return candidate ? m.candidateLabel : m.label;
};

/** Places restantes d'une session. */
export const seatsLeft = (s) =>
	Math.max((s?.capacity || 0) - (s?.seats_taken || 0), 0);

/**
 * Session ouverte à la réservation (miroir de session_is_bookable en base,
 * hors règle de publication déjà appliquée par la RLS).
 */
export const isSessionOpen = (s) => {
	if (!s) return false;
	const today = new Date().toISOString().slice(0, 10);
	return (
		s.status === "scheduled" &&
		s.start_date > today &&
		(!s.registration_deadline || s.registration_deadline >= today) &&
		seatsLeft(s) > 0
	);
};

/** Sessions réservables, triées par date. */
export const getOpenSessions = (sessions = []) =>
	sessions
		.filter(isSessionOpen)
		.sort((a, b) => a.start_date.localeCompare(b.start_date));

/** Réservation encore active (en attente ou confirmée). */
export const isBookingActive = (b) =>
	b?.status === "pending" || b?.status === "confirmed";

// ─── Recrutement de formateurs ──────────────────────────────────────────────

/** Type de contrat d'une offre de formateur (trainer_job_offers.contract_type). */
export const TRAINER_CONTRACT_TYPES = [
	{ key: "freelance", label: "Indépendant" },
	{ key: "vacation", label: "Vacations" },
	{ key: "cdd", label: "CDD" },
	{ key: "cdi", label: "CDI" },
];

export const getContractLabel = (key) =>
	TRAINER_CONTRACT_TYPES.find((c) => c.key === key)?.label || "";

/** Statut d'une offre de formateur (trainer_job_offers.status). */
export const JOB_OFFER_STATUS = {
	draft: { tone: "muted", label: "Brouillon" },
	published: { tone: "success", label: "Publiée" },
	closed: { tone: "muted", label: "Clôturée" },
};

/** Statut d'une candidature formateur (trainer_job_applications.status). */
export const TRAINER_APPLICATION_STATUS = {
	applied: { tone: "warning", label: "En attente" },
	selected: { tone: "success", label: "Retenue" },
	rejected: { tone: "danger", label: "Non retenue" },
	withdrawn: { tone: "muted", label: "Retirée" },
};
