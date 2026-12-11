import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EMAIL_SUPPRESSED_TOKENS = new Set([
  "unsubscribed",
  "never_subscribed",
  "nonsubscribed",
  "non_subscribed",
  "bounced",
  "hard_bounced",
  "soft_bounced",
  "complained",
  "spam_complaint",
  "suppressed",
  "cleaned",
  "false",
  "0",
  "no",
]);

const SMS_CONSENTED_TOKENS = new Set([
  "subscribed",
  "opted_in",
  "true",
  "1",
  "yes",
]);

const SMS_SUPPRESSED_TOKENS = new Set([
  "unsubscribed",
  "opted_out",
  "stop",
  "suppressed",
  "bounced",
  "false",
  "0",
  "no",
]);

/**
 * Zero-dependency RFC 4180 CSV parser supporting UTF-8 BOM, quoted fields,
 * escaped double quotes (""), embedded commas, and CRLF/LF newlines.
 *
 * @param {string} rawText
 * @returns {{ headers: string[], rows: Array<Record<string, string>> }}
 */
export function parseCsv(rawText) {
  const text = String(rawText ?? "").replace(/^\uFEFF/, "");
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  /** @type {string[][]} */
  const matrix = [];
  /** @type {string[]} */
  let currentRow = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(field);
      matrix.push(currentRow);
      currentRow = [];
      field = "";
    } else if (ch === "\n") {
      currentRow.push(field);
      matrix.push(currentRow);
      currentRow = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field);
    matrix.push(currentRow);
  }

  const nonEmpty = matrix.filter((row) => row.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmpty[0].map((h) => h.trim());
  const rows = nonEmpty.slice(1).map((values) => {
    /** @type {Record<string, string>} */
    const record = {};
    for (let idx = 0; idx < headers.length; idx += 1) {
      record[headers[idx]] = (values[idx] ?? "").trim();
    }
    return record;
  });

  return { headers, rows };
}

/**
 * Normalize a phone number strictly into E.164 format (+<country><number>).
 * Never fabricates invalid numbers; rejects numbers outside 8 to 15 digits.
 *
 * @param {string | undefined} rawPhone
 * @param {string} [defaultCountryCode]
 * @returns {{ e164: string | null, valid: boolean, reason: string | null }}
 */
export function normalizePhoneE164(rawPhone, defaultCountryCode = "1") {
  const raw = String(rawPhone ?? "").trim();
  if (!raw) {
    return { e164: null, valid: false, reason: "empty" };
  }
  const hasPlus = raw.startsWith("+");
  const normalizedRaw = raw.startsWith("00") ? `+${raw.slice(2)}` : raw;
  const digits = normalizedRaw.replace(/\D+/g, "");

  if (digits.length === 0) {
    return { e164: null, valid: false, reason: "no_digits" };
  }

  if (hasPlus || raw.startsWith("00")) {
    if (digits.length < 8 || digits.length > 15) {
      return { e164: null, valid: false, reason: "invalid_e164_length" };
    }
    return { e164: `+${digits}`, valid: true, reason: null };
  }

  if (digits.length === 10 && defaultCountryCode) {
    const candidate = `${defaultCountryCode}${digits}`;
    if (candidate.length >= 8 && candidate.length <= 15) {
      return { e164: `+${candidate}`, valid: true, reason: null };
    }
  }

  if (digits.length === 11 && defaultCountryCode === "1" && digits.startsWith("1")) {
    return { e164: `+${digits}`, valid: true, reason: null };
  }

  if (digits.length >= 11 && digits.length <= 15) {
    return { e164: `+${digits}`, valid: true, reason: null };
  }

  return { e164: null, valid: false, reason: "ambiguous_or_short_phone" };
}

/**
 * Auto-detect whether CSV headers come from a Klaviyo or Omnisend contact export.
 *
 * @param {string[]} headers
 * @returns {"klaviyo" | "omnisend" | "generic"}
 */
export function detectExportFormat(headers) {
  const lower = new Set((headers ?? []).map((h) => h.trim().toLowerCase()));
  if (
    lower.has("klaviyo id") ||
    lower.has("email marketing consent") ||
    lower.has("email suppressions") ||
    lower.has("sms marketing consent")
  ) {
    return "klaviyo";
  }
  if (
    lower.has("emailstatus") ||
    lower.has("smsstatus") ||
    lower.has("email status") ||
    lower.has("sms status")
  ) {
    return "omnisend";
  }
  return "generic";
}

/**
 * Read the first non-empty field across candidate case-insensitive column names.
 *
 * @param {Record<string, string>} row
 * @param {string[]} candidates
 * @returns {string}
 */
function pickCol(row, candidates) {
  const lowerMap = new Map();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const name of candidates) {
    const val = lowerMap.get(name.toLowerCase());
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}

/**
 * Determine fail-closed email suppression reason from a Klaviyo or Omnisend CSV row.
 *
 * @param {Record<string, string>} row
 * @returns {string | null}
 */
function resolveEmailSuppressionReason(row) {
  const explicitSuppression = pickCol(row, [
    "Email Suppressions",
    "Suppression Reason",
    "List Suppression",
    "Suppressed",
  ]);
  if (explicitSuppression) {
    const norm = explicitSuppression.toLowerCase();
    if (norm !== "false" && norm !== "0" && norm !== "none" && norm !== "[]") {
      if (norm.includes("bounce")) return "hard_bounce";
      if (norm.includes("spam") || norm.includes("complain")) return "spam_complaint";
      return "unsubscribed";
    }
  }

  const consent = pickCol(row, [
    "Email Marketing Consent",
    "emailStatus",
    "Email Status",
    "email_status",
    "Subscribed",
  ]).toLowerCase();

  if (consent && EMAIL_SUPPRESSED_TOKENS.has(consent)) {
    if (consent.includes("bounce")) return "hard_bounce";
    if (consent.includes("complain") || consent.includes("spam")) return "spam_complaint";
    if (consent === "nonsubscribed" || consent === "non_subscribed" || consent === "never_subscribed") {
      return "non_subscribed";
    }
    return "unsubscribed";
  }

  return null;
}

/**
 * Convert parsed Klaviyo or Omnisend CSV rows into fail-closed VYG profile import batches.
 * Any email or phone marked suppressed/unsubscribed on ANY row is strictly excluded from
 * active consented profiles and placed in the suppression lists to import first.
 *
 * @param {{
 *   csvText: string,
 *   format?: "auto" | "klaviyo" | "omnisend" | "generic",
 *   defaultCountryCode?: string,
 *   batchSize?: number
 * }} input
 */
export function convertCsvExportToVygImport(input) {
  const { headers, rows } = parseCsv(input.csvText);
  const detectedFormat =
    !input.format || input.format === "auto" ? detectExportFormat(headers) : input.format;
  const defaultCountryCode = input.defaultCountryCode ?? "1";
  const batchSize = Math.max(1, Math.min(input.batchSize ?? 500, 1000));

  /** @type {Map<string, { email: string, reason: string, sourceFormat: string }>} */
  const emailSuppressionsMap = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const activeEmailProfilesMap = new Map();
  /** @type {Map<string, { phone: string, reason: string, sourceFormat: string }>} */
  const smsSuppressionsMap = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const smsConsentedProfilesMap = new Map();
  /** @type {Array<{ rowIndex: number, email: string, rawPhone: string, reason: string }>} */
  const validationWarnings = [];

  rows.forEach((row, index) => {
    const email = pickCol(row, ["Email", "email", "Email Address"]).toLowerCase();
    const rawPhone = pickCol(row, ["Phone Number", "Phone", "phone", "SMS Phone"]);
    const firstName = pickCol(row, ["First Name", "firstName", "first_name"]);
    const lastName = pickCol(row, ["Last Name", "lastName", "last_name"]);
    const city = pickCol(row, ["City", "city"]);
    const state = pickCol(row, ["State / Region", "State", "Region", "state"]);
    const country = pickCol(row, ["Country", "country"]);
    const postalCode = pickCol(row, ["Zip Code", "Postal Code", "postalCode", "zip"]);
    const externalId = pickCol(row, ["Klaviyo ID", "External ID", "contactID", "id"]);
    const tagsRaw = pickCol(row, ["Tags", "tags"]);
    const tags = tagsRaw
      ? tagsRaw
          .split(/[|;,]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const phoneResult = rawPhone
      ? normalizePhoneE164(rawPhone, defaultCountryCode)
      : { e164: null, valid: false, reason: null };

    if (rawPhone && !phoneResult.valid) {
      validationWarnings.push({
        rowIndex: index + 2,
        email,
        rawPhone,
        reason: phoneResult.reason ?? "invalid_phone",
      });
    }

    const emailValid = Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    if (email && !emailValid) {
      validationWarnings.push({
        rowIndex: index + 2,
        email,
        rawPhone,
        reason: "invalid_email",
      });
    }

    if (emailValid) {
      const suppressionReason = resolveEmailSuppressionReason(row);
      if (suppressionReason) {
        emailSuppressionsMap.set(email, {
          email,
          reason: suppressionReason,
          sourceFormat: detectedFormat,
        });
        activeEmailProfilesMap.delete(email);
      } else if (!emailSuppressionsMap.has(email)) {
        activeEmailProfilesMap.set(email, {
          email,
          phone: phoneResult.e164,
          first_name: firstName || null,
          last_name: lastName || null,
          city: city || null,
          state: state || null,
          country: country || null,
          postal_code: postalCode || null,
          external_id: externalId || null,
          tags,
          source_platform: detectedFormat,
          email_consent: "subscribed",
        });
      }
    }

    if (phoneResult.valid && phoneResult.e164) {
      const smsStatus = pickCol(row, [
        "SMS Marketing Consent",
        "smsStatus",
        "SMS Status",
        "sms_status",
      ]).toLowerCase();

      if (SMS_SUPPRESSED_TOKENS.has(smsStatus)) {
        smsSuppressionsMap.set(phoneResult.e164, {
          phone: phoneResult.e164,
          reason: smsStatus || "unsubscribed",
          sourceFormat: detectedFormat,
        });
        smsConsentedProfilesMap.delete(phoneResult.e164);
      } else if (SMS_CONSENTED_TOKENS.has(smsStatus) && !smsSuppressionsMap.has(phoneResult.e164)) {
        smsConsentedProfilesMap.set(phoneResult.e164, {
          phone: phoneResult.e164,
          email: emailValid ? email : null,
          first_name: firstName || null,
          last_name: lastName || null,
          source_platform: detectedFormat,
          sms_consent: "subscribed",
        });
      }
    }
  });

  const emailSuppressions = Array.from(emailSuppressionsMap.values());
  const activeEmailProfiles = Array.from(activeEmailProfilesMap.values());
  const smsSuppressions = Array.from(smsSuppressionsMap.values());
  const smsConsentedProfiles = Array.from(smsConsentedProfilesMap.values());

  /**
   * @template T
   * @param {T[]} list
   * @returns {T[][]}
   */
  const chunk = (list) => {
    /** @type {T[][]} */
    const out = [];
    for (let i = 0; i < list.length; i += batchSize) {
      out.push(list.slice(i, i + batchSize));
    }
    return out;
  };

  return {
    format: detectedFormat,
    summary: {
      rowsParsed: rows.length,
      emailSuppressionsCount: emailSuppressions.length,
      activeEmailProfilesCount: activeEmailProfiles.length,
      smsSuppressionsCount: smsSuppressions.length,
      smsConsentedProfilesCount: smsConsentedProfiles.length,
      validationWarningsCount: validationWarnings.length,
    },
    emailSuppressions,
    activeEmailProfiles,
    smsSuppressions,
    smsConsentedProfiles,
    batches: {
      emailSuppressions: chunk(emailSuppressions),
      activeEmailProfiles: chunk(activeEmailProfiles),
      smsSuppressions: chunk(smsSuppressions),
      smsConsentedProfiles: chunk(smsConsentedProfiles),
    },
    validationWarnings,
  };
}

/**
 * CLI entrypoint:
 *   node examples/omnisend-klaviyo-csv-export-to-vyg/convert.mjs \
 *     --input ./contacts.csv --out-dir ./vyg-import --format auto --default-country 1
 *
 * @param {string[]} argv
 */
export function runCli(argv) {
  let inputPath = "";
  let outDir = "";
  /** @type {"auto" | "klaviyo" | "omnisend" | "generic"} */
  let format = "auto";
  let defaultCountryCode = "1";
  let batchSize = 500;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--input" && argv[i + 1]) {
      inputPath = argv[i + 1];
      i += 1;
    } else if (arg === "--out-dir" && argv[i + 1]) {
      outDir = argv[i + 1];
      i += 1;
    } else if (arg === "--format" && argv[i + 1]) {
      format = /** @type {any} */ (argv[i + 1]);
      i += 1;
    } else if (arg === "--default-country" && argv[i + 1]) {
      defaultCountryCode = argv[i + 1];
      i += 1;
    } else if (arg === "--batch-size" && argv[i + 1]) {
      batchSize = Number(argv[i + 1]) || 500;
      i += 1;
    }
  }

  if (!inputPath) {
    throw new Error("Missing required --input <path-to-export.csv> argument");
  }

  const csvText = readFileSync(resolve(inputPath), "utf8");
  const result = convertCsvExportToVygImport({
    csvText,
    format,
    defaultCountryCode,
    batchSize,
  });

  if (outDir) {
    const targetDir = resolve(outDir);
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(
      join(targetDir, "summary.json"),
      `${JSON.stringify({ format: result.format, summary: result.summary, validationWarnings: result.validationWarnings }, null, 2)}\n`
    );
    result.batches.emailSuppressions.forEach((batch, idx) => {
      writeFileSync(
        join(targetDir, `01-email-suppressions-batch-${String(idx + 1).padStart(3, "0")}.json`),
        `${JSON.stringify({ import_order: 1, type: "email_suppressions", records: batch }, null, 2)}\n`
      );
    });
    result.batches.activeEmailProfiles.forEach((batch, idx) => {
      writeFileSync(
        join(targetDir, `02-active-email-profiles-batch-${String(idx + 1).padStart(3, "0")}.json`),
        `${JSON.stringify({ import_order: 2, type: "active_email_profiles", records: batch }, null, 2)}\n`
      );
    });
    result.batches.smsSuppressions.forEach((batch, idx) => {
      writeFileSync(
        join(targetDir, `03-sms-suppressions-batch-${String(idx + 1).padStart(3, "0")}.json`),
        `${JSON.stringify({ import_order: 3, type: "sms_suppressions", records: batch }, null, 2)}\n`
      );
    });
    result.batches.smsConsentedProfiles.forEach((batch, idx) => {
      writeFileSync(
        join(targetDir, `04-sms-consented-profiles-batch-${String(idx + 1).padStart(3, "0")}.json`),
        `${JSON.stringify({ import_order: 4, type: "sms_consented_profiles", records: batch }, null, 2)}\n`
      );
    });
  }

  return result;
}

const isDirectExecution =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const output = runCli(process.argv.slice(2));
  process.stdout.write(`${JSON.stringify(output.summary, null, 2)}\n`);
}
