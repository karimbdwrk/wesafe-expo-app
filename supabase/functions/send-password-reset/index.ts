import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const { email } = await req.json();

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // Génère le lien de reset côté serveur
  const { data, error } = await supabase.auth.admin.generateLink({
    type: "recovery",
    email,
    options: {
      redirectTo: Deno.env.get("RESET_PASSWORD_URL") ?? "https://wesafeapp.fr/reset-password",
    },
  });

  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 400 });

  const resetLink = data.properties.action_link;

  // Envoie via Resend
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "WeSafe <noreply@wesafeapp.fr>",
      to: email,
      subject: "Réinitialisation de votre mot de passe",
      html: `
        <h2>Réinitialiser votre mot de passe</h2>
        <p>Cliquez sur le lien ci-dessous pour choisir un nouveau mot de passe :</p>
        <a href="${resetLink}" style="...">Réinitialiser mon mot de passe</a>
        <p>Ce lien expire dans 1 heure.</p>
      `,
    }),
  });

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});