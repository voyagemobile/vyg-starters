import { createHmac, timingSafeEqual } from "node:crypto";
import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../../packages/vyg-events-client/index.mjs";

/**
 * Read a header value case-insensitively from Fetch Headers or Node IncomingHttpHeaders.
 *
 * @param {Headers | Record<string, string | string[] | undefined> | undefined} headers
 * @param {string} name
 * @returns {string}
 */
function getHeader(headers, name) {
  if (!headers) {
    return "";
  }
  if (typeof headers.get === "function") {
    return String(headers.get(name) ?? "").trim();
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] ?? "").trim() : String(v ?? "").trim();
    }
  }
  return "";
}

/**
 * Convert human-readable Segment / RudderStack event names ("Order Completed",
 * "Signed Up", "checkout_started") into clean camelCase VYG eventType tokens.
 *
 * @param {string} rawName
 * @returns {string}
 */
export function normalizeSegmentEventName(rawName) {
  const trimmed = String(rawName ?? "").trim();
  if (!trimmed) {
    return "customEvent";
  }
  if (/^[a-z][a-zA-Z0-9]*$/.test(trimmed)) {
    return trimmed;
  }
  const parts = trimmed
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "customEvent";
  }
  return parts
    .map((part, idx) => {
      const lower = part.toLowerCase();
      return idx === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("");
}

/**
 * Create a Segment-compatible x-signature (HMAC-SHA1 hex) for local tests and fixtures.
 *
 * @param {string | Buffer} rawBody
 * @param {string} secret
 * @returns {string}
 */
export function signSegmentSha1Payload(rawBody, secret) {
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
  return createHmac("sha1", secret).update(buf).digest("hex");
}

/**
 * Constant-time verification for incoming Segment or RudderStack webhooks.
 * Supports HMAC-SHA256 (x-vyg-signature or x-signature-256) and Segment's native
 * HMAC-SHA1 (x-signature) header.
 *
 * @param {{
 *   rawBody: string | Buffer,
 *   headers?: Headers | Record<string, string | string[] | undefined>,
 *   secret: string
 * }} input
 * @returns {boolean}
 */
export function verifySegmentWebhookSignature(input) {
  if (!input || !input.secret) {
    return false;
  }
  const sha256Header =
    getHeader(input.headers, "x-vyg-signature") ||
    getHeader(input.headers, "x-signature-256");
  if (sha256Header) {
    return verifyWebhookSignature({
      rawBody: input.rawBody,
      signature: sha256Header,
      secret: input.secret,
    });
  }

  const sha1Header = getHeader(input.headers, "x-signature").replace(/^sha1=/i, "");
  if (!/^[a-f0-9]{40}$/i.test(sha1Header)) {
    return false;
  }
  const expectedHex = signSegmentSha1Payload(input.rawBody, input.secret);
  const actualBuf = Buffer.from(sha1Header.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Extract UTM and page metadata from a Segment or RudderStack message context object.
 *
 * @param {Record<string, any> | undefined} context
 * @returns {Record<string, unknown>}
 */
function extractContextFields(context) {
  if (!context || typeof context !== "object") {
    return {};
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  const campaign = context.campaign ?? {};
  if (campaign.source) out.utm_source = String(campaign.source);
  if (campaign.medium) out.utm_medium = String(campaign.medium);
  if (campaign.name) out.utm_campaign = String(campaign.name);
  if (campaign.content) out.utm_content = String(campaign.content);
  if (campaign.term) out.utm_term = String(campaign.term);

  const page = context.page ?? {};
  if (page.url) out.page_url = String(page.url);
  if (page.path) out.page_path = String(page.path);
  if (page.referrer) out.referrer = String(page.referrer);
  if (page.title) out.page_title = String(page.title);

  if (context.ip) out.client_ip = String(context.ip);
  if (context.userAgent) out.user_agent = String(context.userAgent);
  return out;
}

/**
 * Translate a single Segment or RudderStack webhook message (identify, track, page, or group)
 * into a schema-valid VYG Profiles server event with deterministic event_id.
 *
 * @param {Record<string, any>} message
 * @param {{ sourceProvider?: "segment" | "rudderstack" }} [options]
 */
export function translateSegmentMessageToVygEvent(message, options = {}) {
  if (!message || typeof message !== "object") {
    return null;
  }
  const type = String(message.type ?? "").trim().toLowerCase();
  if (!["identify", "track", "page", "group"].includes(type)) {
    return null;
  }

  const traits = (message.traits && typeof message.traits === "object") ? message.traits : {};
  const props = (message.properties && typeof message.properties === "object") ? message.properties : {};
  const contextTraits = (message.context?.traits && typeof message.context.traits === "object")
    ? message.context.traits
    : {};

  const email = String(
    traits.email ?? props.email ?? contextTraits.email ?? ""
  )
    .trim()
    .toLowerCase();
  const phone = String(traits.phone ?? props.phone ?? contextTraits.phone ?? "").trim();

  const userId = typeof message.userId === "string" && message.userId.trim()
    ? message.userId.trim()
    : "";
  const anonymousId = typeof message.anonymousId === "string" && message.anonymousId.trim()
    ? message.anonymousId.trim()
    : "";
  const groupId = typeof message.groupId === "string" && message.groupId.trim()
    ? message.groupId.trim()
    : "";

  const detectedProvider =
    options.sourceProvider ??
    (String(message.context?.library?.name ?? "").toLowerCase().includes("rudder")
      ? "rudderstack"
      : "segment");

  let eventType = "customEvent";
  if (type === "identify") {
    eventType = "profileIdentified";
  } else if (type === "page") {
    eventType = "pageViewed";
  } else if (type === "group") {
    eventType = "companyGrouped";
  } else if (type === "track") {
    eventType = normalizeSegmentEventName(message.event);
  }

  const occurredAt = message.timestamp ?? message.originalTimestamp ?? message.sentAt ?? "";
  const entityId = String(
    message.messageId ||
      props.order_id ||
      props.orderId ||
      `${type}_${userId || email || anonymousId || groupId || "evt"}`
  );
  const eventId = buildDeterministicEventId({
    namespace: detectedProvider,
    eventName: eventType,
    entityId,
    occurredAt,
  });

  const rawProfile = userId || email || anonymousId || groupId || entityId;
  const profilePrefix = userId ? "usr" : email ? "email" : "anon";
  const profileId = normalizeIdentifier(rawProfile, profilePrefix);

  /** @type {Record<string, unknown>} */
  const properties = {
    ...extractContextFields(message.context),
    ...(type === "identify" || type === "group" ? traits : props),
    event_id: eventId,
    source_provider: detectedProvider,
    source_type: type,
    occurred_at: occurredAt || null,
  };

  if (message.messageId) {
    properties.source_message_id = String(message.messageId);
  }
  if (email) {
    properties.email = email;
  }
  if (phone) {
    properties.phone = phone;
  }
  if (type === "page") {
    if (message.name) properties.page_name = String(message.name);
    if (message.category) properties.page_category = String(message.category);
  }
  if (type === "track" && message.event) {
    properties.original_event_name = String(message.event);
  }
  if (type === "group" && groupId) {
    properties.company_id = groupId;
  }

  /** @type {{ eventType: string, profileId: string, sessionId?: string, properties: Record<string, unknown> }} */
  const vygEvent = {
    eventType,
    profileId,
    properties,
  };
  if (anonymousId) {
    vygEvent.sessionId = normalizeIdentifier(anonymousId, "sess");
  }

  return vygEvent;
}

/**
 * Translate either a single Segment/RudderStack message or a `{ batch: [...] }` array
 * into VYG Profiles server events.
 *
 * @param {Record<string, any>} payload
 * @param {{ sourceProvider?: "segment" | "rudderstack" }} [options]
 */
export function translateSegmentPayloadToVygEvents(payload, options = {}) {
  const items = Array.isArray(payload?.batch) ? payload.batch : [payload];
  /** @type {Array<ReturnType<typeof translateSegmentMessageToVygEvent>>} */
  const events = [];
  let skipped = 0;

  for (const item of items) {
    const translated = translateSegmentMessageToVygEvent(item, options);
    if (translated) {
      events.push(translated);
    } else {
      skipped += 1;
    }
  }

  return { events, skipped };
}

/**
 * Produce an HMAC-SHA256 signed JSON envelope matching VYG custom integration webhook headers
 * (`x-vyg-signature`, `x-vyg-topic`, `x-vyg-event-id`) using `@vyg/events-client`.
 *
 * @param {{
 *   events: Array<Record<string, unknown>>,
 *   signingSecret: string,
 *   topic?: string
 * }} input
 */
export function buildSignedVygEventsEnvelope(input) {
  const rawBody = JSON.stringify({ events: input.events });
  const signature = signWebhookPayload(rawBody, input.signingSecret);
  const firstEventId = String(input.events?.[0]?.properties?.event_id ?? "batch");
  return {
    rawBody,
    signature,
    headers: {
      "Content-Type": "application/json",
      "x-vyg-signature": signature,
      "x-vyg-topic": input.topic ?? "segment.bridge.events",
      "x-vyg-event-id": firstEventId,
    },
  };
}

/**
 * End-to-end webhook handler receiving Segment or RudderStack JSON payloads,
 * verifying HMAC signatures, translating identify/track/page/group records into
 * VYG Events API payloads, optionally producing an HMAC-SHA256 signed envelope,
 * and dispatching batches through `@vyg/events-client`.
 *
 * @param {{
 *   rawBody: string | Buffer,
 *   headers?: Headers | Record<string, string | string[] | undefined>,
 *   webhookSecret?: string,
 *   vygSigningSecret?: string,
 *   sourceProvider?: "segment" | "rudderstack",
 *   vygClient?: ReturnType<typeof createVygEventsClient>
 * }} input
 */
export async function handleSegmentRudderstackWebhook(input) {
  if (input.webhookSecret) {
    const valid = verifySegmentWebhookSignature({
      rawBody: input.rawBody,
      headers: input.headers,
      secret: input.webhookSecret,
    });
    if (!valid) {
      return {
        status: 401,
        handled: false,
        error: "invalid_webhook_signature",
      };
    }
  }

  let parsed;
  try {
    const rawStr = Buffer.isBuffer(input.rawBody)
      ? input.rawBody.toString("utf8")
      : String(input.rawBody);
    parsed = JSON.parse(rawStr);
  } catch {
    return {
      status: 400,
      handled: false,
      error: "invalid_json",
    };
  }

  const { events, skipped } = translateSegmentPayloadToVygEvents(parsed, {
    sourceProvider: input.sourceProvider,
  });

  if (events.length === 0) {
    return {
      status: 200,
      handled: false,
      translatedCount: 0,
      skippedCount: skipped,
    };
  }

  const signedEnvelope = input.vygSigningSecret
    ? buildSignedVygEventsEnvelope({
        events,
        signingSecret: input.vygSigningSecret,
      })
    : null;

  const client = input.vygClient ?? createVygEventsClient();
  const result = await client.sendEvents(events);

  return {
    status: 202,
    handled: true,
    translatedCount: events.length,
    skippedCount: skipped,
    accepted: result.accepted,
    rejected: result.rejected,
    signedEnvelope,
  };
}

/**
 * Create a zero-dependency Node http.createServer handler for receiving Segment and
 * RudderStack webhooks and forwarding them into VYG Profiles.
 *
 * @param {{
 *   webhookSecret?: string,
 *   vygSigningSecret?: string,
 *   sourceProvider?: "segment" | "rudderstack",
 *   maxBodyBytes?: number,
 *   vygClient?: ReturnType<typeof createVygEventsClient>
 * }} [options]
 */
export function createSegmentBridgeHttpHandler(options = {}) {
  const maxBodyBytes = options.maxBodyBytes ?? 512 * 1024;

  /**
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   */
  return async function handleHttp(req, res) {
    if (req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    /** @type {Buffer[]} */
    const chunks = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBodyBytes) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "payload_too_large" }));
        return;
      }
      chunks.push(buf);
    }

    const result = await handleSegmentRudderstackWebhook({
      rawBody: Buffer.concat(chunks),
      headers: req.headers,
      webhookSecret: options.webhookSecret ?? process.env.SEGMENT_WEBHOOK_SECRET,
      vygSigningSecret: options.vygSigningSecret ?? process.env.VYG_WEBHOOK_SIGNING_SECRET,
      sourceProvider: options.sourceProvider,
      vygClient: options.vygClient,
    });

    res.writeHead(result.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
  };
}
