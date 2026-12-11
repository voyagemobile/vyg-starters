import type { VygEvent, VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export declare const CLICK_ID_KEYS: readonly ["gclid", "wbraid", "gbraid", "ttclid", "fbclid"];
export declare const UTM_KEYS: readonly [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term"
];

export interface ParsedAdClickIds {
  gclid: string | null;
  wbraid: string | null;
  gbraid: string | null;
  ttclid: string | null;
  fbclid: string | null;
  ttp: string | null;
  utms: Record<string, string>;
  primaryChannel: string;
  iosAttClickId: boolean;
}

export interface AttributionLineItem {
  sku: string;
  name?: string;
  quantity: number;
  price: number;
}

export interface PurchaseAttributionInput {
  orderId: string;
  currency?: string;
  subtotal: number;
  discount?: number;
  tax?: number;
  shipping?: number;
  total?: number;
  occurredAt?: string | number | Date;
  eventSourceUrl?: string;
  clickIds: ParsedAdClickIds;
  customer: {
    email?: string;
    phone?: string;
    externalId?: string;
    clientIpAddress?: string;
    clientUserAgent?: string;
    defaultCountryCode?: string;
  };
  items?: AttributionLineItem[];
}

export interface BuiltPurchaseAttribution {
  eventId: string;
  netRevenue: number;
  vygEvent: VygEvent;
  googleEnhancedConversion: Record<string, unknown> | null;
  tiktokEventsApiPayload: Record<string, unknown> | null;
}

export declare function sha256Hex(value: string): string;
export declare function normalizeEmailForHash(email: string): string;
export declare function normalizeE164Phone(phone: string, defaultCountryCode?: string): string;
export declare function extractGclCookieClickId(cookieVal: string | undefined): string;

export declare function parseAdClickIds(input?: {
  url?: string | URL | URLSearchParams;
  cookies?: string | Record<string, string | undefined>;
  stored?: Record<string, string | undefined>;
}): ParsedAdClickIds;

export declare function buildServerSidePurchaseAttribution(
  input: PurchaseAttributionInput
): BuiltPurchaseAttribution;

export declare function forwardAttributedPurchase(
  input: PurchaseAttributionInput & { vygClient?: VygEventsClient }
): Promise<BuiltPurchaseAttribution & { accepted: number; rejected: unknown[] }>;
