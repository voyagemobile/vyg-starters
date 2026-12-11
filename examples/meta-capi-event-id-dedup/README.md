# Meta Ads CAPI + Browser Pixel `event_id` Deduplication

Shared deterministic `event_id` generator and server-side SHA-256 PII normalizer for clean browser Meta Pixel + server Meta Conversions API (CAPI) deduplication backed by **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) and **6-model multi-touch attribution**.

- 6-model attribution overview: [https://www.vyg.ai/attribution](https://www.vyg.ai/attribution)
- Meta CAPI integration blueprint: [https://www.vyg.ai/integrations/meta-ads-capi-attribution](https://www.vyg.ai/integrations/meta-ads-capi-attribution)

## Why Shared `event_id` Matters

Meta Events Manager deduplicates browser Pixel and server CAPI events received within 48 hours whenever both carry the exact same `event_name` and deterministic `event_id`. Calling `buildDeduplicatedConversionPayloads` produces:

1. `browserPixelPayload`: exact `fbq('track', eventName, params, { eventID })` options.
2. `metaCapiEvent`: normalized and server-side SHA-256 hashed `user_data` (`em`, `ph`, `fn`, `ln`, `ct`, `st`, `zp`, `country`, `external_id`) plus unhashed `_fbp`, `_fbc`, `client_ip_address`, and `client_user_agent` for strong Event Match Quality.
3. `vygEvent`: schema-valid `POST https://cdp.vyg.app/cdp/events` payload reconciling net revenue across all 6 attribution models (First-Click, Last-Click, Last Non-Direct, Linear, 7-Day Time-Decay, 40/20/40 Position-Based).

## Audit Meta ROAS and Suppression Segments via VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Compare Meta attribution across 1d, 7d, 14d, and 30d windows via `get_attribution` and `get_website_breakdown`, and estimate a recent-buyer suppression segment via `segments` so we stop spending retargeting budget on customers who already bought."
