import type { VygEvent, VygEventsClient } from "../../../packages/vyg-events-client/index.d.ts";

export interface NextjsServerEventInput {
  eventType: string;
  entityId: string;
  email?: string;
  userId?: string;
  pixelClientId?: string;
  sessionId?: string;
  value?: number;
  currency?: string;
  eventId?: string;
  occurredAt?: string | number | Date;
  properties?: Record<string, unknown>;
  gpcActive?: boolean;
}

export interface ForwardNextjsConversionResult {
  forwarded: boolean;
  reason?: "gpc_enabled";
  eventId: string;
  gpcActive: boolean;
  accepted?: number;
  rejected?: unknown[];
}

export declare function isGpcEnabled(
  headers: Headers | Record<string, string | undefined> | undefined
): boolean;

export declare function buildNextjsServerEvent(input: NextjsServerEventInput): {
  event: VygEvent;
  eventId: string;
};

export declare function forwardNextjsConversion(input: {
  payload: NextjsServerEventInput;
  headers?: Headers | Record<string, string | undefined>;
  client?: VygEventsClient;
  suppressOnGpc?: boolean;
}): Promise<ForwardNextjsConversionResult>;
