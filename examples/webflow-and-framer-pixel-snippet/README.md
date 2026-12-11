# Webflow & Framer Pixel + Server Form Attribution Proxy

Drop-in `<head>` snippet and zero-dependency Node server proxy route that connect any **Webflow** or **Framer** marketing site directly into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) and **6-model multi-touch attribution** without paying for third-party tagging containers or contact-tier marketing platforms.

- 6-model multi-touch attribution overview: [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- Server-side tracking comparison: [https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms](https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms)
- HubSpot alternatives guide: [https://www.vyg.ai/compare/best-hubspot-alternatives](https://www.vyg.ai/compare/best-hubspot-alternatives)

## What Is Included

1. [`header-snippet.html`](header-snippet.html): Paste into Webflow (`Site Settings -> Custom Code -> Head Code`) or Framer (`Site Settings -> General -> Custom Code -> End of <head>`). Loads `https://cdp.vyg.app/cdp/vyg.js` with `data-site-key`, honors Global Privacy Control (`navigator.globalPrivacyControl`), persists `utm_*`, `fbclid`, `gclid`, `wbraid`, `gbraid`, and `ttclid` across multi-page sessions in `sessionStorage`, and forwards form submits to your proxy route with a shared `event_id`.
2. [`proxy.mjs`](proxy.mjs) + [`proxy.d.ts`](proxy.d.ts): Zero-dependency server proxy validating CORS origin allowlists, enforcing `Sec-GPC: 1`, merging URL and stored attribution parameters, and forwarding verified `formSubmitted` events to `POST https://cdp.vyg.app/cdp/events` via `@vyg/events-client`.

## Minimal Server Route Example

```js
import http from "node:http";
import { createNodeHttpFormProxyHandler } from "./proxy.mjs";

const handler = createNodeHttpFormProxyHandler({
  allowedOrigins: ["https://yourdomain.com", "https://www.yourdomain.com"],
  suppressOnGpc: true,
});

http.createServer(handler).listen(8787);
```

Set `VYG_API_KEY` in your server environment variables (`process.env.VYG_API_KEY`). Never expose `vyg_` API keys in Webflow or Framer browser code.

## Verify Over VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Register `yourdomain.com` with `manage_data_source`, confirm recent `formSubmitted` events and UTM/click-ID fields in Profiles, and draft a paused lead follow-up workflow without activating it."
