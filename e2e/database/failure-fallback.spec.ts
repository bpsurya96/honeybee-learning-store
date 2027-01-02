import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';

/**
 * Step 8 — Database Failure & Silent Fallback Audit.
 * Injects HTTP 500 on Supabase catalog reads and verifies whether each page:
 *   • Shows a clear error message
 *   • Offers a Retry button
 *   • Avoids displaying stale/fake fallback product data
 *
 * Pages with known silent static fallbacks are intentionally asserted strictly
 * so the test report records them honestly as findings (without modifying app code).
 */
async function injectSupabaseCatalog500(page: import('@playwright/test').Page): Promise<void> {
  await page.route(`https://${SUPABASE_HOST}/rest/v1/**`, async (route) => {
    const url = route.request().url();
    if (
      url.includes('/products') ||
      url.includes('/product_categories') ||
      url.includes('/bundle_pricing_rules') ||
      url.includes('/site_content')
    ) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated E2E database outage (HTTP 500)' }),
      });
      return;
    }
    await route.fallback();
  });
}

test.describe('Database Failure & Fallback Behavior', () => {
  test('homepage product shelves show explicit error + Retry on HTTP 500 (no fake products)', async ({
    page,
  }) => {
    await injectSupabaseCatalog500(page);
    await page.goto('/', { waitUntil: 'networkidle' });

    const shelf = page.locator('#sfHomeThemesGrid');
    await expect(shelf).toContainText(/could not load|unable to load|error|retry/i, {
      timeout: 15_000,
    });
    await expect(shelf.getByRole('button', { name: /retry/i })).toBeVisible();
  });

  test('charts page shows explicit error + Retry on HTTP 500 (no fake products)', async ({ page }) => {
    await injectSupabaseCatalog500(page);
    await page.goto('/charts.html', { waitUntil: 'networkidle' });

    const grid = page.locator('#chGrid');
    await expect(grid).toContainText(/could not load|unable to load|error|retry/i, {
      timeout: 15_000,
    });
    await expect(grid.getByRole('button', { name: /retry/i })).toBeVisible();
  });

  test('dynamic product detail shows explicit error + Retry on HTTP 500 (no fake product)', async ({
    page,
  }) => {
    await injectSupabaseCatalog500(page);
    await page.goto('/products/detail.html?slug=fruits', { waitUntil: 'networkidle' });

    const root = page.locator('#pdDynamicRoot');
    await expect(root).toContainText(/could not load product details|server error/i, {
      timeout: 15_000,
    });
    await expect(root).not.toContainText(/product not found/i);
    await expect(root.getByRole('button', { name: /retry/i })).toBeVisible();
  });

  test('dynamic product detail shows connection error + Retry on network failure', async ({
    page,
  }) => {
    await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
      await route.abort('failed');
    });
    await page.goto('/products/detail.html?slug=fruits', { waitUntil: 'networkidle' });

    const root = page.locator('#pdDynamicRoot');
    await expect(root).toContainText(/connection error|could not connect/i, {
      timeout: 15_000,
    });
    await expect(root).not.toContainText(/product not found/i);
    await expect(root.getByRole('button', { name: /retry/i })).toBeVisible();
  });

  test('dynamic product detail retains Product not found for genuinely missing product (empty 200)', async ({
    page,
  }) => {
    await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: 'null',
      });
    });
    await page.goto('/products/detail.html?slug=definitely-does-not-exist-e2e', {
      waitUntil: 'networkidle',
    });

    const root = page.locator('#pdDynamicRoot');
    await expect(root).toContainText(/product not found/i, { timeout: 15_000 });
    await expect(root.getByRole('link', { name: /browse all products/i })).toBeVisible();
    await expect(root.getByRole('button', { name: /retry/i })).toHaveCount(0);
  });

  test('dynamic product detail Retry button re-fetches and renders product when backend recovers', async ({
    page,
  }) => {
    let attempts = 0;
    await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Transient simulated HTTP 500' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '00000000-0000-4000-8000-000000000099',
          slug: 'e2e-retry-recovery-book',
          category_slug: 'charts',
          name: 'E2E Retry Recovery Chart',
          short_description: 'Recovered cleanly after Retry.',
          description: 'Rendered after mocked backend recovery.',
          base_price: 99,
          discount_price: null,
          is_active: true,
          is_archived: false,
          default_image_url: '/images/logo/logo.png',
          default_thumbnail_url: '/images/logo/logo.png',
          fallback_emoji: '📋',
          attributes: {},
          product_age_groups: [],
          product_variations: [],
          product_images: [],
          product_included_items: [],
        }),
      });
    });

    await page.goto('/products/detail.html?slug=e2e-retry-recovery-book', {
      waitUntil: 'networkidle',
    });

    const root = page.locator('#pdDynamicRoot');
    await expect(root).toContainText(/could not load product details|server error/i, {
      timeout: 15_000,
    });
    expect(attempts).toBe(1);

    await root.getByRole('button', { name: /retry/i }).click();

    await expect(root).toContainText('E2E Retry Recovery Chart', { timeout: 15_000 });
    await expect(root).toContainText('₹99');
    expect(attempts).toBe(2);
  });

  for (const target of [
    { name: 'products catalog', url: '/products.html', selector: '#productsGrid' },
    { name: 'theme books', url: '/theme-books.html', selector: '#tbGrid' },
    { name: 'divine stories', url: '/divine-stories.html', selector: '#divineGrid' },
    { name: 'ocean kits', url: '/ocean-kits.html', selector: '#okmGrid' },
    { name: 'return gifts', url: '/return-gifts.html', selector: '#rgGrid' },
  ]) {
    test(`${target.name} surfaces DB error instead of silent static fallback on HTTP 500`, async ({
      page,
    }, testInfo) => {
      testInfo.annotations.push({
        type: 'finding-category',
        description: 'Existing known fallback behaviour — expected to flag silent static fallback',
      });

      await injectSupabaseCatalog500(page);
      await page.goto(target.url, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);

      const container = page.locator(target.selector);
      const text = (await container.textContent()) || '';
      const showsError = /could not load|unable to load|failed to load|database error|try again|retry/i.test(
        text,
      );
      expect(
        showsError,
        `FALLBACK FINDING on ${target.url}: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.`,
      ).toBe(true);
    });
  }
});
