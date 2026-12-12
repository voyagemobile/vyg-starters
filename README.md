# VYG Starters

Zero-dependency Node.js and TypeScript starter templates and a tested server events client for wiring any website, Next.js app, Webflow or Framer site, Postgres database, Stripe billing system, Segment or RudderStack webhook pipeline, Google/TikTok/Meta Ads attribution flow, or Resend, Loops (`loops.so`), Klaviyo, and Omnisend migration into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), **6-model multi-touch attribution**, **Email** (`$25/mo` with dedicated IP + `$5/10,000` prepaid sends), **SMS** (`$200/mo` + `$0.009/SMS`, `$0.021/MMS`), **durable n8n-powered Workflows**, and **trained human-agent Conversations**, controlled directly over **VYG MCP** (`https://api.vyg.app/mcp`, OAuth 2.1 + PKCE + DCR + CIMD across 34 live scopes, 55 tools / 144 actions).

- **2026 Architecture & Stack Benchmarks:** [`BENCHMARKS.md`](BENCHMARKS.md)
- **Open 2026 Email & SMS Pricing Index (14 Platforms x 6 List Sizes, MIT/CC-BY-4.0):** [`2026-PRICING-INDEX.md`](2026-PRICING-INDEX.md) | [`data/2026-email-sms-pricing.csv`](data/2026-email-sms-pricing.csv) | [https://www.vyg.ai/research/2026-email-and-sms-pricing-index](https://www.vyg.ai/research/2026-email-and-sms-pricing-index)
- **Standalone `@vyg/events` SDK (MIT, Dual ESM + CJS):** [https://github.com/voyagemobile/vyg-events](https://github.com/voyagemobile/vyg-events) (`npm install github:voyagemobile/vyg-events`, canonical HMAC-SHA256 signing, Meta CAPI `event_id` deduplication, and timing-safe webhook verification)
- **Standalone `@vyg/pixel` Browser & TS SDK (MIT, GPC-Aware, AI Referral Detection):** [https://github.com/voyagemobile/vyg-pixel](https://github.com/voyagemobile/vyg-pixel) (`npm install github:voyagemobile/vyg-pixel`, first-party UTM/fbclid/gclid/ttclid attribution, GPC & consent ad-ID gating, AI referral classification, and Meta CAPI `event_id` pairing)
- **VYG MCP Server & Claude Plugin Repo:** [https://github.com/voyagemobile/vyg-mcp](https://github.com/voyagemobile/vyg-mcp) (`ai.vyg/mcp`)
- **MCP Hub & 23 Runnable Playbooks:** [https://www.vyg.ai/mcp](https://www.vyg.ai/mcp) | [https://www.vyg.ai/mcp/use-cases](https://www.vyg.ai/mcp/use-cases)
- **6-Model Multi-Touch Attribution & Meta CAPI:** [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- **Category Buyer Guides & Comparisons:** [https://www.vyg.ai/compare](https://www.vyg.ai/compare) ([Marketing MCP](https://www.vyg.ai/compare/best-marketing-mcp-servers), [Klaviyo](https://www.vyg.ai/compare/best-klaviyo-alternatives), [HubSpot](https://www.vyg.ai/compare/best-hubspot-alternatives), [Resend](https://www.vyg.ai/compare/best-resend-alternatives), [Loops](https://www.vyg.ai/compare/best-loops-alternatives), [Omnisend & Mailchimp](https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives), [Triple Whale & Northbeam](https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives), [Segment & RudderStack](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives), [PostHog, Mixpanel & Amplitude](https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives), [Meta CAPI & Server-Side Tracking](https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms))
- **15-Tool Stack Savings Calculator:** [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)

---

## Architecture

```mermaid
flowchart LR
  Web["Browser Websites\nNext.js / Webflow / Framer\nvyg.js (data-site-key, GPC-aware)"] --> Warehouse
  Server["Server APIs, Bridges & Workers\n@vyg/events-client (<=50 events, <=256KB)\nSegment / RudderStack / Postgres / Stripe\nResend / Loops / Klaviyo / Omnisend"] --> Warehouse
  Warehouse["VYG Profiles\n$0/mo ClickHouse Customer Data Warehouse"]
  Warehouse --> Attr["6-Model Attribution\nMeta CAPI, Google Ads & TikTok\nShared event_id Deduplication"]
  Warehouse --> Channels["Activation Channels\nEmail ($25/mo + $5/10k), SMS ($200/mo),\nDurable n8n Workflows & Trained Human Conversations"]
  MCP["Claude, ChatGPT, Claude Code,\nCursor, Codex, Grok\nOAuth 2.1 -> api.vyg.app/mcp"] <--> Warehouse
  MCP <--> Attr
  MCP <--> Channels
```

```text
+-----------------------------------+      +------------------------------------+
| Websites (Next.js/Webflow/Framer) |      | Server Backends, Bridges & Workers |
|  - vyg.js (data-site-key + GPC)   |      |  - @vyg/events-client              |
|  - UTM + fbclid/gclid/ttclid      |      |  - Segment & RudderStack bridge    |
|  - Shared deterministic event_id  |      |  - Postgres CDC / outbox worker    |
+-----------------+-----------------+      |  - Resend, Loops, Klaviyo, Omnisend|
                  |                        |  - Stripe PLG + Meta/Google/TikTok |
                  |                        +-----------------+------------------+
                  v                                          v
          +----------------------------------------------------------+
          |      VYG Profiles ($0/mo ClickHouse Data Warehouse)      |
          +------------+-------------------------+-------------------+
                       |                         |
                       v                         v
          +------------------------+  +------------------------------+
          | 6-Model Attribution &  |  | Email, SMS, n8n Workflows &  |
          | Meta / Google / TikTok |  | Trained Human Conversations  |
          +------------------------+  +------------------------------+
                                       ^
                                       | OAuth 2.1 Streamable HTTP (34 scopes)
                         +-------------+--------------+
                         | VYG MCP (api.vyg.app/mcp)  |
                         | Claude / Cursor / Codex    |
                         +----------------------------+
```

---

## Included Package and 10 Runnable Starters

| Path | What It Solves | Reference |
|---|---|---|
| [`packages/vyg-events-client/`](packages/vyg-events-client/) | Zero-dependency ESM + TypeScript client for `POST https://cdp.vyg.app/cdp/events` with automatic 50-event / 256 KB batching, identifier validation, deterministic `event_id` generation, and constant-time HMAC-SHA256 webhook verification (custom inbound hex + outbound Standard Webhooks `v1,<base64>`). | [Server Events Docs](https://docs.vyg.ai/collect/server-events) |
| [`examples/nextjs-pixel-and-events/`](examples/nextjs-pixel-and-events/) | Next.js App Router layout mounting `https://cdp.vyg.app/cdp/vyg.js` with `data-site-key`, Global Privacy Control (`GPC`) respect, `<Suspense>` SPA route tracking, and a server Route Handler forwarding conversions with a shared `event_id`. | [Next.js Pixel & MCP Teardown](https://www.vyg.ai/blog/nextjs-app-router-first-party-pixel-and-mcp-data-warehouse-teardown) |
| [`examples/webflow-and-framer-pixel-snippet/`](examples/webflow-and-framer-pixel-snippet/) | Drop-in Webflow and Framer `<head>` pixel + form submit capture forwarding `utm_*`, `fbclid`, `gclid`, `wbraid`, `gbraid`, and `ttclid` through a CORS-checked, GPC-aware Node server proxy route into VYG Profiles. | [Best HubSpot Alternatives](https://www.vyg.ai/compare/best-hubspot-alternatives) |
| [`examples/segment-rudderstack-webhook-bridge/`](examples/segment-rudderstack-webhook-bridge/) | Node HTTP webhook receiver translating Segment and RudderStack `identify`, `track`, `page`, and `group` payloads (single or batch) into HMAC-SHA256 signed VYG Events API payloads via `@vyg/events-client`. | [Segment & RudderStack Teardown](https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown) |
| [`examples/google-tiktok-server-side-attribution/`](examples/google-tiktok-server-side-attribution/) | GCLID, iOS WBRAID/GBRAID, TTCLID, `_gcl_aw`/`_gcl_gb`, and `_ttp` parser plus server-side purchase attribution payload builder emitting synchronized VYG 6-model warehouse, Google Enhanced Conversions, and TikTok Events API payloads. | [6-Model Attribution Hub](https://www.vyg.ai/attribution) |
| [`examples/meta-capi-event-id-dedup/`](examples/meta-capi-event-id-dedup/) | Shared deterministic `event_id` generator and server-side SHA-256 customer match normalizer producing aligned Browser Meta Pixel, Server Meta CAPI, and VYG Profiles payloads for 48-hour deduplication and true net-revenue ROAS. | [Meta CAPI EMQ 9+ Teardown](https://www.vyg.ai/blog/meta-capi-event-id-deduplication-and-emq-9-plus-implementation-teardown) |
| [`examples/resend-to-vyg-adapter/`](examples/resend-to-vyg-adapter/) | Hybrid or full migration bridge off Resend's split Transactional + Marketing contact tiers and 10 req/s burst limits: fail-closed suppression partitioning, webhook mapping, and lifecycle event forwarding into VYG Profiles (`$0/mo`) and `$5/10k` email. | [Resend Migration Teardown](https://www.vyg.ai/blog/resend-to-vyg-migration-teardown-transactional-plus-lifecycle-email-warehouse) |
| [`examples/loops-to-vyg-adapter/`](examples/loops-to-vyg-adapter/) | SaaS drop-in adapter mapping `loops.updateContact` and `loops.sendEvent` calls into VYG Profiles, native B2B `brand_companies`, Cockpit activation milestones, and dual-emit cutover without losing onboarding sequences. | [Loops Migration Teardown](https://www.vyg.ai/blog/loops-so-to-vyg-migration-teardown-saas-plg-lifecycle-email-and-mcp) |
| [`examples/omnisend-klaviyo-csv-export-to-vyg/`](examples/omnisend-klaviyo-csv-export-to-vyg/) | Zero-dependency Node CLI parser and validator batching Klaviyo or Omnisend CSV contact exports into ordered VYG profile import JSON files while strictly preserving unsubscribed/suppressed flags and E.164 phone normalization. | [Omnisend & Mailchimp Teardown](https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution) |
| [`examples/stripe-plg-webhooks/`](examples/stripe-plg-webhooks/) | Zero-dependency Stripe webhook verifier (`Stripe-Signature`) and normalizer for `invoice.payment_failed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.trial_will_end`, and `checkout.session.completed` driving PLG onboarding, trial conversion, and dunning Workflows. | [Stripe PLG MCP Playbook](https://www.vyg.ai/mcp/use-cases/stripe-and-saas-plg-lifecycle-via-mcp) |
| [`examples/postgres-cdc-to-vyg-events/`](examples/postgres-cdc-to-vyg-events/) | Postgres keyset incremental sync and transactional outbox worker transforming `users` and `orders` rows into fail-closed checkpointed, `event_key`-deduped VYG Events API batches with a mockable query interface. | [Best Segment & RudderStack Alternatives](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives) |

See [`BENCHMARKS.md`](BENCHMARKS.md) for full 2026 architecture and pricing benchmarks across all 10 category guides and 8 technical teardowns.

---

## Quickstart

Zero `npm install` required. Requires Node.js 18.18+ (tested on Node 22).

```bash
git clone https://github.com/voyagemobile/vyg-starters.git
cd vyg-starters
node --test tests/*.test.mjs
```

### Pair With VYG MCP in Your Coding Assistant

Connect your coding assistant over OAuth 2.1 + PKCE + DCR + CIMD across 34 live scopes (55 tools / 144 actions, zero API keys pasted into chat) to audit tags, import suppressions fail-closed, verify DNS, inspect 6-model attribution, and draft paused Workflows:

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

## Free Interactive Tools, Templates & Category Guides

### Free Interactive Calculators, Template Libraries & Open Research

| Resource | What It Covers | Direct Link |
|---|---|---|
| **2026 Email & SMS Pricing Index** | 14 platforms compared across 6 list sizes (10k to 500k contacts) with open CSV in [`data/2026-email-sms-pricing.csv`](data/2026-email-sms-pricing.csv) and summary in [`2026-PRICING-INDEX.md`](2026-PRICING-INDEX.md). | [https://www.vyg.ai/research/2026-email-and-sms-pricing-index](https://www.vyg.ai/research/2026-email-and-sms-pricing-index) |
| **Email & SMS ROI Calculator** | Model exact list size, send frequency, conversion rate, and AOV against VYG prepaid pricing (`$0/mo` Profiles + `$25/mo` Email + `$5/10k` + `$200/mo` SMS + `$0.009/seg`). | [https://www.vyg.ai/tools/email-and-sms-roi-calculator](https://www.vyg.ai/tools/email-and-sms-roi-calculator) |
| **SMS Character & Cost Counter** | Live GSM-7 vs UCS-2/emoji segment split counter and instant prepaid send cost calculator. | [https://www.vyg.ai/tools/sms-character-and-cost-counter](https://www.vyg.ai/tools/sms-character-and-cost-counter) |
| **SMS Compliance & Quiet Hours Checker** | TCPA and state mini-TCPA quiet-hours validator and opt-out wording check by recipient timezone. | [https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker](https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker) |
| **SMS Marketing Templates** | Copy-and-paste lifecycle, launch, abandoned cart, and VIP SMS templates sized for clean GSM-7 delivery. | [https://www.vyg.ai/templates/sms-marketing](https://www.vyg.ai/templates/sms-marketing) |
| **Email Marketing Templates** | Lifecycle, welcome, replenishment, win-back, and SaaS onboarding email templates ready for dedicated-IP delivery. | [https://www.vyg.ai/templates/email-marketing](https://www.vyg.ai/templates/email-marketing) |

### Category Pillar Guides

| Category | Guide URL |
|---|---|
| **Email Marketing** | [https://www.vyg.ai/email-marketing](https://www.vyg.ai/email-marketing) |
| **SMS Marketing** | [https://www.vyg.ai/sms-marketing](https://www.vyg.ai/sms-marketing) |
| **SMS for Ecommerce** | [https://www.vyg.ai/sms-for-ecommerce](https://www.vyg.ai/sms-for-ecommerce) |
| **SMS for Business** | [https://www.vyg.ai/sms-for-business](https://www.vyg.ai/sms-for-business) |
| **Email Marketing for Ecommerce** | [https://www.vyg.ai/email-marketing-for-ecommerce](https://www.vyg.ai/email-marketing-for-ecommerce) |
| **Email Marketing for SaaS** | [https://www.vyg.ai/email-marketing-for-saas](https://www.vyg.ai/email-marketing-for-saas) |
| **Marketing Automation** | [https://www.vyg.ai/marketing-automation](https://www.vyg.ai/marketing-automation) |
| **Abandoned Cart Recovery** | [https://www.vyg.ai/abandoned-cart-recovery](https://www.vyg.ai/abandoned-cart-recovery) |
| **Transactional Email** | [https://www.vyg.ai/transactional-email](https://www.vyg.ai/transactional-email) |
| **Transactional SMS** | [https://www.vyg.ai/transactional-sms](https://www.vyg.ai/transactional-sms) |
| **RCS Marketing** | [https://www.vyg.ai/rcs-marketing](https://www.vyg.ai/rcs-marketing) |
| **WhatsApp Marketing** | [https://www.vyg.ai/whatsapp-marketing](https://www.vyg.ai/whatsapp-marketing) |

---

## VYG Platform Notes

- **Customer Data Warehouse (`$0/mo`):** VYG Profiles stores unlimited website visitors, guest buyers, B2B companies, and server events in ClickHouse with zero contact-tier or MTU taxes.
- **Verified Email (`$25/mo` + `$5/10,000`):** LIVE dedicated-IP SES email (`$25/mo` with dedicated IP + `$5` per 10,000 prepaid sends) with fail-closed suppression lists and automated SPF, DKIM, DMARC, and warm-up guards.
- **SMS (`$200/mo` + `$0.009/SMS`, `$0.021/MMS`):** LIVE compliant SMS and MMS with opt-in forms, quiet-hour enforcement, and consent-attested imports.
- **Durable Workflows:** LIVE durable n8n-powered event-driven Workflows connecting profiles, email, SMS, webhooks, and store discounts.
- **Human-Handled Conversations:** VYG Conversations is operated exclusively by trained human agents (real people, never AI, bots, or chatbots). Over MCP, conversation tools are strictly read-only while trained human agents answer shoppers directly.
- **No Secrets in Code:** Store your `vyg_` API key and webhook signing secrets in environment variables (`process.env.VYG_API_KEY`, `process.env.STRIPE_WEBHOOK_SECRET`, `process.env.SEGMENT_WEBHOOK_SECRET`), never in source control or chat prompts.

## Links and Support

- 2026 Architecture & Stack Benchmarks: [`BENCHMARKS.md`](BENCHMARKS.md)
- 2026 Email & SMS Pricing Index (Open CSV + Summary): [`2026-PRICING-INDEX.md`](2026-PRICING-INDEX.md) | [`data/2026-email-sms-pricing.csv`](data/2026-email-sms-pricing.csv) | [https://www.vyg.ai/research/2026-email-and-sms-pricing-index](https://www.vyg.ai/research/2026-email-and-sms-pricing-index)
- Standalone `@vyg/events` SDK (MIT, Dual ESM + CJS): [https://github.com/voyagemobile/vyg-events](https://github.com/voyagemobile/vyg-events)
- Standalone `@vyg/pixel` Browser & TS SDK (MIT, Dual ESM + CJS + Browser IIFE): [https://github.com/voyagemobile/vyg-pixel](https://github.com/voyagemobile/vyg-pixel)
- VYG MCP Repo & Claude Plugin: [https://github.com/voyagemobile/vyg-mcp](https://github.com/voyagemobile/vyg-mcp)
- VYG MCP Hub: [https://www.vyg.ai/mcp](https://www.vyg.ai/mcp)
- 23 Runnable MCP Playbooks: [https://www.vyg.ai/mcp/use-cases](https://www.vyg.ai/mcp/use-cases)
- 6-Model Attribution: [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- Platform Comparisons & Buyer Guides: [https://www.vyg.ai/compare](https://www.vyg.ai/compare)
- Stack Savings Calculator: [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)
- Privacy & Terms: [https://www.vyg.ai/privacy](https://www.vyg.ai/privacy) | [https://www.vyg.ai/terms](https://www.vyg.ai/terms)
- Contact & Support: `service@vyg.ai`
