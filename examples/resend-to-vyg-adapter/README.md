# Resend to VYG Migration Adapter

Developer drop-in bridge for teams outgrowing Resend's split Transactional send tiers plus Marketing contact tiers and 10 req/s team rate limit. Wire signup, order, and product events straight into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), **6-model multi-touch attribution**, **Meta CAPI**, and **`$5/10k` verified SES email** managed over VYG MCP (`https://api.vyg.app/mcp`).

- Side-by-side comparison: [https://www.vyg.ai/compare/vyg-vs-resend](https://www.vyg.ai/compare/vyg-vs-resend)
- Full migration blueprint: [https://www.vyg.ai/integrations/resend-migration-and-email-api](https://www.vyg.ai/integrations/resend-migration-and-email-api)
- Stack TCO calculator: [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)

## Two Clean Cutover Modes

1. **Hybrid co-exist (`mode: "hybrid"`):** Keep React Email login OTPs on Resend (`auth.yourdomain.com`) while routing all marketing broadcasts, lifecycle Workflows, ClickHouse warehousing, and 6-model attribution onto VYG (`mail.yourdomain.com`).
2. **Full consolidation (`mode: "vyg-only"`):** Stream every signup, order, and lifecycle event straight into `POST https://cdp.vyg.app/cdp/events` with deterministic `event_id` deduplication and batched delivery (up to 50 events / 256 KB per request).

## Fail-Closed Suppression Hygiene

Use `partitionResendExport(rows)` before importing anything so hard bounces, spam complaints, and unsubscribes always land in VYG's fail-closed `email_suppressions` table via `import_email_contacts` (`import_suppressions`) before consenting subscribers enter Profiles.

See [`mcp-prompts.md`](mcp-prompts.md) for copy-paste VYG MCP prompts.
