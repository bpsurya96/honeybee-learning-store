# HoneyBee Learning Store — Environment & Limitations

## 1. Git & Build Baseline

| Item | Value |
|---|---|
| Repository | `https://github.com/bpsurya96/honeybee-learning-store` |
| Local Path | `/home/bpsurya96/projects/honeybee_learning_store` (WSL Ubuntu 24.04) |
| Active Branch | `main` |
| Commit SHA | `8bc6fc1fae07971e3e61644a6f3f9c8107b5efa5` (`profile`) |
| Working Tree (Pre-Audit) | Clean (0 modified or untracked files) |
| Node.js / npm | `v20.20.2` / `10.8.2` (via `~/.nvm/versions/node/v20.20.2/bin`) |
| Supabase CLI | Not installed in WSL |
| Browser Automation | Playwright Chromium `chromium-1248` (`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`) via pre-installed Node Playwright library |
| Local `.env` / `.env.local` | **None present** (only `.env.example` exists) |
| Configured Backend | **`https://ahoxenaspjpnddpnctss.supabase.co`** (project ref `ahoxenaspjpnddpnctss`, hardcoded publishable key in `js/supabase-config.js`) |
| Environment Classification | **PRODUCTION / SINGLE SHARED PROJECT** (no separate local or staging Supabase DB configured) |

*Zero credentials, tokens, `service_role` keys, or real customer PII are stored in any QA report.*

---

## 2. Environment Template Keys (`.env.example` — Redacted)

- Frontend (`PUBLIC_*`): `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_ADMIN_EMAILS`.
- Backend-only Edge Function secrets (not accessible locally): `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ADMIN_ORDER_EMAIL`, `ADMIN_DASHBOARD_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ORDERS_CHAT_ID`, `TELEGRAM_ACTIVITY_CHAT_ID`, `TELEGRAM_CRM_CHAT_ID`, `TELEGRAM_SYSTEM_CHAT_ID`, `TELEGRAM_DAILY_SUMMARY_CHAT_ID`, `TELEGRAM_NOTIFICATIONS_ENABLED`, `TELEGRAM_ACTIVITY_NOTIFICATIONS_ENABLED`, `TELEGRAM_DAILY_SUMMARY_ENABLED`, `TELEGRAM_DAILY_SUMMARY_TIME`, `CRON_SECRET`.

---

## 3. Safety Rules Enforced During Audit

Because `ahoxenaspjpnddpnctss` is the **single production Supabase database**:

1. **Zero database writes** were performed against production (`POST`/`PATCH`/`DELETE`/`PUT` requests to `ahoxenaspjpnddpnctss.supabase.co` were intercepted and fulfilled locally in Playwright, except read-only `validate_coupon` / `get_approved_reviews` / `compute_bundle_discount` / `lookup_bee_points` with dummy values).
2. **Zero test orders** were created in production.
3. **Zero customer, product, order, or historical records** were edited or deleted.
4. **Zero source files, tests, schemas, or migrations** were modified.
5. **Zero third-party notifications** (Resend emails, Telegram messages, FormSubmit) were fired.

---

## 4. Testing Limitations & Blocked Tests

| Area | Status | Reason Blocked / Limitation | Recommended Follow-Up |
|---|---|---|---|
| **Isolated staging/local DB write tests** (`create_store_order` persistence, stock deduction, order cancellation, idempotency replay, concurrent race) | **BLOCKED** | No local Supabase stack (`supabase` CLI not installed) or staging project configured; production writes prohibited. | Spin up a staging Supabase branch/project (or local `supabase start`) and run full transactional write suite. |
| **Google OAuth sign-in & authenticated Customer A vs Customer B isolation** | **BLOCKED** | Requires two real Google test accounts + interactive OAuth consent. | Test on staging with two dedicated QA Google accounts (`qa-a@...`, `qa-b@...`). |
| **Authenticated Profile mobile 30-day lock & Admin CRM ↔ Profile round-trip** | **BLOCKED** | Requires authenticated QA customer + authorized admin session + DB writes. | Execute live after fixing BUG-002, BUG-007, and BUG-009 on staging. |
| **Authenticated Admin CRUD across all 14 modules** (Inventory create/edit/archive/CSV/bulk, Media upload/replace/delete, Orders workflow/invoice/cancel/refund/retry, Production, Procurement, Loyalty, Marketing, Reviews, Finance receipts, Analytics, Content, Settings) | **BLOCKED** (runtime writes) / **COMPLETED** (static code + SQL contract audit + signed-out gate verification) | Requires authorized Google admin/owner session and safe write environment. | Re-run full Playwright authenticated admin suite against staging once P0/P1 bugs are fixed. |
| **Real Edge Function delivery** (Resend email HTML rendering, Telegram Bot delivery, daily-summary cron, FormSubmit guest photo email attachment) | **BLOCKED** | Backend secrets & real mailboxes/chats unavailable; Edge Functions only verified via read-only `OPTIONS` (`HTTP 200`, `CORS=*`) + full source review. | Verify delivery end-to-end on staging with test email/Telegram sandbox chat. |
| **Direct `child-photos` authenticated Storage upload & signed URL download** | **BLOCKED** | Requires signed-in Google user token + write access. (Confirmed public anonymous access returns `HTTP 400 NoSuchBucket`.) | Test on staging with signed-in QA customer + admin account. |
| **Live `customer_reviews` moderation reflection** | **NOT TESTED** | Production currently has `0` approved rows (`get_approved_reviews` returned `[]`). | Submit and approve a test review on staging. |
| **`pg_stat` / existing orphan / duplicate customer row audit in live DB** | **BLOCKED** | `anon` has no read access to `auth.users`, `orders`, `bee_points_customers`, or `customer_profiles` (good for security). | Run read-only SQL diagnostics from Supabase SQL Editor as DB owner. |

> **All static audit findings are separated from runtime-verified findings throughout this report suite.**
