import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_EVENTS_ENDPOINT,
  MAX_BATCH_BYTES,
  MAX_BATCH_EVENTS,
  VygHttpError,
  VygValidationError,
  buildDeterministicEventId,
  chunkEventsIntoBatches,
  createVygEventsClient,
  normalizeIdentifier,
  signStandardWebhook,
  signWebhookPayload,
  validateVygEvent,
  verifyStandardWebhookSignature,
  verifyWebhookSignature,
} from "../packages/vyg-events-client/index.mjs";

describe("@vyg/events-client validation and batching", () => {
  it("chunks 125 events into 50 + 50 + 25 compliant batches", () => {
    const events = Array.from({ length: 125 }, (_, i) => ({
      eventType: "pageViewed",
      profileId: `usr_${i}`,
      properties: { index: i },
    }));

    const batches = chunkEventsIntoBatches(events);
    assert.equal(batches.length, 3);
    assert.equal(batches[0].length, MAX_BATCH_EVENTS);
    assert.equal(batches[1].length, MAX_BATCH_EVENTS);
    assert.equal(batches[2].length, 25);

    for (const batch of batches) {
      const size = Buffer.byteLength(JSON.stringify({ events: batch }), "utf8");
      assert.ok(size <= MAX_BATCH_BYTES);
    }
  });

  it("splits batches strictly under the 256 KB UTF-8 body limit", () => {
    const largeChunk = "a".repeat(90 * 1024);
    const events = [
      { eventType: "customPayload", profileId: "usr_1", properties: { blob: largeChunk } },
      { eventType: "customPayload", profileId: "usr_2", properties: { blob: largeChunk } },
      { eventType: "customPayload", profileId: "usr_3", properties: { blob: largeChunk } },
    ];

    const batches = chunkEventsIntoBatches(events);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 2);
    assert.equal(batches[1].length, 1);
    for (const batch of batches) {
      assert.ok(Buffer.byteLength(JSON.stringify({ events: batch }), "utf8") <= MAX_BATCH_BYTES);
    }
  });

  it("throws EVENT_TOO_LARGE when a single event exceeds 256 KB", () => {
    const oversized = {
      eventType: "oversizedEvent",
      profileId: "usr_big",
      properties: { blob: "x".repeat(MAX_BATCH_BYTES + 100) },
    };
    assert.throws(
      () => chunkEventsIntoBatches([oversized]),
      (err) => err instanceof VygValidationError && err.code === "EVENT_TOO_LARGE"
    );
  });

  it("rejects server-bound forbidden fields (scope, shopDomain, source)", () => {
    for (const field of ["scope", "shopDomain", "source"]) {
      assert.throws(
        () => validateVygEvent({ eventType: "orderCompleted", [field]: "forbidden" }),
        (err) => err instanceof VygValidationError && err.code === "FORBIDDEN_FIELD"
      );
    }
  });

  it("enforces <= 60 character and no-colon limits on profileId and sessionId", () => {
    assert.throws(
      () => validateVygEvent({ eventType: "orderCompleted", profileId: "bad:colon" }),
      (err) => err instanceof VygValidationError && err.code === "INVALID_PROFILE_ID"
    );
    assert.throws(
      () => validateVygEvent({ eventType: "orderCompleted", sessionId: "s".repeat(61) }),
      (err) => err instanceof VygValidationError && err.code === "INVALID_SESSION_ID"
    );

    const normalizedColon = normalizeIdentifier("org:user:123", "saas");
    assert.ok(!normalizedColon.includes(":"));
    assert.ok(normalizedColon.length <= 60);

    const normalizedLong = normalizeIdentifier("u".repeat(95), "stripe");
    assert.equal(normalizedLong.length, 60);
    assert.equal(normalizedLong, normalizeIdentifier("u".repeat(95), "stripe"));
  });

  it("builds deterministic event_id values for retries and deduplication", () => {
    const a = buildDeterministicEventId({
      namespace: "checkout",
      eventName: "Purchase",
      entityId: "ord_9001",
      occurredAt: "2026-12-11T12:00:00Z",
    });
    const b = buildDeterministicEventId({
      namespace: "checkout",
      eventName: "purchase",
      entityId: "ord_9001",
      occurredAt: "2026-12-11T12:00:00Z",
    });
    const c = buildDeterministicEventId({
      namespace: "checkout",
      eventName: "Purchase",
      entityId: "ord_9002",
      occurredAt: "2026-12-11T12:00:00Z",
    });

    assert.match(a, /^evt_[a-f0-9]{24}$/);
    assert.equal(a, b);
    assert.notEqual(a, c);
  });
});

describe("@vyg/events-client HMAC-SHA256 webhook verification", () => {
  it("signs and verifies custom integration hex webhooks in constant time", () => {
    const rawBody = JSON.stringify({ order_id: "ord_101", total: 89.5 });
    const secret = "test-webhook-secret";

    const rawHex = signWebhookPayload(rawBody, secret);
    const prefixed = signWebhookPayload(rawBody, secret, { prefix: "sha256=" });

    assert.equal(verifyWebhookSignature({ rawBody, signature: rawHex, secret }), true);
    assert.equal(verifyWebhookSignature({ rawBody, signature: prefixed, secret }), true);
    assert.equal(verifyWebhookSignature({ rawBody: `${rawBody} `, signature: rawHex, secret }), false);
    assert.equal(verifyWebhookSignature({ rawBody, signature: rawHex, secret: "wrong-secret" }), false);
    assert.equal(verifyWebhookSignature({ rawBody, signature: "not-hex", secret }), false);
  });

  it("verifies VYG outbound Standard Webhooks with key rotation and replay guard", () => {
    const rawBody = JSON.stringify({ type: "message.delivered", id: "msg_1" });
    const secret = `whsec_${Buffer.from("unit-test-signing-bytes").toString("base64")}`;
    const webhookId = "msg_01J9XYZ";
    const ts = 1797000000;

    const validSig = signStandardWebhook({ webhookId, timestampSeconds: ts, rawBody, secret });
    assert.ok(validSig.startsWith("v1,"));

    assert.equal(
      verifyStandardWebhookSignature({
        webhookId,
        timestampSeconds: ts,
        rawBody,
        signatureHeader: `v1,aW52YWxpZA== ${validSig}`,
        secret,
        nowSeconds: ts + 60,
        toleranceSeconds: 300,
      }),
      true
    );

    assert.equal(
      verifyStandardWebhookSignature({
        webhookId,
        timestampSeconds: ts,
        rawBody,
        signatureHeader: validSig,
        secret,
        nowSeconds: ts + 600,
        toleranceSeconds: 300,
      }),
      false
    );
  });
});

describe("@vyg/events-client HTTP transport", () => {
  it("sends batches to cdp.vyg.app/cdp/events and retries transient 429 responses", async () => {
    const calls = [];
    let attempt = 0;

    const mockFetch = async (url, init) => {
      attempt += 1;
      calls.push({ url, init });
      if (attempt === 1) {
        return {
          status: 429,
          ok: false,
          headers: { get: () => null },
          text: async () => JSON.stringify({ error: "rate_limited" }),
        };
      }
      return {
        status: 202,
        ok: true,
        headers: { get: () => null },
        text: async () => JSON.stringify({ accepted: 2, rejected: [] }),
      };
    };

    const client = createVygEventsClient({
      apiKey: "unit-test-token",
      fetchImpl: mockFetch,
      retryBaseDelayMs: 5,
      maxRetries: 2,
    });

    const evt1 = client.buildEvent({
      eventType: "orderShipped",
      profileId: "usr_42",
      dedupe: { namespace: "ship", entityId: "ord_42" },
    });
    const evt2 = client.buildEvent({
      eventType: "orderDelivered",
      profileId: "usr_42",
      dedupe: { namespace: "ship", entityId: "ord_42" },
    });

    const result = await client.sendEvents([evt1, evt2]);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, DEFAULT_EVENTS_ENDPOINT);
    assert.equal(calls[0].init.headers.Authorization, "Bearer unit-test-token");
    assert.equal(result.batchesSent, 1);
    assert.equal(result.accepted, 2);
    assert.deepEqual(result.rejected, []);
  });

  it("throws VygHttpError immediately on 401 unauthorized without retrying", async () => {
    let calls = 0;
    const client = createVygEventsClient({
      apiKey: "invalid-token",
      retryBaseDelayMs: 1,
      fetchImpl: async () => {
        calls += 1;
        return {
          status: 401,
          ok: false,
          headers: { get: () => null },
          text: async () => JSON.stringify({ error: "unauthorized" }),
        };
      },
    });

    await assert.rejects(
      () => client.sendBatch([{ eventType: "testEvent", profileId: "usr_1" }]),
      (err) => err instanceof VygHttpError && err.status === 401
    );
    assert.equal(calls, 1);
  });
});
