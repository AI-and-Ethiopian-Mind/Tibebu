// Stripe webhook: when a reader pays, add their email to public.members so chapters 2 to 9 unlock.
// Deploy with JWT verification OFF (Stripe cannot send a Supabase token).
// Secrets needed (Supabase > Edge Functions > Secrets): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);
const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, req.headers.get("stripe-signature") ?? "", webhookSecret, undefined, crypto);
  } catch (e) {
    return new Response(`Bad signature: ${(e as Error).message}`, { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.payment_status !== "paid") return new Response("waiting for payment");

    // Prefer the email the reader is signed in with on the site (sent as client_reference_id = their user id),
    // so access lands on the right account even if they typed a different email at checkout.
    let email: string | null = null;
    if (s.client_reference_id) {
      const { data } = await db.auth.admin.getUserById(s.client_reference_id);
      email = data?.user?.email ?? null;
    }
    email ??= s.customer_details?.email ?? s.customer_email ?? null;
    if (!email) return new Response("no email on session", { status: 400 });
    email = email.toLowerCase();

    const { error } = await db.from("members").upsert({
      email, active: true, plan: "reader",
      note: `Stripe ${s.id} ${(s.amount_total ?? 0) / 100} ${s.currency?.toUpperCase() ?? ""}`.trim(),
    }, { onConflict: "email" });
    if (error) return new Response(`DB error: ${error.message}`, { status: 500 });
    return new Response(`added ${email}`);
  }

  if (event.type === "charge.refunded") {
    const c = event.data.object as Stripe.Charge;
    const email = (c.billing_details?.email ?? c.receipt_email)?.toLowerCase();
    if (email && c.refunded) await db.from("members").update({ active: false }).eq("email", email).neq("plan", "author");
    return new Response("refund handled");
  }

  return new Response("ignored");
});
