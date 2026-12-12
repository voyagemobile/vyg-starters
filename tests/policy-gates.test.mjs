import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it } from "node:test";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const SKIP_DIRS = new Set([".git", "node_modules", "coverage", "dist", ".next"]);

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) {
      continue;
    }
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe("VYG repository policy and hygiene gates", () => {
  const files = walkFiles(REPO_ROOT);

  it("contains zero em dashes or en dashes across all files", () => {
    const violations = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (text.includes("\u2014") || text.includes("\u2013")) {
        violations.push(relative(REPO_ROOT, file));
      }
    }
    assert.deepEqual(violations, []);
  });

  it("never uses CDP or customer data platform in prose (only technical cdp.vyg.app or /cdp/ paths)", () => {
    const violations = [];
    for (const file of files) {
      const rel = relative(REPO_ROOT, file);
      if (rel === "tests/policy-gates.test.mjs") {
        continue;
      }
      const raw = readFileSync(file, "utf8");
      const scrubbed = raw
        .replace(/https?:\/\/cdp\.vyg\.app\/cdp\/[a-zA-Z0-9._/-]*/g, "")
        .replace(/cdp\.vyg\.app\/cdp\/[a-zA-Z0-9._/-]*/g, "")
        .replace(/\bcdp:read\b/g, "");
      if (/\bCDP\b/i.test(scrubbed) || /customer data platform/i.test(scrubbed)) {
        violations.push(rel);
      }
    }
    assert.deepEqual(violations, []);
  });

  it("never describes VYG Conversations as AI, a bot, a chatbot, or automated", () => {
    const violations = [];
    const forbidden = /\b(?:ai[- ]powered|automated|chatbot|ai)\s+(?:vyg\s+)?conversations\b|\bconversations\s+(?:is|are)\s+(?:an?\s+)?(?:ai|bot|chatbot|automated)\b/i;
    for (const file of files) {
      const rel = relative(REPO_ROOT, file);
      if (rel === "tests/policy-gates.test.mjs") {
        continue;
      }
      const text = readFileSync(file, "utf8");
      if (forbidden.test(text)) {
        violations.push(rel);
      }
    }
    assert.deepEqual(violations, []);
  });

  it("never contains unapproved legacy brand claims", () => {
    const violations = [];
    const forbiddenClaims = [
      /550\+\s*brands/i,
      /\$455M/i,
      /22M\s+conversations/i,
      /pay\s+only\s+on\s+recovered\s+sales/i,
    ];
    for (const file of files) {
      const rel = relative(REPO_ROOT, file);
      if (rel === "tests/policy-gates.test.mjs") {
        continue;
      }
      const text = readFileSync(file, "utf8");
      for (const re of forbiddenClaims) {
        if (re.test(text)) {
          violations.push(`${rel} (${re.source})`);
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  it("contains zero hardcoded secret-like *_key strings with 24+ alphanumeric chars", () => {
    const violations = [];
    const secretLikeKeyProp = /["']?[a-zA-Z0-9_]*_key["']?\s*[:=]\s*["'][A-Za-z0-9_-]{24,}["']/;
    for (const file of files) {
      const rel = relative(REPO_ROOT, file);
      if (rel === "tests/policy-gates.test.mjs") {
        continue;
      }
      const text = readFileSync(file, "utf8");
      if (secretLikeKeyProp.test(text)) {
        violations.push(rel);
      }
    }
    assert.deepEqual(violations, []);
  });

  it("has valid relative import paths across all JS, TS, TSX, and d.ts files", () => {
    const broken = [];
    const importRe = /from\s+["'](\.[^"']+)["']/g;
    for (const file of files) {
      if (!/\.(mjs|js|ts|tsx)$/.test(file)) {
        continue;
      }
      const text = readFileSync(file, "utf8");
      let match;
      while ((match = importRe.exec(text)) !== null) {
        const spec = match[1];
        const base = resolve(dirname(file), spec);
        const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.d.ts`];
        if (!candidates.some((p) => existsSync(p))) {
          broken.push(`${relative(REPO_ROOT, file)} -> ${spec}`);
        }
      }
    }
    assert.deepEqual(broken, []);
  });

  it("cross-links all 10 buyer guides and 8 technical teardowns in BENCHMARKS.md", () => {
    const benchmarks = readFileSync(join(REPO_ROOT, "BENCHMARKS.md"), "utf8");
    const requiredUrls = [
      "https://www.vyg.ai/compare/best-klaviyo-alternatives",
      "https://www.vyg.ai/compare/best-hubspot-alternatives",
      "https://www.vyg.ai/compare/best-resend-alternatives",
      "https://www.vyg.ai/compare/best-loops-alternatives",
      "https://www.vyg.ai/compare/best-omnisend-and-mailchimp-alternatives",
      "https://www.vyg.ai/compare/best-triple-whale-and-northbeam-alternatives",
      "https://www.vyg.ai/compare/best-segment-and-rudderstack-alternatives",
      "https://www.vyg.ai/compare/best-posthog-mixpanel-and-amplitude-alternatives",
      "https://www.vyg.ai/compare/best-marketing-mcp-servers",
      "https://www.vyg.ai/compare/best-meta-capi-and-server-side-tracking-platforms",
      "https://www.vyg.ai/attribution",
      "https://www.vyg.ai/mcp",
      "https://www.vyg.ai/mcp/use-cases",
      "https://www.vyg.ai/tools/stack-consolidation-calculator",
      "https://www.vyg.ai/blog/nextjs-app-router-first-party-pixel-and-mcp-data-warehouse-teardown",
      "https://www.vyg.ai/blog/segment-webhook-bridge-and-rudderstack-migration-tco-teardown",
      "https://www.vyg.ai/blog/meta-capi-event-id-deduplication-and-emq-9-plus-implementation-teardown",
      "https://www.vyg.ai/blog/resend-to-vyg-migration-teardown-transactional-plus-lifecycle-email-warehouse",
      "https://www.vyg.ai/blog/loops-so-to-vyg-migration-teardown-saas-plg-lifecycle-email-and-mcp",
      "https://www.vyg.ai/blog/omnisend-and-mailchimp-migration-teardown-unified-email-sms-and-attribution",
      "https://www.vyg.ai/blog/northbeam-hyros-and-rockerbox-pricing-tco-and-warehouse-migration-teardown",
      "https://www.vyg.ai/blog/elevar-and-blotout-server-side-tagging-vs-native-attribution-warehouse-teardown",
    ];
    for (const url of requiredUrls) {
      assert.ok(benchmarks.includes(url), `BENCHMARKS.md missing required URL: ${url}`);
    }
  });

  it("documents all 10 starters and BENCHMARKS.md in README.md", () => {
    const readme = readFileSync(join(REPO_ROOT, "README.md"), "utf8");
    const requiredPaths = [
      "BENCHMARKS.md",
      "examples/nextjs-pixel-and-events/",
      "examples/webflow-and-framer-pixel-snippet/",
      "examples/segment-rudderstack-webhook-bridge/",
      "examples/google-tiktok-server-side-attribution/",
      "examples/meta-capi-event-id-dedup/",
      "examples/resend-to-vyg-adapter/",
      "examples/loops-to-vyg-adapter/",
      "examples/omnisend-klaviyo-csv-export-to-vyg/",
      "examples/stripe-plg-webhooks/",
      "examples/postgres-cdc-to-vyg-events/",
    ];
    for (const p of requiredPaths) {
      assert.ok(readme.includes(p), `README.md missing starter link: ${p}`);
    }
  });

  it("includes the open 2026 pricing index dataset (14 platforms x 6 list sizes) and cross-links all 17 head-term hubs, tools, and templates", () => {
    const csv = readFileSync(join(REPO_ROOT, "data/2026-email-sms-pricing.csv"), "utf8").trim();
    const lines = csv.split(/\r?\n/);
    assert.equal(lines.length, 85, "Expected header + 84 data rows (14 platforms x 6 list sizes)");

    const platforms = new Set(lines.slice(1).map((line) => line.split(",")[0]));
    assert.equal(platforms.size, 14, "Expected 14 distinct platforms in pricing CSV");

    const pricingDoc = readFileSync(join(REPO_ROOT, "2026-PRICING-INDEX.md"), "utf8");
    const requiredPricingUrls = [
      "https://www.vyg.ai/research/2026-email-and-sms-pricing-index",
      "https://www.vyg.ai/tools/email-and-sms-roi-calculator",
      "https://www.vyg.ai/tools/sms-character-and-cost-counter",
      "https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker",
    ];
    for (const url of requiredPricingUrls) {
      assert.ok(pricingDoc.includes(url), `2026-PRICING-INDEX.md missing URL: ${url}`);
    }

    const readme = readFileSync(join(REPO_ROOT, "README.md"), "utf8");
    const requiredReadmeUrls = [
      "https://www.vyg.ai/email-marketing",
      "https://www.vyg.ai/sms-marketing",
      "https://www.vyg.ai/sms-for-ecommerce",
      "https://www.vyg.ai/sms-for-business",
      "https://www.vyg.ai/email-marketing-for-ecommerce",
      "https://www.vyg.ai/email-marketing-for-saas",
      "https://www.vyg.ai/marketing-automation",
      "https://www.vyg.ai/abandoned-cart-recovery",
      "https://www.vyg.ai/transactional-email",
      "https://www.vyg.ai/transactional-sms",
      "https://www.vyg.ai/rcs-marketing",
      "https://www.vyg.ai/whatsapp-marketing",
      "https://www.vyg.ai/tools/sms-character-and-cost-counter",
      "https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker",
      "https://www.vyg.ai/tools/email-and-sms-roi-calculator",
      "https://www.vyg.ai/templates/sms-marketing",
      "https://www.vyg.ai/templates/email-marketing",
      "https://www.vyg.ai/research/2026-email-and-sms-pricing-index",
    ];
    for (const url of requiredReadmeUrls) {
      assert.ok(readme.includes(url), `README.md missing head-term/tool URL: ${url}`);
    }
  });
});
