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
- `/reviews`, `/write-review`, `/faq`, `/about`

### Modular Admin Dashboard (`/admin/*`)
Organized into 7 sidebar groups:

| Group | Route | Module |
|---|---|---|
| Business Overview | `/admin` | Dashboard (orders, paid revenue, popular themes, traffic, inventory, alerts) |
| Business Overview | `/admin/analytics` | BI dashboard: date presets, 5-stage funnel, traffic & AI revenue attribution, product & customer analytics |
| Store Management | `/admin/inventory` | Unified catalog across all 4 categories, duplicate/archive, bulk pricing, CSV import, stock & audit log |
| Store Management | `/admin/media` | Supabase Storage Image Library (browse, WebP upload, reference scan, safe orphan cleanup) |
| Operations | `/admin/orders` | Orders, 7-stage workflow, bulk updates, invoice/packing slip, tracking, private costs, email & Telegram retries |
| Operations | `/admin/production` | Production queue (awaiting, in production, QC, packing, completed), staff assignment & audit history |
| Operations | `/admin/procurement` | Raw materials (paper, printing, binding, packaging), suppliers, purchases, consumption & order estimates |
| Customer Management | `/admin/crm` | Customer profiles, CLV/AOV, configurable segmentation, enquiries & follow-up scheduler |
| Marketing | `/admin/marketing` | Coupons, campaigns w/ UTM links, referral codes, abandoned cart recovery & automation rules |
| Marketing | `/admin/loyalty` | Bee Points balances & transaction ledger |
| Marketing | `/admin/reviews` | Review moderation, featured testimonials, visibility |
| Finance | `/admin/finance` | Net Sales / Order Contribution / Operating Profit P&L, cash vs accrual, product profitability, private receipts |
| Configuration | `/admin/content` | Homepage hero slides, promo banner, section headers, collection banners |
| Configuration | `/admin/settings` | Store profile, email & Telegram monitoring, channel routing, daily summary time, delivery log, admin allowlist |

## Local Commands

```bash
npm install
npm run dev      # Dev server (http://localhost:4321)
npm test         # Automated Node unit & security invariant tests
npm run check    # Astro/TS diagnostics (excludes Deno Edge Functions)
npm run build    # Static build + asset copy + clean-URL mirrors in dist/
npm run preview  # Preview dist/
```

## Documentation

- **[Admin Operations Manual (Word `.docx` — Corporate SOPs, Field Reference & Appendices)](docs/HoneyBee_Learning_Admin_Operations_Manual.docx)** — Single consolidated manual for non-technical business operators
- [Implementation Roadmap](docs/IMPLEMENTATION_ROADMAP.md) & [Progress Tracker](docs/IMPLEMENTATION_PROGRESS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema & Migrations](docs/DATABASE.md) | [Migrations & Rollback](docs/database-migrations.md)
- [Security & RLS](docs/SECURITY.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Testing Guide](docs/TESTING.md)
- [Changelog](docs/CHANGELOG.md)
- [Telegram Monitoring & Order Notifications Setup](docs/order-system-setup.md)
- [Dynamic Product Management](docs/dynamic-product-management.md)
