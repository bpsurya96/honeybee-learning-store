# 01 — Codebase & Commit Analysis (QA_Audit_V3)

## 1. Repository & Git State Before V3 Changes

- **Repository:** `https://github.com/bpsurya96/honeybee-learning-store`
- **Branch:** `main` (tracking `origin/main`, up to date)
- **HEAD Commit:** `ece2e495e15ef52fe3f16cf287ee3d13aa92326e`
- **Commit Author / Date:** `bpsurya96 <bpsurya96@gmail.com>` · `Fri Jan 1 14:59:41 2027 +0000`
- **Commit Message:** `bug fixes`
- **Commit Size:** `846 files changed, 7697 insertions(+), 3920 deletions(-)`
- **Initial Working Tree:** Clean (`nothing to commit, working tree clean`)

## 2. Recent Commit History (`git log -n 10 --oneline`)

```
ece2e49 bug fixes
4002827 bug fixes
3390185 added admin order, cart changes and invoice
c3898a0 added admin order, cart changes and invoice
e668e77 added admin order, cart changes and invoice
bce4e9b header and product
f853c94 header and product
688e948 adming
10dd4d9 QA report
9247689 Merge pull request #1 from bpsurya96/fix/qa-p0-p1-remediation
```

## 3. V2 Remediation Commit (`ece2e49`) Inventory

Commit `ece2e49` bundled all 10 batches of V2 remediation plus the `docs/QA-Audit_V2/` audit suite:
- **Migrations added:** `20270101000001` through `20270101000011` (11 SQL migrations covering `BUG-001`, `003`, `004`, `005`, `007`, `013`, `019`, `020`, `021`, `022`, `024`, `026`, `027`, `031`, `058`, plus WebP path sync).
- **Edge Functions:** Updated `_shared/telegram.ts`, `daily-summary/index.ts`, `order-notifications/index.ts`, `telegram-notify/index.ts`; added `review-notify/index.ts`.
- **Deleted CSS:** `css/divine-stories.css`, `css/ocean-kits.css`, `css/pages.css` (`73.2 KB`).
- **Media Optimization:** Converted `347` local assets under `images/` to WebP (`295 MB → 35 MB` on disk); backed up originals to gitignored `assets-originals/images/` (`295 MB`).
- **New Test File:** `tests/qa-v2-tier1-fixes.test.mjs` (`447` lines).
- **Configuration:** Added `assets-originals/ ` (note trailing space) to `.gitignore:21`; expanded `astro.config.mjs` `clean-url-dev-middleware`.

## 4. Directory Hygiene & Tooling Notes

- `public/` contains 5 POSIX symlinks: `css -> ../css`, `data -> ../data`, `images -> ../images`, `js -> ../js`, `reviews -> ../reviews`.
- `package.json` scripts: `dev` (`astro dev`), `build` (`astro build && node scripts/copy-assets.mjs`), `preview` (`astro preview`), `check` (`astro check`), `test` (`node --test tests/*.test.mjs`).
- `.github/workflows/ci.yml` executes on `push` (`main`, `feat/**`) and `pull_request` (`main`): `npm ci` → `npm test` → `npm run check` → `npm run build` on `ubuntu-latest` with Node `20`.
- `assets-originals/` exists on the local WSL disk (`295M`), is gitignored by `.gitignore:21`, and is **not** copied by `scripts/copy-assets.mjs` or served at runtime.
