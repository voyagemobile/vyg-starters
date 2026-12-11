# Klaviyo & Omnisend CSV Contact Export to VYG Profile Import CLI

Zero-dependency Node.js CLI and library that parses **Klaviyo** or **Omnisend** CSV exports, normalizes phone numbers strictly to E.164, and batches profiles into fail-closed JSON files ready for **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse), **`$5/10k` Email** (`$25/mo` with dedicated IP), and **SMS** (`$200/mo` + `$0.009/SMS`).

- Klaviyo alternatives guide: [https://www.vyg.ai/compare/best-klaviyo-alternatives](https://www.vyg.ai/compare/best-klaviyo-alternatives)
- Omnisend & Mailchimp alternatives: [https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives](https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives)
- Omnisend & Mailchimp migration teardown: [https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution](https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution)

## Fail-Closed Migration Guarantees

1. **Suppressions Always Win:** If an email appears as `UNSUBSCRIBED`, `NEVER_SUBSCRIBED`, `nonSubscribed`, `bounced`, `complained`, or has any non-empty `Email Suppressions` value on ANY row of the CSV, it is placed into `01-email-suppressions-batch-*.json` and stripped from `02-active-email-profiles-batch-*.json`.
2. **Strict E.164 Phone Normalization:** Normalizes US 10-digit, 11-digit, `00`-prefixed, and `+`-prefixed international numbers cleanly and records malformed numbers in `validationWarnings` instead of fabricating numbers.
3. **Separate SMS Opt-In and Opt-Out Partitioning:** Never upgrades email-only contacts into SMS consent; SMS opt-outs (`UNSUBSCRIBED`, `STOP`, `opted_out`) override any duplicate rows.

## CLI Usage

```bash
node examples/omnisend-klaviyo-csv-export-to-vyg/convert.mjs \
  --input ./klaviyo-export.csv \
  --out-dir ./vyg-import-batches \
  --format auto \
  --default-country 1 \
  --batch-size 500
```

Outputs numbered import files in strict order:
- `01-email-suppressions-batch-001.json` (import FIRST via VYG MCP `import_email_contacts` with `import_suppressions`)
- `02-active-email-profiles-batch-001.json` (import SECOND after suppressions are verified)
- `03-sms-suppressions-batch-001.json`
- `04-sms-consented-profiles-batch-001.json`
- `summary.json`

## Verify Over VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Import our `01-email-suppressions` list fail-closed first, verify zero overlap with `02-active-email-profiles`, inspect our sending domain DNS records with `email_setup`, and draft a paused welcome workflow."
