import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { Image } from "https://deno.land/x/imagescript@1.2.15/mod.ts";
serve(async (req)=>{
  try {
    const { image: base64Image } = await req.json();
    if (!base64Image) {
      return new Response("Missing image", {
        status: 400
      });
    }
    // Nettoyage du base64
    const cleanedBase64 = base64Image.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Uint8Array.from(atob(cleanedBase64), (c)=>c.charCodeAt(0));
    // Décodage de l'image
    const image = await Image.decode(buffer);
    // Réduire la saturation (vers noir et blanc)
    image.saturate(-1); // -1 = désaturation complète
    // Augmenter le contraste
    image.contrast(1.5); // 1.0 = neutre
    // Encodage final en PNG
    const processed = await image.encode();
    // Envoi sur Supabase Storage
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = Deno.env.toObject();
    const fileName = `stamp-${Date.now()}.png`;
    const upload = await fetch(`${SUPABASE_URL}/storage/v1/object/stamps/${fileName}`, {
      method: "POST",
      headers: {
        "Content-Type": "image/png",
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
      },
      body: processed
    });
    if (!upload.ok) {
      const errorText = await upload.text();
      return new Response(`Upload failed: ${errorText}`, {
        status: 500
      });
    }
    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/stamps/${fileName}`;
    return new Response(JSON.stringify({
      url: publicUrl
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
  } catch (err) {
    console.error("Error in edge function:", err);
    return new Response("Server error", {
      status: 500
    });
  }
});
