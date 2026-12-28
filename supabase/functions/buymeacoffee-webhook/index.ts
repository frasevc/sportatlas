import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
const webhookSecret = Deno.env.get("BMC_WEBHOOK_SECRET") || "";
const restHeaders = () => ({
  apikey: serviceKey,
  Authorization: "Bearer " + serviceKey,
  "Content-Type": "application/json",
});

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  return await fetch(supabaseUrl + "/rest/v1/" + path, {
    ...init,
    headers: { ...restHeaders(), ...(init.headers || {}) },
  });
}

async function findAuthUserId(email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  for (let page = 1; page <= 100; page++) {
    const response = await fetch(
      supabaseUrl + "/auth/v1/admin/users?page=" + page + "&per_page=1000",
      { headers: restHeaders() },
    );
    if (!response.ok) throw new Error("Unable to resolve supporter account.");
    const payload = await response.json();
    const users = Array.isArray(payload?.users) ? payload.users : [];
    const match = users.find((user: any) => String(user.email || "").trim().toLowerCase() === normalized);
    if (match?.id) return String(match.id);
    if (users.length < 1000) break;
  }
  return null;
}

async function refreshProfessionalStatus(userId: string): Promise<void> {
  const profileResponse = await rest("profiles?select=id,is_supporter,supporter_manual,supporter_since&id=eq." + encodeURIComponent(userId));
  if (!profileResponse.ok) throw new Error("Unable to read supporter profile.");
  const profiles = await profileResponse.json();
  const profile = profiles?.[0];
  if (!profile) return;

  const donationUrl = new URL(supabaseUrl + "/rest/v1/bmc_donations");
  donationUrl.searchParams.set("select", "paid_at");
  donationUrl.searchParams.set("user_id", "eq." + userId);
  donationUrl.searchParams.set("payment_status", "eq.succeeded");
  donationUrl.searchParams.set("currency", "eq.CZK");
  donationUrl.searchParams.set("amount", "gte.50");
  donationUrl.searchParams.set("order", "paid_at.asc");
  donationUrl.searchParams.set("limit", "1");
  const donationsResponse = await fetch(donationUrl, { headers: restHeaders() });
  if (!donationsResponse.ok) throw new Error("Unable to recalculate supporter donations.");
  const donations = await donationsResponse.json();
  const hasQualifiedDonation = Array.isArray(donations) && donations.length > 0;
  const manual = profile.supporter_manual === true;
  const isSupporter = manual || hasQualifiedDonation;
  const supporterSince = manual
    ? (profile.supporter_since || null)
    : (hasQualifiedDonation ? donations[0].paid_at : null);

  const updateResponse = await rest("profiles?id=eq." + encodeURIComponent(userId), {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ is_supporter: isSupporter, supporter_since: supporterSince }),
  });
  if (!updateResponse.ok) throw new Error("Unable to update professional status.");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!supabaseUrl || !serviceKey || !webhookSecret) {
    return json({ error: "Webhook endpoint is not configured." }, 503);
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-signature-sha256") || "";
    const expected = await hmacHex(webhookSecret, rawBody);
    if (!/^[a-f0-9]{64}$/i.test(signature) || !constantTimeEqual(expected, signature.toLowerCase())) {
      return json({ error: "Invalid webhook signature." }, 401);
    }

    const event = JSON.parse(rawBody);
    if (event?.live_mode !== true) return json({ received: true, ignored: "test_event" });
    if (!Number.isInteger(event?.event_id) || !event?.type || !event?.data) {
      return json({ error: "Invalid event payload." }, 400);
    }
    if (event.type !== "donation.created" && event.type !== "donation.refunded") {
      return json({ received: true, ignored: "unsupported_event" });
    }

    const data = event.data;
    const paymentId = Number(data.id);
    if (!Number.isSafeInteger(paymentId) || paymentId <= 0) return json({ error: "Invalid payment ID." }, 400);

    const existingEventResponse = await rest("bmc_webhook_events?select=event_id&event_id=eq." + event.event_id);
    if (!existingEventResponse.ok) throw new Error("Unable to check webhook idempotency.");
    if ((await existingEventResponse.json()).length) return json({ received: true, duplicate: true });

    const existingPaymentResponse = await rest("bmc_donations?select=payment_id,user_id,supporter_email,amount,currency,payment_status,paid_at&payment_id=eq." + paymentId);
    if (!existingPaymentResponse.ok) throw new Error("Unable to check payment record.");
    const existingRows = await existingPaymentResponse.json();
    const previous = existingRows?.[0] || null;
    const isRefund = event.type === "donation.refunded" || data.status === "refunded" || data.refunded === "true";
    const paymentStatus = isRefund ? "refunded" : (data.status === "succeeded" ? "succeeded" : "pending");
    const email = String(data.supporter_email || previous?.supporter_email || "").trim().toLowerCase();
    const userId = previous?.user_id || (email ? await findAuthUserId(email) : null);
    const amount = Number(data.amount ?? previous?.amount ?? 0);
    const currency = String(data.currency || previous?.currency || "").trim().toUpperCase();
    const paidAt = previous?.paid_at || (paymentStatus === "succeeded"
      ? new Date(Number(data.created_at || event.created || Date.now() / 1000) * 1000).toISOString()
      : null);
    const now = new Date().toISOString();

    // A refund is terminal: a delayed "created" retry must not reactivate it.
    const finalStatus = previous?.payment_status === "refunded" ? "refunded" : paymentStatus;
    const donation = {
      payment_id: paymentId,
      supporter_email: email || null,
      user_id: userId,
      amount: Number.isFinite(amount) ? amount : 0,
      currency,
      payment_status: finalStatus,
      paid_at: paidAt,
      refunded_at: finalStatus === "refunded" ? (data.refunded_at
        ? new Date(Number(data.refunded_at) * 1000).toISOString() : now) : null,
      updated_at: now,
    };
    const upsertResponse = await rest("bmc_donations?on_conflict=payment_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(donation),
    });
    if (!upsertResponse.ok) throw new Error("Unable to store donation.");

    if (userId) await refreshProfessionalStatus(userId);

    const eventResponse = await rest("bmc_webhook_events", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ event_id: event.event_id, event_type: event.type, payment_id: paymentId }),
    });
    if (!eventResponse.ok) throw new Error("Unable to record processed webhook event.");

    return json({
      received: true,
      matched_account: Boolean(userId),
      professional_eligible: finalStatus === "succeeded" && currency === "CZK" && amount >= 50,
    });
  } catch (error) {
    // Do not log the payload or supporter email; the provider may retry this delivery.
    console.error("Buy Me a Coffee webhook processing failed:", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Webhook processing failed." }, 500);
  }
});
