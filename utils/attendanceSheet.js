/**
 * Liste d'émargement d'une session de formation (offres centre Plus et Premium).
 * HTML autonome, imprimé en PDF par expo-print dans l'app et par le navigateur
 * sur le site (copie dans wesafe-dashboard/src/lib/training/attendance.js :
 * garder les deux fichiers alignés).
 *
 * Une colonne Matin / Après-midi par jour de session, 3 jours par page
 * (A4 paysage), une ligne par inscrit confirmé + lignes vides, et une ligne
 * de signature du formateur sous chaque demi-journée.
 */

const DAYS_PER_PAGE = 3;
const BLANK_ROWS = 2;

const esc = (value) =>
	String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

const parseISODate = (iso) => {
	const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d));
};

const isWeekend = (date) => [0, 6].includes(date.getUTCDay());

/**
 * Jours de la session. Le week-end est retiré, sauf si la session commence
 * ou finit un samedi ou un dimanche (elle se tient alors aussi le week-end).
 */
export const sessionDays = (startISO, endISO) => {
	const start = parseISODate(startISO);
	const end = parseISODate(endISO || startISO);
	const days = [];
	for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
		days.push(new Date(d));
		if (days.length > 366) break;
	}
	const keepWeekends = isWeekend(start) || isWeekend(end);
	const kept = keepWeekends ? days : days.filter((d) => !isWeekend(d));
	return kept.length ? kept : days;
};

const dayLabel = (date) =>
	date.toLocaleDateString("fr-FR", {
		weekday: "short",
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		timeZone: "UTC",
	});

const longDate = (iso) =>
	parseISODate(iso).toLocaleDateString("fr-FR", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});

const chunk = (list, size) => {
	const out = [];
	for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
	return out;
};

const fullName = (p) =>
	[p?.lastname ? String(p.lastname).toUpperCase() : "", p?.firstname || ""]
		.filter(Boolean)
		.join(" ") || "—";

/**
 * @param {object} params
 * @param {object} params.center    { name, nda_number, street, postcode, city }
 * @param {object} params.training  { title, duration_hours, location_type, street, postcode, city }
 * @param {object} params.session   { start_date, end_date, schedule_details }
 * @param {Array}  params.attendees profils { firstname, lastname }
 * @param {Array}  [params.trainerNames] noms des formateurs assignés
 */
export const buildAttendanceSheetHtml = ({
	center,
	training,
	session,
	attendees = [],
	trainerNames = [],
}) => {
	const days = sessionDays(session.start_date, session.end_date);
	const pages = chunk(days, DAYS_PER_PAGE);
	const people = [...attendees].sort((a, b) =>
		fullName(a).localeCompare(fullName(b), "fr"),
	);

	const place =
		training?.location_type === "remote"
			? "À distance"
			: [training?.street, [training?.postcode, training?.city].filter(Boolean).join(" ")]
					.filter(Boolean)
					.join(", ") || "—";
	const period =
		session.start_date === session.end_date
			? `Le ${longDate(session.start_date)}`
			: `Du ${longDate(session.start_date)} au ${longDate(session.end_date)}`;

	const header = (pageIndex) => `
		<div class="head">
			<div>
				<div class="eyebrow">Feuille d'émargement</div>
				<h1>${esc(training?.title || "Formation")}</h1>
				<div class="meta">${esc(period)}${training?.duration_hours ? ` · ${esc(training.duration_hours)} h` : ""}</div>
			</div>
			<div class="center">
				<strong>${esc(center?.name || "")}</strong>
				${center?.nda_number ? `<div>N° de déclaration d'activité : ${esc(center.nda_number)}</div>` : ""}
				${center?.city ? `<div>${esc([center.postcode, center.city].filter(Boolean).join(" "))}</div>` : ""}
			</div>
		</div>
		<table class="info">
			<tr>
				<td><span>Lieu</span>${esc(place)}</td>
				<td><span>Horaires</span>${esc(session.schedule_details || "—")}</td>
				<td><span>Formateur(s)</span>${esc(trainerNames.filter(Boolean).join(", ") || "")}</td>
				<td class="page"><span>Page</span>${pageIndex + 1} / ${pages.length}</td>
			</tr>
		</table>`;

	const signatureCells = (pageDays) =>
		pageDays.map(() => `<td class="sign"></td><td class="sign"></td>`).join("");

	const pageHtml = (pageDays, pageIndex) => {
		const rows = [
			...people.map(
				(p, i) => `
				<tr>
					<td class="num">${i + 1}</td>
					<td class="name">${esc(fullName(p))}</td>
					${signatureCells(pageDays)}
				</tr>`,
			),
			...Array.from(
				{ length: BLANK_ROWS },
				(_, i) => `
				<tr>
					<td class="num">${people.length + i + 1}</td>
					<td class="name"></td>
					${signatureCells(pageDays)}
				</tr>`,
			),
		].join("");

		return `
		<section class="sheet">
			${header(pageIndex)}
			<table class="grid">
				<thead>
					<tr>
						<th class="num" rowspan="2">N°</th>
						<th class="name" rowspan="2">Nom et prénom du stagiaire</th>
						${pageDays.map((d) => `<th colspan="2">${esc(dayLabel(d))}</th>`).join("")}
					</tr>
					<tr>
						${pageDays.map(() => `<th class="half">Matin</th><th class="half">Après-midi</th>`).join("")}
					</tr>
				</thead>
				<tbody>${rows}</tbody>
				<tfoot>
					<tr>
						<td class="num"></td>
						<td class="name trainer">Signature du formateur</td>
						${signatureCells(pageDays)}
					</tr>
				</tfoot>
			</table>
			<div class="foot">
				<span>${people.length} stagiaire${people.length > 1 ? "s" : ""} inscrit${people.length > 1 ? "s" : ""} et confirmé${people.length > 1 ? "s" : ""}</span>
				<span class="stamp">Cachet du centre</span>
			</div>
		</section>`;
	};

	return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Émargement · ${esc(training?.title || "Formation")}</title>
<style>
	@page { size: A4 landscape; margin: 12mm; }
	* { box-sizing: border-box; }
	body { margin: 0; font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #111; font-size: 10.5px; }
	.sheet { page-break-after: always; break-after: page; }
	.sheet:last-child { page-break-after: auto; break-after: auto; }
	.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 10px; }
	.eyebrow { font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; color: #6D5EF8; font-weight: 700; }
	h1 { margin: 2px 0 4px; font-size: 18px; letter-spacing: -0.01em; }
	.meta { color: #444; }
	.center { text-align: right; color: #444; line-height: 1.45; }
	.center strong { color: #111; font-size: 12px; }
	table { width: 100%; border-collapse: collapse; }
	.info { margin-bottom: 10px; }
	.info td { border: 1px solid #bbb; padding: 5px 7px; vertical-align: top; width: 30%; }
	.info td.page { width: 10%; }
	.info span { display: block; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #777; margin-bottom: 2px; }
	.grid { table-layout: fixed; }
	.grid th, .grid td { border: 1px solid #888; }
	.grid th { background: #f1f0fe; font-weight: 600; padding: 5px 4px; text-align: center; }
	.grid th.half { font-weight: 500; font-size: 9.5px; }
	.grid thead { display: table-header-group; }
	.grid tfoot { display: table-footer-group; }
	.grid tr { page-break-inside: avoid; break-inside: avoid; }
	.grid td { height: 30px; padding: 3px 6px; }
	.grid .num { width: 28px; text-align: center; color: #555; }
	.grid .name { width: 24%; text-align: left; }
	.grid td.trainer { font-weight: 600; background: #fafafa; }
	.foot { display: flex; justify-content: space-between; margin-top: 10px; color: #555; }
	.stamp { border: 1px dashed #999; padding: 22px 48px 6px; color: #777; }
</style>
</head>
<body>
${pages.map(pageHtml).join("")}
</body>
</html>`;
};

/** Nom de fichier lisible : emargement-<titre>-<date>.pdf */
export const attendanceFileName = (training, session) =>
	`emargement-${String(training?.title || "formation")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[^a-zA-Z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.toLowerCase()
		.slice(0, 40)}-${session.start_date}.pdf`;
