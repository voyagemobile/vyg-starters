import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

const ORDER_STATUS_EVENT_MAP = Object.freeze({
  paid: "orderCompleted",
  completed: "orderCompleted",
  fulfilled: "orderFulfilled",
  refunded: "orderRefunded",
  canceled: "orderCanceled",
  cancelled: "orderCanceled",
  pending: "orderCreated",
});

/**
 * Normalize a Date or ISO timestamp into an ISO-8601 string.
 *
 * @param {string | Date | number | undefined} value
 * @returns {string}
 */
function toIsoTimestamp(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "number") {
    return new Date(value).toISOString();
  }
  const str = String(value ?? "").trim();
  if (!str) {
    return "1970-01-01T00:00:00.000Z";
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? str : parsed.toISOString();
}

/**
 * Build a deterministic, human-readable idempotency event_key for a Postgres row.
 *
 * @param {string} table
 * @param {string | number} rowId
 * @param {string} revisionToken
 * @returns {string}
 */
export function buildPostgresEventKey(table, rowId, revisionToken) {
  return `pg:${String(table).trim()}:${String(rowId).trim()}:${String(revisionToken).trim()}`;
}

/**
 * Transform a Postgres `users` row into an idempotent `event_key`-deduped VYG Profiles event.
 *
 * @param {{
 *   id: string | number,
 *   email?: string,
 *   phone?: string,
 *   first_name?: string,
 *   last_name?: string,
 *   plan?: string,
 *   company_id?: string,
 *   marketing_opt_in?: boolean,
 *   created_at?: string | Date,
 *   updated_at?: string | Date
 * }} row
 */
export function mapUserRowToVygEvent(row) {
  const email = String(row.email ?? "").trim().toLowerCase();
  const updatedIso = toIsoTimestamp(row.updated_at ?? row.created_at);
  const eventKey = buildPostgresEventKey("users", row.id, updatedIso);
  const eventId = buildDeterministicEventId({
    namespace: "postgres-users",
    eventName: "profileSynced",
    entityId: eventKey,
  });

  return {
    eventKey,
    event: {
      eventType: "profileSynced",
      profileId: normalizeIdentifier(String(row.id), "usr"),
      properties: {
        event_key: eventKey,
        event_id: eventId,
        user_id: String(row.id),
        email: email || null,
        phone: row.phone ? String(row.phone).trim() : null,
        first_name: row.first_name ?? null,
        last_name: row.last_name ?? null,
        plan: row.plan ?? null,
        company_id: row.company_id ?? null,
        marketing_opt_in:
          typeof row.marketing_opt_in === "boolean" ? row.marketing_opt_in : null,
        created_at: row.created_at ? toIsoTimestamp(row.created_at) : null,
        updated_at: updatedIso,
      },
    },
  };
}

/**
 * Transform a Postgres `orders` row into an idempotent `event_key`-deduped VYG Profiles event.
 *
 * @param {{
 *   id: string | number,
 *   user_id?: string | number,
 *   email?: string,
 *   status?: string,
 *   subtotal_cents?: number,
 *   discount_cents?: number,
 *   tax_cents?: number,
 *   shipping_cents?: number,
 *   total_cents?: number,
 *   currency?: string,
 *   utm_source?: string,
 *   utm_medium?: string,
 *   utm_campaign?: string,
 *   gclid?: string,
 *   fbclid?: string,
 *   ttclid?: string,
 *   created_at?: string | Date,
 *   updated_at?: string | Date
 * }} row
 */
export function mapOrderRowToVygEvent(row) {
  const status = String(row.status ?? "completed").trim().toLowerCase();
  const eventType = ORDER_STATUS_EVENT_MAP[status] ?? "orderUpdated";
  const updatedIso = toIsoTimestamp(row.updated_at ?? row.created_at);
  const eventKey = buildPostgresEventKey("orders", row.id, `${status}:${updatedIso}`);
  const eventId = buildDeterministicEventId({
    namespace: "postgres-orders",
    eventName: eventType,
    entityId: eventKey,
  });

  const email = String(row.email ?? "").trim().toLowerCase();
  const subtotalCents = typeof row.subtotal_cents === "number" ? row.subtotal_cents : 0;
  const discountCents = typeof row.discount_cents === "number" ? row.discount_cents : 0;
  const netCents = Math.max(0, subtotalCents - discountCents);
  const totalCents = typeof row.total_cents === "number" ? row.total_cents : netCents;

  const rawProfile = row.user_id !== undefined && row.user_id !== null && String(row.user_id).trim()
    ? String(row.user_id)
    : email || String(row.id);

  return {
    eventKey,
    event: {
      eventType,
      profileId: normalizeIdentifier(rawProfile, row.user_id ? "usr" : "ord"),
      properties: {
        event_key: eventKey,
        event_id: eventId,
        order_id: String(row.id),
        order_status: status,
        email: email || null,
        value: Number((netCents / 100).toFixed(2)),
        net_revenue: Number((netCents / 100).toFixed(2)),
        gross_total: Number((totalCents / 100).toFixed(2)),
        subtotal: Number((subtotalCents / 100).toFixed(2)),
        discount: Number((discountCents / 100).toFixed(2)),
        tax: typeof row.tax_cents === "number" ? Number((row.tax_cents / 100).toFixed(2)) : 0,
        shipping:
          typeof row.shipping_cents === "number"
            ? Number((row.shipping_cents / 100).toFixed(2))
            : 0,
        currency: String(row.currency ?? "USD").trim().toUpperCase(),
        utm_source: row.utm_source ?? null,
        utm_medium: row.utm_medium ?? null,
        utm_campaign: row.utm_campaign ?? null,
        gclid: row.gclid ?? null,
        fbclid: row.fbclid ?? null,
        ttclid: row.ttclid ?? null,
        created_at: row.created_at ? toIsoTimestamp(row.created_at) : null,
        updated_at: updatedIso,
      },
    },
  };
}

/**
 * Create a Postgres incremental sync and transactional outbox worker with a mockable
 * `{ query(sql, params) }` database interface (compatible with `pg.Pool`, Neon,
 * Supabase Postgres, or zero-dependency in-memory test doubles).
 *
 * Checkpoints advance ONLY after VYG accepts the batch with zero rejected events
 * (fail-closed checkpointing) so transient outages retry safely via `event_key` deduplication.
 *
 * @param {{
 *   db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>> }> },
 *   vygClient?: ReturnType<typeof createVygEventsClient>,
 *   batchSize?: number,
 *   checkpointTable?: string,
 *   outboxTable?: string
 * }} config
 */
export function createPostgresSyncWorker(config) {
  if (!config?.db || typeof config.db.query !== "function") {
    throw new Error("createPostgresSyncWorker requires a db object implementing query(sql, params)");
  }
  const db = config.db;
  const vygClient = config.vygClient ?? createVygEventsClient();
  const batchSize = Math.max(1, Math.min(config.batchSize ?? 50, 250));
  const checkpointTable = config.checkpointTable ?? "vyg_sync_checkpoints";
  const outboxTable = config.outboxTable ?? "vyg_outbox_events";

  /**
   * Read the current (cursor_updated_at, cursor_id) checkpoint for a stream.
   *
   * @param {"users" | "orders"} streamName
   */
  async function readCheckpoint(streamName) {
    const res = await db.query(
      `SELECT cursor_updated_at, cursor_id FROM ${checkpointTable} WHERE stream_name = $1`,
      [streamName]
    );
    const row = res?.rows?.[0];
    return {
      cursorUpdatedAt: row?.cursor_updated_at
        ? toIsoTimestamp(row.cursor_updated_at)
        : "1970-01-01T00:00:00.000Z",
      cursorId: row?.cursor_id ? String(row.cursor_id) : "",
    };
  }

  /**
   * Persist the new keyset checkpoint for a stream.
   *
   * @param {"users" | "orders"} streamName
   * @param {string} cursorUpdatedAt
   * @param {string} cursorId
   */
  async function writeCheckpoint(streamName, cursorUpdatedAt, cursorId) {
    await db.query(
      `INSERT INTO ${checkpointTable} (stream_name, cursor_updated_at, cursor_id, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (stream_name)
       DO UPDATE SET cursor_updated_at = EXCLUDED.cursor_updated_at,
                     cursor_id = EXCLUDED.cursor_id,
                     updated_at = NOW()`,
      [streamName, cursorUpdatedAt, cursorId]
    );
  }

  /**
   * Incrementally sync one table (`users` or `orders`) from its last checkpoint.
   *
   * @param {"users" | "orders"} streamName
   */
  async function syncStream(streamName) {
    const checkpoint = await readCheckpoint(streamName);
    const sql =
      streamName === "users"
        ? `SELECT id, email, phone, first_name, last_name, plan, company_id, marketing_opt_in, created_at, updated_at
           FROM users
           WHERE (updated_at, id::text) > ($1::timestamptz, $2)
           ORDER BY updated_at ASC, id::text ASC
           LIMIT $3`
        : `SELECT id, user_id, email, status, subtotal_cents, discount_cents, tax_cents, shipping_cents, total_cents,
                  currency, utm_source, utm_medium, utm_campaign, gclid, fbclid, ttclid, created_at, updated_at
           FROM orders
           WHERE (updated_at, id::text) > ($1::timestamptz, $2)
           ORDER BY updated_at ASC, id::text ASC
           LIMIT $3`;

    const res = await db.query(sql, [checkpoint.cursorUpdatedAt, checkpoint.cursorId, batchSize]);
    const rows = res?.rows ?? [];
    if (rows.length === 0) {
      return {
        stream: streamName,
        rowsFetched: 0,
        eventsSent: 0,
        accepted: 0,
        rejected: [],
        checkpointAdvanced: false,
        nextCursor: checkpoint,
      };
    }

    const mapper = streamName === "users" ? mapUserRowToVygEvent : mapOrderRowToVygEvent;
    /** @type {Map<string, ReturnType<typeof mapUserRowToVygEvent>["event"]>} */
    const dedupedByKey = new Map();
    for (const row of rows) {
      const mapped = mapper(/** @type {any} */ (row));
      dedupedByKey.set(mapped.eventKey, mapped.event);
    }

    const events = Array.from(dedupedByKey.values());
    const sendResult = await vygClient.sendEvents(events);

    if (sendResult.rejected.length > 0) {
      return {
        stream: streamName,
        rowsFetched: rows.length,
        eventsSent: events.length,
        accepted: sendResult.accepted,
        rejected: sendResult.rejected,
        checkpointAdvanced: false,
        nextCursor: checkpoint,
      };
    }

    const lastRow = rows[rows.length - 1];
    const nextCursor = {
      cursorUpdatedAt: toIsoTimestamp(lastRow.updated_at ?? lastRow.created_at),
      cursorId: String(lastRow.id),
    };
    await writeCheckpoint(streamName, nextCursor.cursorUpdatedAt, nextCursor.cursorId);

    return {
      stream: streamName,
      rowsFetched: rows.length,
      eventsSent: events.length,
      accepted: sendResult.accepted,
      rejected: [],
      checkpointAdvanced: true,
      nextCursor,
    };
  }

  /**
   * Run one incremental pass over both `users` and `orders`.
   */
  async function syncOnce() {
    const users = await syncStream("users");
    const orders = await syncStream("orders");
    return {
      users,
      orders,
      totalAccepted: users.accepted + orders.accepted,
    };
  }

  /**
   * Drain pending rows from `vyg_outbox_events` (`WHERE dispatched_at IS NULL`),
   * dedupe by `event_key`, ship to VYG Profiles, and mark dispatched only on acceptance.
   */
  async function drainOutboxOnce() {
    const res = await db.query(
      `SELECT event_key, event_type, profile_id, payload, created_at
       FROM ${outboxTable}
       WHERE dispatched_at IS NULL
       ORDER BY created_at ASC
       LIMIT $1`,
      [batchSize]
    );
    const rows = res?.rows ?? [];
    if (rows.length === 0) {
      return {
        rowsFetched: 0,
        accepted: 0,
        rejected: [],
        dispatchedKeys: [],
      };
    }

    /** @type {Map<string, Record<string, unknown>>} */
    const uniqueEvents = new Map();
    for (const row of rows) {
      const eventKey = String(row.event_key);
      const payloadObj =
        typeof row.payload === "string"
          ? JSON.parse(row.payload)
          : (row.payload ?? {});
      const eventId = buildDeterministicEventId({
        namespace: "postgres-outbox",
        eventName: String(row.event_type),
        entityId: eventKey,
      });

      uniqueEvents.set(eventKey, {
        eventType: String(row.event_type),
        profileId: normalizeIdentifier(String(row.profile_id), "pg"),
        properties: {
          ...payloadObj,
          event_key: eventKey,
          event_id: eventId,
        },
      });
    }

    const keys = Array.from(uniqueEvents.keys());
    const events = Array.from(uniqueEvents.values());
    const sendResult = await vygClient.sendEvents(events);

    if (sendResult.rejected.length > 0) {
      return {
        rowsFetched: rows.length,
        accepted: sendResult.accepted,
        rejected: sendResult.rejected,
        dispatchedKeys: [],
      };
    }

    await db.query(
      `UPDATE ${outboxTable} SET dispatched_at = NOW() WHERE event_key = ANY($1::text[])`,
      [keys]
    );

    return {
      rowsFetched: rows.length,
      accepted: sendResult.accepted,
      rejected: [],
      dispatchedKeys: keys,
    };
  }

  return {
    syncStream,
    syncOnce,
    drainOutboxOnce,
  };
}
