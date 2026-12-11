import {
  buildDeterministicEventId,
  createVygEventsClient,
  normalizeIdentifier,
} from "../../packages/vyg-events-client/index.mjs";

export const ATTRIBUTION_KEYS = Object.freeze([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
  "wbraid",
  "gbraid",
  "ttclid",
]);

const MAX_PARAM_LENGTH = 512;

/**
 * Read a header value case-insensitively from Fetch Headers or a plain Node header object.
 *
 * @param {Headers | Record<string, string | string[] | undefined> | undefined} headers
 * @param {string} name
 * @returns {string}
 */
function readHeader(headers, name) {
  if (!headers) {
    return "";
  }
  if (typeof headers.get === "function") {
    return String(headers.get(name) ?? "").trim();
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] ?? "").trim() : String(v ?? "").trim();
    }
  }
  return "";
}

/**
 * Extract UTM parameters and paid-media click IDs (fbclid, gclid, wbraid, gbraid, ttclid)
 * from a URL string, URLSearchParams, or plain attribution object.
 *
 * @param {string | URL | URLSearchParams | Record<string, unknown> | undefined} source
 * @returns {Record<string, string>}
 */
export function extractAttributionParams(source) {
  /** @type {Record<string, string>} */
  const extracted = {};
  if (!source) {
    return extracted;
  }

  /** @type {URLSearchParams | null} */
  let searchParams = null;
  if (source instanceof URL) {
    searchParams = source.searchParams;
  } else if (source instanceof URLSearchParams) {
    searchParams = source;
  } else if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) {
      return extracted;
    }
    try {
      const parsed = trimmed.includes("://")
        ? new URL(trimmed)
        : new URL(trimmed.startsWith("?") ? `https://example.invalid/${trimmed}` : `https://example.invalid/?${trimmed}`);
      searchParams = parsed.searchParams;
    } catch {
      return extracted;
    }
  }

  if (searchParams) {
    for (const key of ATTRIBUTION_KEYS) {
      const value = searchParams.get(key);
      if (value && value.trim().length > 0 && value.trim().length <= MAX_PARAM_LENGTH) {
        extracted[key] = value.trim();
      }
    }
    return extracted;
  }

  if (typeof source === "object") {
    for (const key of ATTRIBUTION_KEYS) {
      const raw = /** @type {Record<string, unknown>} */ (source)[key];
      if (typeof raw === "string") {
        const cleaned = raw.trim();
        if (cleaned.length > 0 && cleaned.length <= MAX_PARAM_LENGTH) {
          extracted[key] = cleaned;
        }
      }
    }
  }

  return extracted;
}

/**
 * Build a schema-valid VYG Profiles server event from a Webflow or Framer form submission
 * while merging URL query parameters with persisted session attribution parameters.
 *
 * @param {{
 *   formName?: string,
 *   platform?: "webflow" | "framer" | "custom",
 *   eventType?: string,
 *   eventId?: string,
 *   submissionId?: string,
 *   email?: string,
 *   phone?: string,
 *   firstName?: string,
 *   lastName?: string,
 *   company?: string,
 *   pageUrl?: string,
 *   referrer?: string,
 *   attribution?: Record<string, unknown>,
 *   fields?: Record<string, unknown>,
 *   gpcActive?: boolean,
 *   occurredAt?: string | number | Date
 * }} input
 */
export function buildWebflowFramerFormEvent(input) {
  const email = String(input?.email ?? "").trim().toLowerCase();
  const phone = String(input?.phone ?? "").trim();
  const formName = String(input?.formName ?? "website_form").trim() || "website_form";
  const platform = input?.platform ?? "webflow";
  const eventType = String(input?.eventType ?? "formSubmitted").trim() || "formSubmitted";

  const urlAttribution = extractAttributionParams(input?.pageUrl);
  const storedAttribution = extractAttributionParams(input?.attribution);
  const mergedAttribution = { ...storedAttribution, ...urlAttribution };

  const entityId = String(
    input?.submissionId ||
      input?.eventId ||
      `${formName}_${email || phone || "anonymous"}`
  );
  const eventId =
    typeof input?.eventId === "string" && input.eventId.trim().length >= 8
      ? input.eventId.trim()
      : buildDeterministicEventId({
          namespace: platform,
          eventName: eventType,
          entityId,
          occurredAt: input?.occurredAt,
        });

  const profileSource = email || phone || entityId;
  const profileId = normalizeIdentifier(profileSource, email ? "email" : "lead");

  /** @type {Record<string, unknown>} */
  const properties = {
    ...(input?.fields ?? {}),
    ...mergedAttribution,
    event_id: eventId,
    form_name: formName,
    site_platform: platform,
    page_url: input?.pageUrl ? String(input.pageUrl).trim() : null,
    referrer: input?.referrer ? String(input.referrer).trim() : null,
    gpc_respected: Boolean(input?.gpcActive),
  };

  if (email) {
    properties.email = email;
  }
  if (phone) {
    properties.phone = phone;
  }
  if (input?.firstName) {
    properties.first_name = String(input.firstName).trim();
  }
  if (input?.lastName) {
    properties.last_name = String(input.lastName).trim();
  }
  if (input?.company) {
    properties.company = String(input.company).trim();
  }

  return {
    eventId,
    attribution: mergedAttribution,
    event: {
      eventType,
      profileId,
      properties,
    },
  };
}

/**
 * Server-side form proxy handler for Webflow and Framer custom-code form captures.
 * Validates CORS allowlists, honors Sec-GPC: 1, rejects empty bot probes, and forwards
 * attributed form submissions to POST https://cdp.vyg.app/cdp/events.
 *
 * @param {{
 *   body: Parameters<typeof buildWebflowFramerFormEvent>[0],
 *   headers?: Headers | Record<string, string | string[] | undefined>,
 *   allowedOrigins?: string[],
 *   suppressOnGpc?: boolean,
 *   vygClient?: ReturnType<typeof createVygEventsClient>
 * }} input
 */
export async function handleWebflowFramerProxyRequest(input) {
  const origin = readHeader(input.headers, "origin");
  /** @type {Record<string, string>} */
  const responseHeaders = { "Content-Type": "application/json" };

  if (Array.isArray(input.allowedOrigins) && input.allowedOrigins.length > 0) {
    const normalizedAllowlist = input.allowedOrigins.map((o) => o.trim().toLowerCase());
    if (!origin || !normalizedAllowlist.includes(origin.toLowerCase())) {
      return {
        status: 403,
        forwarded: false,
        reason: "origin_not_allowed",
        headers: responseHeaders,
      };
    }
    responseHeaders["Access-Control-Allow-Origin"] = origin;
    responseHeaders.Vary = "Origin";
  } else if (origin) {
    responseHeaders["Access-Control-Allow-Origin"] = origin;
    responseHeaders.Vary = "Origin";
  }

  const gpcActive = readHeader(input.headers, "sec-gpc") === "1";
  if (gpcActive && input.suppressOnGpc) {
    return {
      status: 204,
      forwarded: false,
      reason: "gpc_enabled",
      gpcActive: true,
      headers: responseHeaders,
    };
  }

  const body = input.body ?? {};
  const hasContact =
    Boolean(String(body.email ?? "").trim()) ||
    Boolean(String(body.phone ?? "").trim()) ||
    Boolean(String(body.submissionId ?? "").trim());
  if (!hasContact) {
    return {
      status: 400,
      forwarded: false,
      reason: "missing_contact_identifier",
      headers: responseHeaders,
    };
  }

  const built = buildWebflowFramerFormEvent({ ...body, gpcActive });
  const client = input.vygClient ?? createVygEventsClient();
  const result = await client.sendEvents([built.event]);

  return {
    status: 202,
    forwarded: true,
    eventId: built.eventId,
    attribution: built.attribution,
    gpcActive,
    accepted: result.accepted,
    rejected: result.rejected,
    headers: responseHeaders,
  };
}

/**
 * Create a zero-dependency Node http.createServer request listener for /api/vyg-form-proxy.
 *
 * @param {{
 *   allowedOrigins?: string[],
 *   suppressOnGpc?: boolean,
 *   maxBodyBytes?: number,
 *   vygClient?: ReturnType<typeof createVygEventsClient>
 * }} [options]
 */
export function createNodeHttpFormProxyHandler(options = {}) {
  const maxBodyBytes = options.maxBodyBytes ?? 64 * 1024;

  /**
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   */
  return async function handleHttpRequest(req, res) {
    const origin = readHeader(req.headers, "origin");
    if (req.method === "OPTIONS") {
      const headers = {
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      };
      if (origin && (!options.allowedOrigins || options.allowedOrigins.includes(origin))) {
        headers["Access-Control-Allow-Origin"] = origin;
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    /** @type {Buffer[]} */
    const chunks = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBodyBytes) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "payload_too_large" }));
        return;
      }
      chunks.push(buf);
    }

    let parsed;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_json" }));
      return;
    }

    const result = await handleWebflowFramerProxyRequest({
      body: parsed,
      headers: req.headers,
      allowedOrigins: options.allowedOrigins,
      suppressOnGpc: options.suppressOnGpc,
      vygClient: options.vygClient,
    });

    res.writeHead(result.status, result.headers);
    if (result.status === 204) {
      res.end();
      return;
    }
    res.end(JSON.stringify(result));
  };
}
