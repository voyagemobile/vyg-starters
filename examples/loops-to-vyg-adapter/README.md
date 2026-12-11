# Loops (`loops.so`) to VYG SaaS Migration Adapter

Drop-in Node.js and TypeScript bridge mapping `loops.updateContact` and `loops.sendEvent` calls straight into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), native **B2B `brand_companies`**, **SaaS Cockpit milestones**, **6-model attribution**, and **`$5/10k` verified SES email** plus multi-channel **Workflows** over VYG MCP (`https://api.vyg.app/mcp`).

- Side-by-side comparison: [https://www.vyg.ai/compare/vyg-vs-loops](https://www.vyg.ai/compare/vyg-vs-loops)
- Full SaaS migration blueprint: [https://www.vyg.ai/integrations/loops-migration-and-saas-email](https://www.vyg.ai/integrations/loops-migration-and-saas-email)
- Stack TCO calculator: [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)

## Zero-Downtime Dual-Emit Migration

Set `dualEmit: true` with your existing Loops client during cutover so every `updateContact` and `sendEvent` call writes to VYG ClickHouse Profiles with deterministic `event_id` deduplication while legacy Loops sequences finish draining. Pause Loops sequences one by one as you activate matching VYG Workflows.

## Fail-Closed Suppressions and B2B Companies

Run `partitionLoopsContacts(contacts)` before importing:

1. `suppressions`: Every `subscribed: false` contact goes into `import_email_contacts` (`import_suppressions`) first.
2. `activeContacts`: Consenting signups enter `$0/mo` ClickHouse Profiles with `userGroup`, `plan`, and `mailingLists` intact.
3. `companies`: Multi-seat workspaces are grouped cleanly for VYG MCP `manage_company` (`upsert`, `link_contact`).

See [`mcp-prompts.md`](mcp-prompts.md) for copy-paste VYG MCP prompts.
