import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
	// Handle CORS preflight requests
	if (req.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	try {
		const { email, otp } = await req.json();

		if (!email || !otp) {
			return new Response(
				JSON.stringify({ error: "Email et OTP requis" }),
				{
					status: 400,
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				},
			);
		}

		// Connexion Supabase Admin
		const supabaseAdmin = createClient(
			Deno.env.get("SUPABASE_URL") ?? "",
			Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
		);

		// Récupérer le dernier OTP pour cet email
		const { data: otpRecord, error: fetchError } = await supabaseAdmin
			.from("signup_otps")
			.select("*")
			.eq("email", email)
			.order("created_at", { ascending: false })
			.limit(1)
			.single();

		if (fetchError || !otpRecord) {
			return new Response(
				JSON.stringify({
					success: false,
					error: "Aucun code OTP trouvé pour cet email",
				}),
				{
					status: 404,
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				},
			);
		}

		// Vérifier si le code a expiré
		const now = new Date();
		const expiresAt = new Date(otpRecord.expires_at);

		if (now > expiresAt) {
			return new Response(
				JSON.stringify({
					success: false,
					error: "Le code a expiré",
				}),
				{
					status: 400,
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				},
			);
		}

		// Vérifier le nombre de tentatives
		if (otpRecord.attempts >= 3) {
			return new Response(
				JSON.stringify({
					success: false,
					error: "Nombre maximum de tentatives atteint",
				}),
				{
					status: 400,
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				},
			);
		}

		// Vérifier si le code OTP correspond
		if (otpRecord.otp !== otp) {
			// Incrémenter le compteur de tentatives
			await supabaseAdmin
				.from("signup_otps")
				.update({ attempts: otpRecord.attempts + 1 })
				.eq("id", otpRecord.id);

			return new Response(
				JSON.stringify({
					success: false,
					error: "Code invalide",
					attemptsLeft: 2 - otpRecord.attempts,
				}),
				{
					status: 400,
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				},
			);
		}

		// ✅ Code valide : supprimer l'OTP de la base
		await supabaseAdmin
			.from("signup_otps")
			.delete()
			.eq("id", otpRecord.id);

		return new Response(
			JSON.stringify({
				success: true,
				message: "Code OTP vérifié avec succès",
				email: otpRecord.email,
			}),
			{
				status: 200,
				headers: { ...corsHeaders, "Content-Type": "application/json" },
			},
		);
	} catch (error) {
		console.error("Erreur:", error);
		return new Response(
			JSON.stringify({ error: error.message }),
			{
				status: 500,
				headers: { ...corsHeaders, "Content-Type": "application/json" },
			},
		);
	}
});
