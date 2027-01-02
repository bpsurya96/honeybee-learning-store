import { test, expect } from '../fixtures/safety-guard';
import { attachConsoleMonitor } from '../helpers/console-monitor';
import { attachNetworkMonitor } from '../helpers/network-monitor';

const PUBLIC_ROUTES = [
  '/',
  '/products.html',
  '/theme-books.html',
  '/divine-stories.html',
  '/ocean-kits.html',
  '/charts.html',
  '/return-gifts.html',
  '/cart.html',
  '/reviews.html',
  '/faq.html',
  '/about.html',
  '/login.html',
  '/enquiry.html',
];

test.describe('Responsive Layout & Regression Checks', () => {
  for (const route of PUBLIC_ROUTES) {
    test(`no overflow, broken images, console errors, or failed requests on ${route}`, async ({
      page,
    }) => {
      const consoleMon = attachConsoleMonitor(page);
      const netMon = attachNetworkMonitor(page);

      await page.goto(route, { waitUntil: 'networkidle' });
      // Allow lazy/dynamic images a brief settle window
      await page.waitForTimeout(500);

      // 1. Horizontal overflow check
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${route}: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
      ).toBeLessThanOrEqual(overflow.clientWidth + 2);

      // 2. Visible images must load cleanly
      const brokenImages = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img'));
        return imgs
          .filter((img) => {
            const style = window.getComputedStyle(img);
            const rect = img.getBoundingClientRect();
            const isVisible =
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              rect.width > 0 &&
              rect.height > 0;
            return isVisible && img.complete && img.naturalWidth === 0;
          })
          .map((img) => img.getAttribute('src') || img.alt || '<no-src>');
      });
      expect(brokenImages, `Broken visible images on ${route}`).toEqual([]);

      // 3. Console / uncaught JS errors
      expect(consoleMon.getUnexpected(), `Console/page errors on ${route}`).toEqual([]);

      // 4. Unexpected failed network requests
      expect(netMon.getUnexpectedFailures(), `Failed network requests on ${route}`).toEqual([]);
    });
  }

  test('internal navigation links on homepage resolve without 404s', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const internalHrefs = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a[href]'));
      const seen = new Set<string>();
      for (const a of links) {
        const raw = a.getAttribute('href') || '';
        if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) {
          continue;
        }
        try {
          const u = new URL(raw, window.location.origin);
          if (u.origin === window.location.origin) {
            seen.add(u.pathname + u.search);
          }
        } catch {
          // ignore malformed
        }
      }
      return Array.from(seen).filter((p) => !p.startsWith('/admin'));
    });

    expect(internalHrefs.length).toBeGreaterThan(5);
    const broken: string[] = [];
    for (const href of internalHrefs.slice(0, 30)) {
      const res = await page.request.get(`http://localhost:4321${href}`);
      if (res.status() >= 400) {
        broken.push(`${href} (${res.status()})`);
      }
    }
    expect(broken, 'Broken internal links found on homepage').toEqual([]);
  });
});
