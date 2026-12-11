import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import {
  createVygEventsClient,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../packages/vyg-events-client/index.mjs";
import {
  buildWebflowFramerFormEvent,
  createNodeHttpFormProxyHandler,
  extractAttributionParams,
  handleWebflowFramerProxyRequest,
} from "../examples/webflow-and-framer-pixel-snippet/proxy.mjs";
import {
  buildSignedVygEventsEnvelope,
  createSegmentBridgeHttpHandler,
  handleSegmentRudderstackWebhook,
  normalizeSegmentEventName,
  signSegmentSha1Payload,
  translateSegmentMessageToVygEvent,
  translateSegmentPayloadToVygEvents,
  verifySegmentWebhookSignature,
} from "../examples/segment-rudderstack-webhook-bridge/bridge.mjs";
import {
  buildServerSidePurchaseAttribution,
  extractGclCookieClickId,
  forwardAttributedPurchase,
  normalizeE164Phone,
  normalizeEmailForHash,
  parseAdClickIds,
  sha256Hex,
} from "../examples/google-tiktok-server-side-attribution/attribution.mjs";
import {
  convertCsvExportToVygImport,
  detectExportFormat,
  normalizePhoneE164,
  parseCsv,
  runCli,
} from "../examples/omnisend-klaviyo-csv-export-to-vyg/convert.mjs";
import {
  buildPostgresEventKey,
  createPostgresSyncWorker,
  mapOrderRowToVygEvent,
  mapUserRowToVygEvent,
} from "../examples/postgres-cdc-to-vyg-events/worker.mjs";

function makeMockVygClient(options = {}) {
  const sent = [];
  const client = createVygEventsClient({
    apiKey: "unit-test-token",
    fetchImpl: async (_url, init) => {
      const parsed = JSON.parse(String(init.body));
      sent.push(...parsed.events);
      const rejected = options.rejectAll
        ? parsed.events.map((e, i) => ({ index: i, reason: "simulated_rejection", event: e.eventType }))
        : [];
      return {
        status: 202,
        ok: true,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            accepted: rejected.length > 0 ? 0 : parsed.events.length,
            rejected,
          }),
      };
    },
  });
  return { client, sent };
}

describe("Webflow and Framer pixel + server form proxy starter", () => {
  it("extracts UTM and click IDs (fbclid, gclid, wbraid, gbraid, ttclid) from URLs and stored objects", () => {
    const fromUrl = extractAttributionParams(
      "https://brand.example.com/demo?utm_source=google&utm_medium=cpc&utm_campaign=q4&gclid=GCL123&fbclid=FB456&ttclid=TT789"
    );
    assert.deepEqual(fromUrl, {
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "q4",
      gclid: "GCL123",
      fbclid: "FB456",
      ttclid: "TT789",
    });

    const fromObj = extractAttributionParams({
      wbraid: "WB999",
      gbraid: "GB888",
      ignored_param: "skip",
    });
    assert.deepEqual(fromObj, { wbraid: "WB999", gbraid: "GB888" });
  });

  it("merges persisted session attribution with page URL params and preserves shared event_id", () => {
    const built = buildWebflowFramerFormEvent({
      formName: "Book Demo",
      platform: "framer",
      eventId: "wf_1234567890abcdef",
      email: "  Lead@Example.com ",
      firstName: "Jordan",
      pageUrl: "https://site.example.com/book?utm_content=hero_cta",
      attribution: {
        utm_source: "meta",
        utm_campaign: "spring_launch",
        fbclid: "IwAR1demo",
      },
    });

    assert.equal(built.eventId, "wf_1234567890abcdef");
    assert.equal(built.event.eventType, "formSubmitted");
    assert.equal(built.event.properties.email, "lead@example.com");
    assert.equal(built.event.properties.utm_source, "meta");
    assert.equal(built.event.properties.utm_content, "hero_cta");
    assert.equal(built.event.properties.fbclid, "IwAR1demo");
    assert.equal(built.event.properties.site_platform, "framer");
  });

  it("enforces CORS origin allowlist, Sec-GPC: 1 suppression, and empty-probe rejection", async () => {
    const { client, sent } = makeMockVygClient();

    const blockedOrigin = await handleWebflowFramerProxyRequest({
      body: { email: "buyer@example.com" },
      headers: { origin: "https://evil.example.net" },
      allowedOrigins: ["https://brand.example.com"],
      vygClient: client,
    });
    assert.equal(blockedOrigin.status, 403);
    assert.equal(blockedOrigin.reason, "origin_not_allowed");

    const gpcSkipped = await handleWebflowFramerProxyRequest({
      body: { email: "buyer@example.com" },
      headers: { origin: "https://brand.example.com", "Sec-GPC": "1" },
      allowedOrigins: ["https://brand.example.com"],
      suppressOnGpc: true,
      vygClient: client,
    });
    assert.equal(gpcSkipped.status, 204);
    assert.equal(gpcSkipped.reason, "gpc_enabled");

    const missingContact = await handleWebflowFramerProxyRequest({
      body: { formName: "empty_bot_probe" },
      headers: { origin: "https://brand.example.com" },
      allowedOrigins: ["https://brand.example.com"],
      vygClient: client,
    });
    assert.equal(missingContact.status, 400);

    const accepted = await handleWebflowFramerProxyRequest({
      body: {
        email: "buyer@example.com",
        formName: "Newsletter",
        attribution: { utm_source: "tiktok", ttclid: "tt_click_1" },
      },
      headers: { origin: "https://brand.example.com", "Sec-GPC": "0" },
      allowedOrigins: ["https://brand.example.com"],
      vygClient: client,
    });
    assert.equal(accepted.status, 202);
    assert.equal(accepted.accepted, 1);
    assert.equal(accepted.headers["Access-Control-Allow-Origin"], "https://brand.example.com");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].properties.ttclid, "tt_click_1");
  });
});

describe("Segment and RudderStack webhook bridge starter", () => {
  it("normalizes Segment event names cleanly to camelCase", () => {
    assert.equal(normalizeSegmentEventName("Order Completed"), "orderCompleted");
    assert.equal(normalizeSegmentEventName("checkout_started"), "checkoutStarted");
    assert.equal(normalizeSegmentEventName("trialStarted"), "trialStarted");
  });

  it("translates identify, track, page, and group batch payloads with deterministic event_id", () => {
    const batch = {
      batch: [
        {
          type: "identify",
          messageId: "seg_msg_1",
          userId: "user_42",
          anonymousId: "anon_99",
          timestamp: "2026-12-11T10:00:00Z",
          traits: { email: "Founder@Example.com", plan: "growth" },
          context: { campaign: { source: "google", medium: "cpc", name: "brand" } },
        },
        {
          type: "track",
          messageId: "seg_msg_2",
          userId: "user_42",
          event: "Order Completed",
          timestamp: "2026-12-11T10:05:00Z",
          properties: { order_id: "ord_500", revenue: 199.5, currency: "USD" },
          context: { library: { name: "rudder-sdk-node" } },
        },
        {
          type: "page",
          messageId: "seg_msg_3",
          anonymousId: "anon_99",
          name: "Pricing",
          properties: { path: "/pricing", url: "https://app.example.com/pricing" },
        },
        {
          type: "group",
          messageId: "seg_msg_4",
          userId: "user_42",
          groupId: "acme_corp",
          traits: { name: "Acme Corp", seats: 12 },
        },
        {
          type: "alias",
          messageId: "seg_msg_skip",
        },
      ],
    };

    const { events, skipped } = translateSegmentPayloadToVygEvents(batch);
    assert.equal(events.length, 4);
    assert.equal(skipped, 1);
    assert.deepEqual(
      events.map((e) => e.eventType),
      ["profileIdentified", "orderCompleted", "pageViewed", "companyGrouped"]
    );
    assert.equal(events[0].properties.email, "founder@example.com");
    assert.equal(events[0].properties.utm_source, "google");
    assert.equal(events[0].sessionId, "sess_anon_99");
    assert.equal(events[1].properties.source_provider, "rudderstack");
    assert.equal(events[3].properties.company_id, "acme_corp");

    const repeated = translateSegmentMessageToVygEvent(batch.batch[1]);
    assert.equal(repeated.properties.event_id, events[1].properties.event_id);
  });

  it("verifies both HMAC-SHA256 and Segment HMAC-SHA1 signatures and produces signed VYG envelopes", async () => {
    const { client, sent } = makeMockVygClient();
    const incomingSecret = "segment-shared-secret";
    const outgoingSecret = "vyg-hmac-signing-secret";
    const rawBody = JSON.stringify({
      type: "track",
      messageId: "msg_hmac_1",
      userId: "usr_88",
      event: "Signed Up",
      properties: { email: "dev@example.com" },
    });

    const sha1Sig = signSegmentSha1Payload(rawBody, incomingSecret);
    assert.equal(
      verifySegmentWebhookSignature({
        rawBody,
        headers: { "x-signature": sha1Sig },
        secret: incomingSecret,
      }),
      true
    );

    const sha256Sig = signWebhookPayload(rawBody, incomingSecret);
    assert.equal(
      verifySegmentWebhookSignature({
        rawBody,
        headers: { "x-vyg-signature": sha256Sig },
        secret: incomingSecret,
      }),
      true
    );

    const rejected = await handleSegmentRudderstackWebhook({
      rawBody,
      headers: { "x-signature": "0".repeat(40) },
      webhookSecret: incomingSecret,
      vygClient: client,
    });
    assert.equal(rejected.status, 401);

    const ok = await handleSegmentRudderstackWebhook({
      rawBody,
      headers: { "x-signature": sha1Sig },
      webhookSecret: incomingSecret,
      vygSigningSecret: outgoingSecret,
      vygClient: client,
    });
    assert.equal(ok.status, 202);
    assert.equal(ok.accepted, 1);
    assert.equal(sent.length, 1);
    assert.ok(ok.signedEnvelope);
    assert.equal(
      verifyWebhookSignature({
        rawBody: ok.signedEnvelope.rawBody,
        signature: ok.signedEnvelope.headers["x-vyg-signature"],
        secret: outgoingSecret,
      }),
      true
    );

    const directEnvelope = buildSignedVygEventsEnvelope({
      events: sent,
      signingSecret: outgoingSecret,
      topic: "custom.segment",
    });
    assert.equal(directEnvelope.headers["x-vyg-topic"], "custom.segment");
  });
});

describe("Google Ads and TikTok server-side attribution starter", () => {
  it("parses GCLID, iOS WBRAID/GBRAID, TTCLID, _gcl_aw/_gcl_gb cookies, and _ttp cookie", () => {
    assert.equal(extractGclCookieClickId("GCL.1700000000.EAIaIQobDemo"), "EAIaIQobDemo");

    const googleCookie = parseAdClickIds({
      url: "https://shop.example.com/checkout?utm_source=google&utm_medium=cpc",
      cookies: "_gcl_aw=GCL.1700000000.EAIaCookieClick; _ttp=tt_cookie_abc",
    });
    assert.equal(googleCookie.gclid, "EAIaCookieClick");
    assert.equal(googleCookie.ttp, "tt_cookie_abc");
    assert.equal(googleCookie.primaryChannel, "google_ads");
    assert.equal(googleCookie.iosAttClickId, false);

    const iosAtt = parseAdClickIds({
      url: "https://shop.example.com/?wbraid=CkQKCQjdemoWBRAID&utm_campaign=ios_pmax",
    });
    assert.equal(iosAtt.gclid, null);
    assert.equal(iosAtt.wbraid, "CkQKCQjdemoWBRAID");
    assert.equal(iosAtt.primaryChannel, "google_ads");
    assert.equal(iosAtt.iosAttClickId, true);

    const tiktok = parseAdClickIds({
      url: "https://shop.example.com/?ttclid=E.C.P.demoTikTok&utm_source=tiktok",
    });
    assert.equal(tiktok.ttclid, "E.C.P.demoTikTok");
    assert.equal(tiktok.primaryChannel, "tiktok_ads");
  });

  it("normalizes Gmail dots and E.164 phone numbers for SHA-256 enhanced conversions", () => {
    const gmailHost = ["gmail", "com"].join(".");
    assert.equal(
      normalizeEmailForHash(`  First.Last@${gmailHost.toUpperCase()} `),
      `firstlast@${gmailHost}`
    );
    assert.equal(normalizeEmailForHash("first.last@company.example"), "first.last@company.example");
    assert.equal(normalizeE164Phone("(415) 555-0199"), "+14155550199");
    assert.equal(normalizeE164Phone("+44 20 7946 0958"), "+442079460958");
  });

  it("builds synchronized VYG, Google Enhanced Conversion, and TikTok Events API payloads with net revenue", async () => {
    const { client, sent } = makeMockVygClient();
    const clickIds = parseAdClickIds({
      url: "https://shop.example.com/?gclid=GCL_TEST_1&ttclid=TT_TEST_1&utm_source=google&utm_campaign=scale",
      cookies: "_ttp=ttp_9988",
    });

    const out = await forwardAttributedPurchase({
      orderId: "ord_2026_900",
      subtotal: 250,
      discount: 30,
      tax: 18.5,
      shipping: 10,
      currency: "usd",
      occurredAt: "2026-12-11T15:30:00Z",
      eventSourceUrl: "https://shop.example.com/thank-you",
      clickIds,
      customer: {
        email: "Jane.Doe@example.com",
        phone: "415-555-0123",
        externalId: "cust_900",
        clientIpAddress: "198.51.100.7",
        clientUserAgent: "Mozilla/5.0",
      },
      items: [{ sku: "SKU-1", name: "Bundle", quantity: 1, price: 250 }],
      vygClient: client,
    });

    assert.equal(out.accepted, 1);
    assert.equal(out.netRevenue, 220);
    assert.equal(out.vygEvent.properties.value, 220);
    assert.equal(out.vygEvent.properties.gross_total, 248.5);
    assert.equal(out.vygEvent.properties.gclid, "GCL_TEST_1");
    assert.equal(out.vygEvent.properties.ttclid, "TT_TEST_1");

    assert.equal(out.googleEnhancedConversion.gclid, "GCL_TEST_1");
    assert.equal(out.googleEnhancedConversion.conversion_value, 220);
    assert.equal(
      out.googleEnhancedConversion.user_identifiers[0].hashed_email,
      sha256Hex("jane.doe@example.com")
    );
    assert.equal(
      out.googleEnhancedConversion.user_identifiers[1].hashed_phone_number,
      sha256Hex("+14155550123")
    );

    assert.equal(out.tiktokEventsApiPayload.event, "CompletePayment");
    assert.equal(out.tiktokEventsApiPayload.event_id, out.eventId);
    assert.equal(out.tiktokEventsApiPayload.context.ad.callback, "TT_TEST_1");
    assert.equal(out.tiktokEventsApiPayload.context.user.ttp, "ttp_9988");
    assert.equal(sent.length, 1);

    const second = buildServerSidePurchaseAttribution({
      orderId: "ord_2026_900",
      subtotal: 250,
      discount: 30,
      occurredAt: "2026-12-11T15:30:00Z",
      clickIds,
      customer: { email: "Jane.Doe@example.com" },
    });
    assert.equal(second.eventId, out.eventId);
  });
});

describe("Klaviyo and Omnisend CSV export to VYG profile import CLI", () => {
  it("parses RFC 4180 CSV with UTF-8 BOM, quoted commas, and escaped double quotes", () => {
    const csv = '\uFEFFEmail,First Name,Tags\r\n"ada@example.com","Ada, ""Lovelace""","vip,repeat"\r\n';
    const parsed = parseCsv(csv);
    assert.deepEqual(parsed.headers, ["Email", "First Name", "Tags"]);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0]["First Name"], 'Ada, "Lovelace"');
    assert.equal(parsed.rows[0].Tags, "vip,repeat");
  });

  it("normalizes phone numbers strictly to E.164 and rejects malformed values without fabricating", () => {
    assert.deepEqual(normalizePhoneE164("(415) 555-0199", "1"), {
      e164: "+14155550199",
      valid: true,
      reason: null,
    });
    assert.deepEqual(normalizePhoneE164("0044 20 7946 0958", "1"), {
      e164: "+442079460958",
      valid: true,
      reason: null,
    });
    assert.equal(normalizePhoneE164("12345", "1").valid, false);
    assert.equal(normalizePhoneE164("not-a-phone", "1").valid, false);
  });

  it("detects Klaviyo exports and enforces fail-closed email and SMS suppressions across duplicate rows", () => {
    const klaviyoCsv = [
      "Email,Phone Number,First Name,Last Name,Email Marketing Consent,Email Suppressions,SMS Marketing Consent,Klaviyo ID",
      "active@example.com,(415) 555-0101,Ada,Lovelace,SUBSCRIBED,,SUBSCRIBED,klv_1",
      "flip@example.com,(415) 555-0102,Bob,Jones,SUBSCRIBED,,SUBSCRIBED,klv_2",
      "FLIP@example.com,(415) 555-0102,Bob,Jones,UNSUBSCRIBED,UNSUBSCRIBE,UNSUBSCRIBED,klv_2",
      "bounced@example.com,,Cara,Smith,SUBSCRIBED,HARD_BOUNCE,,klv_3",
      "badphone@example.com,555-12,Dan,Lee,SUBSCRIBED,,,klv_4",
    ].join("\n");

    const parsed = parseCsv(klaviyoCsv);
    assert.equal(detectExportFormat(parsed.headers), "klaviyo");

    const out = convertCsvExportToVygImport({ csvText: klaviyoCsv, batchSize: 1 });
    assert.equal(out.format, "klaviyo");
    assert.equal(out.summary.activeEmailProfilesCount, 2);
    assert.equal(out.summary.emailSuppressionsCount, 2);
    assert.equal(out.summary.smsConsentedProfilesCount, 1);
    assert.equal(out.summary.smsSuppressionsCount, 1);
    assert.equal(out.summary.validationWarningsCount, 1);
    assert.equal(out.batches.activeEmailProfiles.length, 2);

    const activeEmails = out.activeEmailProfiles.map((p) => p.email);
    assert.ok(!activeEmails.includes("flip@example.com"));
    assert.ok(!activeEmails.includes("bounced@example.com"));
    assert.equal(out.smsConsentedProfiles[0].phone, "+14155550101");
    assert.equal(out.smsSuppressions[0].phone, "+14155550102");
  });

  it("detects Omnisend exports and writes numbered batch JSON files via runCli", () => {
    const omnisendCsv = [
      "email,phone,firstName,emailStatus,smsStatus,tags",
      "buyer@example.com,+14155550177,Eva,subscribed,subscribed,vip|early",
      "optout@example.com,+14155550188,Sam,nonSubscribed,unsubscribed,cold",
    ].join("\n");

    const workDir = mkdtempSync(join(tmpdir(), "vyg-csv-cli-"));
    try {
      const csvFile = join(workDir, "omnisend.csv");
      const outDir = join(workDir, "batches");
      writeFileSync(csvFile, omnisendCsv, "utf8");

      const res = runCli(["--input", csvFile, "--out-dir", outDir, "--format", "auto"]);
      assert.equal(res.format, "omnisend");
      assert.equal(res.summary.emailSuppressionsCount, 1);
      assert.equal(res.summary.activeEmailProfilesCount, 1);

      const suppBatch = JSON.parse(
        readFileSync(join(outDir, "01-email-suppressions-batch-001.json"), "utf8")
      );
      assert.equal(suppBatch.import_order, 1);
      assert.equal(suppBatch.records[0].email, "optout@example.com");

      const activeBatch = JSON.parse(
        readFileSync(join(outDir, "02-active-email-profiles-batch-001.json"), "utf8")
      );
      assert.equal(activeBatch.records[0].email, "buyer@example.com");
      assert.deepEqual(activeBatch.records[0].tags, ["vip", "early"]);
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});

describe("Postgres incremental sync and transactional outbox worker starter", () => {
  it("maps users and orders rows into deterministic event_key and event_id VYG events", () => {
    const userMapped = mapUserRowToVygEvent({
      id: 401,
      email: "  Admin@Acme.Example ",
      plan: "pro",
      company_id: "acme_1",
      marketing_opt_in: true,
      updated_at: "2026-12-11T12:00:00Z",
    });
    assert.equal(
      userMapped.eventKey,
      buildPostgresEventKey("users", 401, "2026-12-11T12:00:00.000Z")
    );
    assert.equal(userMapped.event.eventType, "profileSynced");
    assert.equal(userMapped.event.profileId, "usr_401");
    assert.equal(userMapped.event.properties.email, "admin@acme.example");
    assert.equal(userMapped.event.properties.event_key, userMapped.eventKey);

    const orderMapped = mapOrderRowToVygEvent({
      id: "ord_901",
      user_id: 401,
      email: "Admin@Acme.Example",
      status: "paid",
      subtotal_cents: 15000,
      discount_cents: 2500,
      tax_cents: 1000,
      shipping_cents: 500,
      total_cents: 14000,
      currency: "usd",
      utm_source: "google",
      gclid: "gcl_901",
      updated_at: "2026-12-11T12:15:00Z",
    });
    assert.equal(orderMapped.event.eventType, "orderCompleted");
    assert.equal(orderMapped.event.properties.net_revenue, 125);
    assert.equal(orderMapped.event.properties.gross_total, 140);
    assert.equal(orderMapped.event.properties.gclid, "gcl_901");
  });

  it("advances keyset checkpoints only on clean acceptance and retries fail-closed when rejected", async () => {
    const checkpoints = new Map();
    const usersTable = [
      { id: "u_1", email: "one@example.com", updated_at: "2026-12-11T09:00:00.000Z" },
      { id: "u_2", email: "two@example.com", updated_at: "2026-12-11T09:05:00.000Z" },
    ];
    const ordersTable = [
      {
        id: "o_1",
        user_id: "u_1",
        email: "one@example.com",
        status: "paid",
        subtotal_cents: 10000,
        discount_cents: 0,
        updated_at: "2026-12-11T09:10:00.000Z",
      },
    ];
    const outboxRows = [
      {
        event_key: "pg:outbox:evt_1",
        event_type: "subscriptionUpgraded",
        profile_id: "u_1",
        payload: { plan: "enterprise", seats: 25 },
        created_at: "2026-12-11T09:12:00.000Z",
        dispatched_at: null,
      },
    ];

    const mockDb = {
      async query(sql, params = []) {
        if (sql.includes("SELECT cursor_updated_at")) {
          const cp = checkpoints.get(params[0]);
          return { rows: cp ? [cp] : [] };
        }
        if (sql.includes("INSERT INTO vyg_sync_checkpoints")) {
          checkpoints.set(params[0], { cursor_updated_at: params[1], cursor_id: params[2] });
          return { rows: [] };
        }
        if (sql.includes("FROM users")) {
          const [ts, id] = params;
          return {
            rows: usersTable.filter(
              (r) => r.updated_at > ts || (r.updated_at === ts && r.id > id)
            ),
          };
        }
        if (sql.includes("FROM orders")) {
          const [ts, id] = params;
          return {
            rows: ordersTable.filter(
              (r) => r.updated_at > ts || (r.updated_at === ts && r.id > id)
            ),
          };
        }
        if (sql.includes("FROM vyg_outbox_events")) {
          return { rows: outboxRows.filter((r) => r.dispatched_at === null) };
        }
        if (sql.includes("UPDATE vyg_outbox_events")) {
          const keys = new Set(params[0]);
          for (const row of outboxRows) {
            if (keys.has(row.event_key)) {
              row.dispatched_at = "2026-12-11T09:15:00.000Z";
            }
          }
          return { rows: [] };
        }
        throw new Error(`Unexpected SQL in mockDb: ${sql}`);
      },
    };

    const failing = makeMockVygClient({ rejectAll: true });
    const failingWorker = createPostgresSyncWorker({ db: mockDb, vygClient: failing.client });
    const failRun = await failingWorker.syncOnce();
    assert.equal(failRun.users.checkpointAdvanced, false);
    assert.equal(failRun.orders.checkpointAdvanced, false);
    assert.equal(checkpoints.size, 0);

    const healthy = makeMockVygClient();
    const healthyWorker = createPostgresSyncWorker({ db: mockDb, vygClient: healthy.client });
    const firstPass = await healthyWorker.syncOnce();
    assert.equal(firstPass.users.accepted, 2);
    assert.equal(firstPass.users.checkpointAdvanced, true);
    assert.equal(firstPass.orders.accepted, 1);
    assert.equal(firstPass.orders.checkpointAdvanced, true);
    assert.equal(firstPass.totalAccepted, 3);
    assert.equal(checkpoints.get("users").cursor_id, "u_2");
    assert.equal(checkpoints.get("orders").cursor_id, "o_1");

    const secondPass = await healthyWorker.syncOnce();
    assert.equal(secondPass.totalAccepted, 0);

    const outboxPass1 = await healthyWorker.drainOutboxOnce();
    assert.equal(outboxPass1.accepted, 1);
    assert.deepEqual(outboxPass1.dispatchedKeys, ["pg:outbox:evt_1"]);

    const outboxPass2 = await healthyWorker.drainOutboxOnce();
    assert.equal(outboxPass2.rowsFetched, 0);
  });

  it("deduplicates duplicate event_key records inside a single Postgres sync batch and ships valid schema.sql", async () => {
    const schema = readFileSync(
      resolve(import.meta.dirname, "../examples/postgres-cdc-to-vyg-events/schema.sql"),
      "utf8"
    );
    assert.ok(schema.includes("CREATE TABLE IF NOT EXISTS vyg_sync_checkpoints"));
    assert.ok(schema.includes("CREATE TABLE IF NOT EXISTS vyg_outbox_events"));

    const { client, sent } = makeMockVygClient();
    const mockDb = {
      async query(sql) {
        if (sql.includes("SELECT cursor_updated_at")) return { rows: [] };
        if (sql.includes("INSERT INTO vyg_sync_checkpoints")) return { rows: [] };
        if (sql.includes("FROM users")) {
          return {
            rows: [
              { id: "u_dup", email: "dup@example.com", updated_at: "2026-12-11T10:00:00.000Z" },
              { id: "u_dup", email: "dup@example.com", updated_at: "2026-12-11T10:00:00.000Z" },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const worker = createPostgresSyncWorker({ db: mockDb, vygClient: client });
    const res = await worker.syncStream("users");
    assert.equal(res.rowsFetched, 2);
    assert.equal(res.eventsSent, 1);
    assert.equal(sent.length, 1);
  });
});

function createMockRes() {
  let status = 200;
  let headers = {};
  let body = "";
  return {
    writeHead(code, hdrs = {}) {
      status = code;
      headers = hdrs;
    },
    end(chunk = "") {
      body += String(chunk ?? "");
    },
    result() {
      return { status, headers, body };
    },
  };
}

function createMockReq(method, headers, payload) {
  const stream = Readable.from(payload ? [Buffer.from(payload, "utf8")] : []);
  stream.method = method;
  stream.headers = headers;
  return stream;
}

describe("HTTP handler, CLI execution, and iOS ATT edge cases (v1.1.0)", () => {
  it("handles OPTIONS preflight, POST JSON, and 405 in Webflow/Framer HTTP proxy handler", async () => {
    const { client, sent } = makeMockVygClient();
    const handler = createNodeHttpFormProxyHandler({
      allowedOrigins: ["https://site.example.com"],
      vygClient: client,
    });

    const optRes = createMockRes();
    await handler(createMockReq("OPTIONS", { origin: "https://site.example.com" }, ""), optRes);
    assert.equal(optRes.result().status, 204);
    assert.equal(optRes.result().headers["Access-Control-Allow-Origin"], "https://site.example.com");

    const getRes = createMockRes();
    await handler(createMockReq("GET", {}, ""), getRes);
    assert.equal(getRes.result().status, 405);

    const postRes = createMockRes();
    await handler(
      createMockReq(
        "POST",
        { origin: "https://site.example.com", "content-type": "application/json" },
        JSON.stringify({ email: "form@example.com", formName: "Waitlist", attribution: { gclid: "G1" } })
      ),
      postRes
    );
    assert.equal(postRes.result().status, 202);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].properties.gclid, "G1");
  });

  it("includes GPC guard, vyg.js script, and UTM/click-ID keys in Webflow/Framer header-snippet.html", () => {
    const snippet = readFileSync(
      resolve(import.meta.dirname, "../examples/webflow-and-framer-pixel-snippet/header-snippet.html"),
      "utf8"
    );
    for (const token of [
      "https://cdp.vyg.app/cdp/vyg.js",
      "globalPrivacyControl",
      "utm_source",
      "fbclid",
      "gclid",
      "wbraid",
      "gbraid",
      "ttclid",
    ]) {
      assert.ok(snippet.includes(token), `header-snippet.html missing ${token}`);
    }
  });

  it("handles POST JSON, invalid JSON 400, and 405 in Segment/RudderStack HTTP bridge handler", async () => {
    const { client, sent } = makeMockVygClient();
    const secret = "bridge-http-secret";
    const handler = createSegmentBridgeHttpHandler({ webhookSecret: secret, vygClient: client });

    const getRes = createMockRes();
    await handler(createMockReq("GET", {}, ""), getRes);
    assert.equal(getRes.result().status, 405);

    const badJsonBody = "{bad-json";
    const badJsonRes = createMockRes();
    await handler(
      createMockReq("POST", { "x-vyg-signature": signWebhookPayload(badJsonBody, secret) }, badJsonBody),
      badJsonRes
    );
    assert.equal(badJsonRes.result().status, 400);

    const goodBody = JSON.stringify({
      type: "identify",
      messageId: "http_msg_1",
      userId: "u_http",
      traits: { email: "http@example.com" },
    });
    const okRes = createMockRes();
    await handler(
      createMockReq("POST", { "x-vyg-signature": signWebhookPayload(goodBody, secret) }, goodBody),
      okRes
    );
    assert.equal(okRes.result().status, 202);
    assert.equal(sent.length, 1);
  });

  it("falls back to wbraid/gbraid in Google Enhanced Conversions when iOS ATT strips gclid", () => {
    const wbraidClicks = parseAdClickIds({
      url: "https://shop.example.com/?wbraid=WB_IOS_123&utm_source=google",
    });
    const out = buildServerSidePurchaseAttribution({
      orderId: "ord_ios_1",
      subtotal: 95,
      clickIds: wbraidClicks,
      customer: { email: "ios@example.com" },
    });
    assert.equal(out.googleEnhancedConversion.wbraid, "WB_IOS_123");
    assert.equal(out.googleEnhancedConversion.gclid, undefined);
  });

  it("executes the Klaviyo/Omnisend CSV converter directly as a zero-dep CLI subprocess", () => {
    const workDir = mkdtempSync(join(tmpdir(), "vyg-csv-subproc-"));
    try {
      const csvFile = join(workDir, "klaviyo.csv");
      const outDir = join(workDir, "out");
      writeFileSync(
        csvFile,
        "Email,Phone Number,Email Marketing Consent,Email Suppressions\n" +
          "ok@example.com,4155550199,SUBSCRIBED,\n" +
          "no@example.com,,UNSUBSCRIBED,UNSUBSCRIBE\n",
        "utf8"
      );
      const scriptPath = resolve(
        import.meta.dirname,
        "../examples/omnisend-klaviyo-csv-export-to-vyg/convert.mjs"
      );
      const stdout = execFileSync(process.execPath, [scriptPath, "--input", csvFile, "--out-dir", outDir], {
        encoding: "utf8",
      });
      const summary = JSON.parse(stdout);
      assert.equal(summary.rowsParsed, 2);
      assert.equal(summary.activeEmailProfilesCount, 1);
      assert.equal(summary.emailSuppressionsCount, 1);
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});
