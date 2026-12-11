# VYG Starters

Zero-dependency Node.js and TypeScript starter templates and a tested server events client for wiring any website, Next.js app, Stripe billing system, Meta Ads CAPI pipeline, or Resend / Loops (`loops.so`) migration into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), **6-model multi-touch attribution**, **`$5/10k` verified SES email**, **SMS**, **Workflows**, and **trained human-agent Conversations**, controlled directly over **VYG MCP** (`https://api.vyg.app/mcp`).

- **VYG MCP Server & Claude Plugin Repo:** [https://github.com/voyagemobile/vyg-mcp](https://github.com/voyagemobile/vyg-mcp) (`ai.vyg/mcp`)
- **MCP Hub & 23 Runnable Playbooks:** [https://www.vyg.ai/mcp](https://www.vyg.ai/mcp) | [https://www.vyg.ai/mcp/use-cases](https://www.vyg.ai/mcp/use-cases)
- **6-Model Multi-Touch Attribution & Meta CAPI:** [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- **32 Platform Comparisons:** [https://www.vyg.ai/compare](https://www.vyg.ai/compare) (Resend, Loops, Klaviyo, Omnisend, HubSpot, Segment, Triple Whale, Northbeam, PostHog, n8n, and more)
- **15-Tool Stack Savings Calculator:** [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)

---

## Architecture

```mermaid
flowchart LR
  Web["Browser Website / Next.js App\nvyg.js (data-site-key, GPC-aware)"] --> Warehouse
  Server["Server APIs & Adapters\n@vyg/events-client (<=50 events, <=256KB)\nResend / Loops / Stripe / Meta CAPI"] --> Warehouse
  Warehouse["VYG Profiles\n$0/mo ClickHouse Customer Data Warehouse"]
  Warehouse --> Attr["6-Model Attribution & Meta CAPI\nShared event_id Deduplication"]
  Warehouse --> Channels["Activation Channels\n$5/10k Email, SMS, Workflows,\nTrained Human-Agent Conversations"]
  MCP["Claude, ChatGPT, Claude Code,\nCursor, Codex, Grok\nOAuth 2.1 -> api.vyg.app/mcp"] <--> Warehouse
  MCP <--> Attr
  MCP <--> Channels
```

```text
+-----------------------------------+      +------------------------------------+
| Browser (Next.js / Any Website)   |      | Server Backends & Webhooks         |
|  - vyg.js (data-site-key + GPC)   |      |  - @vyg/events-client              |
|  - Shared deterministic event_id  |      |  - Resend & Loops adapters         |
+-----------------+-----------------+      |  - Stripe PLG webhooks             |
                  |                        |  - Meta CAPI SHA-256 + event_id    |
                  |                        +-----------------+------------------+
                  v                                          v
          +----------------------------------------------------------+
          |      VYG Profiles ($0/mo ClickHouse Data Warehouse)      |
          +------------+-------------------------+-------------------+
                       |                         |
                       v                         v
          +------------------------+  +------------------------------+
          | 6-Model Attribution &  |  | $5/10k Email, SMS, Workflows |
          | Meta Ads CAPI Dedup    |  | & Trained Human Conversations|
          +------------------------+  +------------------------------+
                                       ^
                                       | OAuth 2.1 Streamable HTTP
                         +-------------+--------------+
                         | VYG MCP (api.vyg.app/mcp)  |
                         | Claude / Cursor / Codex    |
                         +----------------------------+
```

---

## Included Packages and Starters

| Path | What It Solves | Reference |
|---|---|---|
| [`packages/vyg-events-client/`](packages/vyg-events-client/) | Zero-dependency ESM + TypeScript client for `POST https://cdp.vyg.app/cdp/events` with automatic 50-event / 256 KB batching, identifier validation, deterministic `event_id` generation, and constant-time HMAC-SHA256 webhook verification (custom inbound hex + outbound Standard Webhooks `v1,<base64>`). | [Server Events Docs](https://docs.vyg.ai/collect/server-events) |
| [`examples/nextjs-pixel-and-events/`](examples/nextjs-pixel-and-events/) | Next.js App Router layout mounting `https://cdp.vyg.app/cdp/vyg.js` with `data-site-key`, Global Privacy Control (`GPC`) respect, `<Suspense>` SPA route tracking, and a server Route Handler forwarding conversions with a shared `event_id`. | [Next.js + VYG Blueprint](https://www.vyg.ai/integrations/nextjs-website-pixel-and-mcp) |
| [`examples/resend-to-vyg-adapter/`](examples/resend-to-vyg-adapter/) | Hybrid or full migration bridge off Resend's split Transactional + Marketing contact tiers and 10 req/s burst limits: fail-closed suppression partitioning, webhook mapping, and lifecycle event forwarding into VYG Profiles (`$0/mo`) and `$5/10k` email. | [VYG vs Resend](https://www.vyg.ai/compare/vyg-vs-resend) |
| [`examples/loops-to-vyg-adapter/`](examples/loops-to-vyg-adapter/) | SaaS drop-in adapter mapping `loops.updateContact` and `loops.sendEvent` calls into VYG Profiles, native B2B `brand_companies`, Cockpit activation milestones, and dual-emit cutover without losing onboarding sequences. | [VYG vs Loops](https://www.vyg.ai/compare/vyg-vs-loops) |
| [`examples/stripe-plg-webhooks/`](examples/stripe-plg-webhooks/) | Zero-dependency Stripe webhook verifier (`Stripe-Signature`) and normalizer for `invoice.payment_failed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.trial_will_end`, and `checkout.session.completed` driving PLG onboarding, trial conversion, and dunning Workflows. | [Stripe PLG MCP Playbook](https://www.vyg.ai/mcp/use-cases/stripe-and-saas-plg-lifecycle-via-mcp) |
| [`examples/meta-capi-event-id-dedup/`](examples/meta-capi-event-id-dedup/) | Shared deterministic `event_id` generator and server-side SHA-256 customer match normalizer producing aligned Browser Meta Pixel, Server Meta CAPI, and VYG Profiles payloads for 48-hour deduplication and true net-revenue ROAS. | [Meta CAPI Attribution](https://www.vyg.ai/integrations/meta-ads-capi-attribution) |

---

## Quickstart

Zero `npm install` required. Requires Node.js 18.18+ (tested on Node 22).

```bash
git clone https://github.com/voyagemobile/vyg-starters.git
cd vyg-starters
node --test tests/*.test.mjs
```

### Pair With VYG MCP in Your Coding Assistant

Connect your coding assistant over OAuth 2.1 (zero API keys pasted into chat) to audit tags, import suppressions fail-closed, verify DNS, inspect 6-model attribution, and draft paused Workflows:

```bash
# Claude Code
claude mcp add --transport http vyg https://api.vyg.app/mcp

# Codex
codex mcp add vyg --url https://api.vyg.app/mcp && codex mcp login vyg
```

Or install the validated 5-skill Claude Plugin directly from [`voyagemobile/vyg-mcp`](https://github.com/voyagemobile/vyg-mcp):

```bash
/plugin install vyg --marketplace voyagemobile/vyg-mcp
```

---

## VYG Platform Notes

- **Customer Data Warehouse (`$0/mo`):** VYG Profiles stores unlimited website visitors, guest buyers, B2B companies, and server events in ClickHouse with zero contact-tier taxes.
- **Verified Email (`$5/10k`):** Prepaid SES email credits (`$5` per 10,000 emails; `$25/mo` with dedicated IP) with fail-closed suppression lists and automated SPF, DKIM, DMARC, and warm-up guards.
- **Human-Handled Conversations:** VYG Conversations is operated exclusively by trained human agents (real people, never AI, bots, or chatbots). Over MCP, conversation tools are strictly read-only while trained human agents answer shoppers directly.
- **No Secrets in Code:** Store your `vyg_` API key and webhook signing secrets in environment variables (`process.env.VYG_API_KEY`, `process.env.STRIPE_WEBHOOK_SECRET`), never in source control or chat prompts.

## Links and Support

- VYG MCP Repo & Claude Plugin: [https://github.com/voyagemobile/vyg-mcp](https://github.com/voyagemobile/vyg-mcp)
- VYG MCP Hub: [https://www.vyg.ai/mcp](https://www.vyg.ai/mcp)
- 23 Runnable MCP Playbooks: [https://www.vyg.ai/mcp/use-cases](https://www.vyg.ai/mcp/use-cases)
- 6-Model Attribution: [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- 32 Platform Comparisons: [https://www.vyg.ai/compare](https://www.vyg.ai/compare)
- Stack Savings Calculator: [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)
- Privacy & Terms: [https://www.vyg.ai/privacy](https://www.vyg.ai/privacy) | [https://www.vyg.ai/terms](https://www.vyg.ai/terms)
- Contact & Support: `service@vyg.ai`
