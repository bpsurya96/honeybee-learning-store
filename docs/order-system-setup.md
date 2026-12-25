# HoneyBee Learning — Telegram Monitoring & Order Notifications Setup

Slack has been completely replaced by a centralized, single-bot, multi-channel **Telegram** monitoring platform backed by Supabase Edge Functions.

## Edge Functions

| Function | Path | Purpose |
|---|---|---|
| `order-notifications` | `/functions/v1/order-notifications` | Resend admin/customer HTML emails, `telegram_orders` alerts, high-value flags, CRM first-time/repeat alerts, email-failure alerts to System channel |
| `telegram-notify` | `/functions/v1/telegram-notify` | Unified allowlisted event router (login, logout, registration, checkout started, order status/payment updates, errors), periodic activity digest, admin test, retry & secret status |
| `daily-summary` | `/functions/v1/daily-summary` | Idempotent daily business report in `Asia/Kolkata` timezone computed from real database records |

Shared helper: `supabase/functions/_shared/telegram.ts`

## 1. Required Supabase Edge Function Secrets

Set these in **Supabase Dashboard → Edge Functions → Secrets** (or via CLI). **Never** place these in frontend JS, `.env.local` public vars, or `store_settings`:

```bash
supabase secrets set \
  RESEND_API_KEY="re_xxxxxxxxxxxxxxxxx" \
  RESEND_FROM_EMAIL="HoneyBee Learning <support@honeybeelearning.co.in>" \
  ADMIN_ORDER_EMAIL="support@honeybeelearning.co.in" \
  ADMIN_DASHBOARD_URL="https://honeybeelearning.co.in/admin/orders" \
  TELEGRAM_BOT_TOKEN="123456789:ABCDEFxxxxxxxxxxxxxxxx" \
  TELEGRAM_ORDERS_CHAT_ID="-100xxxxxxxxxx" \
  TELEGRAM_ACTIVITY_CHAT_ID="-100xxxxxxxxxx" \
  TELEGRAM_CRM_CHAT_ID="-100xxxxxxxxxx" \
  TELEGRAM_SYSTEM_CHAT_ID="-100xxxxxxxxxx" \
  TELEGRAM_DAILY_SUMMARY_CHAT_ID="-100xxxxxxxxxx" \
  CRON_SECRET="your-random-long-cron-secret"
```

### Optional Toggle / Schedule Secrets
```bash
supabase secrets set \
  TELEGRAM_NOTIFICATIONS_ENABLED="true" \
  TELEGRAM_ACTIVITY_NOTIFICATIONS_ENABLED="true" \
  TELEGRAM_DAILY_SUMMARY_ENABLED="true" \
  TELEGRAM_DAILY_SUMMARY_TIME="21:00"
```

## 2. Setting Up Your Telegram Bot & Channels

1. Open `@BotFather` in Telegram → `/newbot` → copy the Bot Token into `TELEGRAM_BOT_TOKEN`.
2. Create 5 private Telegram channels (or groups):
   - **Orders & Sales** → `TELEGRAM_ORDERS_CHAT_ID`
   - **Website Activity & Live Visitors** → `TELEGRAM_ACTIVITY_CHAT_ID`
   - **Customer & CRM Events** → `TELEGRAM_CRM_CHAT_ID`
   - **System Health & Errors** → `TELEGRAM_SYSTEM_CHAT_ID`
   - **Daily Business Summary** → `TELEGRAM_DAILY_SUMMARY_CHAT_ID`
3. Add your bot as an **Administrator** (with Post Messages permission) in each channel.
4. Send a message in each channel, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` (or use `@userinfobot`) to find each numeric chat ID (channels start with `-100`).
5. Set the secrets in Supabase, deploy functions, and test each channel directly inside **`/admin/settings#telegram`**.

> Adding future channels later requires only adding the new channel entry in `store_settings.notification_config.telegram_channels` and setting `TELEGRAM_<CHANNEL>_CHAT_ID` in Edge Function secrets — no core logic change required.

## 3. Deploying Database Migration & Edge Functions

```bash
# 1. Apply forward-only migration
supabase db push

# 2. Deploy Edge Functions
supabase functions deploy order-notifications --no-verify-jwt
supabase functions deploy telegram-notify --no-verify-jwt
supabase functions deploy daily-summary --no-verify-jwt
```

## 4. Automated Scheduling (`pg_cron` + `pg_net`)

See `supabase/sql/telegram_cron_setup.sql` to enable:
- **Daily Business Summary** — idempotent per IST date, checks `telegram_daily_summary_time` in `store_settings`.
- **Daily Website Activity Digest** — once daily at 21:00 IST (`30 15 * * *` UTC, 24-hour window, idempotent per IST date, skips empty days). Real-time `login`/`logout`/`checkout_started` alerts default to `disabled` and can be re-enabled anytime under Event Routing.
- **Retention Cleanup** — weekly `public.cleanup_old_analytics(90)` (never deletes orders, customers, or payments).

## 5. Reliability, Security & Deduplication

- **Order Safety:** Order creation succeeds in Postgres even if Telegram or Resend is unreachable.
- **Deduplication:** `notification_logs` enforces `UNIQUE (order_id, notification_type)`, `telegram_notifications` enforces `dedupe_key UNIQUE`, and `daily_summary_runs` enforces one automatic send per IST date.
- **Retry:** Temporary Telegram errors (`429`, `5xx`, network timeouts) retry up to 3 times with backoff. Admins can retry failed messages in `/admin/orders` and `/admin/settings#telegram`.
- **Privacy:** Sensitive fields (passwords, tokens, API keys, card details) are stripped defensively; emails are masked in Telegram order alerts; customer activity tables remain strictly admin-only via RLS.
