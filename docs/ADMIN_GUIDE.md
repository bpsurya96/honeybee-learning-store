# HoneyBee Learning Store — Admin Guide

Access the Admin Portal at `/admin` using an authorized Google account listed in `public.admin_allowlist`.

## Sidebar Groups

- **Business Overview**
  - **Dashboard (`/admin`):** KPIs, recent orders, popular themes, top sources, inventory alerts.
  - **Analytics (`/admin/analytics`):** Sessions, funnel, acquisition & AI referral breakdown, top content, devices.
- **Store Management**
  - **Products & Stock (`/admin/inventory`):** Manage Theme Based Books, Ocean Kits, Divine Stories, and Return Gifts; duplicate products; archive/restore; bulk pricing; CSV draft import; product & variation stock adjustments; low-stock Telegram alert; audit log.
  - **Image Library (`/admin/media`):** Browse Supabase Storage `product-images`, upload WebP + thumbnails, copy CDN URLs, scan DB references, and safely remove orphaned files.
- **Operations**
  - **Orders (`/admin/orders`):** Filter/search orders, bulk status updates, tracking numbers, estimated dispatch date, cancellation reason, Bee Points awarded, printable invoice & packing slip, private order costs, status email & retries.
  - **Production (`/admin/production`):** Manage production stages (`awaiting`, `in_production`, `quality_check`, `packing`, `completed`, `on_hold`), assign staff, set completion dates, and inspect audit history.
- **Customer Management**
  - **CRM (`/admin/crm`):** Loyalty customer directory and order contacts.
- **Marketing**
  - **Bee Points (`/admin/loyalty`):** Balances, manual ledger transactions, rules.
  - **Reviews (`/admin/reviews`):** Approve/reject/feature parent reviews.
- **Finance**
  - **Finance & Profit (`/admin/finance`):** Private P&L summary, per-order COGS, operating expenses, CSV exports.
- **Configuration**
  - **Website Content (`/admin/content`):** Hero slides, promo banner, section headers, collection banners.
  - **Settings (`/admin/settings`):** Store profile, Telegram channels & event routing, daily summary preview/send, delivery logs, admin allowlist (owners only).
