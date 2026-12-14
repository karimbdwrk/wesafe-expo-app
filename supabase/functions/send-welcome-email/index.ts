import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
serve(async (req)=>{
  const payload = await req.json();
  // Access new user's email
  const email = payload.record.email;
  // Call email provider (SendGrid/Resend/etc)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: "hello@wesafeapp.fr",
      to: email,
      subject: "Bienvenue !",
      html: `<h1>Bienvenue sur notre app 👋</h1>`
    })
  });
  return new Response(JSON.stringify({
    status: "email sent"
  }), {
    headers: {
      "Content-Type": "application/json"
    }
  });
});
