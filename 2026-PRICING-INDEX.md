# 2026 Email and SMS Pricing Index (Open Dataset)

Open benchmark comparing **14 email and SMS marketing platforms** across **6 contact list sizes** (`10k`, `25k`, `50k`, `100k`, `250k`, and `500k` contacts). All competitor figures are **published 2026 list pricing estimates** compiled for apples-to-apples total cost modeling and released under **MIT / CC-BY-4.0**.

- **Canonical Web Index & Interactive Explorer:** [https://www.vyg.ai/research/2026-email-and-sms-pricing-index](https://www.vyg.ai/research/2026-email-and-sms-pricing-index)
- **Machine-Readable CSV Dataset (14 platforms x 6 list sizes):** [`data/2026-email-sms-pricing.csv`](data/2026-email-sms-pricing.csv)
- **Architecture & 15-Tool Stack Benchmarks:** [`BENCHMARKS.md`](BENCHMARKS.md)

---

## Executive Summary

Most legacy email and SMS vendors price on **stored contact tiers** rather than actual messages sent. As a brand scales past 25k to 100k contacts, storing unengaged or seasonal profiles becomes the largest line item on the monthly invoice, before paying again for dedicated IPs, SMS credits, server-side tracking, or attribution.

**VYG prepaid pricing** decouples storage from message delivery:

- **VYG Profiles (ClickHouse customer data warehouse):** `$0/mo` free (zero contact-tier or MTU fees, with 6-model multi-touch attribution and Meta CAPI included)
- **VYG Email:** `$25/mo` (includes dedicated IP) + `$5 / 10,000` prepaid sends
- **VYG SMS:** `$200/mo` + `$0.009/segment` (`$0.021/MMS`)
- **VYG Workflows:** Durable n8n-powered event-driven automations
- **VYG Conversations:** Operated exclusively by trained human agents (real people in the loop, never AI, bots, or chatbots)

### Standardized Workload Assumptions

To compare contact-tier platforms against send-volume platforms fairly across all 6 tiers:

- **Monthly email volume:** `8` emails per contact per month (`80k` at 10k contacts up to `4,000k` at 500k contacts)
- **Monthly SMS volume:** `25%` of total contacts opted in to SMS, receiving `2` SMS segments per month (`0.5` segments per total contact: `5,000` segments at 10k contacts up to `250,000` segments at 500k contacts)
- **List pricing basis:** Published 2026 monthly list pricing estimates in USD before custom annual enterprise negotiation, onboarding fees, or add-on attribution/warehouse tools

---

## 1. Combined Email + SMS Monthly Cost (USD/mo)

Compares platforms offering both Email and SMS natively (8 platforms).

| Platform | 10k Contacts | 25k Contacts | 50k Contacts | 100k Contacts | 250k Contacts | 500k Contacts | Dedicated IP Incl. |
|---|---:|---:|---:|---:|---:|---:|:---:|
| **VYG (Prepaid)** | **$310.00** | **$437.50** | **$650.00** | **$1,075.00** | **$2,350.00** | **$4,475.00** | Yes |
| **Brevo** | $124.00 | $306.50 | $604.00 | $1,149.00 | $2,725.00 | $5,200.00 | No |
| **Customer.io** | $205.00 | $487.50 | $1,025.00 | $1,900.00 | $3,975.00 | $7,250.00 | No |
| **Mailchimp** | $230.00 | $535.00 | $940.00 | $1,650.00 | $3,950.00 | $7,600.00 | No |
| **Klaviyo** | $210.00 | $545.00 | $1,005.00 | $1,920.00 | $4,200.00 | $7,700.00 | No |
| **Omnisend** | $186.00 | $468.50 | $927.00 | $1,804.00 | $4,175.00 | $8,050.00 | No |
| **ActiveCampaign** | $480.00 | $887.50 | $1,495.00 | $2,600.00 | $5,650.00 | $10,450.00 | No |
| **HubSpot** | $1,490.00 | $2,277.50 | $3,340.00 | $5,425.00 | $8,750.00 | $14,325.00 | No |

---

## 2. Email-Only Monthly Cost (USD/mo)

Compares all 10 platforms with published Email tiers (`8` emails per contact per month).

| Platform | 10k (80k sends) | 25k (200k sends) | 50k (400k sends) | 100k (800k sends) | 250k (2M sends) | 500k (4M sends) |
|---|---:|---:|---:|---:|---:|---:|
| **VYG Email** | **$65.00** | **$125.00** | **$225.00** | **$425.00** | **$1,025.00** | **$2,025.00** |
| **Brevo** | $69.00 | $169.00 | $329.00 | $599.00 | $1,350.00 | $2,450.00 |
| **Mailchimp** | $135.00 | $310.00 | $500.00 | $800.00 | $1,900.00 | $3,600.00 |
| **Resend** | $130.00 | $290.00 | $520.00 | $950.00 | $2,200.00 | $4,100.00 |
| **Omnisend** | $111.00 | $281.00 | $552.00 | $1,054.00 | $2,300.00 | $4,300.00 |
| **Loops** | $149.00 | $349.00 | $649.00 | $1,199.00 | $2,499.00 | $4,499.00 |
| **Customer.io** | $150.00 | $350.00 | $750.00 | $1,350.00 | $2,600.00 | $4,500.00 |
| **Klaviyo** | $150.00 | $400.00 | $720.00 | $1,380.00 | $2,900.00 | $5,200.00 |
| **ActiveCampaign** | $375.00 | $625.00 | $995.00 | $1,650.00 | $3,400.00 | $6,200.00 |
| **HubSpot** | $1,340.00 | $2,015.00 | $2,890.00 | $4,600.00 | $6,800.00 | $10,500.00 |

---

## 3. SMS-Only Monthly Cost (USD/mo)

Compares all 12 platforms offering US SMS marketing or business SMS (`5k` to `250k` monthly segments).

| Platform | 5k Segments | 12.5k Segments | 25k Segments | 50k Segments | 125k Segments | 250k Segments |
|---|---:|---:|---:|---:|---:|---:|
| **VYG SMS** | **$245.00** | **$312.50** | **$425.00** | **$650.00** | **$1,325.00** | **$2,450.00** |
| **Klaviyo SMS** | $60.00 | $145.00 | $285.00 | $540.00 | $1,300.00 | $2,500.00 |
| **Brevo SMS** | $55.00 | $137.50 | $275.00 | $550.00 | $1,375.00 | $2,750.00 |
| **Customer.io (Twilio)** | $55.00 | $137.50 | $275.00 | $550.00 | $1,375.00 | $2,750.00 |
| **Postscript** | $160.00 | $250.00 | $400.00 | $1,000.00 | $1,750.00 | $3,000.00 |
| **Attentive** | $375.00 | $487.50 | $675.00 | $1,025.00 | $2,050.00 | $3,550.00 |
| **Omnisend SMS** | $75.00 | $187.50 | $375.00 | $750.00 | $1,875.00 | $3,750.00 |
| **HubSpot SMS** | $150.00 | $262.50 | $450.00 | $825.00 | $1,950.00 | $3,825.00 |
| **Mailchimp SMS** | $95.00 | $225.00 | $440.00 | $850.00 | $2,050.00 | $4,000.00 |
| **ActiveCampaign SMS** | $105.00 | $262.50 | $500.00 | $950.00 | $2,250.00 | $4,250.00 |
| **SimpleTexting** | $160.00 | $350.00 | $650.00 | $1,190.00 | $2,750.00 | $5,000.00 |
| **SlickText** | $189.00 | $410.00 | $750.00 | $1,390.00 | $3,100.00 | $5,500.00 |

---

## Run Your Exact Numbers With VYG's Free Interactive Calculators

Because send cadence, GSM-7 vs UCS-2 emoji encoding, carrier surcharges, and compliance windows change real monthly spend, use these free interactive tools to model your exact program:

1. **Email & SMS ROI Calculator:** Model your exact list size, monthly email sends, SMS segments, conversion rate, and average order value side by side against VYG prepaid pricing at [https://www.vyg.ai/tools/email-and-sms-roi-calculator](https://www.vyg.ai/tools/email-and-sms-roi-calculator).
2. **SMS Character & Cost Counter:** Paste your exact SMS copy to check GSM-7 (160/153-char) vs UCS-2/emoji (70/67-char) segment splits and instant prepaid send cost before launching at [https://www.vyg.ai/tools/sms-character-and-cost-counter](https://www.vyg.ai/tools/sms-character-and-cost-counter).
3. **SMS Compliance & Quiet Hours Checker:** Validate TCPA quiet hours, state-level mini-TCPA windows (including Florida, Oklahoma, and Washington), and required opt-out wording by recipient timezone at [https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker](https://www.vyg.ai/tools/sms-compliance-and-quiet-hours-checker).
4. **15-Tool Stack Consolidation Calculator:** Compare total monthly cost when replacing separate email, SMS, attribution, server-side tracking, and event routing vendors at [https://www.vyg.ai/tools/stack-consolidation-calculator](https://www.vyg.ai/tools/stack-consolidation-calculator).

## License and Attribution

The CSV dataset in [`data/2026-email-sms-pricing.csv`](data/2026-email-sms-pricing.csv) and this summary are dual-licensed under **MIT** and **CC-BY-4.0**. If you republish or cite figures in benchmarks, blog posts, or internal models, link to [https://www.vyg.ai/research/2026-email-and-sms-pricing-index](https://www.vyg.ai/research/2026-email-and-sms-pricing-index).
