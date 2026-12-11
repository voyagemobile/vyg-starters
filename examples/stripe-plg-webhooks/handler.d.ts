import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export interface StripeEventEnvelope {
  id: string;
  type: string;
  created?: number;
  data?: {
    object?: Record<string, unknown>;
  };
}

export interface HandleStripePlgWebhookResult {
  status: number;
  handled: boolean;
  error?: string;
  ignoredType?: string;
  eventType?: string;
  eventId?: unknown;
  accepted?: number;
  rejected?: unknown[];
}

export declare function parseStripeSignatureHeader(
  signatureHeader: string
): { timestamp: number; signatures: string[] } | null;

export declare function signStripeWebhookPayload(input: {
  rawBody: string | Buffer;
  secret: string;
  timestampSeconds?: number;
}): string;

export declare function verifyStripeWebhookSignature(input: {
  rawBody: string | Buffer;
  signatureHeader: string;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): boolean;

export declare function mapStripeEventToVygEvent(stripeEvent: StripeEventEnvelope): VygEvent | null;

export declare function handleStripePlgWebhook(input: {
  rawBody: string | Buffer;
  signatureHeader: string;
  stripeWebhookSecret?: string;
  vygClient?: VygEventsClient;
  nowSeconds?: number;
}): Promise<HandleStripePlgWebhookResult>;
