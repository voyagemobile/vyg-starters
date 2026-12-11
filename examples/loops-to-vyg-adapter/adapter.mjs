import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

/**
 * Partition exported Loops (loops.so) contacts into fail-closed suppressions
 * (subscribed === false), consenting active contacts (preserving userGroup, plan,
 * and mailingLists), and unique B2B company records for VYG brand_companies.
 *
 * @param {Array<{
 *   email: string,
 *   userId?: string,
 *   firstName?: string,
 *   lastName?: string,
 *   subscribed?: boolean,
 *   userGroup?: string,
 *   plan?: string,
 *   companyId?: string,
 *   companyName?: string,
 *   companyDomain?: string,
 *   mailingLists?: Record<string, boolean>,
 *   createdAt?: string
 * }>} contacts
 */
export function partitionLoopsContacts(contacts) {
  /** @type {Map<string, { email: string, reason: string }>} */
  const suppressionsMap = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const activeMap = new Map();
  /** @type {Map<string, { companyId: string, name: string, domain: string, memberEmails: string[] }>} */
  const companiesMap = new Map();

  for (const contact of contacts ?? []) {
    const email = String(contact?.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      continue;
    }

    if (contact.subscribed === false) {
      suppressionsMap.set(email, { email, reason: "unsubscribed" });
      activeMap.delete(email);
    } else if (!suppressionsMap.has(email)) {
      const subscribedTopics = Object.entries(contact.mailingLists ?? {})
        .filter(([, enabled]) => Boolean(enabled))
        .map(([topic]) => topic);

      activeMap.set(email, {
        email,
        user_id: contact.userId ?? "",
        first_name: contact.firstName ?? "",
        last_name: contact.lastName ?? "",
        user_group: contact.userGroup ?? "",
        plan: contact.plan ?? "",
        mailing_lists: subscribedTopics,
        company_id: contact.companyId ?? "",
        created_at: contact.createdAt ?? "",
      });
    }

    if (contact.companyId || contact.companyDomain) {
      const companyId = normalizeIdentifier(
        contact.companyId || contact.companyDomain || email.split("@")[1],
        "org"
      );
      const existing = companiesMap.get(companyId) ?? {
        companyId,
        name: contact.companyName ?? contact.companyDomain ?? companyId,
        domain: String(contact.companyDomain ?? "").trim().toLowerCase(),
        memberEmails: [],
      };
      if (!existing.memberEmails.includes(email)) {
        existing.memberEmails.push(email);
      }
      companiesMap.set(companyId, existing);
    }
  }

  return {
    suppressions: Array.from(suppressionsMap.values()),
    activeContacts: Array.from(activeMap.values()),
    companies: Array.from(companiesMap.values()),
  };
}

/**
 * Drop-in adapter mapping Loops (loops.so) SDK patterns (updateContact, sendEvent)
 * into VYG Profiles ($0/mo ClickHouse customer data warehouse) and Workflows.
 *
 * Supports optional dual-emit mode so SaaS teams can keep existing Loops sequences
 * live while validating VYG ClickHouse Profiles, Cockpit milestones, and paused Workflows.
 *
 * @param {{
 *   vygClient?: ReturnType<typeof createVygEventsClient>,
 *   legacyLoopsClient?: {
 *     updateContact?: (payload: Record<string, unknown>) => Promise<unknown>,
 *     sendEvent?: (payload: Record<string, unknown>) => Promise<unknown>
 *   },
 *   dualEmit?: boolean
 * }} config
 */
export function createLoopsToVygAdapter(config = {}) {
  const vygClient = config.vygClient ?? createVygEventsClient();
  const dualEmit = Boolean(config.dualEmit && config.legacyLoopsClient);

  /**
   * Drop-in equivalent of loops.updateContact({ email, userId, firstName, userGroup, mailingLists, ... }).
   *
   * @param {{
   *   email: string,
   *   userId?: string,
   *   firstName?: string,
   *   lastName?: string,
   *   subscribed?: boolean,
   *   userGroup?: string,
   *   plan?: string,
   *   companyId?: string,
   *   companyName?: string,
   *   mailingLists?: Record<string, boolean>,
   *   customProperties?: Record<string, unknown>,
   *   updatedAt?: string | number | Date
   * }} contact
   */
  async function updateContact(contact) {
    const email = String(contact?.email ?? "").trim().toLowerCase();
    const profileId = normalizeIdentifier(contact.userId || email, contact.userId ? "usr" : "email");
    const entityId = `${profileId}_${contact.userGroup ?? "default"}_${contact.plan ?? "free"}`;

    const event = vygClient.buildEvent({
      eventType: "profileUpdated",
      profileId,
      properties: {
        ...(contact.customProperties ?? {}),
        email,
        first_name: contact.firstName ?? null,
        last_name: contact.lastName ?? null,
        subscribed: contact.subscribed ?? true,
        user_group: contact.userGroup ?? null,
        plan: contact.plan ?? null,
        company_id: contact.companyId ?? null,
        company_name: contact.companyName ?? null,
        mailing_lists: contact.mailingLists ?? {},
      },
      dedupe: {
        namespace: "loops-contact",
        entityId,
        occurredAt: contact.updatedAt,
      },
    });

    const vygResult = await vygClient.sendEvents([event]);
    let legacyResult = null;
    if (dualEmit && typeof config.legacyLoopsClient?.updateContact === "function") {
      legacyResult = await config.legacyLoopsClient.updateContact(contact);
    }

    return {
      profileId,
      eventId: event.properties.event_id,
      vygAccepted: vygResult.accepted,
      dualEmitted: Boolean(legacyResult !== null),
      legacyResult,
    };
  }

  /**
   * Drop-in equivalent of loops.sendEvent({ email, userId, eventName, eventProperties, mailingLists }).
   *
   * @param {{
   *   email?: string,
   *   userId?: string,
   *   eventName: string,
   *   idempotencyKey?: string,
   *   eventProperties?: Record<string, unknown>,
   *   mailingLists?: Record<string, boolean>,
   *   companyId?: string,
   *   occurredAt?: string | number | Date
   * }} input
   */
  async function sendEvent(input) {
    const email = input.email ? String(input.email).trim().toLowerCase() : "";
    const rawId = input.userId || email;
    const profileId = normalizeIdentifier(rawId, input.userId ? "usr" : "email");
    const entityId = input.idempotencyKey || `${profileId}_${input.eventName}`;

    const event = vygClient.buildEvent({
      eventType: input.eventName,
      profileId,
      properties: {
        ...(input.eventProperties ?? {}),
        email: email || null,
        company_id: input.companyId ?? null,
        mailing_lists: input.mailingLists ?? {},
      },
      dedupe: {
        namespace: "loops-event",
        entityId,
        occurredAt: input.occurredAt,
      },
    });

    const vygResult = await vygClient.sendEvents([event]);
    let legacyResult = null;
    if (dualEmit && typeof config.legacyLoopsClient?.sendEvent === "function") {
      legacyResult = await config.legacyLoopsClient.sendEvent(input);
    }

    return {
      profileId,
      eventType: input.eventName,
      eventId: event.properties.event_id,
      vygAccepted: vygResult.accepted,
      dualEmitted: Boolean(legacyResult !== null),
      legacyResult,
    };
  }

  /**
   * Build a deterministic event_id for a Loops-style SaaS activation milestone.
   *
   * @param {string} eventName
   * @param {string} workspaceId
   * @param {string | number | Date} [occurredAt]
   */
  function buildMilestoneEventId(eventName, workspaceId, occurredAt) {
    return buildDeterministicEventId({
      namespace: "loops-event",
      eventName,
      entityId: workspaceId,
      occurredAt,
    });
  }

  return {
    dualEmit,
    updateContact,
    sendEvent,
    buildMilestoneEventId,
  };
}
