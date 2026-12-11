import type { IncomingMessage, ServerResponse } from "node:http";
import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export declare const ATTRIBUTION_KEYS: readonly [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
  "wbraid",
  "gbraid",
  "ttclid"
];

export interface WebflowFramerFormInput {
  formName?: string;
  platform?: "webflow" | "framer" | "custom";
  eventType?: string;
  eventId?: string;
  submissionId?: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  pageUrl?: string;
  referrer?: string;
  attribution?: Record<string, unknown>;
  fields?: Record<string, unknown>;
  gpcActive?: boolean;
  occurredAt?: string | number | Date;
}

export interface BuiltFormEvent {
  eventId: string;
  attribution: Record<string, string>;
  event: VygEvent;
}

export interface WebflowFramerProxyResult {
  status: number;
  forwarded: boolean;
  reason?: string;
  eventId?: string;
  attribution?: Record<string, string>;
  gpcActive?: boolean;
  accepted?: number;
  rejected?: unknown[];
  headers: Record<string, string>;
}

export declare function extractAttributionParams(
  source: string | URL | URLSearchParams | Record<string, unknown> | undefined
): Record<string, string>;

export declare function buildWebflowFramerFormEvent(
  input: WebflowFramerFormInput
): BuiltFormEvent;

export declare function handleWebflowFramerProxyRequest(input: {
  body: WebflowFramerFormInput;
  headers?: Headers | Record<string, string | string[] | undefined>;
  allowedOrigins?: string[];
  suppressOnGpc?: boolean;
  vygClient?: VygEventsClient;
}): Promise<WebflowFramerProxyResult>;

export declare function createNodeHttpFormProxyHandler(options?: {
  allowedOrigins?: string[];
  suppressOnGpc?: boolean;
  maxBodyBytes?: number;
  vygClient?: VygEventsClient;
}): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
