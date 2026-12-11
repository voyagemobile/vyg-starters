# Resend to VYG MCP Prompts

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` over OAuth 2.1 and run these three prompts in order.

## 1. Read-Only Audit and Cost Comparison

```text
Using VYG MCP (site_scan, email_setup, credits), audit my website tags and sending DNS posture, and model our current Resend Transactional plus Marketing contact spend against VYG Profiles ($0/mo customer data warehouse) plus $5 per 10,000 prepaid emails. Recommend whether to keep Resend strictly on auth.yourdomain.com for React Email OTPs while moving marketing, lifecycle, and attribution to mail.yourdomain.com on VYG.
```

## 2. Fail-Closed Suppression Import and Subdomain Setup

```text
Preview our exported Resend bounces, spam complaints, and unsubscribes via import_email_contacts (preview). Once I confirm, run import_email_contacts (import_suppressions) first so every suppressed address is locked fail-closed before importing consented contacts. Then add mail.yourdomain.com with manage_email_setup (add_domain, recheck_domain) and register our site for vyg.js with manage_data_source.
```

## 3. Template QA and Paused Warm-Up Launch

```text
Once I confirm, upload our compiled React Email HTML via manage_email_template (create), render desktop and mobile proofs with email_templates (render), stage a paused 7-day engaged warm-up broadcast with manage_email_broadcast (create, draft: true), and draft our onboarding workflow via manage_campaign (create). Keep everything paused until I explicitly confirm live activation.
```
