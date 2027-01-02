# 09 — Security & Accessibility Review (QA_Audit_V3)

## 1. Security Review

### Verified Strong Controls
- **Zero client secrets / `service_role` keys:** Automated test `tests/security-and-migrations.test.mjs` passes (`111/111`).
- **Server-side pricing authority (`BUG-001`, `003`, `004`, `019`, `031`):** `create_store_order` never trusts client `unit_price`, `combo_discount`, `coupon_discount`, or `total_amount`. Variation bypasses (`child_name` with `standard` edition) are blocked.
- **Email verification enforced (`BUG-005`):** `is_auth_email_verified()` checks `auth.users.email_confirmed_at IS NOT NULL`; all Edge Functions enforce `email_confirmed_at`.
- **Unauthenticated Telegram spam blocked (`BUG-006`):** `AUTH_REQUIRED_EVENTS` enforces JWT for `login`, `logout`, `registration`, `profile_updated`.
- **PII minimization:** `get_my_orders()` (`BUG-020`), idempotency ownership guard (`BUG-022`), `maskPhone()` in Telegram messages (`BUG-025`), `signOut()` clearing cached browser PII (`BUG-036`), and CORS origin allowlist (`BUG-059`).
- **XSS / MIME / URL defenses:** `js/product.js` escaping (`BUG-038`), admin receipt MIME allowlist & URL scheme checks (`BUG-044`).

### Open Security Risks Requiring User Approval
1. **No application-level rate limiting (`BUG-022` & `BUG-V3-006` — High/Medium priority):**
   - `supabase/functions/review-notify/index.ts` is unauthenticated and triggers Resend emails directly with zero rate limiting, honeypot, or CAPTCHA.
   - `create_store_order`, `validate_coupon`, `submit_enquiry`, and public `telegram-notify` events lack server-side rate limiting.
2. **Remaining third-party FormSubmit.co endpoints (`BUG-049`):**
   - `js/product.js:827` posts custom bulk enquiries (name, phone, child info) to `formsubmit.co`.
   - `js/cart.js:19` & `src/pages/order-confirmation.astro:173` post order details & guest child photo attachments to `formsubmit.co`.
3. **Unpinned CDN script without SRI (`BUG-060`):**
   - `BaseLayout.astro:116` and `AdminLayout.astro:451` load `@supabase/supabase-js@2` without pinned patch version or `integrity=` hash.
4. **Opt-out bypass on `notifyTelegram()` (`S-02` / `BUG-V3-005`):**
   - Outbound Telegram event calls execute regardless of `isOptedOut()`.

---

## 2. Accessibility Review

### Verified & Fixed in V3
- **Mobile navigation drawer focus management (`BUG-054` — fixed in V3):** Focus moves to `#hbDrawerClose` on open, `Tab`/`Shift+Tab` traps focus inside the drawer, and focus returns to `#hbMenuBtn` on close (verified in Chromium 1260).
- **Single `<h1>` per storefront page (`BUG-053`):** Verified `h1Count: 1` across `/`, `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/return-gifts.html`, `/charts.html`, `/cart.html`, `/login.html`, `/reviews.html`, `/about.html`. *(Note: `/admin.html` has 4 `<h1>` tags across 3 hidden gates + 1 main view.)*
- **Mobile touch targets (`BUG-050`):** Raised from `34px` → `40px` (`#hbMenuBtn`: `40×44`, `#hbAuthLink`: `40×40`, `.hb-cart-btn`: `58×40`). Still `4px` short of strict `44×44` WCAG 2.2 AA target size in one dimension on two buttons.
- **Sticky table readability (`S-03` — fixed in V3):** Opaque `#fff` background on `.rg-table td:first-child` prevents text overlap on horizontal scroll at `375px`.

### Remaining Accessibility Gaps
- Complete ARIA `role="tab"` / `aria-selected` / arrow-key support on `charts.astro`, `divine-stories.astro`, `reviews.astro`, and `admin/loyalty.astro`.
- Add `aria-pressed` / `role="radio"` / `aria-checked` on remaining toggle chips and star-rating widgets.
- Complete `<label for>` audit in `product.astro` and `products/[slug].astro`, and `aria-controls` on `HeroCarousel` tabs.
