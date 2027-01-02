# 03 — CI Failure Root Cause Analysis (Run `53155447636`)

## 1. Failure Summary

- **Commit:** `ece2e495e15ef52fe3f16cf287ee3d13aa92326e` (`bug fixes`)
- **GitHub Actions Run:** `https://github.com/bpsurya96/honeybee-learning-store/actions/runs/53155447636`
- **Workflow:** `.github/workflows/ci.yml` (`npm ci` → `npm test` → `npm run check` → `npm run build` on `ubuntu-latest`)
- **Reported Result:** `103` tests executed · `102` passed · `1` failed
- **Failing Location:** `tests/qa-v2-tier1-fixes.test.mjs:446`

```js
assert.ok(fs.existsSync(path.join(ROOT, "assets-originals/images")));
```

## 2. Root Cause Investigation

| Question | Verified Finding |
|---|---|
| **Why does the test expect this directory?** | During V2 Batch 10 (`BUG-047`), original unoptimized PNG/JPG images (`295 MB`) were backed up locally to `assets-originals/images/` before converting `images/` to WebP (`35 MB`). The test author added an `existsSync` assertion for that backup directory without checking whether it was tracked by Git. |
| **Why did it pass locally and fail in CI?** | `assets-originals/` **exists on the developer's local WSL disk** (`295M`), so `npm test` passed `103/103` locally. However, `.gitignore:21` contains `assets-originals/ ` (with a trailing space; `git check-ignore -v` confirms Git ignores both `assets-originals/` and `assets-originals/images`), so `actions/checkout@v4` in CI never receives the folder. |
| **Does the application need `assets-originals/`?** | **No.** `scripts/copy-assets.mjs` copies only `["css", "js", "data", "images", "reviews"]` and standalone files (`CNAME`, `robots.txt`, `sitemap.xml`, `llms.txt`, `favicon.ico`). Zero application code in `src/`, `js/`, `css/`, `data/`, or `astro.config.mjs` references `assets-originals/`. |
| **Should `assets-originals/` be committed or generated?** | **Neither.** Committing 295 MB of raw unoptimized backups bloats the Git repository unnecessarily. Original backups belong in external archival storage or local dev backups (gitignored). |
| **Is the test or repo config incorrect?** | **The test is incorrect** (asserts presence of a local-only gitignored backup folder). Additionally, `.gitignore:21` had a harmless trailing space (`assets-originals/ `). |
| **Is runtime image delivery affected?** | **No.** Runtime image delivery serves files exclusively from `images/` (copied to `dist/images/`). |
| **Do other tests have the same dependency problem?** | **No.** Audited all `existsSync` calls across `tests/*.test.mjs` (22 matches) — **none** reference `assets-originals/`, `dist/`, `.env`, `node_modules/`, or `supabase/.temp/`. |

## 3. Fix Implemented (No Empty Folder, No Weakened Test)

1. **`tests/qa-v2-tier1-fixes.test.mjs:445-458`:** Replaced the non-portable local-backup assertion with CI-verifiable assertions that directly validate the actual `BUG-047` deliverable:
   - Walk every file/directory under `images/`.
   - Assert every filename is strictly ASCII (`/^[\x00-\x7F]*$/`).
   - Assert WebP assets are committed under `images/`.
   - Assert no `assets-originals` path leaked inside `images/`.
2. **`.gitignore:21`:** Trimmed trailing space (`assets-originals/ ` → `assets-originals/`).

## 4. Verification

- Local `npm test` after fix: **`111 / 111 PASS`** (`EXIT_TEST=0`, `194 ms`).
- Full CI evidence saved in [npm-test-after.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ci/npm-test-after.txt).
- **CI status note:** Changes are local only (not pushed per instructions). GitHub Actions will turn green once pushed to `main` or a PR branch.
