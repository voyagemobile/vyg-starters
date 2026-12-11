# Segment & RudderStack Webhook Bridge to VYG Profiles

Zero-dependency Node HTTP webhook receiver that translates **Segment** and **RudderStack** `identify`, `track`, `page`, and `group` JSON payloads (single or `{ batch: [...] }`) into HMAC-SHA256 signed **VYG Events API** payloads via `@vyg/events-client`.

Use this bridge to stream live product and commerce telemetry into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) in parallel before turning off MTU-metered Segment or RudderStack pipelines.

- Segment & RudderStack alternatives guide: [https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives)
- Migration TCO teardown: [https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown](https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown)

## What It Translates

| Segment / RudderStack Call | VYG Profiles `eventType` | Preserved Fields |
|---|---|---|
| `identify` | `profileIdentified` | `userId`, `anonymousId` (`sessionId`), `traits`, `email`, `phone`, `context.campaign` UTMs |
| `track` | camelCase `event` (for example `Order Completed` -> `orderCompleted`) | `properties`, `messageId` -> deterministic `event_id`, UTMs, page context |
| `page` | `pageViewed` | `name`, `category`, `page_url`, `page_path`, `referrer`, UTMs |
| `group` | `companyGrouped` | `groupId` (`company_id`), company `traits` |

## Minimal Server Example

```js
import http from "node:http";
import { createSegmentBridgeHttpHandler } from "./bridge.mjs";

const handler = createSegmentBridgeHttpHandler({
  webhookSecret: process.env.SEGMENT_WEBHOOK_SECRET,
  vygSigningSecret: process.env.VYG_WEBHOOK_SIGNING_SECRET,
});

http.createServer(handler).listen(8788);
```

Set `VYG_API_KEY`, `SEGMENT_WEBHOOK_SECRET`, and (optional) `VYG_WEBHOOK_SIGNING_SECRET` in your environment. Never commit secrets to source control.

## Verify Over VYG MCP

Connect your coding assistant to `https://api.vyg.app/mcp` and ask:

> "Verify that `profileIdentified`, `pageViewed`, and `orderCompleted` events bridged from Segment are landing in VYG Profiles with deduplicated `event_id` values, and check 6-model attribution readiness."
