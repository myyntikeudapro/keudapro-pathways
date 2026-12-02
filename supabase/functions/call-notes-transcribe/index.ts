import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { transcribeAudio, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.11";
import type {} from "./ai-gateway-models.d.ts";

// Staff-only transcription of the seller's own dictated call notes. The audio and the
// transcript are never stored or logged here; the caller reviews the text before any use.
const MAX_BYTES = 15 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/aac": "m4a", "audio/x-m4a": "m4a",
  "audio/m4a": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "video/webm": "webm", "video/mp4": "mp4",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Vain POST" });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "Kirjautuminen vaaditaan" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: claims, error: authError } = await admin.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (authError || !userId) return json(401, { error: "Kirjautuminen vaaditaan" });
  const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "editor"]).limit(1);
  if (!roles?.length) return json(403, { error: "Ei käyttöoikeutta" });

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) return json(413, { error: "Sanelu on liian pitkä (enintään 15 Mt)." });
  let audio: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("audio");
    audio = f instanceof File ? f : null;
  } catch { return json(400, { error: "Virheellinen pyyntö" }); }
  if (!audio || audio.size < 1) return json(400, { error: "Äänitiedosto puuttuu", fields: { audio: ["required"] } });
  if (audio.size > MAX_BYTES) return json(413, { error: "Sanelu on liian pitkä (enintään 15 Mt)." });
  const baseType = (audio.type || "").split(";")[0].trim().toLowerCase();
  const ext = TYPES[baseType];
  if (!ext) return json(400, { error: "Äänimuotoa ei tueta", fields: { audio: ["unsupported_type"] } });

  const { data: allowed, error: limitError } = await admin.rpc("crm_ai_import_consume", { p_user: userId });
  if (limitError || allowed !== true) return json(429, { error: "Tekoälytoimintojen käyttöraja täyttyi. Yritä myöhemmin uudelleen." });

  try {
    const file = new File([audio], `sanelu.${ext}`, { type: baseType });
    const result = await transcribeAudio({
      model: "openai/gpt-transcribe",
      file,
      language: "fi",
      prompt: "Myyjän sanelemat muistiinpanot koulutuksen myyntipuhelusta: asiakas, Y-tunnus, koulutus, toteutukset, hinta, alv, laskutus, ajankohta, jatkotoimet.",
    }, { signal: req.signal });
    const text = (typeof result === "string" ? result : result.text ?? "").trim();
    if (!text) return json(422, { error: "Sanelusta ei tunnistettu puhetta. Yritä uudelleen tai kirjoita muistiinpanot." });
    return json(200, { text: text.slice(0, 60000), model: "openai/gpt-transcribe" });
  } catch (e) {
    if (e instanceof GatewayError) {
      // Log only the error code, never the audio or text.
      console.error("call-notes-transcribe gateway error", e.code, e.httpStatus);
      if (e.httpStatus === 402) return json(402, { error: "Tekoälyn käyttökrediitit ovat loppuneet." });
      if (e.httpStatus === 429) return json(429, { error: "Tekoälypalvelu on ruuhkautunut. Yritä hetken päästä." });
    } else console.error("call-notes-transcribe failed", (e as Error)?.name);
    return json(502, { error: "Litterointi epäonnistui. Voit kirjoittaa muistiinpanot itse tai yrittää uudelleen." });
  }
});
