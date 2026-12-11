import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

const SUPPRESSED_STATUSES = new Set([
  "bounced",
  "hard_bounced",
  "complained",
  "spam_complaint",
  "unsubscribed",
  "suppressed",
]);

/**
 * Partition exported Resend contacts, bounces, complaints, and unsubscribes
 * into a fail-closed suppression list (import first via VYG MCP import_email_contacts
 * with import_suppressions) and a clean consented subscriber list.
 *
 * Any email that appears as suppressed anywhere in the export is excluded from
 * activeSubscribers automatically.
 *
 * @param {Array<{
 *   email: string,
 *   firstName?: string,
 *   lastName?: string,
 *   unsubscribed?: boolean,
 *   bounced?: boolean,
 *   complained?: boolean,
 *   status?: string,
 *   audienceId?: string,
 *   createdAt?: string
 * }>} rows
 */
export function partitionResendExport(rows) {
  /** @type {Map<string, { email: string, reason: string, sourceStatus: string }>} */
  const suppressionsMap = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const candidatesMap = new Map();

  for (const row of rows ?? []) {
    const email = String(row?.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      continue;
    }

    const normalizedStatus = String(row.status ?? "").trim().toLowerCase();
    const isSuppressed =
      Boolean(row.unsubscribed) ||
      Boolean(row.bounced) ||
      Boolean(row.complained) ||
      SUPPRESSED_STATUSES.has(normalizedStatus);

    if (isSuppressed) {
      let reason = "unsubscribed";
      if (row.complained || normalizedStatus.includes("complain") || normalizedStatus === "spam_complaint") {
        reason = "spam_complaint";
      } else if (row.bounced || normalizedStatus.includes("bounce")) {
        reason = "hard_bounce";
      }
      suppressionsMap.set(email, {
        email,
        reason,
        sourceStatus: normalizedStatus || reason,
      });
      candidatesMap.delete(email);
      continue;
    }

    if (!suppressionsMap.has(email)) {
      candidatesMap.set(email, {
        email,
        first_name: row.firstName ?? "",
        last_name: row.lastName ?? "",
        resend_audience_id: row.audienceId ?? "",
        subscribed_at: row.createdAt ?? "",
      });
    }
  }

  return {
    suppressions: Array.from(suppressionsMap.values()),
    activeSubscribers: Array.from(candidatesMap.values()),
  };
}

/**
 * Map a Resend webhook payload (email.bounced, email.complained, email.delivered,
 * email.clicked, contact.created) into a VYG Profiles server event with a deterministic event_id.
 *
 * @param {{
 *   type: string,
 *   created_at?: string,
 *   data?: {
 *     email_id?: string,
 *     id?: string,
 *     to?: string[] | string,
 *     email?: string,
 *     subject?: string,
 *     from?: string,
 *     click?: { link?: string },
 *     bounce?: { type?: string, message?: string }
 *   }
 * }} webhook
 */
export function mapResendWebhookToVygEvent(webhook) {
  const type = String(webhook?.type ?? "").trim();
  const data = webhook?.data ?? {};
  const recipient = Array.isArray(data.to)
    ? String(data.to[0] ?? "")
    : String(data.to ?? data.email ?? "");
  const email = recipient.trim().toLowerCase();
  const entityId = String(data.email_id ?? data.id ?? `${type}_${email}`);

  const eventMap = {
    "email.bounced": "emailBounced",
    "email.complained": "emailComplained",
    "email.delivered": "emailDelivered",
    "email.opened": "emailOpened",
    "email.clicked": "emailClicked",
    "contact.created": "contactCreated",
    "contact.updated": "contactUpdated",
  };
  const eventType = eventMap[type] ?? `resend_${type.replace(/[^a-zA-Z0-9_]/g, "_")}`;

  const eventId = buildDeterministicEventId({
    namespace: "resend",
    eventName: eventType,
    entityId,
    occurredAt: webhook?.created_at,
  });

  return {
    eventType,
    profileId: normalizeIdentifier(email || entityId, "email"),
    properties: {
      event_id: eventId,
      email,
      resend_event_type: type,
      resend_email_id: data.email_id ?? null,
      subject: data.subject ?? null,
      from: data.from ?? null,
      clicked_url: data.click?.link ?? null,
      bounce_type: data.bounce?.type ?? null,
      occurred_at: webhook?.created_at ?? null,
    },
  };
}

/**
 * Create a migration bridge for teams outgrowing Resend's split Transactional + Marketing
 * tiers and 10 req/s burst limits.
 *
 * - In "hybrid" mode: critical auth OTPs stay on Resend (auth.yourdomain.com) while
 *   signup, order, and product lifecycle events stream into VYG ClickHouse Profiles
 *   ($0/mo warehouse, 6-model attribution, $5/10k email on mail.yourdomain.com).
 * - In "vyg-only" mode: all lifecycle and marketing events flow directly into VYG.
 *
 * @param {{
 *   vygClient?: ReturnType<typeof createVygEventsClient>,
 *   resendSender?: (emailPayload: Record<string, unknown>) => Promise<unknown>,
 *   mode?: "hybrid" | "vyg-only",
 *   authSubdomain?: string,
 *   marketingSubdomain?: string
 * }} config
 */
export function createResendToVygBridge(config = {}) {
  const mode = config.mode ?? "hybrid";
  const authSubdomain = config.authSubdomain ?? "auth.yourdomain.com";
  const marketingSubdomain = config.marketingSubdomain ?? "mail.yourdomain.com";
  const vygClient = config.vygClient ?? createVygEventsClient();

  /**
   * Record a signup, order, or product event in VYG Profiles so VYG Workflows and
   * $5/10k verified SES broadcasts handle lifecycle messaging without 10 req/s retries.
   *
   * @param {{
   *   eventType: string,
   *   entityId: string,
   *   email: string,
   *   userId?: string,
   *   occurredAt?: string | number | Date,
   *   properties?: Record<string, unknown>
   * }} input
   */
  async function trackLifecycleEvent(input) {
    const email = String(input.email ?? "").trim().toLowerCase();
    const event = vygClient.buildEvent({
      eventType: input.eventType,
      profileId: normalizeIdentifier(input.userId || email, input.userId ? "usr" : "email"),
      properties: {
        ...(input.properties ?? {}),
        email,
        sending_subdomain: marketingSubdomain,
      },
      dedupe: {
        namespace: "resend-bridge",
        entityId: input.entityId,
        occurredAt: input.occurredAt,
      },
    });
    const result = await vygClient.sendEvents([event]);
    return {
      routedTo: "vyg_profiles",
      eventId: event.properties.event_id,
      accepted: result.accepted,
      rejected: result.rejected,
    };
  }

  /**
   * Route an email trigger cleanly between hybrid auth OTPs (optional Resend) and
   * VYG lifecycle/marketing orchestration.
   *
   * @param {{
   *   category: "auth_otp" | "lifecycle" | "broadcast",
   *   entityId: string,
   *   to: string,
   *   userId?: string,
   *   eventType?: string,
   *   subject?: string,
   *   html?: string,
   *   properties?: Record<string, unknown>
   * }} input
   */
  async function routeMessage(input) {
    if (input.category === "auth_otp" && mode === "hybrid" && typeof config.resendSender === "function") {
      const receipt = await config.resendSender({
        from: `no-reply@${authSubdomain}`,
        to: input.to,
        subject: input.subject ?? "Your verification code",
        html: input.html ?? "",
      });
      return {
        routedTo: "resend_transactional",
        subdomain: authSubdomain,
        receipt,
      };
    }

    return trackLifecycleEvent({
      eventType: input.eventType ?? (input.category === "broadcast" ? "broadcastRequested" : "lifecycleTriggered"),
      entityId: input.entityId,
      email: input.to,
      userId: input.userId,
      properties: {
        ...(input.properties ?? {}),
        category: input.category,
        subject: input.subject ?? null,
      },
    });
  }

  return {
    mode,
    authSubdomain,
    marketingSubdomain,
    trackLifecycleEvent,
    routeMessage,
  };
}
