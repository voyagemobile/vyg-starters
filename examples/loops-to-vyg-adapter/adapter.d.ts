import type { VygEventsClient } from "../../packages/vyg-events-client/index.d.ts";

export interface LoopsContactRow {
  email: string;
  userId?: string;
  firstName?: string;
  lastName?: string;
  subscribed?: boolean;
  userGroup?: string;
  plan?: string;
  companyId?: string;
  companyName?: string;
  companyDomain?: string;
  mailingLists?: Record<string, boolean>;
  createdAt?: string;
}

export interface LoopsCompanyRecord {
  companyId: string;
  name: string;
  domain: string;
  memberEmails: string[];
}

export interface LoopsContactPartition {
  suppressions: Array<{ email: string; reason: string }>;
  activeContacts: Record<string, unknown>[];
  companies: LoopsCompanyRecord[];
}

export interface LoopsToVygAdapterConfig {
  vygClient?: VygEventsClient;
  legacyLoopsClient?: {
    updateContact?: (payload: Record<string, unknown>) => Promise<unknown>;
    sendEvent?: (payload: Record<string, unknown>) => Promise<unknown>;
  };
  dualEmit?: boolean;
}

export declare function partitionLoopsContacts(contacts: LoopsContactRow[]): LoopsContactPartition;

export declare function createLoopsToVygAdapter(config?: LoopsToVygAdapterConfig): {
  dualEmit: boolean;
  updateContact(contact: LoopsContactRow & {
    customProperties?: Record<string, unknown>;
    updatedAt?: string | number | Date;
  }): Promise<{
    profileId: string;
    eventId: unknown;
    vygAccepted: number;
    dualEmitted: boolean;
    legacyResult: unknown;
  }>;
  sendEvent(input: {
    email?: string;
    userId?: string;
    eventName: string;
    idempotencyKey?: string;
    eventProperties?: Record<string, unknown>;
    mailingLists?: Record<string, boolean>;
    companyId?: string;
    occurredAt?: string | number | Date;
  }): Promise<{
    profileId: string;
    eventType: string;
    eventId: unknown;
    vygAccepted: number;
    dualEmitted: boolean;
    legacyResult: unknown;
  }>;
  buildMilestoneEventId(eventName: string, workspaceId: string, occurredAt?: string | number | Date): string;
};
