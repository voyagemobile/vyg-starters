import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export interface PostgresQueryClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface PostgresUserRow {
  id: string | number;
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  plan?: string;
  company_id?: string;
  marketing_opt_in?: boolean;
  created_at?: string | Date;
  updated_at?: string | Date;
}

export interface PostgresOrderRow {
  id: string | number;
  user_id?: string | number;
  email?: string;
  status?: string;
  subtotal_cents?: number;
  discount_cents?: number;
  tax_cents?: number;
  shipping_cents?: number;
  total_cents?: number;
  currency?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  gclid?: string;
  fbclid?: string;
  ttclid?: string;
  created_at?: string | Date;
  updated_at?: string | Date;
}

export interface StreamSyncResult {
  stream: "users" | "orders";
  rowsFetched: number;
  eventsSent: number;
  accepted: number;
  rejected: unknown[];
  checkpointAdvanced: boolean;
  nextCursor: { cursorUpdatedAt: string; cursorId: string };
}

export interface OutboxDrainResult {
  rowsFetched: number;
  accepted: number;
  rejected: unknown[];
  dispatchedKeys: string[];
}

export declare function buildPostgresEventKey(
  table: string,
  rowId: string | number,
  revisionToken: string
): string;

export declare function mapUserRowToVygEvent(
  row: PostgresUserRow
): { eventKey: string; event: VygEvent };

export declare function mapOrderRowToVygEvent(
  row: PostgresOrderRow
): { eventKey: string; event: VygEvent };

export declare function createPostgresSyncWorker(config: {
  db: PostgresQueryClient;
  vygClient?: VygEventsClient;
  batchSize?: number;
  checkpointTable?: string;
  outboxTable?: string;
}): {
  syncStream(streamName: "users" | "orders"): Promise<StreamSyncResult>;
  syncOnce(): Promise<{
    users: StreamSyncResult;
    orders: StreamSyncResult;
    totalAccepted: number;
  }>;
  drainOutboxOnce(): Promise<OutboxDrainResult>;
};
