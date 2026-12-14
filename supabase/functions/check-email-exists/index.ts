import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
	// Handle CORS preflight requests
	if (req.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	try {
		const { email } = await req.json();

		if (!email) {
			throw new Error("Email requis");
		}

		// Créer un client Supabase admin pour accéder à auth.users
		const supabaseAdmin = createClient(
			Deno.env.get("SUPABASE_URL") ?? "",
			Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
		);

		// Chercher l'utilisateur par email
		const { data, error } = await supabaseAdmin.auth.admin.listUsers();

		if (error) {
			throw error;
		}

		// Vérifier si l'email existe
		const emailExists = data.users.some(
			(user) => user.email?.toLowerCase() === email.toLowerCase(),
		);

		console.log(`Email ${email} exists: ${emailExists}`);

		return new Response(JSON.stringify({ exists: emailExists }), {
			headers: { ...corsHeaders, "Content-Type": "application/json" },
			status: 200,
		});
	} catch (error) {
		console.error("Erreur:", error);
		return new Response(
			JSON.stringify({
				error: error.message,
			}),
			{
				headers: { ...corsHeaders, "Content-Type": "application/json" },
				status: 400,
			},
		);
	}
});
