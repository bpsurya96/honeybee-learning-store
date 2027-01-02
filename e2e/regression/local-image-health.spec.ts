import { test, expect, SUPABASE_HOST, SUPABASE_URL } from '../fixtures/safety-guard';

/**
 * Phase 3 Stage 4 — Strictly Local, Offline Product Image Health QA
 *
 * • Keeps the immutable `safetyGuard` fixture active and unmodified.
 * • Registers a test-local route interceptor BEFORE navigation that blocks
 *   100% of `*.supabase.co` requests (REST, RPC, Auth, Edge Functions, Storage)
 *   so ZERO live requests reach the shared production Supabase project.
 * • Collects aggregate numeric counts ONLY — never logs image URLs, product
 *   names, customer data, or database rows.
 * • Covers the 7 routes from PHASE_3_GATE_A2_OPERATION_RISK_REVIEW.md on
 *   desktop (1440×900) and mobile (390×844).
 *
 * Limitation: Because live Supabase access is prohibited in Stage 4, this spec
 * verifies local static assets in `dist/` and counts baked Supabase Storage URL
 * references in the DOM; it does NOT fetch or validate the 115 live
 * `public.product_images` rows (including the 20 non-Supabase rows).
 */

const ROUTES = [
  '/',
  '/products.html',
  '/theme-books.html',
  '/divine-stories.html',
  '/ocean-kits.html',
  '/charts.html',
  '/return-gifts.html',
];

const SUPABASE_PUBLIC_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/product-images/`;

interface RouteImageStats {
  route: string;
  viewport: string;
  totalImages: number;
  loadedImages: number;
  failedLocalImages: number;
  http403Or404LocalImages: number;
  supabasePublicUrlCount: number;
  relativeImageUrlCount: number;
  otherImageUrlCount: number;
  brokenLocalImageCount: number;
  supabaseRequestsBlockedOffline: number;
  liveSupabaseResponsesObserved: number;
}

test.describe('Phase 3 Stage 4 — Local-Only Offline Image Health QA', () => {
  for (const route of ROUTES) {
    test(`aggregate local image health on ${route}`, async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'desktop' && testInfo.project.name !== 'mobile',
        'Stage 4 local image QA targets desktop (1440x900) and mobile (390x844) viewports only.',
      );

      let supabaseRequestsBlockedOffline = 0;
      let liveSupabaseResponsesObserved = 0;
      let http403Or404LocalImages = 0;

      // Guarantee zero live Supabase traffic (runs BEFORE safetyGuard's '**/*' route).
      await page.route(/^https:\/\/[^/]*supabase\.co(\/|$)/i, async (r) => {
        supabaseRequestsBlockedOffline += 1;
        const reqUrl = new URL(r.request().url());
        if (reqUrl.pathname.startsWith('/rest/v1/')) {
          // Fulfill catalog reads as empty JSON so pages render static local shell cleanly.
          await r.fulfill({
            status: 200,
            contentType: 'application/json',
            body: '[]',
          });
          return;
        }
        await r.abort('blockedbyclient');
      });

      // Defense-in-depth: fail immediately if any real Supabase network response ever arrives.
      page.on('response', (res) => {
        const resUrl = res.url();
        if (resUrl.includes('.supabase.co')) {
          // Fulfilled empty REST mocks return content-type application/json and never hit the socket;
          // check only non-REST or unexpected real Supabase responses.
          try {
            const u = new URL(resUrl);
            if (!u.pathname.startsWith('/rest/v1/')) {
              liveSupabaseResponsesObserved += 1;
            }
          } catch {
            liveSupabaseResponsesObserved += 1;
          }
          return;
        }
        if (
          res.request().resourceType() === 'image' &&
          (res.status() === 403 || res.status() === 404)
        ) {
          http403Or404LocalImages += 1;
        }
      });

      await page.goto(route, { waitUntil: 'networkidle' });

      // Trigger lazy-loaded local images without making any Supabase calls.
      await page.evaluate(async () => {
        for (const img of Array.from(document.querySelectorAll('img'))) {
          if (img.loading === 'lazy') img.loading = 'eager';
        }
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((resolve) => setTimeout(resolve, 400));
        window.scrollTo(0, 0);
      });

      await page.waitForTimeout(300);

      const vp = page.viewportSize();
      const viewportLabel = vp ? `${vp.width}x${vp.height}` : testInfo.project.name;

      const domStats = await page.evaluate(
        ({ supabasePrefix, supabaseHost }) => {
          const imgs = Array.from(document.querySelectorAll('img'));
          let loadedImages = 0;
          let failedLocalImages = 0;
          let supabasePublicUrlCount = 0;
          let relativeImageUrlCount = 0;
          let otherImageUrlCount = 0;
          let brokenLocalImageCount = 0;

          for (const img of imgs) {
            const rawSrc = (img.getAttribute('src') || '').trim();
            const isSupabasePublic = rawSrc.startsWith(supabasePrefix);
            const isAnySupabase = rawSrc.includes(supabaseHost);
            const isAbsoluteExternal = /^https?:\/\//i.test(rawSrc);
            const isInline = /^data:|^blob:/i.test(rawSrc);
            const isRelative = rawSrc.length > 0 && !isAbsoluteExternal && !isInline;

            if (isSupabasePublic) {
              supabasePublicUrlCount += 1;
            } else if (isRelative) {
              relativeImageUrlCount += 1;
            } else {
              otherImageUrlCount += 1;
            }

            // Skip Supabase URLs intentionally aborted offline when counting broken local images.
            if (isAnySupabase) {
              continue;
            }

            if (img.complete && img.naturalWidth > 0) {
              loadedImages += 1;
            } else if (rawSrc.length > 0 && isRelative) {
              failedLocalImages += 1;
              brokenLocalImageCount += 1;
            }
          }

          return {
            totalImages: imgs.length,
            loadedImages,
            failedLocalImages,
            supabasePublicUrlCount,
            relativeImageUrlCount,
            otherImageUrlCount,
            brokenLocalImageCount,
          };
        },
        { supabasePrefix: SUPABASE_PUBLIC_PREFIX, supabaseHost: SUPABASE_HOST },
      );

      const stats: RouteImageStats = {
        route,
        viewport: viewportLabel,
        ...domStats,
        http403Or404LocalImages,
        supabaseRequestsBlockedOffline,
        liveSupabaseResponsesObserved,
      };

      // Log strictly aggregate counts only (zero URLs, names, or row data).
      console.log(`STAGE4_IMG_STATS ${JSON.stringify(stats)}`);
      await testInfo.attach('local-image-health-stats', {
        body: JSON.stringify(stats, null, 2),
        contentType: 'application/json',
      });

      expect(liveSupabaseResponsesObserved, 'No live Supabase Storage/Edge response permitted').toBe(0);
      expect(http403Or404LocalImages, `Local HTTP 403/404 images on ${route} (${viewportLabel})`).toBe(0);
      expect(domStats.brokenLocalImageCount, `Broken local images on ${route} (${viewportLabel})`).toBe(0);
    });
  }
});
