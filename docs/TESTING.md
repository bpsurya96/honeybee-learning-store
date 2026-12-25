# HoneyBee Learning Store — Testing Guide

## Automated Tests

Run with Node 20+ (uses built-in `node:test`, zero extra dev dependencies):

```bash
npm test
```

Test suites in `tests/`:
- `tests/pricing-and-finance.test.mjs` — Tests `js/catalog-api.js` pricing helpers (`effectivePrice`, `themeMinPrice`, `productHref`), coupon discount caps/minimums, Bee Points redemption capping (`₹0.45/pt`), and profitability math (`Net Sales`, `Order Contribution`, `Operating Profit`).
- `tests/security-and-migrations.test.mjs` — Static security & regression checks across the repo: zero secrets in frontend, zero WhatsApp links, `SET search_path` on all `SECURITY DEFINER` functions, Phase 1 migration invariants, admin `A.getState().user` fix, `#stock` link fix, admin sidebar grouping, and cart Google sign-in enforcement for Bee Points.

## Static Type & Template Check

```bash
npm run check
```

Runs `astro check` across Astro templates, TypeScript, and frontend JS (`supabase/functions` Deno files are excluded via `tsconfig.json`).

## Build Verification

```bash
npm run build
```

Builds static output and runs `scripts/copy-assets.mjs` to copy static folders and generate clean-URL `<route>/index.html` mirrors inside `dist/`.

## Continuous Integration

`.github/workflows/ci.yml` runs on pushes to `main` and `feat/**` and PRs to `main`: `npm ci` → `npm test` → `npm run check` → `npm run build`.
