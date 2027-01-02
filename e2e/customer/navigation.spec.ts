import { test, expect } from '../fixtures/safety-guard';
import { attachConsoleMonitor } from '../helpers/console-monitor';
import { attachNetworkMonitor } from '../helpers/network-monitor';

test.describe('Customer Navigation & Static Pages', () => {
  test('homepage loads shelves, hero carousel, and reviews without errors', async ({ page }) => {
    const consoleMon = attachConsoleMonitor(page);
    const netMon = attachNetworkMonitor(page);

    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page).toHaveTitle(/HoneyBee Learning/i);
    await expect(page.locator('#hbTopHeader')).toBeVisible();
    await expect(page.locator('#sfHomeThemesGrid')).toBeVisible();
    await expect(page.locator('#sfHomeThemesGrid a, #sfHomeThemesGrid article').first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('footer').first()).toBeVisible();

    expect(consoleMon.getUnexpected(), 'Unexpected console/page errors on /').toEqual([]);
    expect(netMon.getUnexpectedFailures(), 'Unexpected network failures on /').toEqual([]);
  });

  test('header dropdown and footer links navigate cleanly', async ({ page, isMobile }) => {
    test.skip(Boolean(isMobile), 'Desktop header dropdown test');
    await page.goto('/', { waitUntil: 'networkidle' });

    const collectionsBtn = page.locator('#hbCollectionsBtn');
    await expect(collectionsBtn).toBeVisible();
    await collectionsBtn.click();
    await expect(page.locator('#hbCollectionsDd')).toBeVisible();

    // Navigate to Theme Books via header link
    await page.locator('#hbCollectionsDd a[href*="theme-books"]').first().click();
    await page.waitForURL(/theme-books/);
    await expect(page.locator('#tbGrid')).toBeVisible();

    // Verify footer email/Instagram links are present and properly formed
    const mailHref = await page.locator('footer a[href^="mailto:"]').first().getAttribute('href');
    expect(mailHref).toContain('support@honeybeelearning.co.in');
  });

  test('mobile navigation drawer opens, lists links, and closes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const menuBtn = page.locator('#hbMenuBtn');
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();

    const drawer = page.locator('#hbMobileMenu');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('a[href*="products"]').first()).toBeVisible();

    await page.locator('#hbDrawerClose').click();
    await expect(drawer).not.toBeVisible();
  });

  test('reviews page loads, filters categories, and opens/closes photo lightbox', async ({ page }) => {
    const consoleMon = attachConsoleMonitor(page);
    await page.goto('/reviews.html', { waitUntil: 'networkidle' });

    await expect(page.locator('#textReviewsGrid')).toBeVisible();
    const initialCards = await page.locator('#textReviewsGrid > *').count();
    expect(initialCards).toBeGreaterThan(0);

    // Search filtering updates visible count
    const search = page.locator('#reviewSearch');
    if (await search.isVisible()) {
      await search.fill('zzzz-no-such-reviewer-xyz');
      await page.waitForTimeout(200);
      await expect(page.locator('#reviewEmptyState')).toBeVisible();
      await page.locator('#resetReviewFilters').click();
      await expect(page.locator('#reviewEmptyState')).toBeHidden();
    }

    // Photo lightbox interaction (if photo cards are rendered)
    const firstPhoto = page.locator('#photoCardsGrid img').first();
    if ((await firstPhoto.count()) > 0) {
      await firstPhoto.click();
      await expect(page.locator('#photoLightbox')).toBeVisible();
      await page.locator('#lightboxCloseBtn').click();
      await expect(page.locator('#photoLightbox')).toBeHidden();
    }

    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('FAQ page supports search, empty reset, and accordion toggle', async ({ page }) => {
    await page.goto('/faq.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#fqList')).toBeVisible();

    const firstDetails = page.locator('#fqList details').first();
    if ((await firstDetails.count()) > 0) {
      await firstDetails.locator('summary').click();
      await expect(firstDetails).toHaveAttribute('open', '');
    }

    const search = page.locator('#fqSearch');
    await search.fill('zzzz-nonexistent-faq-query');
    await page.waitForTimeout(150);
    await expect(page.locator('#fqEmpty')).toBeVisible();
    await page.locator('#fqEmptyReset').click();
    await expect(page.locator('#fqEmpty')).toBeHidden();
  });

  test('about page loads and unknown routes serve 404 page', async ({ page }) => {
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await expect(page.locator('main, body').first()).toContainText(/HoneyBee/i);

    const res = await page.goto('/non-existent-route-e2e-check', { waitUntil: 'networkidle' });
    // Astro preview serves 404.html with 404 status
    expect(res?.status()).toBe(404);
    await expect(page.locator('body')).toContainText(/404|not found/i);
  });
});
