import { createHash } from "node:crypto";
import {
  buildDeterministicEventId,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

/**
 * Compute lowercase hex SHA-256 digest of a normalized string.
 *
 * @param {string} value
 * @returns {string}
 */
export function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Normalize an email per Meta CAPI guidelines (trimmed lowercase).
 *
 * @param {string} email
 * @returns {string}
 */
export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

/**
 * Normalize a phone number to digits-only E.164 format per Meta CAPI guidelines
 * (strips leading '+', spaces, parentheses, and hyphens).
 *
 * @param {string} phone
 * @returns {string}
 */
export function normalizePhoneDigits(phone) {
  return String(phone ?? "").replace(/\D+/g, "");
}

/**
 * Normalize name, city, state, postal code, or country token per Meta CAPI guidelines.
 *
 * @param {string} value
 * @returns {string}
 */
export function normalizeMetaToken(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Generate a deterministic shared event_id used identically by the browser Meta Pixel
 * (fbq eventID), server-side Meta Conversions API (event_id), and VYG Profiles so
 * Meta deduplicates browser and server conversions cleanly within its 48-hour window.
 *
 * @param {{
 *   eventName: string,
 *   orderId: string,
 *   occurredAt?: string | number | Date,
 *   namespace?: string
 * }} input
 * @returns {string}
 */
export function generateSharedEventId(input) {
  return buildDeterministicEventId({
    namespace: input.namespace ?? "meta-capi",
    eventName: input.eventName,
    entityId: input.orderId,
    occurredAt: input.occurredAt,
  });
}

/**
 * Normalize and SHA-256 hash customer match parameters server-side for Meta CAPI
 * Event Match Quality (EMQ) without leaking raw PII into browser payloads.
 *
 * @param {{
 *   email?: string,
 *   phone?: string,
 *   firstName?: string,
 *   lastName?: string,
 *   city?: string,
 *   state?: string,
 *   postalCode?: string,
 *   country?: string,
 *   externalId?: string,
 *   clientIpAddress?: string,
 *   clientUserAgent?: string,
 *   fbp?: string,
 *   fbc?: string
 * }} input
 */
export function buildMetaCapiUserData(input) {
  /** @type {Record<string, unknown>} */
  const userData = {};

  const email = normalizeEmail(input.email ?? "");
  if (email) {
    userData.em = [sha256Hex(email)];
  }
  const phone = normalizePhoneDigits(input.phone ?? "");
  if (phone) {
    userData.ph = [sha256Hex(phone)];
  }
  const fn = normalizeMetaToken(input.firstName ?? "");
  if (fn) {
    userData.fn = [sha256Hex(fn)];
  }
  const ln = normalizeMetaToken(input.lastName ?? "");
  if (ln) {
    userData.ln = [sha256Hex(ln)];
  }
  const ct = normalizeMetaToken(input.city ?? "");
  if (ct) {
    userData.ct = [sha256Hex(ct)];
  }
  const st = normalizeMetaToken(input.state ?? "");
  if (st) {
    userData.st = [sha256Hex(st)];
  }
  const zp = normalizeMetaToken(input.postalCode ?? "");
  if (zp) {
    userData.zp = [sha256Hex(zp)];
  }
  const country = normalizeMetaToken(input.country ?? "");
  if (country) {
    userData.country = [sha256Hex(country)];
  }
  const ext = String(input.externalId ?? "").trim();
  if (ext) {
    userData.external_id = [sha256Hex(ext)];
  }

  if (input.clientIpAddress) {
    userData.client_ip_address = String(input.clientIpAddress).trim();
  }
  if (input.clientUserAgent) {
    userData.client_user_agent = String(input.clientUserAgent).trim();
  }
  if (input.fbp) {
    userData.fbp = String(input.fbp).trim();
  }
  if (input.fbc) {
    userData.fbc = String(input.fbc).trim();
  }

  return userData;
}

/**
 * Build synchronized browser Pixel parameters, server-side Meta CAPI event payload,
 * and VYG Profiles server event all sharing the exact same deterministic event_id.
 *
 * @param {{
 *   eventName: "Purchase" | "InitiateCheckout" | "Lead" | "CompleteRegistration" | string,
 *   orderId: string,
 *   value: number,
 *   currency: string,
 *   eventSourceUrl: string,
 *   eventTimeUnix?: number,
 *   contentIds?: string[],
 *   customer: Parameters<typeof buildMetaCapiUserData>[0]
 * }} input
 */
export function buildDeduplicatedConversionPayloads(input) {
  const eventTime = input.eventTimeUnix ?? Math.floor(Date.now() / 1000);
  const currency = String(input.currency ?? "USD").trim().toUpperCase();
  const value = Number(Number(input.value).toFixed(2));
  const eventId = generateSharedEventId({
    eventName: input.eventName,
    orderId: input.orderId,
  });

  const userData = buildMetaCapiUserData(input.customer ?? {});
  const customData = {
    value,
    currency,
    order_id: input.orderId,
    ...(Array.isArray(input.contentIds) && input.contentIds.length > 0
      ? { content_ids: input.contentIds, content_type: "product" }
      : {}),
  };

  const browserPixelPayload = {
    eventName: input.eventName,
    params: customData,
    options: {
      eventID: eventId,
    },
  };

  const metaCapiEvent = {
    event_name: input.eventName,
    event_time: eventTime,
    event_id: eventId,
    event_source_url: input.eventSourceUrl,
    action_source: "website",
    user_data: userData,
    custom_data: customData,
  };

  const profileSource =
    input.customer?.externalId ||
    normalizeEmail(input.customer?.email ?? "") ||
    input.orderId;

  const vygEvent = {
    eventType:
      input.eventName === "Purchase"
        ? "orderCompleted"
        : input.eventName === "Lead"
          ? "leadCaptured"
          : input.eventName,
    profileId: normalizeIdentifier(profileSource, "capi"),
    properties: {
      event_id: eventId,
      order_id: input.orderId,
      value,
      currency,
      event_source_url: input.eventSourceUrl,
      fbp: input.customer?.fbp ?? null,
      fbc: input.customer?.fbc ?? null,
      email: normalizeEmail(input.customer?.email ?? "") || null,
    },
  };

  return {
    eventId,
    browserPixelPayload,
    metaCapiEvent,
    vygEvent,
  };
}
