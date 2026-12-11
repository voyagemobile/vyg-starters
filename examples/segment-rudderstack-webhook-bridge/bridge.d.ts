import type { IncomingMessage, ServerResponse } from "node:http";
import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export interface SegmentBridgeOptions {
  sourceProvider?: "segment" | "rudderstack";
}

export interface SignedVygEventsEnvelope {
  rawBody: string;
  signature: string;
  headers: {
    "Content-Type": "application/json";
    "x-vyg-signature": string;
    "x-vyg-topic": string;
    "x-vyg-event-id": string;
  };
}

export interface SegmentWebhookResult {
  status: number;
  handled: boolean;
  error?: string;
  translatedCount?: number;
  skippedCount?: number;
  accepted?: number;
  rejected?: unknown[];
  signedEnvelope?: SignedVygEventsEnvelope | null;
}

export declare function normalizeSegmentEventName(rawName: string): string;
export declare function signSegmentSha1Payload(rawBody: string | Buffer, secret: string): string;
export declare function verifySegmentWebhookSignature(input: {
  rawBody: string | Buffer;
  headers?: Headers | Record<string, string | string[] | undefined>;
  secret: string;
}): boolean;

export declare function translateSegmentMessageToVygEvent(
  message: Record<string, unknown>,
  options?: SegmentBridgeOptions
): VygEvent | null;

export declare function translateSegmentPayloadToVygEvents(
  payload: Record<string, unknown>,
  options?: SegmentBridgeOptions
): { events: VygEvent[]; skipped: number };

export declare function buildSignedVygEventsEnvelope(input: {
  events: VygEvent[];
  signingSecret: string;
  topic?: string;
}): SignedVygEventsEnvelope;

export declare function handleSegmentRudderstackWebhook(input: {
  rawBody: string | Buffer;
  headers?: Headers | Record<string, string | string[] | undefined>;
  webhookSecret?: string;
  vygSigningSecret?: string;
  sourceProvider?: "segment" | "rudderstack";
  vygClient?: VygEventsClient;
}): Promise<SegmentWebhookResult>;

export declare function createSegmentBridgeHttpHandler(options?: {
  webhookSecret?: string;
  vygSigningSecret?: string;
  sourceProvider?: "segment" | "rudderstack";
  maxBodyBytes?: number;
  vygClient?: VygEventsClient;
}): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
