import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../../packages/vyg-events-client/index.mjs";

/**
 * Inspect standard Global Privacy Control headers ("Sec-GPC: 1").
 *
 * @param {Headers | Record<string, string | undefined>} headers
 * @returns {boolean}
 */
export function isGpcEnabled(headers) {
  if (!headers) {
    return false;
  }
  if (typeof headers.get === "function") {
    return String(headers.get("sec-gpc") ?? "").trim() === "1";
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "sec-gpc") {
      return String(value ?? "").trim() === "1";
    }
  }
  return false;
}

/**
 * Build a server-verified conversion event carrying a shared deterministic event_id
 * so browser pixel calls (window.vyg.push) and server Route Handlers deduplicate cleanly.
 *
 * @param {{
 *   eventType: string,
 *   entityId: string,
 *   email?: string,
 *   userId?: string,
 *   pixelClientId?: string,
 *   sessionId?: string,
 *   value?: number,
 *   currency?: string,
 *   eventId?: string,
 *   occurredAt?: string | number | Date,
 *   properties?: Record<string, unknown>,
 *   gpcActive?: boolean
 * }} input
 */
export function buildNextjsServerEvent(input) {
  const eventId =
    input.eventId ||
    buildDeterministicEventId({
      namespace: "nextjs",
      eventName: input.eventType,
      entityId: input.entityId,
      occurredAt: input.occurredAt,
    });

  const rawProfile = input.userId || input.email || input.pixelClientId || input.entityId;
  const profileId = normalizeIdentifier(rawProfile, input.userId ? "usr" : "web");

  /** @type {Record<string, unknown>} */
  const properties = {
    ...(input.properties ?? {}),
    event_id: eventId,
    gpc_respected: Boolean(input.gpcActive),
  };
  if (input.email) {
    properties.email = String(input.email).trim().toLowerCase();
  }
  if (input.pixelClientId) {
    properties.pixel_client_id = String(input.pixelClientId).trim();
  }
  if (typeof input.value === "number") {
    properties.value = input.value;
  }
  if (input.currency) {
    properties.currency = String(input.currency).trim().toUpperCase();
  }

  /** @type {{ eventType: string, profileId: string, sessionId?: string, properties: Record<string, unknown> }} */
  const event = {
    eventType: input.eventType,
    profileId,
    properties,
  };
  if (input.sessionId) {
    event.sessionId = normalizeIdentifier(input.sessionId, "sess");
  }
  return { event, eventId };
}

/**
 * Handle an incoming Next.js App Router conversion request, enforcing GPC preferences
 * for ad-retargeting flags while forwarding verified first-party conversion telemetry to VYG.
 *
 * @param {{
 *   payload: Parameters<typeof buildNextjsServerEvent>[0],
 *   headers?: Headers | Record<string, string | undefined>,
 *   client?: ReturnType<typeof createVygEventsClient>,
 *   suppressOnGpc?: boolean
 * }} input
 */
export async function forwardNextjsConversion(input) {
  const gpcActive = isGpcEnabled(input.headers);
  const { event, eventId } = buildNextjsServerEvent({
    ...input.payload,
    gpcActive,
  });

  if (gpcActive && input.suppressOnGpc) {
    return {
      forwarded: false,
      reason: "gpc_enabled",
      eventId,
      gpcActive: true,
    };
  }

  const client = input.client ?? createVygEventsClient();
  const result = await client.sendEvents([event]);
  return {
    forwarded: true,
    eventId,
    gpcActive,
    accepted: result.accepted,
    rejected: result.rejected,
  };
}
