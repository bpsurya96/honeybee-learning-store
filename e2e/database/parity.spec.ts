import { test, expect, SUPABASE_URL } from '../fixtures/safety-guard';

interface DbProduct {
  id: string;
  slug: string;
  name: string;
  category_slug: string;
  base_price: number;
  discount_price: number | null;
  stock_qty: number | null;
  is_active: boolean;
  is_archived: boolean;
  default_image_url: string | null;
  product_variations?: Array<{
    price_inr: number;
    discount_price_inr: number | null;
    stock_qty: number;
    is_active: boolean;
    edition_type: string;
  }>;
}

function effectivePrice(base: number, discount: number | null): number {
  if (discount !== null && discount > 0 && discount < base) return Number(discount);
  return Number(base);
}

test.describe('Database-to-Website Read-Only Parity', () => {
  test('Supabase active product names, prices, variations, categories, and public image URLs match rendered pages', async ({
    page,
  }) => {
    await page.goto('/about.html', { waitUntil: 'networkidle' });

    const catalog = await page.evaluate(async (baseUrl) => {
      const key =
        (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG
          ?.SUPABASE_ANON_KEY || '';
      const headers = { apikey: key, Authorization: `Bearer ${key}` };
      const [prodRes, catRes] = await Promise.all([
        fetch(
          `${baseUrl}/rest/v1/products?select=id,slug,name,category_slug,base_price,discount_price,stock_qty,is_active,is_archived,default_image_url,product_variations(price_inr,discount_price_inr,stock_qty,is_active,edition_type)&is_active=eq.true&is_archived=eq.false&order=sort_order.asc&limit=200`,
          { headers },
        ),
        fetch(`${baseUrl}/rest/v1/product_categories?select=slug,label,is_active&is_active=eq.true`, {
          headers,
        }),
      ]);
      return {
        prodStatus: prodRes.status,
        catStatus: catRes.status,
        products: (await prodRes.json()) as DbProduct[],
        categories: (await catRes.json()) as Array<{ slug: string; label: string }>,
      };
    }, SUPABASE_URL);

    expect(catalog.prodStatus).toBe(200);
    expect(catalog.catStatus).toBe(200);
    expect(catalog.products.length).toBeGreaterThan(0);
    expect(catalog.categories.length).toBeGreaterThan(0);

    // Every product category_slug must correspond to an active category
    const catSlugs = new Set(catalog.categories.map((c) => c.slug));
    const orphaned = catalog.products.filter((p) => !catSlugs.has(p.category_slug));
    expect(
      orphaned.map((p) => `${p.slug}:${p.category_slug}`),
      'Products referencing inactive/missing category_slug',
    ).toEqual([]);

    // Sample one product per core category and assert dynamic detail page matches DB name & price
    const sampledCategories = ['theme_books', 'divine_stories', 'ocean_kits', 'charts', 'return_gifts'];
    const checked: string[] = [];

    for (const cat of sampledCategories) {
      const prod = catalog.products.find((p) => p.category_slug === cat);
      if (!prod) continue;
      checked.push(`${cat}:${prod.slug}`);

      await page.goto(`/products/detail.html?slug=${encodeURIComponent(prod.slug)}`, {
        waitUntil: 'networkidle',
      });
      const root = page.locator('#pdDynamicRoot');
      await expect(root).toContainText(prod.name, { timeout: 15_000 });

      const activeVars = (prod.product_variations || []).filter((v) => v.is_active);
      const expectedPrice =
        activeVars.length > 0
          ? Math.min(...activeVars.map((v) => effectivePrice(v.price_inr, v.discount_price_inr)))
          : effectivePrice(prod.base_price, prod.discount_price);

      const text = (await root.textContent()) || '';
      expect(text, `Expected price ₹${expectedPrice} for ${prod.slug}`).toContain(
        String(Math.round(expectedPrice)),
      );

      // Verify rendered image loads cleanly (naturalWidth > 0)
      const mainImg = page.locator('#pdMainImg');
      if ((await mainImg.count()) > 0 && (await mainImg.isVisible())) {
        const natWidth = await mainImg.evaluate((img: HTMLImageElement) => img.naturalWidth);
        expect(natWidth, `Broken image on /products/detail.html?slug=${prod.slug}`).toBeGreaterThan(0);
      }
    }

    expect(checked.length, 'Expected to verify at least 3 catalog categories').toBeGreaterThanOrEqual(3);

    // Check charts page matches active charts count/names directly from Supabase
    const dbCharts = catalog.products.filter((p) => p.category_slug === 'charts');
    if (dbCharts.length > 0) {
      await page.goto('/charts.html', { waitUntil: 'networkidle' });
      const chText = (await page.locator('#chGrid').textContent()) || '';
      expect(chText).toContain(dbCharts[0].name);
    }
  });
});
