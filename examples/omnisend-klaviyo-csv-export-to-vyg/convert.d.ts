export interface ParsedCsv {
  headers: string[];
  rows: Array<Record<string, string>>;
}

export interface NormalizedPhoneResult {
  e164: string | null;
  valid: boolean;
  reason: string | null;
}

export interface VygCsvImportResult {
  format: "klaviyo" | "omnisend" | "generic";
  summary: {
    rowsParsed: number;
    emailSuppressionsCount: number;
    activeEmailProfilesCount: number;
    smsSuppressionsCount: number;
    smsConsentedProfilesCount: number;
    validationWarningsCount: number;
  };
  emailSuppressions: Array<{ email: string; reason: string; sourceFormat: string }>;
  activeEmailProfiles: Array<Record<string, unknown>>;
  smsSuppressions: Array<{ phone: string; reason: string; sourceFormat: string }>;
  smsConsentedProfiles: Array<Record<string, unknown>>;
  batches: {
    emailSuppressions: Array<Array<{ email: string; reason: string; sourceFormat: string }>>;
    activeEmailProfiles: Array<Array<Record<string, unknown>>>;
    smsSuppressions: Array<Array<{ phone: string; reason: string; sourceFormat: string }>>;
    smsConsentedProfiles: Array<Array<Record<string, unknown>>>;
  };
  validationWarnings: Array<{
    rowIndex: number;
    email: string;
    rawPhone: string;
    reason: string;
  }>;
}

export declare function parseCsv(rawText: string): ParsedCsv;
export declare function normalizePhoneE164(
  rawPhone: string | undefined,
  defaultCountryCode?: string
): NormalizedPhoneResult;
export declare function detectExportFormat(headers: string[]): "klaviyo" | "omnisend" | "generic";
export declare function convertCsvExportToVygImport(input: {
  csvText: string;
  format?: "auto" | "klaviyo" | "omnisend" | "generic";
  defaultCountryCode?: string;
  batchSize?: number;
}): VygCsvImportResult;
export declare function runCli(argv: string[]): VygCsvImportResult;
