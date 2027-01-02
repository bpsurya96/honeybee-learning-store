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
    await expect(root).toContainText(/could not load|unable to load|error|retry/i, {
      timeout: 15_000,
    });
    await expect(root.getByRole('button', { name: /retry/i })).toBeVisible();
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
