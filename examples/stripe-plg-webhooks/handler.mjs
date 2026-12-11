import { createHmac, timingSafeEqual } from "node:crypto";
import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

const SUPPORTED_STRIPE_EVENTS = Object.freeze({
  "invoice.payment_failed": "invoicePaymentFailed",
  "invoice.paid": "invoicePaid",
  "customer.subscription.updated": "subscriptionUpdated",
  "customer.subscription.trial_will_end": "trialWillEnd",
  "customer.subscription.deleted": "subscriptionCanceled",
  "checkout.session.completed": "checkoutSessionCompleted",
});

/**
 * Parse a Stripe-Signature header ("t=1700000000,v1=abcdef...,v1=...").
 *
 * @param {string} signatureHeader
 * @returns {{ timestamp: number, signatures: string[] } | null}
 */
export function parseStripeSignatureHeader(signatureHeader) {
  if (!signatureHeader || typeof signatureHeader !== "string") {
    return null;
  }
  let timestamp = NaN;
  /** @type {string[]} */
  const signatures = [];

  for (const part of signatureHeader.split(",")) {
    const [k, v] = part.trim().split("=");
    if (k === "t") {
      timestamp = Number(v);
    } else if (k === "v1" && v) {
      signatures.push(v);
    }
  }

  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) {
    return null;
  }
  return { timestamp, signatures };
}

/**
 * Create a Stripe-Signature header value (useful for tests and local replay scripts).
 *
 * @param {{ rawBody: string | Buffer, secret: string, timestampSeconds?: number }} input
 * @returns {string}
 */
export function signStripeWebhookPayload(input) {
  const ts = input.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const bodyStr = Buffer.isBuffer(input.rawBody) ? input.rawBody.toString("utf8") : String(input.rawBody);
  const digest = createHmac("sha256", input.secret)
    .update(`${ts}.${bodyStr}`, "utf8")
    .digest("hex");
  return `t=${ts},v1=${digest}`;
}

/**
 * Zero-dependency constant-time Stripe webhook signature verification.
 *
 * @param {{
 *   rawBody: string | Buffer,
 *   signatureHeader: string,
 *   secret: string,
 *   toleranceSeconds?: number,
 *   nowSeconds?: number
 * }} input
 * @returns {boolean}
 */
export function verifyStripeWebhookSignature(input) {
  if (!input || !input.secret || !input.signatureHeader) {
    return false;
  }
  const parsed = parseStripeSignatureHeader(input.signatureHeader);
  if (!parsed) {
    return false;
  }
  const tolerance = input.toleranceSeconds ?? 300;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (tolerance > 0 && Math.abs(now - parsed.timestamp) > tolerance) {
    return false;
  }

  const bodyStr = Buffer.isBuffer(input.rawBody) ? input.rawBody.toString("utf8") : String(input.rawBody);
  const expectedHex = createHmac("sha256", input.secret)
    .update(`${parsed.timestamp}.${bodyStr}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  for (const sig of parsed.signatures) {
    if (!/^[a-f0-9]{64}$/i.test(sig)) {
      continue;
    }
    const providedBuf = Buffer.from(sig.toLowerCase(), "hex");
    if (providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Normalize a verified Stripe webhook event into a VYG Profiles server event
 * for PLG onboarding, trial conversion, seat expansion, and failed-payment dunning.
 *
 * @param {{
 *   id: string,
 *   type: string,
 *   created?: number,
 *   data?: { object?: Record<string, any> }
 * }} stripeEvent
 */
export function mapStripeEventToVygEvent(stripeEvent) {
  const stripeType = String(stripeEvent?.type ?? "").trim();
  const vygEventType = SUPPORTED_STRIPE_EVENTS[stripeType];
  if (!vygEventType) {
    return null;
  }

  const obj = stripeEvent?.data?.object ?? {};
  const stripeCustomerId =
    typeof obj.customer === "string"
      ? obj.customer
      : typeof obj.customer?.id === "string"
        ? obj.customer.id
        : "";
  const customerEmail = String(
    obj.customer_email ??
      obj.customer_details?.email ??
      obj.receipt_email ??
      obj.metadata?.email ??
      ""
  )
    .trim()
    .toLowerCase();

  const rawProfileKey =
    obj.client_reference_id ||
    obj.metadata?.user_id ||
    stripeCustomerId ||
    customerEmail ||
    stripeEvent.id;

  const profileId = normalizeIdentifier(rawProfileKey, stripeCustomerId ? "stripe" : "plg");
  const eventId = buildDeterministicEventId({
    namespace: "stripe",
    eventName: vygEventType,
    entityId: String(stripeEvent.id),
    occurredAt: stripeEvent.created,
  });

  const amountCents =
    typeof obj.amount_due === "number"
      ? obj.amount_due
      : typeof obj.amount_paid === "number"
        ? obj.amount_paid
        : typeof obj.amount_total === "number"
          ? obj.amount_total
          : null;

  const firstItem = Array.isArray(obj.items?.data) ? obj.items.data[0] : null;
  const planId = firstItem?.price?.id ?? obj.plan?.id ?? obj.metadata?.plan ?? null;
  const seats = typeof firstItem?.quantity === "number" ? firstItem.quantity : null;

  /** @type {Record<string, unknown>} */
  const properties = {
    event_id: eventId,
    stripe_event_id: stripeEvent.id,
    stripe_event_type: stripeType,
    stripe_customer_id: stripeCustomerId || null,
    email: customerEmail || null,
    subscription_id:
      typeof obj.subscription === "string"
        ? obj.subscription
        : stripeType.startsWith("customer.subscription.")
          ? obj.id ?? null
          : null,
    invoice_id: stripeType.startsWith("invoice.") ? obj.id ?? null : null,
    checkout_session_id: stripeType === "checkout.session.completed" ? obj.id ?? null : null,
    status: obj.status ?? obj.payment_status ?? null,
    amount_cents: amountCents,
    amount_dollars: amountCents !== null ? Number((amountCents / 100).toFixed(2)) : null,
    currency: obj.currency ? String(obj.currency).toUpperCase() : null,
    attempt_count: typeof obj.attempt_count === "number" ? obj.attempt_count : null,
    hosted_invoice_url: obj.hosted_invoice_url ?? null,
    plan_id: planId,
    seats,
    trial_end: typeof obj.trial_end === "number" ? obj.trial_end : null,
    cancel_at_period_end:
      typeof obj.cancel_at_period_end === "boolean" ? obj.cancel_at_period_end : null,
    company_id: obj.metadata?.company_id ?? null,
  };

  return {
    eventType: vygEventType,
    profileId,
    properties,
  };
}

/**
 * End-to-end zero-dependency Stripe webhook processor forwarding verified
 * billing events to VYG Profiles (POST https://cdp.vyg.app/cdp/events).
 *
 * @param {{
 *   rawBody: string | Buffer,
 *   signatureHeader: string,
 *   stripeWebhookSecret?: string,
 *   vygClient?: ReturnType<typeof createVygEventsClient>,
 *   nowSeconds?: number
 * }} input
 */
export async function handleStripePlgWebhook(input) {
  const secret = input.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return { status: 500, handled: false, error: "missing_stripe_webhook_secret" };
  }

  const valid = verifyStripeWebhookSignature({
    rawBody: input.rawBody,
    signatureHeader: input.signatureHeader,
    secret,
    nowSeconds: input.nowSeconds,
  });
  if (!valid) {
    return { status: 401, handled: false, error: "invalid_stripe_signature" };
  }

  const bodyStr = Buffer.isBuffer(input.rawBody) ? input.rawBody.toString("utf8") : String(input.rawBody);
  const stripeEvent = JSON.parse(bodyStr);
  const vygEvent = mapStripeEventToVygEvent(stripeEvent);

  if (!vygEvent) {
    return {
      status: 200,
      handled: false,
      ignoredType: stripeEvent?.type ?? "unknown",
    };
  }

  const client = input.vygClient ?? createVygEventsClient();
  const result = await client.sendEvents([vygEvent]);
  return {
    status: 202,
    handled: true,
    eventType: vygEvent.eventType,
    eventId: vygEvent.properties.event_id,
    accepted: result.accepted,
    rejected: result.rejected,
  };
}
