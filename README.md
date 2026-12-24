# HoneyBee Learning Store

Modern e-commerce storefront and modular admin portal for personalised children's activity books, reusable wipe-and-learn workbooks, Ocean Kits, Divine Stories, and birthday return gifts.

**Customer Journey:** `Homepage (/) → Browse Collections → Product Page (/products/detail.html?slug=… or /products/[slug]) → Cart (/cart.html) → Order Confirmation (/order-confirmation)`

## Architecture

- **Frontend:** Astro 5 (static output) + vanilla JS + CSS design system (`css/storefront-redesign.css`, `css/admin-portal.css`)
- **Database:** Single Supabase PostgreSQL project (`ahoxenaspjpnddpnctss`) with RLS enabled across all tables
- **Order Processing:** Atomic, idempotent, server-priced `public.create_store_order(...)` RPC (generates sequential `HB-YYYYMMDD-0001`)
- **Notifications & Monitoring:** Telegram-first monitoring powered by Supabase Edge Functions (`order-notifications`, `telegram-notify`, `daily-summary`) + shared module `_shared/telegram.ts`, Resend HTML emails, `public.notification_logs`, `public.telegram_notifications`, and `public.daily_summary_runs`
- **Activity Tracking:** Non-blocking first-party session & event tracking extending `public.analytics_sessions` and `public.analytics_events` (anonymous + authenticated `user_id` linking, zero secrets/sensitive data, retention cleanup RPC)

## Key Routes

### Storefront
- `/` — Dynamic homepage (Hero carousel, Featured themes, Collections, Reviews, FAQ)
- `/products.html` — Dynamic unified catalog across all categories
- `/products/detail.html?slug=<slug>` — Universal dynamic product detail & customization page
- `/products/<slug>` — Pre-rendered static product pages
- `/divine-stories.html`, `/ocean-kits.html`, `/return-gifts.html` — Dedicated collection showcases
- `/cart.html` — Full cart, coupon validation, Bee Points redemption & checkout
- `/order-confirmation` — Dedicated confirmation page showing order reference & summary
- `/login.html`, `/profile.html`, `/my-orders.html` — Google OAuth customer account pages
- `/reviews`, `/write-review`, `/bee-points`, `/faq`, `/about`

### Modular Admin Dashboard (`/admin/*`)
| Route | Module |
|---|---|
| `/admin` | Dashboard (orders, paid revenue, popular themes, traffic, inventory, failed alerts) |
| `/admin/orders` | Orders, status/payment updates, internal notes, email & Telegram delivery status + retry |
| `/admin/inventory` | Unified catalog across all 4 categories, variations, stock & audit log |
| `/admin/content` | Homepage hero slides, promo banner, section headers, collection banners |
| `/admin/analytics` | Order funnel, acquisition & AI discovery referrals, top content & devices |
| `/admin/reviews` | Review moderation, featured testimonials, visibility |
| `/admin/crm` | Customer directory & order contacts |
| `/admin/loyalty` | Bee Points balances & transaction ledger |
| `/admin/settings` | Store profile, email & Telegram monitoring, channel routing, daily summary time, delivery log, admin allowlist |

## Local Commands

```bash
npm install
npm run dev      # Dev server (http://localhost:4321)
npm run build    # Static build + asset copy + clean-URL mirrors in dist/
npm run preview  # Preview dist/
npm run check    # Astro/TS check
```

## Documentation

- [Telegram Monitoring & Order Notifications Setup](docs/order-system-setup.md)
- [Dynamic Product Management](docs/dynamic-product-management.md)
- [Supabase Schema](docs/supabase-schema.md)
- [Migrations & Rollback](docs/database-migrations.md)
- [Admin Architecture](docs/admin-architecture.md)
- [Database Audit](docs/admin-database-audit.md)
- [Testing Checklist](docs/admin-testing.md)
