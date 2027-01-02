import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';

/**
 * Step 8 / Stage 1 / Stage 2 — Database Failure & Fallback Behavior.
 *
 * Uses mocked responses ONLY (no live writes). Verifies that:
 *   • HTTP 500 displays an explicit server/database error + Retry (no stale fallback data)
 *   • Network failure displays a connection error + Retry
 *   • Empty successful HTTP 200 [] / null displays an explicit empty / not-found state
 *   • Clicking Retry issues a fresh request and renders recovered data cleanly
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

function makeMockProduct(overrides: {
  id: string;
  slug: string;
  category_slug: string;
  name: string;
  base_price: number;
  min_order_qty?: number;
  attributes?: Record<string, unknown>;
}) {
  return {
    id: overrides.id,
    slug: overrides.slug,
    category_slug: overrides.category_slug,
    name: overrides.name,
    short_description: 'Mocked Stage 2 recovery product.',
    description: 'Mocked Stage 2 recovery product.',
    base_price: overrides.base_price,
    discount_price: null,
    badge: 'Mock Test',
    fallback_emoji: '✨',
    is_featured: true,
    is_active: true,
    is_archived: false,
    sort_order: 1,
    min_order_qty: overrides.min_order_qty ?? 1,
    is_customizable: false,
    default_image_url: '/images/logo/logo.png',
    default_thumbnail_url: '/images/logo/logo.png',
    attributes: overrides.attributes ?? {},
    product_age_groups: [],
    product_variations: [],
    product_images: [],
    product_included_items: [],
  };
}

const FIVE_CATALOG_PAGES = [
  {
    name: 'products catalog',
    url: '/products.html',
    selector: '#productsGrid',
    secondarySelector: '#gridResultCount',
    emptyPattern: /no products are currently available/i,
    mockItem: makeMockProduct({
      id: '00000000-0000-4000-8000-000000000101',
      slug: 'e2e-stage2-catalog-item',
      category_slug: 'charts',
      name: 'E2E Stage 2 Recovered Catalog Item',
      base_price: 125,
    }),
    staleMarker: 'card-title',
    extraRouteCheck: true,
  },
  {
    name: 'theme books',
    url: '/theme-books.html',
    selector: '#tbGrid',
    secondarySelector: '#tbCountBar',
    emptyPattern: /no theme books are currently available/i,
    mockItem: makeMockProduct({
      id: '00000000-0000-4000-8000-000000000102',
      slug: 'e2e-stage2-theme-book',
      category_slug: 'theme_books',
      name: 'E2E Stage 2 Recovered Theme Book',
      base_price: 299,
    }),
    staleMarker: 'tb-card',
    extraRouteCheck: false,
  },
  {
    name: 'divine stories',
    url: '/divine-stories.html',
    selector: '#divineGrid',
    secondarySelector: '#dsSpecialsGrid',
    emptyPattern: /no divine stories are currently available/i,
    mockItem: makeMockProduct({
      id: '00000000-0000-4000-8000-000000000103',
      slug: 'e2e-stage2-divine-story',
      category_slug: 'divine_stories',
      name: 'E2E Stage 2 Recovered Divine Story',
      base_price: 75,
      attributes: { series_name: 'Krishna', deity_emoji: '🪈' },
    }),
    staleMarker: 'ds-card',
    extraRouteCheck: false,
  },
  {
    name: 'ocean kits',
    url: '/ocean-kits.html',
    selector: '#okmGrid',
    secondarySelector: '#okmCompareBody',
    emptyPattern: /no ocean kits are currently available/i,
    mockItem: makeMockProduct({
      id: '00000000-0000-4000-8000-000000000104',
      slug: 'e2e-stage2-ocean-kit',
      category_slug: 'ocean_kits',
      name: 'E2E Stage 2 Recovered Ocean Kit',
      base_price: 399,
      attributes: { age_group: '3–6 yrs' },
    }),
    staleMarker: 'okm-card',
    extraRouteCheck: false,
  },
  {
    name: 'return gifts',
    url: '/return-gifts.html',
    selector: '#rgGrid',
    secondarySelector: '#rgTableBody',
    emptyPattern: /no return gift packs are currently available/i,
    mockItem: makeMockProduct({
      id: '00000000-0000-4000-8000-000000000105',
      slug: 'e2e-stage2-return-gift',
      category_slug: 'return_gifts',
      name: 'E2E Stage 2 Recovered Return Gift',
      base_price: 49,
      min_order_qty: 10,
      attributes: { print_type: 'Colour' },
    }),
    staleMarker: 'rg-card',
    extraRouteCheck: false,
  },
];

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
        body: JSON.stringify(
          makeMockProduct({
            id: '00000000-0000-4000-8000-000000000099',
            slug: 'e2e-retry-recovery-book',
            category_slug: 'charts',
            name: 'E2E Retry Recovery Chart',
            base_price: 99,
          }),
        ),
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

  for (const target of FIVE_CATALOG_PAGES) {
    test(`${target.name} renders mocked successful Supabase response`, async ({ page }) => {
      await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([target.mockItem]),
        });
      });
      await page.route(`https://${SUPABASE_HOST}/rest/v1/product_categories**`, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            { slug: target.mockItem.category_slug, label: 'Mock Category', is_active: true },
          ]),
        });
      });

      await page.goto(target.url, { waitUntil: 'networkidle' });
      const grid = page.locator(target.selector);
      await expect(grid).toContainText(target.mockItem.name, { timeout: 15_000 });
      await expect(grid).toContainText(`₹${target.mockItem.base_price}`);
    });

    test(`${target.name} shows explicit server error + Retry on HTTP 500 (no stale fallback)`, async ({
      page,
    }) => {
      await injectSupabaseCatalog500(page);
      await page.goto(target.url, { waitUntil: 'networkidle' });

      const grid = page.locator(target.selector);
      await expect(grid.getByRole('alert')).toBeVisible({ timeout: 15_000 });
      await expect(grid).toContainText(/could not load|server error/i);
      await expect(grid.getByRole('button', { name: /retry/i })).toBeVisible();
      await expect(grid.locator(`.${target.staleMarker}`)).toHaveCount(0);

      // Secondary tables/grids must not retain stale hardcoded pricing
      if (target.url === '/divine-stories.html') {
        await expect(page.locator('#dsSpecialsGrid')).toBeEmpty();
        await expect(page.locator('#dsCombosGrid')).toBeEmpty();
        await expect(page.locator('#dsComboTableStd')).toContainText(/could not load/i);
      } else if (target.url === '/ocean-kits.html') {
        await expect(page.locator('#okmCompareBody')).toBeEmpty();
      } else if (target.url === '/return-gifts.html') {
        await expect(page.locator('#rgTableBody')).toBeEmpty();
      }
    });

    test(`${target.name} shows connection error + Retry on network failure`, async ({ page }) => {
      await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
        await route.abort('failed');
      });
      await page.goto(target.url, { waitUntil: 'networkidle' });

      const grid = page.locator(target.selector);
      await expect(grid.getByRole('alert')).toBeVisible({ timeout: 15_000 });
      await expect(grid).toContainText(/connection error|could not connect/i);
      await expect(grid.getByRole('button', { name: /retry/i })).toBeVisible();
      await expect(grid.locator(`.${target.staleMarker}`)).toHaveCount(0);
    });

    test(`${target.name} shows explicit empty state on HTTP 200 [] (no stale fallback, no error)`, async ({
      page,
    }) => {
      await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '[]',
        });
      });
      await page.goto(target.url, { waitUntil: 'networkidle' });

      const grid = page.locator(target.selector);
      await expect(grid).toContainText(target.emptyPattern, { timeout: 15_000 });
      await expect(grid.getByRole('button', { name: /retry/i })).toHaveCount(0);
      await expect(grid.locator(`.${target.staleMarker}`)).toHaveCount(0);
    });

    test(`${target.name} Retry issues fresh request and recovers after transient HTTP 500`, async ({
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
          body: JSON.stringify([target.mockItem]),
        });
      });
      if (target.extraRouteCheck) {
        await page.route(`https://${SUPABASE_HOST}/rest/v1/product_categories**`, async (route) => {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([{ slug: 'charts', label: 'Reusable Charts', is_active: true }]),
          });
        });
      }

      await page.goto(target.url, { waitUntil: 'networkidle' });

      const grid = page.locator(target.selector);
      await expect(grid.getByRole('alert')).toBeVisible({ timeout: 15_000 });
      expect(attempts).toBe(1);

      await grid.getByRole('button', { name: /retry/i }).click();

      await expect(grid).toContainText(target.mockItem.name, { timeout: 15_000 });
      await expect(grid).toContainText(`₹${target.mockItem.base_price}`);
      expect(attempts).toBe(2);
    });
  }
});
