import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export interface ResendExportRow {
  email: string;
  firstName?: string;
  lastName?: string;
  unsubscribed?: boolean;
  bounced?: boolean;
  complained?: boolean;
  status?: string;
  audienceId?: string;
  createdAt?: string;
}

export interface ResendSuppressionRecord {
  email: string;
  reason: string;
  sourceStatus: string;
}

export interface ResendExportPartition {
  suppressions: ResendSuppressionRecord[];
  activeSubscribers: Record<string, unknown>[];
}

export interface ResendWebhookPayload {
  type: string;
  created_at?: string;
  data?: {
    email_id?: string;
    id?: string;
    to?: string[] | string;
    email?: string;
    subject?: string;
    from?: string;
    click?: { link?: string };
    bounce?: { type?: string; message?: string };
  };
}

export interface ResendToVygBridgeConfig {
  vygClient?: VygEventsClient;
  resendSender?: (emailPayload: Record<string, unknown>) => Promise<unknown>;
  mode?: "hybrid" | "vyg-only";
  authSubdomain?: string;
  marketingSubdomain?: string;
}

export declare function partitionResendExport(rows: ResendExportRow[]): ResendExportPartition;
export declare function mapResendWebhookToVygEvent(webhook: ResendWebhookPayload): VygEvent;
export declare function createResendToVygBridge(config?: ResendToVygBridgeConfig): {
  mode: "hybrid" | "vyg-only";
  authSubdomain: string;
  marketingSubdomain: string;
  trackLifecycleEvent(input: {
    eventType: string;
    entityId: string;
    email: string;
    userId?: string;
    occurredAt?: string | number | Date;
    properties?: Record<string, unknown>;
  }): Promise<{
    routedTo: "vyg_profiles";
    eventId: unknown;
    accepted: number;
    rejected: unknown[];
  }>;
  routeMessage(input: {
    category: "auth_otp" | "lifecycle" | "broadcast";
    entityId: string;
    to: string;
    userId?: string;
    eventType?: string;
    subject?: string;
    html?: string;
    properties?: Record<string, unknown>;
  }): Promise<Record<string, unknown>>;
};
