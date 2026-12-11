export declare const DEFAULT_EVENTS_ENDPOINT: "https://cdp.vyg.app/cdp/events";
export declare const MAX_BATCH_EVENTS: 50;
export declare const MAX_BATCH_BYTES: 262144;
export declare const MAX_IDENTIFIER_LENGTH: 60;
export declare const FORBIDDEN_EVENT_FIELDS: readonly ["scope", "shopDomain", "source"];

export declare class VygValidationError extends Error {
  code: string;
  constructor(message: string, code?: string);
}

export declare class VygHttpError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body?: unknown);
}

export interface VygEvent {
  eventType: string;
  profileId?: string;
  sessionId?: string;
  properties?: Record<string, unknown>;
}

export interface DeterministicEventIdInput {
  namespace?: string;
  eventName: string;
  entityId: string;
  occurredAt?: string | number | Date;
  extra?: string;
}

export interface BatchChunkOptions {
  maxEvents?: number;
  maxBytes?: number;
}

export interface VygBatchResult {
  status: number;
  accepted: number;
  rejected: unknown[];
  body: unknown;
}

export interface VygSendEventsResult {
  batchesSent: number;
  accepted: number;
  rejected: unknown[];
  responses: VygBatchResult[];
}

export interface VygEventsClientConfig {
  apiKey?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}

export interface BuildEventInput {
  eventType: string;
  profileId?: string;
  sessionId?: string;
  properties?: Record<string, unknown>;
  eventId?: string;
  dedupe?: {
    namespace?: string;
    entityId: string;
    occurredAt?: string | number | Date;
    extra?: string;
  };
}

export interface VygEventsClient {
  endpoint: string;
  buildEvent(input: BuildEventInput): VygEvent;
  sendBatch(events: VygEvent[]): Promise<VygBatchResult>;
  sendEvents(events: VygEvent[]): Promise<VygSendEventsResult>;
}

export declare function normalizeIdentifier(raw: string, prefix?: string): string;
export declare function buildDeterministicEventId(input: DeterministicEventIdInput): string;
export declare function validateVygEvent(event: Record<string, unknown>, index?: number): void;
export declare function chunkEventsIntoBatches(events: VygEvent[], options?: BatchChunkOptions): VygEvent[][];
export declare function signWebhookPayload(rawBody: string | Buffer, secret: string, options?: { prefix?: string }): string;
export declare function verifyWebhookSignature(input: {
  rawBody: string | Buffer;
  signature: string;
  secret: string;
}): boolean;
export declare function signStandardWebhook(input: {
  webhookId: string;
  timestampSeconds: number | string;
  rawBody: string | Buffer;
  secret: string;
}): string;
export declare function verifyStandardWebhookSignature(input: {
  webhookId: string;
  timestampSeconds: number | string;
  rawBody: string | Buffer;
  signatureHeader: string;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): boolean;
export declare function createVygEventsClient(config?: VygEventsClientConfig): VygEventsClient;
