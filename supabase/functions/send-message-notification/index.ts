import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushDisabled } from "../_shared/preferences.ts";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
	if (req.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	try {
		const { message_id, sender_id, receiver_id, apply_id, message_content } =
			await req.json();

		const supabaseClient = createClient(
			Deno.env.get("SUPABASE_URL") ?? "",
			Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
		);

		// Récupérer les infos de l'expéditeur
		const { data: senderProfile } = await supabaseClient
			.from("profiles")
			.select("firstName, lastName")
			.eq("id", sender_id)
			.single();

		const senderName = senderProfile
			? `${senderProfile.firstName} ${senderProfile.lastName}`
			: "Un utilisateur";

		// Créer la notification
		const { error: notifError } = await supabaseClient
			.from("notifications")
			.insert({
				recipient_id: receiver_id,
				actor_id: sender_id,
				type: "new_message",
				title: `Nouveau message de ${senderName}`,
				body: message_content.substring(0, 100),
				entity_type: "message",
				entity_id: message_id,
				metadata: {
					apply_id: apply_id,
					message_id: message_id,
				},
			});

		if (notifError) {
			console.error("Erreur création notification:", notifError);
			throw notifError;
		}

		// Envoyer une push notification (optionnel)
		const { data: pushToken } = await supabaseClient
			.from("push_tokens")
			.select("token")
			.eq("user_id", receiver_id)
			.single();

		// Pas de push si le destinataire les a coupées (la notification in-app reste)
		if (pushToken?.token && !(await pushDisabled(receiver_id))) {
			await fetch("https://exp.host/--/api/v2/push/send", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					to: pushToken.token,
					sound: "default",
					title: `Nouveau message de ${senderName}`,
					body: message_content.substring(0, 100),
					data: {
						screen: "messaging",
						apply_id: apply_id,
					},
				}),
			});
		}

		return new Response(JSON.stringify({ success: true }), {
			headers: { ...corsHeaders, "Content-Type": "application/json" },
			status: 200,
		});
	} catch (error) {
		return new Response(JSON.stringify({ error: error.message }), {
			headers: { ...corsHeaders, "Content-Type": "application/json" },
			status: 400,
		});
	}
});
