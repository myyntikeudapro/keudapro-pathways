import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.25.76";
import { normalizeBusinessId, parseCompany, type RegistryCompany } from "./prh.ts";
import { parsePtv, parseVies, ptvForm } from "./publicBodies.ts";

// Staff-only lookup from the public PRH/YTJ open data API, falling back to VIES and Suomi.fi PTV for public bodies. With organizationId the server re-fetches the
// company and stores the registry snapshot itself, so the browser can never supply registry values.
const PRH = "https://avoindata.prh.fi/opendata-ytj-api/v3/companies";
const Body = z.object({
  businessId: z.string().trim().max(20).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  organizationId: z.string().uuid().optional(),
}).strict().refine((b) => !!b.businessId !== !!b.name, { message: "Anna joko Y-tunnus tai nimi" })
  .refine((b) => !b.organizationId || !!b.businessId, { message: "Tallennus vaatii Y-tunnuksen" });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function prh(params: Record<string, string>): Promise<{ companies?: unknown[] } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(`${PRH}?${new URLSearchParams(params)}`, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (res.status === 404) return { companies: [] };
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

async function getJson(url: string): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json", "User-Agent": "KeudaPRO-workspace" } });
    return res.ok ? await res.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

// PRH open data holds trade-register companies only. Municipalities, state agencies and other bodies with a
// business ID are read from the EU VAT register, with the public-sector register adding the organisation form.
async function publicBody(bid: string): Promise<RegistryCompany | null> {
  const [vies, ptv] = await Promise.all([
    getJson(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/FI/vat/${bid.replace("-", "")}`),
    getJson(`https://api.palvelutietovaranto.suomi.fi/api/v11/Organization/businessCode/${bid}`),
  ]);
  const fromVies = parseVies(vies, bid);
  return fromVies ? { ...fromVies, companyForm: ptvForm(ptv) } : parsePtv(ptv, bid);
}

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

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "Virheellinen pyyntö" }); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json(400, { error: "Virheellinen pyyntö", fields: parsed.error.flatten() });
  const { businessId, name, organizationId } = parsed.data;

  if (name) {
    const data = await prh({ name });
    if (!data) return json(502, { error: "REGISTRY_UNAVAILABLE" });
    const companies = (data.companies ?? []).map(parseCompany).filter((c): c is RegistryCompany => !!c).slice(0, 8);
    return json(200, { companies });
  }

  const bid = normalizeBusinessId(businessId);
  if (!bid) return json(400, { error: "INVALID_BUSINESS_ID" });
  const data = await prh({ businessId: bid });
  if (!data) return json(502, { error: "REGISTRY_UNAVAILABLE" });
  const company = (data.companies ?? []).map(parseCompany).find((c) => c?.businessId === bid) ?? await publicBody(bid);
  if (!company) return json(404, { error: "NOT_FOUND" });

  if (!organizationId) return json(200, { company, stored: false });
  const { data: org, error: orgError } = await admin.from("crm_organizations").select("id,business_id").eq("id", organizationId).maybeSingle();
  if (orgError) return json(500, { error: "STORE_FAILED" });
  if (!org) return json(404, { error: "ORGANIZATION_NOT_FOUND" });
  if (org.business_id !== bid) return json(409, { error: "BUSINESS_ID_MISMATCH" });
  const { error: updError } = await admin.from("crm_organizations").update({
    registry_name: company.name, registry_company_form: company.companyForm, registry_business_line: company.businessLine,
    registry_street: company.street, registry_postal_code: company.postalCode, registry_city: company.city,
    registry_website: company.website, registry_status: company.status, registry_checked_at: new Date().toISOString(),
  }).eq("id", org.id).eq("business_id", bid);
  if (updError) return json(500, { error: "STORE_FAILED" });
  return json(200, { company, stored: true });
});
