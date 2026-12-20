/**
 * Liens universels (iOS) / App Links (Android) du site https://wesafeapp.fr :
 * traduit les URL publiques du site en routes de l'app. Domaine et chemins
 * déclarés dans app.json (associatedDomains, intentFilters) et servis par le
 * dashboard web (/.well-known/apple-app-site-association, assetlinks.json).
 *
 *   /jobs/<id>              → /job?id=<id>
 *   /formations/<id>        → /training?id=<id>
 *   /formations?categorie=x → /trainings?category=x
 *   /go/<cible>[/<id>]      → /go/… (liens des emails, utils/goLinks.js)
 *
 * Les autres liens (schéma wesafe-app://, notifications) passent tels quels.
 */
const SITE_HOSTS = ["wesafeapp.fr", "www.wesafeapp.fr"];

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
	try {
		const isWebUrl = /^https?:\/\//i.test(path);
		const url = new URL(path, "https://wesafeapp.fr");
		if (isWebUrl && !SITE_HOSTS.includes(url.hostname)) return path;

		const [section, id] = url.pathname.split("/").filter(Boolean);

		// Liens des emails : écran app/go/[...path].jsx
		if (section === "go") return url.pathname;
		if (section === "jobs" && id) {
			return `/job?id=${encodeURIComponent(id)}`;
		}
		if (section === "formations") {
			if (id) return `/training?id=${encodeURIComponent(id)}`;
			const category = url.searchParams.get("categorie");
			return category
				? `/trainings?category=${encodeURIComponent(category)}`
				: "/trainings";
		}
		return path;
	} catch {
		return path;
	}
}
