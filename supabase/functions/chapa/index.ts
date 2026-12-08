// Chapa (birr) payments: Telebirr, CBE Birr, M-Pesa and Ethiopian bank cards.
// Deploy with "Verify JWT" OFF: Chapa's callback carries no Supabase token. Every payment is
// confirmed with Chapa's verify API before anyone is added, so a fake callback cannot unlock the book.
// Secrets (Supabase > Edge Functions > Secrets): CHAPA_SECRET_KEY, CHAPA_PRICE_ETB (e.g. 1500).
// Optional: SITE_URL (defaults to the GitHub Pages address).
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY = Deno.env.get("CHAPA_SECRET_KEY")!;
const PRICE = Number(Deno.env.get("CHAPA_PRICE_ETB") ?? "0");
const SITE = Deno.env.get("SITE_URL") ?? "https://ai-and-ethiopian-mind.github.io/Tibebu/";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SELF = `${SB_URL}/functions/v1/chapa`;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

// tx_ref = book-<user uuid>-<timestamp>
const UUID = /^book-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-\d+$/;

async function start(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.email) return json({ error: "Please sign in first." }, 401);
  if (!PRICE) return json({ error: "Price not set." }, 500);
  const tx_ref = `book-${data.user.id}-${Date.now()}`;
  const r = await fetch("https://api.chapa.co/v1/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: String(PRICE), currency: "ETB", email: data.user.email, tx_ref,
      callback_url: SELF, return_url: `${SITE}?paid=chapa&tx=${tx_ref}`,
      customization: { title: "Full book", description: "AI and the Ethiopian Mind, chapters 2 to 9" },
    }),
  });
  const out = await r.json().catch(() => ({}));
  const url = out?.data?.checkout_url;
  if (!r.ok || !url) return json({ error: out?.message ?? "Chapa did not start the payment." }, 502);
  return json({ checkout_url: url });
}

async function confirm(tx_ref: string) {
  const m = UUID.exec(tx_ref);
  if (!m) return json({ error: "bad reference" }, 400);
  const r = await fetch(`https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(tx_ref)}`, {
    headers: { Authorization: `Bearer ${KEY}` },
  });
  const out = await r.json().catch(() => ({}));
  const d = out?.data ?? {};
  if (!r.ok || out?.status !== "success" || d.status !== "success") return json({ status: d.status ?? "not paid" });
  if (String(d.currency).toUpperCase() !== "ETB" || Number(d.amount) < PRICE) return json({ error: "amount mismatch" }, 400);
  const { data: u } = await db.auth.admin.getUserById(m[1]);
  const email = (u?.user?.email ?? d.email ?? "").toLowerCase();
  if (!email) return json({ error: "no email" }, 400);
  const { error } = await db.from("members").upsert(
    { email, active: true, plan: "reader", note: `Chapa ${tx_ref} ${d.amount} ETB` }, { onConflict: "email" });
  if (error) return json({ error: error.message }, 500);
  return json({ status: "success", member: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  let body: Record<string, string> = {};
  if (req.method === "POST") body = await req.json().catch(() => ({}));
  if (body.action === "start") return start(req);
  // Chapa's callback (GET ?trx_ref=...) or the site asking to confirm after returning ({action:"confirm", tx_ref}).
  const ref = body.tx_ref ?? body.trx_ref ?? url.searchParams.get("trx_ref") ?? url.searchParams.get("tx_ref");
  if (ref) return confirm(ref);
  return json({ ok: true });
});
