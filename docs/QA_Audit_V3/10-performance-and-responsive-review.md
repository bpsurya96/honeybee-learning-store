# 10 — Performance & Responsive Review (QA_Audit_V3)

## 1. Media & Build Size Comparison (`V2 → V3`)

| Metric | QA-Audit V2 | QA_Audit_V3 | Change |
|---|---:|---:|---|
| `images/` directory | `295 MB` (`0` WebP) | **`35 MB`** (`347` WebP, `11` small PNGs + logo) | **-88%** |
| `reviews/` directory | `13 MB` | `13 MB` | unchanged |
| `dist/` total size | `313 MB` | **`53 MB`** | **-83%** |
| Non-ASCII filenames in `images/` & `reviews/` | `7` | **`0`** | **Fixed** |
| Broken local refs (`data/`/`src/`/`js/`/`css/`) | `205/6.png` | **`0`** (`112/4.png` removed in V3) | **Fixed** |
| Unreferenced dead CSS files | `73.2 KB` (3 files) | **`0 KB`** | **Fixed** |
| Total CSS `!important` count | `472` (reported) | **`527`** (measured across 8 files, `296.8 KB`) | Open (`BUG-052`) |

## 2. Measured Uncached Route Transfer & CLS (Chromium `1260`, `1440×900`, External Blocked)

| Route | Requests | Transfer (V2) | Transfer (V3) | CLS (V3) | Status |
|---|---:|---:|---:|---:|---|
| `/` | `37` | `6.65 MB` | **`2.69 MB`** (`2,751 KB`) | **`0.0023`** | Improved (-60%), >1 MB target |
| `/products.html` | `33` | `8.93 MB` | **`2.20 MB`** (`2,251 KB`) | **`0`** | Improved (-75%), >1 MB target |
| `/ocean-kits.html` | `22` | — | **`1.56 MB`** (`1,601 KB`) | **`0`** | >1 MB target |
| `/product.html?id=dino` | `32` | — | **`1.02 MB`** (`1,044 KB`) | **`0.3961`** | **POOR CLS (>0.25) — UNCHANGED** |
| `/return-gifts.html` | `17` | — | **`0.59 MB`** (`607 KB`) | **`0`** | Good |
| `/divine-stories.html` | `18` | — | **`0.56 MB`** (`571 KB`) | **`0.0014`** | Good |
| `/charts.html` | `17` | — | **`0.50 MB`** (`508 KB`) | **`0`** | Good |
| `/cart.html` | `15` | — | **`0.49 MB`** (`498 KB`) | **`0`** | Good |

*(Note: Remaining `11` referenced PNGs under `images/products/` are small `5–101 KB` files: `108/3.png`, `110/4.png`, `111/3.png`, `111/4.png`, `201/8.png`, `201/9.png`, `204/2.png`, `207/3.png`, `210/2.png`, `210/3.png`, `210/4.png`. Two unreferenced files `0/2.jpg` and `2/2.png` also remain.)*

## 3. Responsive Layout Matrix (`320, 375, 430, 768, 1024, 1440 px`)

- **Routes tested (12):** `/`, `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/return-gifts.html`, `/charts.html`, `/cart.html`, `/admin.html`, `/login.html`, `/reviews.html`, `/about.html`.
- **Total viewport checks:** **`12 × 6 = 72`**.
- **Horizontal overflows (`scrollWidth > clientWidth + 1px`):** **`0 / 72`**.

### Before vs After V3 Visual Fixes
| Issue | Before V3 | After V3 (Verified in Chromium `1260`) |
|---|---|---|
| `BUG-050` Header @ `320px` | `"HoneyBee Lear..."` (`sw: 136 > cw: 123`) — [home_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/home_320.png) | **`"HoneyBee Learning"`** (`sw: 116 = cw: 116`, `overflow: 0`) — [postfix_home_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/postfix_home_320.png) |
| `BUG-050` Header @ `375px` | `"HoneyBee Learni..."` — [ocean-kits_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/ocean-kits_375.png) | **`"HoneyBee Learning"`** (`sw: 146 = cw: 146`, `overflow: 0`) — [postfix_home_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/postfix_home_375.png) |
| `BUG-052` Ocean Kits Hero Chips @ `375px` | Overlapping `"OCEAN"` artwork & corner — [ocean-kits_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/ocean-kits_375.png) | Cleanly centered below image (`position: static`) — [postfix_ocean-kits_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/postfix_ocean-kits_375.png) |
| `S-03` Sticky positioning | `.filter-hub` (`-396px`), `.rv-toolbar` (`-309px`) broken | `.filter-hub` stuck at **`66px`**, `.rv-toolbar` stuck at **`64px`** |
| `BUG-051` Admin Login @ `320px` | `"Continue with Google"` wraps to 2 lines — [admin_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ui/admin_320.png) | Minor polish remaining (`BUG-051`) |
