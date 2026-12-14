import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const FROM_EMAIL = "noreply@wesafeapp.fr"; // doit être validé dans Resend
serve(async (req)=>{
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({
        error: "Method Not Allowed"
      }), {
        status: 405,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    const { to, name, otp } = await req.json();
    if (!to || !otp) {
      return new Response(JSON.stringify({
        error: "'to' and 'otp' fields are required"
      }), {
        status: 400,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to,
        subject: "Confirmez votre adresse email",
        html: `<p>Bonjour ${name || "👤"},<br>Le code est <strong>${otp}</strong></p>`
      })
    });
    if (!emailRes.ok) {
      const errorText = await emailRes.text();
      return new Response(JSON.stringify({
        error: "Resend API error",
        details: errorText
      }), {
        status: 502,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    const data = await emailRes.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: "Internal Server Error",
      details: error.message
    }), {
      status: 500,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
});
