# HoneyBee Learning Store

Personalised kids activity books, reusable wipe-and-learn workbooks, divine bedtime stories, ocean learning kits, and birthday return gifts — built with **Astro 5**, **Supabase PostgreSQL**, **Google OAuth**, and first-party analytics.

## Modular Admin Dashboard

The admin panel lives under independent URLs sharing one layout, design system, and Supabase database:

| Module | URL | Description |
|---|---|---|
| Dashboard | `/admin` | Live KPIs, recent orders/enquiries, traffic & inventory summary |
| CRM | `/admin/crm` | Enquiries, WhatsApp leads, follow-ups, customer directory & history |
| Inventory | `/admin/inventory` | Themes, per-age variants & pricing, categories, legacy collections, stock audit log |
| Orders | `/admin/orders` | Order status lifecycle, fulfilment/tracking, private child photos, audit trail |
| Analytics | `/admin/analytics` | Traffic, acquisition & AI discovery attribution, conversion funnel, top content |
| Reviews | `/admin/reviews` | Moderation, featured testimonials, visibility controls |
| Bee Points | `/admin/loyalty` | Loyalty customer balances, transaction ledger, rules |
| Settings | `/admin/settings` | Store info, WhatsApp config, product defaults, analytics IDs, admin permissions |

## Local Development

```bash
npm install
npm run dev      # Astro dev server (http://localhost:4321)
npm run build    # Static build + asset copy + clean-URL mirrors in dist/
npm run preview  # Preview built dist/
npm run check    # Type/Astro check
```

## Documentation

- [Database & Application Audit](docs/admin-database-audit.md)
- [Modular Admin Architecture](docs/admin-architecture.md)
- [Supabase Schema Reference](docs/supabase-schema.md)
- [Database Migrations & Rollback](docs/database-migrations.md)
- [Admin Testing Checklist](docs/admin-testing.md)
- [Bee Points v1 → v2 Migration Guide](docs/BEE_POINTS_MIGRATION.md)
