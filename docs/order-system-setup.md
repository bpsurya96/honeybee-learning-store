# HoneyBee Learning — Email & Slack Order Notifications Setup

The Edge Function `order-notifications` is deployed at:
`https://ahoxenaspjpnddpnctss.supabase.co/functions/v1/order-notifications`

Source: `supabase/functions/order-notifications/index.ts`

## 1. Required Supabase Edge Function Secrets

Set these in **Supabase Dashboard → Edge Functions → Secrets** (or via CLI):

```bash
supabase secrets set \
  RESEND_API_KEY="re_xxxxxxxxxxxxxxxxx" \
  RESEND_FROM_EMAIL="HoneyBee Learning <orders@honeybeelearning.co.in>" \
  ADMIN_ORDER_EMAIL="honeybeelearning.co@gmail.com" \
  SLACK_WEBHOOK_URL="https://hooks.slack.com/services/TXXXX/BXXXX/XXXX" \
  ADMIN_DASHBOARD_URL="https://honeybeelearning.co.in/admin/orders"
```

### Getting the keys
1. **Resend (`RESEND_API_KEY`):** Create a Resend account, verify your sending domain (`honeybeelearning.co.in`), and generate a sending API key.
2. **Slack (`SLACK_WEBHOOK_URL`):** Create a Slack App at `https://api.slack.com/apps` → **Incoming Webhooks** → activate → **Add New Webhook to Workspace** → choose channel `#honeybee-orders` → copy the Webhook URL.

> **Security:** Never place `RESEND_API_KEY`, `SLACK_WEBHOOK_URL`, or `SUPABASE_SERVICE_ROLE_KEY` in frontend code or `store_settings`.

## 2. How Delivery & Retries Work

1. When a customer submits an order form on `/products/<slug>`, `public.create_store_order(...)` atomically inserts:
   - `orders` (unique `HB-YYYYMMDD-0001`)
   - `order_items` (price & product snapshot)
   - `order_status_history` (`pending`)
   - **3 outbox rows** in `notification_logs`: `email_admin`, `email_customer`, `slack` (`delivery_status = 'pending'`).
2. The browser calls `/functions/v1/order-notifications` with `{ order_number }`.
3. The Edge Function atomically claims only `pending` rows (`UNIQUE (order_id, notification_type)` prevents duplicate Slack/email messages).
4. If Resend or Slack fails or a secret is missing, the order remains safely saved in `orders` and the row is marked `failed` with the exact `error_message`.
5. Admins can inspect delivery status and click **Retry** (or **Retry All Failed/Pending**) inside `/admin/orders`. Retries require a valid admin JWT and never resend notifications that are already `sent`.

## 3. Redeploying the Edge Function

```bash
supabase functions deploy order-notifications --no-verify-jwt
```
