import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createVygEventsClient } from "../packages/vyg-events-client/index.mjs";
import {
  buildNextjsServerEvent,
  forwardNextjsConversion,
  isGpcEnabled,
} from "../examples/nextjs-pixel-and-events/lib/vyg-server.mjs";
import {
  createResendToVygBridge,
  mapResendWebhookToVygEvent,
  partitionResendExport,
} from "../examples/resend-to-vyg-adapter/adapter.mjs";
import {
  createLoopsToVygAdapter,
  partitionLoopsContacts,
} from "../examples/loops-to-vyg-adapter/adapter.mjs";
import {
  handleStripePlgWebhook,
  mapStripeEventToVygEvent,
  signStripeWebhookPayload,
} from "../examples/stripe-plg-webhooks/handler.mjs";
import {
  buildDeduplicatedConversionPayloads,
  sha256Hex,
} from "../examples/meta-capi-event-id-dedup/dedup.mjs";

function makeMockVygClient() {
  const sent = [];
  const client = createVygEventsClient({
    apiKey: "unit-test-token",
    fetchImpl: async (_url, init) => {
      const parsed = JSON.parse(String(init.body));
      sent.push(...parsed.events);
      return {
        status: 202,
        ok: true,
        headers: { get: () => null },
        text: async () => JSON.stringify({ accepted: parsed.events.length, rejected: [] }),
      };
    },
  });
  return { client, sent };
}

describe("Next.js pixel and server conversion starter", () => {
  it("detects Sec-GPC: 1 headers and respects suppressOnGpc", async () => {
    assert.equal(isGpcEnabled({ "Sec-GPC": "1" }), true);
    assert.equal(isGpcEnabled(new Headers({ "sec-gpc": "1" })), true);
    assert.equal(isGpcEnabled({ "Sec-GPC": "0" }), false);

    const { client, sent } = makeMockVygClient();
    const skipped = await forwardNextjsConversion({
      payload: { eventType: "orderCompleted", entityId: "ord_10", email: "buyer@example.com" },
      headers: { "Sec-GPC": "1" },
      client,
      suppressOnGpc: true,
    });
    assert.equal(skipped.forwarded, false);
    assert.equal(skipped.reason, "gpc_enabled");
    assert.equal(sent.length, 0);

    const forwarded = await forwardNextjsConversion({
      payload: {
        eventType: "orderCompleted",
        entityId: "ord_10",
        email: "Buyer@Example.com",
        value: 149.99,
        currency: "usd",
      },
      headers: { "Sec-GPC": "0" },
      client,
    });
    assert.equal(forwarded.forwarded, true);
    assert.equal(forwarded.accepted, 1);
    assert.equal(sent[0].properties.event_id, buildNextjsServerEvent({
      eventType: "orderCompleted",
      entityId: "ord_10",
    }).eventId);
    assert.equal(sent[0].properties.email, "buyer@example.com");
    assert.equal(sent[0].properties.currency, "USD");
  });
});

describe("Resend to VYG migration adapter", () => {
  it("partitions suppressions fail-closed so bounced or unsubscribed emails never stay active", () => {
    const result = partitionResendExport([
      { email: "active@example.com", firstName: "Ada" },
      { email: "dup@example.com", firstName: "Bob" },
      { email: "DUP@example.com", bounced: true },
      { email: "optout@example.com", unsubscribed: true },
      { email: "spam@example.com", status: "complained" },
    ]);

    assert.equal(result.activeSubscribers.length, 1);
    assert.equal(result.activeSubscribers[0].email, "active@example.com");
    assert.equal(result.suppressions.length, 3);
    const reasons = Object.fromEntries(result.suppressions.map((s) => [s.email, s.reason]));
    assert.equal(reasons["dup@example.com"], "hard_bounce");
    assert.equal(reasons["optout@example.com"], "unsubscribed");
    assert.equal(reasons["spam@example.com"], "spam_complaint");
  });

  it("maps Resend webhooks and routes hybrid OTP vs VYG lifecycle events cleanly", async () => {
    const vygEvt = mapResendWebhookToVygEvent({
      type: "email.bounced",
      created_at: "2026-12-11T10:00:00Z",
      data: {
        email_id: "re_msg_101",
        to: ["Bounced@Example.com"],
        bounce: { type: "permanent" },
      },
    });
    assert.equal(vygEvt.eventType, "emailBounced");
    assert.equal(vygEvt.properties.email, "bounced@example.com");
    assert.match(String(vygEvt.properties.event_id), /^evt_[a-f0-9]{24}$/);

    const { client, sent } = makeMockVygClient();
    const resendSent = [];
    const bridge = createResendToVygBridge({
      vygClient: client,
      mode: "hybrid",
      authSubdomain: "auth.acme.example",
      marketingSubdomain: "mail.acme.example",
      resendSender: async (payload) => {
        resendSent.push(payload);
        return { id: "otp_1" };
      },
    });

    const otpRes = await bridge.routeMessage({
      category: "auth_otp",
      entityId: "otp_1",
      to: "user@example.com",
      subject: "Your login code",
    });
    assert.equal(otpRes.routedTo, "resend_transactional");
    assert.equal(resendSent.length, 1);
    assert.equal(resendSent[0].from, "no-reply@auth.acme.example");

    const lifecycleRes = await bridge.routeMessage({
      category: "lifecycle",
      entityId: "signup_99",
      to: "user@example.com",
      eventType: "workspaceCreated",
    });
    assert.equal(lifecycleRes.routedTo, "vyg_profiles");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].eventType, "workspaceCreated");
  });
});

describe("Loops to VYG SaaS migration adapter", () => {
  it("separates suppressions, active contacts, and B2B companies", () => {
    const out = partitionLoopsContacts([
      {
        email: "founder@acme.example",
        userId: "u_1",
        subscribed: true,
        userGroup: "paid",
        plan: "pro",
        companyId: "acme_inc",
        companyName: "Acme Inc",
        companyDomain: "acme.example",
        mailingLists: { changelog: true, beta: false },
      },
      {
        email: "eng@acme.example",
        userId: "u_2",
        subscribed: false,
        companyId: "acme_inc",
        companyDomain: "acme.example",
      },
    ]);

    assert.equal(out.suppressions.length, 1);
    assert.equal(out.suppressions[0].email, "eng@acme.example");
    assert.equal(out.activeContacts.length, 1);
    assert.deepEqual(out.activeContacts[0].mailing_lists, ["changelog"]);
    assert.equal(out.companies.length, 1);
    assert.equal(out.companies[0].memberEmails.length, 2);
  });

  it("supports dual-emit updateContact and sendEvent during zero-downtime cutover", async () => {
    const { client, sent } = makeMockVygClient();
    const legacyCalls = [];
    const adapter = createLoopsToVygAdapter({
      vygClient: client,
      dualEmit: true,
      legacyLoopsClient: {
        updateContact: async (p) => {
          legacyCalls.push(["updateContact", p]);
          return { success: true };
        },
        sendEvent: async (p) => {
          legacyCalls.push(["sendEvent", p]);
          return { success: true };
        },
      },
    });

    const uRes = await adapter.updateContact({
      email: "alex@example.com",
      userId: "usr_10",
      userGroup: "trial",
      plan: "starter",
    });
    assert.equal(uRes.vygAccepted, 1);
    assert.equal(uRes.dualEmitted, true);

    const eRes = await adapter.sendEvent({
      email: "alex@example.com",
      userId: "usr_10",
      eventName: "integrationConnected",
      idempotencyKey: "ws_10_slack",
      eventProperties: { integration: "slack" },
    });
    assert.equal(eRes.vygAccepted, 1);
    assert.equal(eRes.dualEmitted, true);
    assert.equal(sent.length, 2);
    assert.equal(legacyCalls.length, 2);
  });
});

describe("Stripe PLG webhooks starter", () => {
  it("verifies Stripe-Signature and forwards invoice.payment_failed, subscription.updated, and checkout.session.completed", async () => {
    const { client, sent } = makeMockVygClient();
    const secret = "stripe-test-secret";
    const now = 1797000100;

    const payloads = [
      {
        id: "evt_fail_1",
        type: "invoice.payment_failed",
        created: now,
        data: {
          object: {
            id: "in_1",
            customer: "cus_123",
            customer_email: "billing@example.com",
            amount_due: 9900,
            currency: "usd",
            attempt_count: 2,
            hosted_invoice_url: "https://invoice.stripe.com/i/demo",
          },
        },
      },
      {
        id: "evt_sub_1",
        type: "customer.subscription.updated",
        created: now,
        data: {
          object: {
            id: "sub_1",
            customer: "cus_123",
            status: "active",
            items: { data: [{ quantity: 5, price: { id: "price_pro" } }] },
          },
        },
      },
      {
        id: "evt_chk_1",
        type: "checkout.session.completed",
        created: now,
        data: {
          object: {
            id: "cs_1",
            customer: "cus_123",
            customer_details: { email: "billing@example.com" },
            amount_total: 29900,
            currency: "usd",
            payment_status: "paid",
          },
        },
      },
    ];

    for (const payload of payloads) {
      const rawBody = JSON.stringify(payload);
      const signatureHeader = signStripeWebhookPayload({
        rawBody,
        secret,
        timestampSeconds: now,
      });
      const res = await handleStripePlgWebhook({
        rawBody,
        signatureHeader,
        stripeWebhookSecret: secret,
        vygClient: client,
        nowSeconds: now + 10,
      });
      assert.equal(res.status, 202);
      assert.equal(res.handled, true);
    }

    assert.deepEqual(
      sent.map((e) => e.eventType),
      ["invoicePaymentFailed", "subscriptionUpdated", "checkoutSessionCompleted"]
    );
    assert.equal(sent[0].properties.amount_dollars, 99);
    assert.equal(sent[1].properties.seats, 5);
    assert.equal(sent[2].properties.amount_dollars, 299);

    const invalidRes = await handleStripePlgWebhook({
      rawBody: JSON.stringify(payloads[0]),
      signatureHeader: `t=${now},v1=${"0".repeat(64)}`,
      stripeWebhookSecret: secret,
      vygClient: client,
      nowSeconds: now + 10,
    });
    assert.equal(invalidRes.status, 401);

    assert.equal(mapStripeEventToVygEvent({ id: "evt_other", type: "charge.succeeded" }), null);
  });
});

describe("Meta CAPI shared event_id deduplication starter", () => {
  it("aligns browser Pixel eventID, server CAPI event_id, and VYG Profiles event_id with SHA-256 PII", () => {
    const out = buildDeduplicatedConversionPayloads({
      eventName: "Purchase",
      orderId: "ord_7788",
      value: 215.5,
      currency: "usd",
      eventSourceUrl: "https://store.example.com/checkout/thank-you",
      eventTimeUnix: 1797000500,
      contentIds: ["sku_1", "sku_2"],
      customer: {
        email: "  Taylor@Example.com ",
        phone: "+1 (415) 555-0199",
        firstName: " Taylor ",
        lastName: "Smith",
        city: "San Francisco",
        state: "CA",
        postalCode: "94107",
        country: "US",
        externalId: "cust_7788",
        clientIpAddress: "203.0.113.10",
        clientUserAgent: "Mozilla/5.0",
        fbp: "fb.1.1700000000.123456",
        fbc: "fb.1.1700000000.IwAR0demo",
      },
    });

    assert.equal(out.browserPixelPayload.options.eventID, out.eventId);
    assert.equal(out.metaCapiEvent.event_id, out.eventId);
    assert.equal(out.vygEvent.properties.event_id, out.eventId);
    assert.equal(out.metaCapiEvent.user_data.em[0], sha256Hex("taylor@example.com"));
    assert.equal(out.metaCapiEvent.user_data.ph[0], sha256Hex("14155550199"));
    assert.equal(out.metaCapiEvent.user_data.ct[0], sha256Hex("sanfrancisco"));
    assert.equal(out.metaCapiEvent.user_data.fbp, "fb.1.1700000000.123456");
    assert.equal(out.metaCapiEvent.user_data.client_ip_address, "203.0.113.10");
  });
});
