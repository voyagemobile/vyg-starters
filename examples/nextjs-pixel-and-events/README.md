# Next.js App Router: VYG Web Pixel + Server Conversion Route Handler

Wire any Next.js App Router storefront or SaaS app into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) and **6-model multi-touch attribution** with zero tag manager bloat.

Reference guide: [https://www.vyg.ai/integrations/nextjs-website-pixel-and-mcp](https://www.vyg.ai/integrations/nextjs-website-pixel-and-mcp)

## What is included

- `components/vyg-pixel.tsx`: Client Component that loads `https://cdp.vyg.app/cdp/vyg.js` via `next/script` (`strategy="afterInteractive"`) with `data-site-key`, respects browser Global Privacy Control (`navigator.globalPrivacyControl`), and tracks soft navigations safely inside a `<Suspense>` boundary.
- `app/layout.tsx`: Production-gated root layout mount so Vercel preview deploys and `localhost` never pollute ClickHouse Profiles.
- `app/api/vyg/events/route.ts` and `lib/vyg-server.mjs`: Server Route Handler inspecting `Sec-GPC: 1` and forwarding verified conversions to `POST https://cdp.vyg.app/cdp/events` with a deterministic `event_id` shared across browser pixel and server-side Meta Ads CAPI.

## Environment Variables

```bash
# Public registered domain (zero API keys on the frontend)
NEXT_PUBLIC_VYG_SITE_KEY=yourdomain.com

# Server-only API key created in https://vyg.app (Settings > API Keys)
VYG_API_KEY=<your-vyg-api-key>
```

## Verify Live Coverage via VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Run `site_scan` on my domain, verify `web_pixel` 14-day event counts in `data_sources`, and compare 7d vs 30d landing-page conversion attribution via `get_website_breakdown` and `get_attribution`."
