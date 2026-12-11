import type { VygEvent } from "../../packages/vyg-events-client/index.d.ts";

export interface MetaCapiCustomerInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  externalId?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  fbp?: string;
  fbc?: string;
}

export interface DeduplicatedConversionInput {
  eventName: string;
  orderId: string;
  value: number;
  currency: string;
  eventSourceUrl: string;
  eventTimeUnix?: number;
  contentIds?: string[];
  customer: MetaCapiCustomerInput;
}

export interface DeduplicatedConversionPayloads {
  eventId: string;
  browserPixelPayload: {
    eventName: string;
    params: Record<string, unknown>;
    options: { eventID: string };
  };
  metaCapiEvent: {
    event_name: string;
    event_time: number;
    event_id: string;
    event_source_url: string;
    action_source: "website";
    user_data: Record<string, unknown>;
    custom_data: Record<string, unknown>;
  };
  vygEvent: VygEvent;
}

export declare function sha256Hex(value: string): string;
export declare function normalizeEmail(email: string): string;
export declare function normalizePhoneDigits(phone: string): string;
export declare function normalizeMetaToken(value: string): string;
export declare function generateSharedEventId(input: {
  eventName: string;
  orderId: string;
  occurredAt?: string | number | Date;
  namespace?: string;
}): string;
export declare function buildMetaCapiUserData(input: MetaCapiCustomerInput): Record<string, unknown>;
export declare function buildDeduplicatedConversionPayloads(
  input: DeduplicatedConversionInput
): DeduplicatedConversionPayloads;
