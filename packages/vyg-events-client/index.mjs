import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_EVENTS_ENDPOINT = "https://cdp.vyg.app/cdp/events";
export const MAX_BATCH_EVENTS = 50;
export const MAX_BATCH_BYTES = 256 * 1024;
export const MAX_IDENTIFIER_LENGTH = 60;
export const FORBIDDEN_EVENT_FIELDS = Object.freeze([
  "scope",
  "shopDomain",
  "source",
]);

export class VygValidationError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   */
  constructor(message, code = "VYG_VALIDATION_ERROR") {
    super(message);
    this.name = "VygValidationError";
    this.code = code;
  }
}

export class VygHttpError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {unknown} [body]
   */
  constructor(message, status, body) {
    super(message);
    this.name = "VygHttpError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Normalize an identifier for VYG profileId or sessionId fields.
 * VYG enforces at most 60 characters and forbids ':' characters.
 *
 * @param {string} raw
 * @param {string} [prefix]
 * @returns {string}
 */
export function normalizeIdentifier(raw, prefix = "") {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    throw new VygValidationError("Identifier must be a non-empty string", "EMPTY_IDENTIFIER");
  }
  const cleanPrefix = prefix
    ? `${String(prefix).trim().replace(/:/g, "_").replace(/[^a-zA-Z0-9._-]/g, "_")}_`
    : "";
  const sanitized = `${cleanPrefix}${trimmed.replace(/:/g, "_")}`;
  if (sanitized.length <= MAX_IDENTIFIER_LENGTH) {
    return sanitized;
  }
  const digest = createHash("sha256").update(sanitized, "utf8").digest("hex").slice(0, 16);
  const headLength = MAX_IDENTIFIER_LENGTH - 1 - digest.length;
  return `${sanitized.slice(0, headLength)}_${digest}`;
}

/**
 * Build a deterministic, collision-resistant event_id for idempotent server retries
 * and browser-to-server attribution or Meta CAPI deduplication.
 *
 * @param {{
 *   namespace?: string,
 *   eventName: string,
 *   entityId: string,
 *   occurredAt?: string | number | Date,
 *   extra?: string
 * }} input
 * @returns {string}
 */
export function buildDeterministicEventId(input) {
  if (!input || typeof input !== "object") {
    throw new VygValidationError("event_id input object is required", "INVALID_EVENT_ID_INPUT");
  }
  const namespace = String(input.namespace ?? "vyg").trim().toLowerCase() || "vyg";
  const eventName = String(input.eventName ?? "").trim().toLowerCase();
  const entityId = String(input.entityId ?? "").trim();
  if (!eventName) {
    throw new VygValidationError("eventName is required for deterministic event_id", "MISSING_EVENT_NAME");
  }
  if (!entityId) {
    throw new VygValidationError("entityId is required for deterministic event_id", "MISSING_ENTITY_ID");
  }
  let normalizedTime = "";
  if (input.occurredAt instanceof Date) {
    normalizedTime = input.occurredAt.toISOString();
  } else if (typeof input.occurredAt === "number") {
    normalizedTime = String(Math.floor(input.occurredAt));
  } else if (typeof input.occurredAt === "string") {
    normalizedTime = input.occurredAt.trim();
  }
  const extra = input.extra ? String(input.extra).trim() : "";
  const canonical = [namespace, eventName, entityId, normalizedTime, extra].join("|");
  const digest = createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, 24);
  return `evt_${digest}`;
}

/**
 * Validate a single VYG event against the server-side collection contract.
 *
 * @param {Record<string, unknown>} event
 * @param {number} [index]
 */
export function validateVygEvent(event, index = 0) {
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    throw new VygValidationError(`events[${index}] must be a plain object`, "INVALID_EVENT");
  }
  for (const forbidden of FORBIDDEN_EVENT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(event, forbidden) && event[forbidden] !== undefined) {
      throw new VygValidationError(
        `events[${index}] must not supply server-bound field "${forbidden}"`,
        "FORBIDDEN_FIELD"
      );
    }
  }
  if (typeof event.eventType !== "string" || event.eventType.trim().length === 0) {
    throw new VygValidationError(`events[${index}].eventType must be a non-empty string`, "MISSING_EVENT_TYPE");
  }
  if (event.profileId !== undefined) {
    if (typeof event.profileId !== "string" || event.profileId.trim().length === 0) {
      throw new VygValidationError(`events[${index}].profileId must be a non-empty string`, "INVALID_PROFILE_ID");
    }
    if (event.profileId.length > MAX_IDENTIFIER_LENGTH || event.profileId.includes(":")) {
      throw new VygValidationError(
        `events[${index}].profileId must be <= ${MAX_IDENTIFIER_LENGTH} chars and contain no ":"`,
        "INVALID_PROFILE_ID"
      );
    }
  }
  if (event.sessionId !== undefined) {
    if (typeof event.sessionId !== "string" || event.sessionId.trim().length === 0) {
      throw new VygValidationError(`events[${index}].sessionId must be a non-empty string`, "INVALID_SESSION_ID");
    }
    if (event.sessionId.length > MAX_IDENTIFIER_LENGTH || event.sessionId.includes(":")) {
      throw new VygValidationError(
        `events[${index}].sessionId must be <= ${MAX_IDENTIFIER_LENGTH} chars and contain no ":"`,
        "INVALID_SESSION_ID"
      );
    }
  }
  if (
    event.properties !== undefined &&
    (typeof event.properties !== "object" || event.properties === null || Array.isArray(event.properties))
  ) {
    throw new VygValidationError(`events[${index}].properties must be a plain object`, "INVALID_PROPERTIES");
  }
}

/**
 * Split events into batches obeying VYG's 50-event and 256 KB UTF-8 body limits.
 *
 * @param {Array<Record<string, unknown>>} events
 * @param {{ maxEvents?: number, maxBytes?: number }} [options]
 * @returns {Array<Array<Record<string, unknown>>>}
 */
export function chunkEventsIntoBatches(events, options = {}) {
  if (!Array.isArray(events)) {
    throw new VygValidationError("events must be an array", "INVALID_EVENTS_ARRAY");
  }
  const maxEvents = options.maxEvents ?? MAX_BATCH_EVENTS;
  const maxBytes = options.maxBytes ?? MAX_BATCH_BYTES;

  if (!Number.isInteger(maxEvents) || maxEvents < 1 || maxEvents > MAX_BATCH_EVENTS) {
    throw new VygValidationError(`maxEvents must be between 1 and ${MAX_BATCH_EVENTS}`, "INVALID_BATCH_LIMIT");
  }
  if (!Number.isInteger(maxBytes) || maxBytes < 64 || maxBytes > MAX_BATCH_BYTES) {
    throw new VygValidationError(`maxBytes must be between 64 and ${MAX_BATCH_BYTES}`, "INVALID_BYTE_LIMIT");
  }
  if (events.length === 0) {
    return [];
  }

  /** @type {Array<Array<Record<string, unknown>>>} */
  const batches = [];
  /** @type {Array<Record<string, unknown>>} */
  let current = [];

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    validateVygEvent(event, i);

    const singleBytes = Buffer.byteLength(JSON.stringify({ events: [event] }), "utf8");
    if (singleBytes > maxBytes) {
      throw new VygValidationError(
        `events[${i}] alone is ${singleBytes} bytes, exceeding the ${maxBytes}-byte request limit`,
        "EVENT_TOO_LARGE"
      );
    }

    if (current.length === 0) {
      current.push(event);
      continue;
    }

    const candidate = [...current, event];
    const candidateBytes = Buffer.byteLength(JSON.stringify({ events: candidate }), "utf8");
    if (candidate.length <= maxEvents && candidateBytes <= maxBytes) {
      current = candidate;
    } else {
      batches.push(current);
      current = [event];
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

/**
 * Sign a raw JSON payload with HMAC-SHA256 hex for VYG custom integration webhooks
 * (sent in the x-vyg-signature header alongside x-vyg-topic and x-vyg-event-id).
 *
 * @param {string | Buffer} rawBody
 * @param {string} secret
 * @param {{ prefix?: string }} [options]
 * @returns {string}
 */
export function signWebhookPayload(rawBody, secret, options = {}) {
  if (!secret || typeof secret !== "string") {
    throw new VygValidationError("Webhook secret must be a non-empty string", "MISSING_WEBHOOK_SECRET");
  }
  const payload = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  if (!Buffer.isBuffer(payload)) {
    throw new VygValidationError("rawBody must be a UTF-8 string or Buffer", "INVALID_RAW_BODY");
  }
  const hex = createHmac("sha256", secret).update(payload).digest("hex");
  return options.prefix ? `${options.prefix}${hex}` : hex;
}

/**
 * Constant-time HMAC-SHA256 verification for hex signatures (with or without "sha256=" prefix).
 *
 * @param {{ rawBody: string | Buffer, signature: string, secret: string }} input
 * @returns {boolean}
 */
export function verifyWebhookSignature(input) {
  if (!input || !input.secret || typeof input.signature !== "string") {
    return false;
  }
  const normalized = input.signature.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(normalized)) {
    return false;
  }
  const expected = signWebhookPayload(input.rawBody, input.secret);
  const actualBuf = Buffer.from(normalized.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Decode a Standard Webhooks secret ("whsec_<base64>" or raw string).
 *
 * @param {string} secret
 * @returns {Buffer}
 */
function decodeStandardWebhookSecret(secret) {
  if (secret.startsWith("whsec_")) {
    return Buffer.from(secret.slice("whsec_".length), "base64");
  }
  return Buffer.from(secret, "utf8");
}

/**
 * Produce a Standard Webhooks signature header ("v1,<base64>") matching
 * VYG outbound webhooks (webhook-id, webhook-timestamp, webhook-signature).
 *
 * @param {{ webhookId: string, timestampSeconds: number | string, rawBody: string | Buffer, secret: string }} input
 * @returns {string}
 */
export function signStandardWebhook(input) {
  if (!input.secret || !input.webhookId) {
    throw new VygValidationError("webhookId and secret are required", "INVALID_STANDARD_WEBHOOK_INPUT");
  }
  const bodyStr = Buffer.isBuffer(input.rawBody) ? input.rawBody.toString("utf8") : String(input.rawBody);
  const signedContent = `${input.webhookId}.${String(input.timestampSeconds)}.${bodyStr}`;
  const key = decodeStandardWebhookSecret(input.secret);
  const digest = createHmac("sha256", key).update(signedContent, "utf8").digest("base64");
  return `v1,${digest}`;
}

/**
 * Verify a VYG outbound Standard Webhooks request using webhook-id, webhook-timestamp,
 * and webhook-signature ("v1,<base64>") with replay window protection.
 *
 * @param {{
 *   webhookId: string,
 *   timestampSeconds: number | string,
 *   rawBody: string | Buffer,
 *   signatureHeader: string,
 *   secret: string,
 *   toleranceSeconds?: number,
 *   nowSeconds?: number
 * }} input
 * @returns {boolean}
 */
export function verifyStandardWebhookSignature(input) {
  if (!input || !input.webhookId || !input.signatureHeader || !input.secret) {
    return false;
  }
  const ts = Number(input.timestampSeconds);
  if (!Number.isFinite(ts) || ts <= 0) {
    return false;
  }
  const tolerance = input.toleranceSeconds ?? 300;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (tolerance > 0 && Math.abs(now - ts) > tolerance) {
    return false;
  }

  const expectedHeader = signStandardWebhook({
    webhookId: input.webhookId,
    timestampSeconds: ts,
    rawBody: input.rawBody,
    secret: input.secret,
  });
  const expectedSig = expectedHeader.slice(3);
  const expectedBuf = Buffer.from(expectedSig, "base64");

  const candidates = String(input.signatureHeader)
    .trim()
    .split(/\s+/)
    .filter((token) => token.startsWith("v1,"));

  for (const token of candidates) {
    const providedSig = token.slice(3);
    const providedBuf = Buffer.from(providedSig, "base64");
    if (providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Create a zero-dependency client for VYG server-side event ingestion.
 *
 * @param {{
 *   apiKey?: string,
 *   endpoint?: string,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 *   maxRetries?: number,
 *   retryBaseDelayMs?: number
 * }} [config]
 */
export function createVygEventsClient(config = {}) {
  const apiKey = config.apiKey ?? process.env.VYG_API_KEY;
  if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new VygValidationError(
      "A VYG API key is required. Set process.env.VYG_API_KEY or pass { apiKey }.",
      "MISSING_API_KEY"
    );
  }
  const endpoint = config.endpoint ?? DEFAULT_EVENTS_ENDPOINT;
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new VygValidationError("No fetch implementation available in this runtime", "MISSING_FETCH");
  }
  const timeoutMs = config.timeoutMs ?? 10000;
  const maxRetries = config.maxRetries ?? 2;
  const retryBaseDelayMs = config.retryBaseDelayMs ?? 150;

  /**
   * Build a schema-valid VYG event with optional deterministic event_id.
   *
   * @param {{
   *   eventType: string,
   *   profileId?: string,
   *   sessionId?: string,
   *   properties?: Record<string, unknown>,
   *   eventId?: string,
   *   dedupe?: { namespace?: string, entityId: string, occurredAt?: string | number | Date, extra?: string }
   * }} input
   */
  function buildEvent(input) {
    const properties = { ...(input.properties ?? {}) };
    if (input.eventId) {
      properties.event_id = input.eventId;
    } else if (input.dedupe) {
      properties.event_id = buildDeterministicEventId({
        namespace: input.dedupe.namespace,
        eventName: input.eventType,
        entityId: input.dedupe.entityId,
        occurredAt: input.dedupe.occurredAt,
        extra: input.dedupe.extra,
      });
    }

    /** @type {Record<string, unknown>} */
    const event = {
      eventType: input.eventType,
      properties,
    };
    if (input.profileId !== undefined) {
      event.profileId = input.profileId;
    }
    if (input.sessionId !== undefined) {
      event.sessionId = input.sessionId;
    }
    validateVygEvent(event, 0);
    return event;
  }

  /**
   * Send a single validated batch (<= 50 events and <= 256 KB UTF-8 JSON).
   *
   * @param {Array<Record<string, unknown>>} events
   */
  async function sendBatch(events) {
    if (!Array.isArray(events) || events.length === 0) {
      throw new VygValidationError("sendBatch requires at least 1 event", "EMPTY_BATCH");
    }
    if (events.length > MAX_BATCH_EVENTS) {
      throw new VygValidationError(
        `Batch contains ${events.length} events, exceeding the ${MAX_BATCH_EVENTS}-event limit`,
        "BATCH_TOO_MANY_EVENTS"
      );
    }
    events.forEach((evt, idx) => validateVygEvent(evt, idx));

    const body = JSON.stringify({ events });
    const byteLength = Buffer.byteLength(body, "utf8");
    if (byteLength > MAX_BATCH_BYTES) {
      throw new VygValidationError(
        `Batch payload is ${byteLength} bytes, exceeding the ${MAX_BATCH_BYTES}-byte limit`,
        "BATCH_TOO_LARGE"
      );
    }

    let attempt = 0;
    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body,
          signal: controller.signal,
        });
        clearTimeout(timer);

        const rawText = await response.text();
        let parsed = null;
        if (rawText) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = { raw: rawText };
          }
        }

        if (response.status === 202 || response.ok) {
          return {
            status: response.status,
            accepted: typeof parsed?.accepted === "number" ? parsed.accepted : events.length,
            rejected: Array.isArray(parsed?.rejected) ? parsed.rejected : [],
            body: parsed,
          };
        }

        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && attempt < maxRetries) {
          attempt += 1;
          const retryAfterHeader = response.headers?.get?.("retry-after");
          const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : NaN;
          const delayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
            ? retryAfterSeconds * 1000
            : retryBaseDelayMs * 2 ** (attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        throw new VygHttpError(
          `VYG events API returned HTTP ${response.status}`,
          response.status,
          parsed
        );
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof VygHttpError || err instanceof VygValidationError) {
          throw err;
        }
        if (attempt < maxRetries) {
          attempt += 1;
          await new Promise((resolve) => setTimeout(resolve, retryBaseDelayMs * 2 ** (attempt - 1)));
          continue;
        }
        throw err;
      }
    }
  }

  /**
   * Automatically chunk and send any number of events within VYG's 50-event / 256 KB limits.
   *
   * @param {Array<Record<string, unknown>>} events
   */
  async function sendEvents(events) {
    const batches = chunkEventsIntoBatches(events);
    let accepted = 0;
    /** @type {Array<unknown>} */
    const rejected = [];
    /** @type {Array<unknown>} */
    const responses = [];

    for (const batch of batches) {
      const result = await sendBatch(batch);
      accepted += result.accepted;
      if (result.rejected.length > 0) {
        rejected.push(...result.rejected);
      }
      responses.push(result);
    }

    return {
      batchesSent: batches.length,
      accepted,
      rejected,
      responses,
    };
  }

  return {
    endpoint,
    buildEvent,
    sendBatch,
    sendEvents,
  };
}
