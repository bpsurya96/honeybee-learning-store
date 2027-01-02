import { test, expect, SUPABASE_URL } from '../fixtures/safety-guard';
import { attachConsoleMonitor } from '../helpers/console-monitor';
import { clearCartStorage, countIndexedDbPhotos, readCart } from '../helpers/storage-utils';

/** Minimal valid 1x1 PNG buffer for synthetic child photo testing (stays in browser IDB only). */
const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Browser-Only Cart & IndexedDB Persistence', () => {
  test('adds product, updates qty, customizes child name/age/edition, stores photo in IndexedDB, persists across reload & navigation, and removes item', async ({
    page,
  }) => {
    const consoleMon = attachConsoleMonitor(page);

    // Find an active theme_books product with variations so customization controls exist
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await clearCartStorage(page);

    const themeBook = await page.evaluate(async (baseUrl) => {
      const key =
        (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG
          ?.SUPABASE_ANON_KEY || '';
      const res = await fetch(
        `${baseUrl}/rest/v1/products?select=slug,name,category_slug&is_active=eq.true&is_archived=eq.false&category_slug=eq.theme_books&limit=1`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` } },
      );
      const rows = (await res.json()) as Array<{ slug: string; name: string }>;
      return rows[0] || null;
    }, SUPABASE_URL);

    expect(themeBook, 'Expected at least 1 active theme_books product').toBeTruthy();

    await page.goto(`/products/detail.html?slug=${encodeURIComponent(themeBook!.slug)}`, {
      waitUntil: 'networkidle',
    });
    await expect(page.locator('#pdDynamicRoot')).toContainText(themeBook!.name, {
      timeout: 15_000,
    });

    // Select Age group if present
    const ageBtn = page.locator('[data-sel-ag]').first();
    if ((await ageBtn.count()) > 0) {
      await ageBtn.click();
    }

    // Select Customized edition if present
    const custBtn = page.locator('#optCust, [data-sel-ed="customized"]').first();
    if ((await custBtn.count()) > 0) {
      await custBtn.click();
    }

    // Enter synthetic child name and attach synthetic photo (stored ONLY in local IndexedDB)
    const childNameInput = page.locator('#ordChildName');
    if ((await childNameInput.count()) > 0 && (await childNameInput.isVisible())) {
      await childNameInput.fill('E2E Test Child');
    }

    const photoInput = page.locator('#ordChildPhoto');
    let uploadedPhoto = false;
    if ((await photoInput.count()) > 0) {
      await photoInput.setInputFiles({
        name: 'e2e-synthetic-child.png',
        mimeType: 'image/png',
        buffer: SYNTHETIC_PNG,
      });
      uploadedPhoto = true;
    }

    // Add to cart via real UI button (#pdAddBtn / #pdDivineAddBtn / simple submit)
    const addBtn = page
      .locator('#pdAddBtn, #pdDivineAddBtn, #pdSimpleForm button[type="submit"]')
      .first();
    await expect(addBtn).toBeVisible();
    await addBtn.click();

    await page.waitForTimeout(400);
    const itemsAfterAdd = await readCart(page);
    expect(itemsAfterAdd.length).toBeGreaterThanOrEqual(1);

    if (uploadedPhoto) {
      // Allow IndexedDB write to settle
      await page.waitForTimeout(400);
      const photoCount = await countIndexedDbPhotos(page);
      expect(photoCount, 'Expected synthetic child photo persisted in IndexedDB').toBeGreaterThanOrEqual(1);
    }

    // Navigate to cart page and verify persistence + displayed totals
    await page.goto('/cart.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbcPageRoot')).toContainText(themeBook!.name);
    await expect(page.locator('#hbcPageRoot')).toContainText('₹');

    // Increase quantity
    const incBtn = page.locator('[data-inc]').first();
    await expect(incBtn).toBeVisible();
    await incBtn.click();
    await page.waitForTimeout(200);
    let cartItems = (await readCart(page)) as Array<{ quantity?: number }>;
    expect(cartItems[0]?.quantity).toBe(2);

    // Reload browser and verify cart persists
    await page.reload({ waitUntil: 'networkidle' });
    cartItems = (await readCart(page)) as Array<{ quantity?: number }>;
    expect(cartItems[0]?.quantity).toBe(2);

    // Navigate away and back to verify MPA persistence
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbCartCount')).toHaveText('2');
    await page.goto('/cart.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbcPageRoot')).toContainText(themeBook!.name);

    // Decrease quantity
    const decBtn = page.locator('[data-dec]').first();
    await decBtn.click();
    await page.waitForTimeout(200);
    cartItems = (await readCart(page)) as Array<{ quantity?: number }>;
    expect(cartItems[0]?.quantity).toBe(1);

    // Remove item cleanly
    const remBtn = page.locator('[data-rem]').first();
    await remBtn.click();
    await page.waitForTimeout(200);
    cartItems = (await readCart(page)) as Array<{ quantity?: number }>;
    expect(cartItems.length).toBe(0);
    await expect(page.locator('#hbCartCount')).toHaveText('0');

    // Clean up local browser storage
    await clearCartStorage(page);
    expect(consoleMon.getUnexpected()).toEqual([]);
  });
});
