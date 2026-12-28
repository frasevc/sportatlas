import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const allowedOrigins = new Set([
  "https://sportatlas.onrender.com",
  "http://localhost:3000",
  "http://127.0.0.1:5500",
]);
const corsHeaders = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://sportatlas.onrender.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: Record<string, unknown>, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });
const allowedCategories = new Set([
  "Doplnění informací", "Oprava nesprávných údajů", "Nesprávná poloha",
  "Neexistující nebo uzavřené místo", "Jiné hlášení",
]);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "Origin not allowed." }, 403, origin);

  try {
    const body = await req.json();
    if (typeof body.website === "string" && body.website.trim()) return json({ success: true }, 200, origin);

    const entityType = body.entityType === "facility" ? "facility" : body.entityType === "club" ? "club" : null;
    const entityId = typeof body.entityId === "string" ? body.entityId.trim() : "";
    const entityName = typeof body.entityName === "string" ? body.entityName.trim() : "";
    const category = typeof body.category === "string" ? body.category : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const contactEmail = typeof body.contactEmail === "string" ? body.contactEmail.trim() : "";
    if (!entityType || !entityId || entityId.length > 200 || !entityName || entityName.length > 200 ||
        !allowedCategories.has(category) || !message || message.length > 3000) {
      return json({ error: "Zkontrolujte prosím vyplněné údaje." }, 400, origin);
    }
    if (contactEmail && (contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
      return json({ error: "Kontaktní e-mail nemá platný formát." }, 400, origin);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
    if (!supabaseUrl || !serviceKey) return json({ error: "Server není správně nakonfigurován." }, 503, origin);
    if (!resendKey || !fromEmail) return json({ error: "Odesílání e-mailů zatím není nakonfigurováno. Zkuste to prosím později." }, 503, origin);

    const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(forwardedFor + ":" + supabaseUrl));
    const ipHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const restHeaders = { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json" };

    const rateUrl = new URL(supabaseUrl + "/rest/v1/place_feedback_submissions");
    rateUrl.searchParams.set("select", "id");
    rateUrl.searchParams.set("ip_hash", "eq." + ipHash);
    rateUrl.searchParams.set("created_at", "gte." + new Date(Date.now() - 3600000).toISOString());
    const rateResponse = await fetch(rateUrl, { headers: restHeaders });
    if (!rateResponse.ok) return json({ error: "Podnět se nepodařilo ověřit. Zkuste to později." }, 502, origin);
    const recent = await rateResponse.json();
    if (Array.isArray(recent) && recent.length >= 5) return json({ error: "Z tohoto připojení lze odeslat nejvýše 5 podnětů za hodinu." }, 429, origin);

    const insertResponse = await fetch(supabaseUrl + "/rest/v1/place_feedback_submissions", {
      method: "POST",
      headers: { ...restHeaders, Prefer: "return=representation" },
      body: JSON.stringify({ entity_type: entityType, entity_id: entityId, entity_name: entityName, category,
        message, contact_email: contactEmail || null, ip_hash: ipHash, status: "new" }),
    });
    if (!insertResponse.ok) return json({ error: "Podnět se nepodařilo uložit. Zkuste to prosím znovu." }, 502, origin);
    const inserted = await insertResponse.json();
    const feedbackId = inserted?.[0]?.id;

    const emailText = [
      "Nový podnět ze Sportovního atlasu", "",
      "Typ záznamu: " + (entityType === "facility" ? "Sportoviště" : "Klub"),
      "Název: " + entityName, "ID záznamu: " + entityId, "Kategorie: " + category, "",
      "Popis:", message, "", "Kontaktní e-mail: " + (contactEmail || "neuveden"), "ID podnětu: " + feedbackId,
    ].join("\n");
    const mailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromEmail, to: ["sportovniatlas@seznam.cz"], reply_to: contactEmail || undefined,
        subject: "Sportovní atlas – " + category + ": " + entityName, text: emailText }),
    });
    if (!mailResponse.ok) {
      const errorText = (await mailResponse.text()).slice(0, 1000);
      await fetch(supabaseUrl + "/rest/v1/place_feedback_submissions?id=eq." + encodeURIComponent(feedbackId), {
        method: "PATCH", headers: { ...restHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({ status: "email_failed", email_error: errorText }),
      });
      return json({ error: "Podnět se uložil, ale e-mail se nepodařilo odeslat. Zkuste to prosím později." }, 502, origin);
    }
    await fetch(supabaseUrl + "/rest/v1/place_feedback_submissions?id=eq." + encodeURIComponent(feedbackId), {
      method: "PATCH", headers: { ...restHeaders, Prefer: "return=minimal" }, body: JSON.stringify({ status: "emailed" }),
    });
    return json({ success: true }, 200, origin);
  } catch {
    return json({ error: "Podnět se nepodařilo odeslat. Zkuste to prosím později." }, 500, origin);
  }
});
