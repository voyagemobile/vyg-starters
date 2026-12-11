# Stripe PLG Billing Webhooks to VYG Profiles

Zero-dependency Stripe webhook verifier and event forwarder streaming verified billing state into **VYG Profiles** (`$0/mo` ClickHouse customer data warehouse) so PLG onboarding, trial conversion, seat expansion, and failed-payment dunning Workflows fire on real usage plus real payment status.

Full MCP playbook: [https://www.vyg.ai/mcp/use-cases/stripe-and-saas-plg-lifecycle-via-mcp](https://www.vyg.ai/mcp/use-cases/stripe-and-saas-plg-lifecycle-via-mcp)

## Supported Stripe Events

| Stripe Webhook Event | VYG Profiles Event | Primary Lifecycle Use |
|---|---|---|
| `invoice.payment_failed` | `invoicePaymentFailed` | Start failed-payment dunning Workflow with hosted invoice link and attempt count |
| `invoice.paid` | `invoicePaid` | Real-time dunning exit guard suppressing remaining recovery steps |
| `customer.subscription.updated` | `subscriptionUpdated` | Track plan upgrades, seat expansion, trial status, and cancel-at-period-end |
| `customer.subscription.trial_will_end` | `trialWillEnd` | Trigger personalized PQL trial-conversion sequence |
| `customer.subscription.deleted` | `subscriptionCanceled` | Trigger churn feedback or win-back Workflow |
| `checkout.session.completed` | `checkoutSessionCompleted` | Reconcile self-serve paid revenue against 6-model multi-touch attribution |

## Environment Variables

```bash
STRIPE_WEBHOOK_SECRET=<your-stripe-signing-secret>
VYG_API_KEY=<your-vyg-api-key>
```

## Verify and Draft Workflows via VYG MCP

Connect Claude Code, Cursor, Codex, Claude, or ChatGPT to `https://api.vyg.app/mcp` and ask:

> "Verify Stripe billing events arriving in `data_sources`, configure SaaS Cockpit milestones via `manage_milestones`, build a high-intent PQL segment with `manage_segment`, and draft a paused failed-payment dunning Workflow with `invoicePaid` as the exit guard via `manage_campaign`."
