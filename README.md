# HoneyBee Learning Store

Modern, form-driven e-commerce storefront and modular admin portal for personalised children's activity books and reusable wipe-and-learn workbooks.

**Customer Journey:** `Homepage (/) → Browse Themes → Product Page (/products/[slug]) → Customize & Submit Order → Order Confirmation (/order-confirmation)`

## Architecture

- **Frontend:** Astro 5 (static output) + vanilla JS + CSS design system (`css/storefront-redesign.css`, `css/admin-portal.css`)
- **Database:** Single Supabase PostgreSQL project (`ahoxenaspjpnddpnctss`) with RLS on all 17 tables
- **Order Processing:** Atomic, idempotent, server-priced `public.create_store_order(...)` RPC (no online payment in v1; generates sequential `HB-YYYYMMDD-0001`)
- **Notifications:** Deployed Supabase Edge Function `order-notifications` (Resend HTML emails + Slack `#honeybee-orders` webhook) backed by `public.notification_logs` outbox & retry handling

## Key Routes

### Storefront
- `/` — Redesigned homepage (Hero, Popular Themes, Explore Themes, How It Works, Reviews, FAQ)
- `/products/<slug>` — Dynamic product detail & conditional customization/order form (all 20 themes)
- `/order-confirmation` — Dedicated confirmation page showing order reference & summary
- `/reviews`, `/write-review`, `/bee-points`, `/faq`, `/about`

### Modular Admin Dashboard (`/admin/*`)
| Route | Module |
|---|---|
| `/admin` | Dashboard (orders, paid revenue, popular themes, traffic, inventory) |
| `/admin/orders` | Orders, status/payment updates, internal notes, notification status & retry |
| `/admin/inventory` | Themes (incl. Featured toggle), variants & pricing, categories, legacy catalog, stock audit |
| `/admin/analytics` | Form-based order funnel, acquisition & AI discovery referrals, top content |
| `/admin/reviews` | Review moderation, featured testimonials, visibility |
| `/admin/crm` | Customer directory & order contacts |
| `/admin/loyalty` | Bee Points balances & transaction ledger |
| `/admin/settings` | Store profile, notification routing, product/analytics config, admin allowlist |

## Local Commands

```bash
npm install
npm run dev      # Dev server (http://localhost:4321)
npm run build    # Static build + asset copy + clean-URL mirrors in dist/
npm run preview  # Preview dist/
npm run check    # Astro/TS check
```

## Documentation

- [Email & Slack Notification Setup](docs/order-system-setup.md)
- [Database Audit](docs/admin-database-audit.md)
- [Admin Architecture](docs/admin-architecture.md)
- [Supabase Schema](docs/supabase-schema.md)
- [Migrations & Rollback](docs/database-migrations.md)
- [Testing Checklist](docs/admin-testing.md)
