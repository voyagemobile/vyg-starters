import { createHash } from "node:crypto";
import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

export const CLICK_ID_KEYS = Object.freeze([
  "gclid",
  "wbraid",
  "gbraid",
  "ttclid",
  "fbclid",
]);

export const UTM_KEYS = Object.freeze([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

/**
 * Lowercase hex SHA-256 digest of a normalized UTF-8 string.
 *
 * @param {string} value
 * @returns {string}
 */
export function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Normalize an email per Google Enhanced Conversions and TikTok Events API rules.
 *
 * @param {string} email
 * @returns {string}
 */
export function normalizeEmailForHash(email) {
  const cleaned = String(email ?? "").trim().toLowerCase();
  if (!cleaned.includes("@")) {
    return "";
  }
  const [local, domain] = cleaned.split("@");
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return `${local.replace(/\./g, "")}@${domain}`;
  }
  return cleaned;
}

/**
 * Normalize a phone number to E.164 with leading '+' for Google Ads and TikTok SHA-256 hashing.
 *
 * @param {string} phone
 * @param {string} [defaultCountryCode]
 * @returns {string}
 */
export function normalizeE164Phone(phone, defaultCountryCode = "1") {
  const raw = String(phone ?? "").trim();
  if (!raw) {
    return "";
  }
  const digits = raw.replace(/\D+/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return "";
  }
  if (raw.startsWith("+")) {
    return `+${digits}`;
  }
  if (digits.length === 10 && defaultCountryCode) {
    return `+${defaultCountryCode}${digits}`;
  }
  if (digits.length === 11 && defaultCountryCode === "1" && digits.startsWith("1")) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

/**
 * Parse a Cookie header string into a key/value map.
 *
 * @param {string | Record<string, string | undefined> | undefined} cookies
 * @returns {Record<string, string>}
 */
function parseCookieInput(cookies) {
  if (!cookies) {
    return {};
  }
  if (typeof cookies === "object") {
    /** @type {Record<string, string>} */
    const out = {};
    for (const [k, v] of Object.entries(cookies)) {
      if (typeof v === "string" && v.trim()) {
        out[k.trim()] = v.trim();
      }
    }
    return out;
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const segment of String(cookies).split(";")) {
    const eq = segment.indexOf("=");
    if (eq === -1) continue;
    const key = segment.slice(0, eq).trim();
    const val = segment.slice(eq + 1).trim();
    if (key && val) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

/**
 * Extract the click ID token from Google's `_gcl_aw` or `_gcl_gb` cookie value
 * (format: "GCL.<timestamp>.<click_id>").
 *
 * @param {string | undefined} cookieVal
 * @returns {string}
 */
export function extractGclCookieClickId(cookieVal) {
  if (!cookieVal || typeof cookieVal !== "string") {
    return "";
  }
  const parts = cookieVal.trim().split(".");
  if (parts.length >= 3 && parts[0].toUpperCase() === "GCL") {
    return parts.slice(2).join(".").trim();
  }
  return "";
}

/**
 * Parse GCLID, WBRAID, GBRAID, TTCLID, FBCLID, Google `_gcl_aw`/`_gcl_gb` cookies,
 * TikTok `_ttp` cookie, and UTM parameters from a landing URL / query string + cookies.
 *
 * @param {{
 *   url?: string | URL | URLSearchParams,
 *   cookies?: string | Record<string, string | undefined>,
 *   stored?: Record<string, string | undefined>
 * }} input
 */
export function parseAdClickIds(input = {}) {
  /** @type {URLSearchParams | null} */
  let params = null;
  if (input.url instanceof URL) {
    params = input.url.searchParams;
  } else if (input.url instanceof URLSearchParams) {
    params = input.url;
  } else if (typeof input.url === "string" && input.url.trim()) {
    const str = input.url.trim();
    try {
      const parsed = str.includes("://")
        ? new URL(str)
        : new URL(str.startsWith("?") ? `https://example.invalid/${str}` : `https://example.invalid/?${str}`);
      params = parsed.searchParams;
    } catch {
      params = null;
    }
  }

  const cookieMap = parseCookieInput(input.cookies);
  const stored = input.stored ?? {};

  const readKey = (key) => {
    const fromUrl = params?.get(key)?.trim();
    if (fromUrl) return fromUrl;
    const fromStored = typeof stored[key] === "string" ? stored[key].trim() : "";
    return fromStored || null;
  };

  const gclid = readKey("gclid") || extractGclCookieClickId(cookieMap._gcl_aw) || null;
  const wbraid = readKey("wbraid") || extractGclCookieClickId(cookieMap._gcl_gb) || null;
  const gbraid = readKey("gbraid");
  const ttclid = readKey("ttclid");
  const fbclid = readKey("fbclid");
  const ttp = cookieMap._ttp || (typeof stored.ttp === "string" ? stored.ttp.trim() : "") || null;

  /** @type {Record<string, string>} */
  const utms = {};
  for (const key of UTM_KEYS) {
    const value = readKey(key);
    if (value) {
      utms[key] = value;
    }
  }

  let primaryChannel = "organic_or_direct";
  if (gclid || wbraid || gbraid) {
    primaryChannel = "google_ads";
  } else if (ttclid || ttp) {
    primaryChannel = "tiktok_ads";
  } else if (fbclid) {
    primaryChannel = "meta_ads";
  } else if (utms.utm_source) {
    primaryChannel = utms.utm_source.toLowerCase();
  }

  return {
    gclid,
    wbraid,
    gbraid,
    ttclid,
    fbclid,
    ttp,
    utms,
    primaryChannel,
    iosAttClickId: !gclid && Boolean(wbraid || gbraid),
  };
}

/**
 * Build synchronized server-side purchase attribution payloads sharing one deterministic
 * event_id across:
 *   1. VYG Profiles ($0/mo ClickHouse customer data warehouse + 6-model attribution)
 *   2. Google Ads Enhanced Conversions / Offline Click Upload (gclid / wbraid / gbraid)
 *   3. TikTok Events API v1.3 CompletePayment (ttclid + _ttp + SHA-256 user match)
 *
 * @param {{
 *   orderId: string,
 *   currency?: string,
 *   subtotal: number,
 *   discount?: number,
 *   tax?: number,
 *   shipping?: number,
 *   total?: number,
 *   occurredAt?: string | number | Date,
 *   eventSourceUrl?: string,
 *   clickIds: ReturnType<typeof parseAdClickIds>,
 *   customer: {
 *     email?: string,
 *     phone?: string,
 *     externalId?: string,
 *     clientIpAddress?: string,
 *     clientUserAgent?: string,
 *     defaultCountryCode?: string
 *   },
 *   items?: Array<{ sku: string, name?: string, quantity: number, price: number }>
 * }} input
 */
export function buildServerSidePurchaseAttribution(input) {
  const currency = String(input.currency ?? "USD").trim().toUpperCase();
  const subtotal = Number(Number(input.subtotal ?? 0).toFixed(2));
  const discount = Number(Number(input.discount ?? 0).toFixed(2));
  const tax = Number(Number(input.tax ?? 0).toFixed(2));
  const shipping = Number(Number(input.shipping ?? 0).toFixed(2));
  const netRevenue = Number(Math.max(0, subtotal - discount).toFixed(2));
  const total = typeof input.total === "number"
    ? Number(input.total.toFixed(2))
    : Number((netRevenue + tax + shipping).toFixed(2));

  const occurredDate = input.occurredAt ? new Date(input.occurredAt) : new Date();
  const occurredIso = Number.isNaN(occurredDate.getTime())
    ? new Date().toISOString()
    : occurredDate.toISOString();

  const eventId = buildDeterministicEventId({
    namespace: "purchase-attribution",
    eventName: "orderCompleted",
    entityId: input.orderId,
    occurredAt: occurredIso,
  });

  const normalizedEmail = normalizeEmailForHash(input.customer?.email ?? "");
  const normalizedPhone = normalizeE164Phone(
    input.customer?.phone ?? "",
    input.customer?.defaultCountryCode ?? "1"
  );
  const externalId = String(input.customer?.externalId ?? "").trim();

  const hashedEmail = normalizedEmail ? sha256Hex(normalizedEmail) : null;
  const hashedPhone = normalizedPhone ? sha256Hex(normalizedPhone) : null;
  const hashedExternalId = externalId ? sha256Hex(externalId) : null;

  const clicks = input.clickIds ?? parseAdClickIds({});
  const items = Array.isArray(input.items) ? input.items : [];

  const profileKey = externalId || normalizedEmail || input.orderId;
  const vygEvent = {
    eventType: "orderCompleted",
    profileId: normalizeIdentifier(profileKey, externalId ? "usr" : "ord"),
    properties: {
      event_id: eventId,
      order_id: input.orderId,
      value: netRevenue,
      net_revenue: netRevenue,
      gross_total: total,
      subtotal,
      discount,
      tax,
      shipping,
      currency,
      email: normalizedEmail || null,
      phone: normalizedPhone || null,
      primary_channel: clicks.primaryChannel,
      gclid: clicks.gclid,
      wbraid: clicks.wbraid,
      gbraid: clicks.gbraid,
      ttclid: clicks.ttclid,
      fbclid: clicks.fbclid,
      ttp: clicks.ttp,
      ...clicks.utms,
      event_source_url: input.eventSourceUrl ?? null,
      occurred_at: occurredIso,
      items,
    },
  };

  const googleEnhancedConversion =
    clicks.gclid || clicks.wbraid || clicks.gbraid || hashedEmail || hashedPhone
      ? {
          order_id: input.orderId,
          conversion_value: netRevenue,
          currency_code: currency,
          conversion_date_time: occurredIso,
          ...(clicks.gclid ? { gclid: clicks.gclid } : {}),
          ...(!clicks.gclid && clicks.wbraid ? { wbraid: clicks.wbraid } : {}),
          ...(!clicks.gclid && !clicks.wbraid && clicks.gbraid ? { gbraid: clicks.gbraid } : {}),
          user_identifiers: [
            ...(hashedEmail ? [{ hashed_email: hashedEmail }] : []),
            ...(hashedPhone ? [{ hashed_phone_number: hashedPhone }] : []),
          ],
        }
      : null;

  const tiktokEventsApiPayload =
    clicks.ttclid || clicks.ttp || hashedEmail || hashedPhone
      ? {
          event: "CompletePayment",
          event_id: eventId,
          timestamp: occurredIso,
          context: {
            ...(clicks.ttclid ? { ad: { callback: clicks.ttclid } } : {}),
            page: { url: input.eventSourceUrl ?? "" },
            user: {
              ...(hashedEmail ? { email: hashedEmail } : {}),
              ...(hashedPhone ? { phone_number: hashedPhone } : {}),
              ...(hashedExternalId ? { external_id: hashedExternalId } : {}),
              ...(clicks.ttp ? { ttp: clicks.ttp } : {}),
            },
            ...(input.customer?.clientIpAddress ? { ip: input.customer.clientIpAddress } : {}),
            ...(input.customer?.clientUserAgent ? { user_agent: input.customer.clientUserAgent } : {}),
          },
          properties: {
            currency,
            value: netRevenue,
            order_id: input.orderId,
            contents: items.map((item) => ({
              content_id: item.sku,
              content_name: item.name ?? item.sku,
              quantity: item.quantity,
              price: item.price,
            })),
          },
        }
      : null;

  return {
    eventId,
    netRevenue,
    vygEvent,
    googleEnhancedConversion,
    tiktokEventsApiPayload,
  };
}

/**
 * Forward the attributed purchase event directly to VYG Profiles via `@vyg/events-client`
 * and return the synchronized Google Ads and TikTok server payloads.
 *
 * @param {Parameters<typeof buildServerSidePurchaseAttribution>[0] & {
 *   vygClient?: ReturnType<typeof createVygEventsClient>
 * }} input
 */
export async function forwardAttributedPurchase(input) {
  const built = buildServerSidePurchaseAttribution(input);
  const client = input.vygClient ?? createVygEventsClient();
  const result = await client.sendEvents([built.vygEvent]);
  return {
    ...built,
    accepted: result.accepted,
    rejected: result.rejected,
  };
}
