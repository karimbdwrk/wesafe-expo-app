/**
 * Règles des mots de passe choisis dans l'app (inscription, réinitialisation) :
 * 8 caractères, une majuscule, une minuscule, un chiffre, un caractère spécial.
 * Miroir de wesafe-dashboard/src/lib/password-rules.js : garder aligné.
 */
export const PASSWORD_RULES = [
	{ key: "length", label: "8 caractères minimum", test: (p) => p.length >= 8 },
	{ key: "upper", label: "Une majuscule", test: (p) => /[A-ZÀ-ÖØ-Þ]/.test(p) },
	{ key: "lower", label: "Une minuscule", test: (p) => /[a-zß-öø-ÿ]/.test(p) },
	{ key: "digit", label: "Un chiffre", test: (p) => /\d/.test(p) },
	{
		key: "special",
		label: "Un caractère spécial (! ? @ # …)",
		test: (p) => /[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/.test(p),
	},
];

/** Toutes les règles sont respectées. */
export const isPasswordStrong = (password) =>
	PASSWORD_RULES.every((r) => r.test(password || ""));

/** Message d'erreur (règles puis confirmation), ou null si le mot de passe convient. */
export function passwordError(password, confirm) {
	const missing = PASSWORD_RULES.filter((r) => !r.test(password || ""));
	if (missing.length)
		return `Mot de passe trop faible : ${missing.map((r) => r.label.toLowerCase()).join(", ")}.`;
	if (confirm !== undefined && password !== confirm)
		return "Les mots de passe ne correspondent pas.";
	return null;
}

/** Règles iOS pour le mot de passe fort proposé par le trousseau (`passwordRules`). */
export const IOS_PASSWORD_RULES =
	"minlength: 8; required: lower; required: upper; required: digit; required: special;";
