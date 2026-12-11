# Postgres Incremental Sync & Outbox Worker to VYG Profiles

Zero-dependency Postgres incremental CDC / transactional outbox worker that transforms `users` and `orders` rows into idempotent `event_key`-deduped **VYG Events API** calls (`POST https://cdp.vyg.app/cdp/events`), feeding **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) and **6-model multi-touch attribution**.

- Segment & RudderStack alternatives: [https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives](https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives)
- PostHog, Mixpanel & Amplitude alternatives: [https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives](https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives)
- Stack consolidation calculator: [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator)

## Two Sync Modes Included

1. **Keyset Incremental Sync (`syncOnce`):** Tracks `(cursor_updated_at, cursor_id)` in `vyg_sync_checkpoints` for both `users` and `orders`. Deduplicates by deterministic `event_key` (`pg:orders:<id>:<status>:<updated_at>`) and advances checkpoints ONLY after VYG accepts the batch with zero rejected events.
2. **Transactional Outbox Drain (`drainOutboxOnce`):** Polls `vyg_outbox_events WHERE dispatched_at IS NULL`, emits deterministic `event_key` + `event_id` batches via `@vyg/events-client`, and marks `dispatched_at = NOW()` atomically after acceptance.

## Usage With Any Postgres Driver (`pg`, Neon, Supabase)

```js
import pg from "pg";
import { createPostgresSyncWorker } from "./worker.mjs";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const worker = createPostgresSyncWorker({ db: pool, batchSize: 50 });

const syncResult = await worker.syncOnce();
const outboxResult = await worker.drainOutboxOnce();
```

Apply [`schema.sql`](schema.sql) once to create `vyg_sync_checkpoints` and `vyg_outbox_events`. Set `VYG_API_KEY` and `DATABASE_URL` in environment variables; never commit credentials.

## Verify Over VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Verify that `profileSynced` and `orderCompleted` rows synced from Postgres are present in VYG Profiles with deduplicated `event_key` properties, and compare attribution across all six models for weekly and monthly lookback windows."
