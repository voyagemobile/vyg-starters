# `@vyg/events-client`

Zero-dependency Node.js and TypeScript ESM client for VYG server-side event ingestion (`POST https://cdp.vyg.app/cdp/events`), deterministic `event_id` deduplication, and constant-time HMAC-SHA256 webhook signature verification.

## Features

- Enforces VYG's collection limits automatically: up to **50 events** and **256 KB** UTF-8 JSON per request.
- Rejects server-bound fields (`scope`, `shopDomain`, `source`) before hitting the network.
- Normalizes `profileId` and `sessionId` to VYG's 60-character, no-colon rule (`normalizeIdentifier`).
- Builds deterministic SHA-256 `event_id` values (`buildDeterministicEventId`) for safe retries and browser-to-server attribution or Meta CAPI deduplication.
- Signs and verifies HMAC-SHA256 custom integration webhooks (`x-vyg-signature` hex) and VYG outbound Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64>` with replay-window checks).
- Uses built-in `node:crypto` and `fetch` with zero runtime dependencies.

## Quickstart

```js
import {
  createVygEventsClient,
  normalizeIdentifier,
  buildDeterministicEventId,
} from "./index.mjs";

const client = createVygEventsClient({
  apiKey: process.env.VYG_API_KEY,
});

const event = client.buildEvent({
  eventType: "orderShipped",
  profileId: normalizeIdentifier("cus_90412", "stripe"),
  properties: {
    orderId: "ord_5678",
    carrier: "ups",
    event_id: buildDeterministicEventId({
      namespace: "commerce",
      eventName: "orderShipped",
      entityId: "ord_5678",
    }),
  },
});

const result = await client.sendEvents([event]);
console.log(result.accepted, result.rejected);
```

Create a `vyg_` API key inside `https://vyg.app` (Settings > API Keys) and store it in `VYG_API_KEY`. Never commit API keys or paste them into chat. OAuth access tokens are rejected with HTTP `401` on `POST https://cdp.vyg.app/cdp/events`.
