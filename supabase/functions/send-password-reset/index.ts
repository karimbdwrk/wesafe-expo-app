import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { button, note, paragraph, renderEmail } from "../_shared/email.ts";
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
      html: renderEmail({
        preheader: "Choisissez un nouveau mot de passe pour votre compte WeSafe.",
        eyebrow: { label: "Sécurité du compte", tone: "brand" },
        title: "Réinitialisez votre mot de passe",
        blocks: [
          paragraph("Vous avez demandé à réinitialiser le mot de passe de votre compte WeSafe. Touchez le bouton ci-dessous pour en choisir un nouveau."),
          button("Choisir un nouveau mot de passe", resetLink),
          note("Ce lien expire dans 1 heure. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe actuel reste valable."),
        ],
        transactional: true,
      }),
    }),
  });

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});