import { test, expect, SUPABASE_URL } from '../fixtures/safety-guard';
import { attachConsoleMonitor } from '../helpers/console-monitor';

test.describe('Customer Catalog & Product Detail Browsing', () => {
  test('products catalog loads live items, supports search, category filter, sort, and empty reset', async ({
    page,
  }) => {
    const consoleMon = attachConsoleMonitor(page);
    await page.goto('/products.html', { waitUntil: 'networkidle' });

    const grid = page.locator('#productsGrid');
    await expect(grid).toBeVisible();
    await expect(grid.locator('article, .hb-prod-card, [data-product-card], a[href*="product"]').first()).toBeVisible({
      timeout: 15_000,
    });

    // Empty search state + reset
    const searchInput = page.locator('#productSearchInput');
    await searchInput.fill('zzzz-no-such-product-999');
    await page.waitForTimeout(250);
    await expect(page.locator('#catalogEmptyState')).toBeVisible();
    await page.locator('#emptyStateResetBtn').click();
    await expect(page.locator('#catalogEmptyState')).toBeHidden();

    // Sort dropdown interaction
    const sortSel = page.locator('#sortFilter');
    if (await sortSel.isVisible()) {
      const opts = await sortSel.locator('option').count();
      expect(opts).toBeGreaterThan(1);
    }

    // Category filter interaction
    const catSel = page.locator('#categoryFilter');
    if (await catSel.isVisible()) {
      const values = await catSel.locator('option').evaluateAll((els) =>
        els.map((e) => (e as HTMLOptionElement).value),
      );
      if (values.includes('charts')) {
        await catSel.selectOption('charts');
        await page.waitForTimeout(250);
        const gridText = (await grid.textContent()) || '';
        expect(gridText.toLowerCase()).toContain('chart');
      }
    }

    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('theme books page loads themes and supports search', async ({ page }) => {
    const consoleMon = attachConsoleMonitor(page);
    await page.goto('/theme-books.html', { waitUntil: 'networkidle' });

    await expect(page.locator('#tbGrid')).toBeVisible();
    const count = await page.locator('#tbGrid > *').count();
    expect(count).toBeGreaterThan(0);

    const search = page.locator('#tbSearchInput');
    await search.fill('zzzz-no-theme-match');
    await page.waitForTimeout(250);
    await expect(page.locator('#tbEmpty')).toBeVisible();
    await page.locator('#tbEmptyReset').click();
    await expect(page.locator('#tbEmpty')).toBeHidden();

    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('divine stories loads catalog, combo tables, and interactive story player works', async ({
    page,
  }) => {
    const consoleMon = attachConsoleMonitor(page);
    await page.goto('/divine-stories.html', { waitUntil: 'networkidle' });

    await expect(page.locator('#divineGrid')).toBeVisible();
    expect(await page.locator('#divineGrid > *').count()).toBeGreaterThan(0);
    await expect(page.locator('#dsComboTableStd')).toBeVisible();
    const custTab = page.getByRole('tab', { name: /customized/i }).first();
    if ((await custTab.count()) > 0) {
      await custTab.click();
    }
    await expect(page.locator('#dsComboTableCust')).toBeVisible();

    // Interactive story preview player personalization
    const nameInput = page.locator('#spNameInput');
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Aarav');
    await nameInput.dispatchEvent('change');
    await expect(page.locator('#spChildName')).toHaveText('Aarav');

    await page.locator('#spNextBtn').click();
    await expect(page.locator('#spSceneBadge')).toContainText('Scene 2');

    const orderHref = await page.locator('#spOrderBtn').getAttribute('href');
    expect(orderHref).toContain('products/detail.html?slug=');

    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('ocean kits, charts, and return gifts pages load live catalogs', async ({ page }) => {
    const consoleMon = attachConsoleMonitor(page);

    await page.goto('/ocean-kits.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#okmGrid')).toBeVisible();
    expect(await page.locator('#okmGrid > *').count()).toBeGreaterThan(0);

    await page.goto('/charts.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#chGrid')).toBeVisible();
    expect(await page.locator('#chGrid > *').count()).toBeGreaterThan(0);

    await page.goto('/return-gifts.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#rgGrid')).toBeVisible();
    expect(await page.locator('#rgGrid > *').count()).toBeGreaterThan(0);
    await expect(page.locator('#rgCustomBuilder')).toBeVisible();

    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('dynamic product detail loads live product, switches options, and renders gallery', async ({
    page,
  }) => {
    const consoleMon = attachConsoleMonitor(page);

    // Pick a real active product slug via read-only Supabase REST GET
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    const sampleSlug = await page.evaluate(async (baseUrl) => {
      const key =
        (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG
          ?.SUPABASE_ANON_KEY || '';
      const res = await fetch(
        `${baseUrl}/rest/v1/products?select=slug,name,category_slug&is_active=eq.true&is_archived=eq.false&order=sort_order.asc&limit=1`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` } },
      );
      const rows = (await res.json()) as Array<{ slug: string; name: string }>;
      return rows[0] || null;
    }, SUPABASE_URL);

    expect(sampleSlug, 'Expected at least 1 active product in Supabase').toBeTruthy();

    await page.goto(`/products/detail.html?slug=${encodeURIComponent(sampleSlug!.slug)}`, {
      waitUntil: 'networkidle',
    });

    await expect(page.locator('#pdDynamicRoot')).toContainText(sampleSlug!.name, {
      timeout: 15_000,
    });
    await expect(page.locator('#pdDynamicRoot')).toContainText('₹');

    // Switch thumbnail if gallery has >1 thumb
    const thumbs = page.locator('[data-pd-thumb]');
    if ((await thumbs.count()) > 1) {
      await thumbs.nth(1).click();
      await expect(page.locator('#pdMainImg')).toBeVisible();
    }

    // Invalid slug shows clear not-found message
    await page.goto('/products/detail.html?slug=non-existent-e2e-product-slug-xyz', {
      waitUntil: 'networkidle',
    });
    await expect(page.locator('#pdDynamicRoot')).toContainText(/not found|could not find|unavailable/i, {
      timeout: 15_000,
    });

    expect(consoleMon.getUnexpected()).toEqual([]);
  });
});
