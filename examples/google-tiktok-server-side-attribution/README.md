# Google Ads & TikTok Server-Side Attribution Starter

Zero-dependency `gclid` / `wbraid` / `gbraid` / `ttclid` click-ID parser and server-side purchase attribution payload builder feeding **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) and **6-model multi-touch attribution** (First-Click, Last-Click, Last Non-Direct, Linear, 7-Day Time-Decay, 40/20/40 Position-Based).

- 6-model multi-touch attribution hub: [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- Triple Whale & Northbeam alternatives: [https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives](https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives)
- Elevar & Blotout vs native attribution warehouse: [https://www.vyg.ai/blog/elevar-and-blotout-server-side-tagging-vs-native-attribution-warehouse-teardown](https://www.vyg.ai/blog/elevar-and-blotout-server-side-tagging-vs-native-attribution-warehouse-teardown)

## What It Solves

1. **iOS ATT Click-ID Recovery:** Parses `gclid`, iOS `wbraid`/`gbraid`, Google `_gcl_aw`/`_gcl_gb` cookies, TikTok `ttclid` + `_ttp`, and `utm_*` parameters cleanly server-side.
2. **True Net-Revenue Reconciliation:** Computes `net_revenue = subtotal - discount` alongside gross total, tax, and shipping so ROAS never double-counts taxes or shipping fees.
3. **One Deterministic `event_id` Across All Channels:** Emits aligned `vygEvent` (`POST https://cdp.vyg.app/cdp/events`), `googleEnhancedConversion` (SHA-256 normalized email/E.164 phone + click ID), and `tiktokEventsApiPayload` (`CompletePayment` with `context.ad.callback`).

## Usage

```js
import { parseAdClickIds, forwardAttributedPurchase } from "./attribution.mjs";

const clickIds = parseAdClickIds({
  url: "https://store.example.com/?gclid=EAIaIQobDemo&utm_source=google&utm_medium=cpc&utm_campaign=brand",
  cookies: req.headers.cookie,
});

const out = await forwardAttributedPurchase({
  orderId: "ord_2026_1044",
  subtotal: 180,
  discount: 20,
  tax: 12.8,
  shipping: 0,
  currency: "USD",
  eventSourceUrl: "https://store.example.com/checkout/thank-you",
  clickIds,
  customer: { email: "buyer@example.com", phone: "+1 (415) 555-0142" },
  items: [{ sku: "SKU-01", name: "Starter Pack", quantity: 2, price: 90 }],
});
```

## Verify Over VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Compare Google Ads, TikTok Ads, and Meta Ads attribution across all six models for weekly and monthly lookback windows via `get_attribution`."
