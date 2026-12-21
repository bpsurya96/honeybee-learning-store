# HoneyBee Learning — Admin Testing & Acceptance Checklist

## 1. Automated Verification Performed

- **Static Build & Clean URL Mirroring:** `npm run build` (`astro build && node scripts/copy-assets.mjs`) compiles all storefront pages and all 8 `/admin/*` pages, plus copies `css/`, `js/`, `data/`, `images/`, `reviews/`, and generates nested `<route>/index.html` mirrors.
- **Database Migration & Live Schema Verification:** Applied `20261221000003_modular_admin_schema.sql` to `ahoxenaspjpnddpnctss`, verified all 17 public tables have RLS enabled, verified row counts preserved identically across pre-existing tables, and verified all new RPCs exist.
- **Security Checks:** Confirmed zero `service_role` keys in client JS, confirmed admin routes exclude GA4/Meta Pixel/`tracker.js`, confirmed unauthenticated access is rejected by `is_hbl_admin()` and `is_hbl_owner()`, and confirmed child photos remain in private bucket `child-photos`.

## 2. Manual Browser Verification Checklist

### Routing
- [ ] Visit `/admin`, `/admin/crm`, `/admin/inventory`, `/admin/orders`, `/admin/analytics`, `/admin/reviews`, `/admin/loyalty`, `/admin/settings` directly.
- [ ] Refresh browser on each URL and confirm it loads the same module cleanly.
- [ ] Test browser Back / Forward navigation across sidebar links and submenu hashes (`#enquiries`, `#whatsapp`, `#followups`, `#customers`, etc.).
- [ ] Test signed-out access: confirm login gate appears and Google OAuth redirects back to the exact `/admin/*` route requested.
- [ ] Test non-admin Google account: confirm Access Denied gate appears and no admin data loads.

### Business Functionality
- [ ] Storefront `/` guided book selector still loads live themes, age bands, prices, and cart drawer.
- [ ] Return Gift enquiry modal submits FormSubmit email + WhatsApp link **and** creates a `crm_enquiries` record in `/admin/crm`.
- [ ] Editing a theme or variant in `/admin/inventory` reflects immediately on the storefront.
- [ ] Cancelling an order in `/admin/orders` prompts for confirmation, restores stock, and writes to both `order_status_history` and `inventory_adjustments`.
- [ ] Opening a private child photo in `/admin/orders` generates a 5-minute signed URL.
- [ ] Recording a Bee Points transaction in `/admin/loyalty` updates balance and appends an immutable ledger row.
- [ ] Approving / featuring / hiding a review in `/admin/reviews` updates `get_approved_reviews()`.
- [ ] Owner can manage admin accounts in `/admin/settings`; non-owner admin sees read-only list.

### Responsive UI
- [ ] Desktop (1440px+): sidebar sticky, tables readable, drawers aligned.
- [ ] Tablet (768–1024px): grids reflow cleanly, sidebar toggles via hamburger.
- [ ] Mobile (375–430px): mobile drawer navigation works, horizontal table scroll works, forms stack cleanly.
