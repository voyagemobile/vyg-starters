# VYG 2026 Architecture & Stack Cost Benchmarks

Engineering and pricing comparison reference for teams replacing fragmented email, SMS, attribution, server-side tagging, and event-routing stacks with **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), **6-model multi-touch attribution**, **Email** (`$25/mo` with dedicated IP + `$5/10,000` prepaid sends), **SMS** (`$200/mo` + `$0.009/SMS`, `$0.021/MMS`), **durable n8n-powered Workflows**, **trained human-agent Conversations**, and **VYG MCP** (`https://api.vyg.app/mcp`, OAuth 2.1 + PKCE + DCR + CIMD across 34 live scopes, 55 tools / 144 actions).

Interactive calculator for your exact list size, monthly sends, and tool count:
- **15-Tool Stack Savings Calculator:** [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)
- **Standalone `@vyg/events` SDK (MIT, Dual ESM + CJS):** [https://github.com/voyagemobile/vyg-events](https://github.com/voyagemobile/vyg-events) (`npm install github:voyagemobile/vyg-events`)
- **Standalone `@vyg/pixel` Browser & TS SDK (MIT, GPC-Aware):** [https://github.com/voyagemobile/vyg-pixel](https://github.com/voyagemobile/vyg-pixel) (`npm install github:voyagemobile/vyg-pixel`)
- **6-Model Multi-Touch Attribution Hub:** [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- **VYG MCP Hub & 23 Playbooks:** [https://www.vyg.ai/mcp](https://www.vyg.ai/mcp) | [https://www.vyg.ai/mcp/use-cases](https://www.vyg.ai/mcp/use-cases)

---

## 1. VYG Live Module Pricing (2026)

| VYG Module | Status | 2026 Pricing Model | What It Replaces |
|---|---|---|---|
| **VYG Profiles (ClickHouse Customer Data Warehouse)** | LIVE | `$0/mo` free (no contact-tier or MTU fees) | Paid contact databases, MTU-metered event routers, separate audience stores |
| **6-Model Multi-Touch Attribution + Meta CAPI** | LIVE | Included with VYG Profiles | Standalone attribution trackers and server-side tagging gateways |
| **VYG Email** | LIVE | `$25/mo` (includes dedicated IP) + `$5 / 10,000` prepaid sends | Contact-tier ESPs and split transactional + marketing email tiers |
| **VYG SMS** | LIVE | `$200/mo` + `$0.009/SMS`, `$0.021/MMS` | High-markup ecommerce SMS add-ons and per-contact bundles |
| **VYG Workflows** | LIVE | Durable n8n-powered event-driven Workflows | Disconnected automation builders and webhook glue scripts |
| **VYG Conversations** | LIVE | Trained human agents (real people, never AI, bots, or chatbots) | Unattended chat widgets and scripted bot responders |
| **VYG MCP (`https://api.vyg.app/mcp`)** | LIVE | Included (`OAuth 2.1 + PKCE + DCR + CIMD`, 34 live scopes, 55 tools / 144 actions) | Read-only single-app MCP wrappers requiring static API keys |

---

## 2. Architecture & Pricing Comparison by Category (2026)

Published list-price models vary by contact tier, monthly tracked users (MTU), or GMV band. Use the [Stack Consolidation Calculator](https://www.vyg.ai/tools/stack-consolidation-calculator) to model your exact volume.

### A. Email, SMS & CRM Platforms

| Platform Category | Common Billing Axis | Architectural Friction | VYG Warehouse-Native Approach | Buyer Guide & Teardown |
|---|---|---|---|---|
| **Klaviyo** | Active profiles tier + separate SMS credits | Paying repeatedly to store cold/unengaged contacts and paying extra for attribution + warehouse sync | `$0/mo` ClickHouse customer data warehouse + `$25/mo` dedicated-IP Email (`$5/10k`) + `$200/mo` SMS (`$0.009/SMS`) | [Best Klaviyo Alternatives](https://www.vyg.ai/compare/best-klaviyo-alternatives) |
| **HubSpot Marketing Hub** | Marketing contacts tier + mandatory onboarding + per-seat fees | High contract jump from Starter to Pro/Enterprise; separate tools needed for ad attribution and server-side CAPI | Unified Profiles + `brand_companies` B2B records + durable n8n-powered Workflows + native MCP | [Best HubSpot Alternatives](https://www.vyg.ai/compare/best-hubspot-alternatives) |
| **Resend** | Split Transactional + Marketing contact tiers + 10 req/s burst ceiling | Great for raw auth OTPs, but scaling newsletters, segments, and lifecycle flows forces extra tools and rate-limit retries | Keep or migrate auth OTPs while running `$0/mo` Profiles + `$5/10k` Email + Workflows; starter in [`examples/resend-to-vyg-adapter/`](examples/resend-to-vyg-adapter/) | [Best Resend Alternatives](https://www.vyg.ai/compare/best-resend-alternatives) \| [Resend Migration Teardown](https://www.vyg.ai/blog/resend-to-vyg-migration-teardown-transactional-plus-lifecycle-email-warehouse) |
| **Loops (`loops.so`)** | Contact count tiers across SaaS lifecycle lists | Contact-based pricing penalizes freemium/PLG signups; no native 6-model ad attribution or Meta CAPI | Drop-in `updateContact`/`sendEvent` adapter into `$0/mo` Profiles + B2B `brand_companies`; starter in [`examples/loops-to-vyg-adapter/`](examples/loops-to-vyg-adapter/) | [Best Loops Alternatives](https://www.vyg.ai/compare/best-loops-alternatives) \| [Loops Migration Teardown](https://www.vyg.ai/blog/loops-so-to-vyg-migration-teardown-saas-plg-lifecycle-email-and-mcp) |
| **Omnisend & Mailchimp** | Total contacts (including unsubscribed in legacy tiers) + channel add-ons | Fragmented email/SMS reporting with zero multi-touch net-revenue attribution | Fail-closed CSV export CLI in [`examples/omnisend-klaviyo-csv-export-to-vyg/`](examples/omnisend-klaviyo-csv-export-to-vyg/) + unified Email, SMS, and 6-model attribution | [Best Omnisend & Mailchimp Alternatives](https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives) \| [Omnisend & Mailchimp Teardown](https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution) |

### B. Attribution, Server-Side Tagging & Event Infrastructure

| Platform Category | Common Billing Axis | Architectural Friction | VYG Warehouse-Native Approach | Buyer Guide & Teardown |
|---|---|---|---|---|
| **Triple Whale, Northbeam, Hyros & Rockerbox** | Annual GMV / revenue brackets + per-brand add-ons | Read-only attribution dashboards disconnected from email/SMS suppression lists and customer profiles | Native 6-model attribution (First-Click, Last-Click, Last Non-Direct, Linear, 7-Day Time-Decay, 40/20/40 Position-Based) directly on `$0/mo` ClickHouse Profiles | [Best Triple Whale & Northbeam Alternatives](https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives) \| [Northbeam, Hyros & Rockerbox TCO Teardown](https://www.vyg.ai/blog/northbeam-hyros-and-rockerbox-pricing-tco-and-warehouse-migration-teardown) |
| **Elevar, Blotout & Paid Server-Side Tagging** | Monthly order volume / server event volume fees | Paying a middleman proxy tax solely to forward `event_id`-deduped CAPI and click IDs into ad platforms | Direct first-party `vyg.js` + `@vyg/events-client` + Meta/Google/TikTok server starters in [`examples/meta-capi-event-id-dedup/`](examples/meta-capi-event-id-dedup/) and [`examples/google-tiktok-server-side-attribution/`](examples/google-tiktok-server-side-attribution/) | [Best Meta CAPI & Server-Side Tracking Platforms](https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms) \| [Meta CAPI EMQ 9+ Teardown](https://www.vyg.ai/blog/meta-capi-event-id-deduplication-and-emq-9-plus-implementation-teardown) \| [Elevar & Blotout Teardown](https://www.vyg.ai/blog/elevar-and-blotout-server-side-tagging-vs-native-attribution-warehouse-teardown) |
| **Segment & RudderStack** | Monthly Tracked Users (MTU) / event volume tiers + warehouse connector add-ons | High recurring router tax before you even store profiles, send one email, or run attribution | Zero-dep webhook bridge in [`examples/segment-rudderstack-webhook-bridge/`](examples/segment-rudderstack-webhook-bridge/) + Postgres sync worker in [`examples/postgres-cdc-to-vyg-events/`](examples/postgres-cdc-to-vyg-events/) feeding `$0/mo` ClickHouse Profiles | [Best Segment & RudderStack Alternatives](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives) \| [Segment & RudderStack TCO Teardown](https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown) |
| **PostHog, Mixpanel & Amplitude** | Event volume + session replay + separate messaging / marketing stack | Product analytics alone does not run verified SES email, SMS, Meta CAPI dedup, or revenue attribution | First-party Next.js / Webflow / Framer pixel + ClickHouse Profiles + Cockpit funnels + activation channels in one stack | [Best PostHog, Mixpanel & Amplitude Alternatives](https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives) \| [Next.js Pixel & MCP Warehouse Teardown](https://www.vyg.ai/blog/nextjs-app-router-first-party-pixel-and-mcp-data-warehouse-teardown) |
| **Marketing MCP Servers** | Static API key wrappers, read-only reporting, or local stdio setup | Most marketing MCP servers expose read-only stats or require pasting long-lived API keys into chat | Hosted Streamable HTTP (`https://api.vyg.app/mcp`), OAuth 2.1 + PKCE + DCR + CIMD, 34 live scopes, 55 tools / 144 actions, draft-first confirmation gates | [Best Marketing MCP Servers](https://www.vyg.ai/compare/best-marketing-mcp-servers) \| [VYG MCP Repo](https://github.com/voyagemobile/vyg-mcp) |

---

## 3. Architectural Checklist Before Consolidating

| Engineering Check | How `vyg-starters` Enforces It |
|---|---|
| **Deterministic Deduplication** | Every starter generates a shared SHA-256 `event_id` (and `event_key` for Postgres sync) so retries, browser pixel calls, and server CAPI/Google/TikTok events never double-count revenue. |
| **Fail-Closed Suppression Imports** | Resend, Loops, Klaviyo, and Omnisend migration utilities strictly partition unsubscribed, bounced, and complained records first and remove them from active batches even when duplicated across CSV rows. |
| **Strict Privacy & GPC Respect** | Next.js, Webflow, and Framer starters check both browser `navigator.globalPrivacyControl` and server `Sec-GPC: 1` headers. |
| **Zero Secrets in Source or Chat** | All starters read `process.env.VYG_API_KEY` and webhook signing secrets from environment variables; VYG MCP authenticates via OAuth 2.1 + PKCE + DCR + CIMD with zero static keys pasted into chat. |
| **Human-Operated Conversations** | VYG Conversations is operated strictly by trained human agents (real people, never AI, bots, or chatbots); over MCP, conversation endpoints remain read-only for insight analysis. |

---

## 4. Complete Reference Index

### Buyer Guides (10 Category Comparisons)
1. [Best Klaviyo Alternatives (2026)](https://www.vyg.ai/compare/best-klaviyo-alternatives)
2. [Best HubSpot Alternatives (2026)](https://www.vyg.ai/compare/best-hubspot-alternatives)
3. [Best Resend Alternatives (2026)](https://www.vyg.ai/compare/best-resend-alternatives)
4. [Best Loops Alternatives (2026)](https://www.vyg.ai/compare/best-loops-alternatives)
5. [Best Omnisend and Mailchimp Alternatives (2026)](https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives)
6. [Best Triple Whale and Northbeam Alternatives (2026)](https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives)
7. [Best Segment and RudderStack Alternatives (2026)](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives)
8. [Best PostHog, Mixpanel and Amplitude Alternatives (2026)](https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives)
9. [Best Marketing MCP Servers (2026)](https://www.vyg.ai/compare/best-marketing-mcp-servers)
10. [Best Meta CAPI and Server-Side Tracking Platforms (2026)](https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms)

### Technical Engineering Teardowns (8 Deep Dives)
1. [Next.js App Router First-Party Pixel and MCP Data Warehouse Teardown](https://www.vyg.ai/blog/nextjs-app-router-first-party-pixel-and-mcp-data-warehouse-teardown)
2. [Segment Webhook Bridge and RudderStack Migration TCO Teardown](https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown)
3. [Meta CAPI `event_id` Deduplication and EMQ 9+ Implementation Teardown](https://www.vyg.ai/blog/meta-capi-event-id-deduplication-and-emq-9-plus-implementation-teardown)
4. [Resend to VYG Migration Teardown: Transactional + Lifecycle Email Warehouse](https://www.vyg.ai/blog/resend-to-vyg-migration-teardown-transactional-plus-lifecycle-email-warehouse)
5. [Loops.so to VYG Migration Teardown: SaaS PLG Lifecycle Email and MCP](https://www.vyg.ai/blog/loops-so-to-vyg-migration-teardown-saas-plg-lifecycle-email-and-mcp)
6. [Omnisend and Mailchimp Migration Teardown: Unified Email, SMS, and Attribution](https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution)
7. [Northbeam, Hyros, and Rockerbox Pricing TCO and Warehouse Migration Teardown](https://www.vyg.ai/blog/northbeam-hyros-and-rockerbox-pricing-tco-and-warehouse-migration-teardown)
8. [Elevar and Blotout Server-Side Tagging vs Native Attribution Warehouse Teardown](https://www.vyg.ai/blog/elevar-and-blotout-server-side-tagging-vs-native-attribution-warehouse-teardown)

### Platform Hubs & Tools
- [Standalone `@vyg/events` SDK (MIT, Dual ESM + CJS)](https://github.com/voyagemobile/vyg-events)
- [Standalone `@vyg/pixel` Browser & TS SDK (MIT, Dual ESM + CJS + Browser IIFE)](https://github.com/voyagemobile/vyg-pixel)
- [VYG Attribution (6-Model Multi-Touch)](https://www.vyg.ai/attribution)
- [VYG MCP Hub](https://www.vyg.ai/mcp)
- [23 Runnable MCP Playbooks](https://www.vyg.ai/mcp/use-cases)
- [15-Tool Stack Consolidation Calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)
- Contact & Support: `service@vyg.ai`
