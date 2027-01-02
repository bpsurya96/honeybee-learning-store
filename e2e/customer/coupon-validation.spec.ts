import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';
import {
  MOCK_CART_ITEM,
  MOCK_CART_SUBTOTAL,
  MOCK_COUPON_CODE,
  MOCK_COUPON_HTTP_429,
  mockCouponInvalid,
  mockCouponRateLimitedSql,
  mockCouponValid,
} from '../fixtures/mock-data';
import { clearCartStorage } from '../helpers/storage-utils';
import { attachConsoleMonitor } from '../helpers/console-monitor';

const VALIDATE_COUPON_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/validate_coupon`;

async function seedMockCart(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/about.html', { waitUntil: 'networkidle' });
  await clearCartStorage(page);
  await page.evaluate((item) => {
    window.localStorage.setItem('hbl_v3_cart', JSON.stringify([item]));
  }, MOCK_CART_ITEM);
  await page.goto('/cart.html', { waitUntil: 'networkidle' });
  await expect(page.locator('#hbcCouponInput')).toBeVisible();
  await expect(page.locator('#hbcApplyCouponBtn')).toBeVisible();
}

test.describe('T19 — Coupon Validation (Mocked Write-Path)', () => {
  test('A. valid coupon applies discount, matches SQL RPC contract, and can be removed cleanly', async ({
    page,
    safetyGuard,
  }) => {
    const consoleMon = attachConsoleMonitor(page);
    const captured: Array<{ method: string; url: string; body: Record<string, unknown> }> = [];

    await page.route(VALIDATE_COUPON_URL, async (route) => {
      const req = route.request();
      captured.push({
        method: req.method(),
        url: req.url(),
        body: req.postDataJSON() as Record<string, unknown>,
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCouponValid()),
      });
    });

    await seedMockCart(page);

    // Enter lowercase with surrounding whitespace to verify client normalization
    await page.locator('#hbcCouponInput').fill(`  ${MOCK_COUPON_CODE.toLowerCase()}  `);
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.ok')).toContainText(
      `Coupon ${MOCK_COUPON_CODE} applied — saving ₹50!`,
    );
    await expect(page.locator('#hbcPageRoot')).toContainText(`Coupon (${MOCK_COUPON_CODE})`);
    await expect(page.locator('#hbcPageRoot')).toContainText('−₹50');
    await expect(page.locator('#hbcPageRoot')).toContainText(`₹${MOCK_CART_SUBTOTAL - 50}`);

    // Verify exact SQL RPC request contract & absence of unexpected customer PII
    expect(captured).toHaveLength(1);
    expect(captured[0].method).toBe('POST');
    expect(captured[0].url).toBe(VALIDATE_COUPON_URL);
    expect(Object.keys(captured[0].body).sort()).toEqual(['p_code', 'p_subtotal']);
    expect(captured[0].body).toEqual({
      p_code: MOCK_COUPON_CODE,
      p_subtotal: MOCK_CART_SUBTOTAL,
    });

    // Removing coupon restores subtotal and re-exposes input
    await page.locator('#hbcRemoveCoupon').click();
    await expect(page.locator('#hbcCouponInput')).toBeVisible();
    await expect(page.locator('#hbcPageRoot')).not.toContainText(`Coupon (${MOCK_COUPON_CODE})`);

    expect(safetyGuard.unexpectedWrites).toEqual([]);
    expect(safetyGuard.blocked.filter((b) => b.category === 'blocked_edge_function')).toEqual([]);
    expect(consoleMon.getUnexpected()).toEqual([]);
  });

  test('B. invalid coupon displays error message and applies zero discount', async ({
    page,
    safetyGuard,
  }) => {
    let intercepted = 0;
    await page.route(VALIDATE_COUPON_URL, async (route) => {
      intercepted += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCouponInvalid()),
      });
    });

    await seedMockCart(page);
    await page.locator('#hbcCouponInput').fill('NOTAREALCODE');
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.err')).toContainText(
      'Invalid or inactive coupon code.',
    );
    await expect(page.locator('#hbcRemoveCoupon')).toHaveCount(0);
    await expect(page.locator('#hbcPageRoot')).toContainText(`₹${MOCK_CART_SUBTOTAL}`);
    await expect(page.locator('#hbcPageRoot')).not.toContainText('−₹');
    expect(intercepted).toBe(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C1. rate limit using actual SQL RPC contract (HTTP 200 valid:false) shows message and keeps UI usable', async ({
    page,
    safetyGuard,
  }) => {
    let intercepted = 0;
    await page.route(VALIDATE_COUPON_URL, async (route) => {
      intercepted += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCouponRateLimitedSql()),
      });
    });

    await seedMockCart(page);
    await page.locator('#hbcCouponInput').fill(MOCK_COUPON_CODE);
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.err')).toContainText(
      'Too many coupon checks. Please wait a few minutes and try again.',
    );
    await expect(page.locator('#hbcCouponInput')).toBeEditable();
    await expect(page.locator('#hbcApplyCouponBtn')).toBeEnabled();
    await expect(page.locator('#hbcRemoveCoupon')).toHaveCount(0);
    await expect(page.locator('#hbcPageRoot')).toContainText(`₹${MOCK_CART_SUBTOTAL}`);
    expect(intercepted).toBe(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C2. rate limit HTTP 429 error response displays message, applies no discount, and keeps UI usable', async ({
    page,
    safetyGuard,
  }) => {
    let intercepted = 0;
    await page.route(VALIDATE_COUPON_URL, async (route) => {
      intercepted += 1;
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_COUPON_HTTP_429),
      });
    });

    await seedMockCart(page);
    await page.locator('#hbcCouponInput').fill(MOCK_COUPON_CODE);
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.err')).toContainText(/too many requests/i);
    await expect(page.locator('#hbcCouponInput')).toBeEditable();
    await expect(page.locator('#hbcApplyCouponBtn')).toBeEnabled();
    await expect(page.locator('#hbcRemoveCoupon')).toHaveCount(0);
    await expect(page.locator('#hbcPageRoot')).toContainText(`₹${MOCK_CART_SUBTOTAL}`);
    expect(intercepted).toBe(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('D. request contract sends only p_code and p_subtotal with zero customer PII (and blank input never calls RPC)', async ({
    page,
    safetyGuard,
  }) => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    await page.route(VALIDATE_COUPON_URL, async (route) => {
      capturedBodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCouponInvalid()),
      });
    });

    await seedMockCart(page);

    // Seed checkout form draft PII to prove applyCoupon never leaks it into validate_coupon
    await page.evaluate(() => {
      window.localStorage.setItem('hbl_saved_mobile', '9000000001');
      window.localStorage.setItem('hbl_saved_address', '123 Synthetic Test Street');
    });

    // Blank submission must fail client-side without invoking the RPC
    await page.locator('#hbcCouponInput').fill('   ');
    await page.locator('#hbcApplyCouponBtn').click();
    await expect(page.locator('.hbc-feedback.err')).toContainText('Please enter a coupon code.');
    expect(capturedBodies).toHaveLength(0);

    // Non-blank submission sends strictly { p_code, p_subtotal }
    await page.locator('#hbcCouponInput').fill('contractcheck');
    await page.locator('#hbcApplyCouponBtn').click();
    await expect(page.locator('.hbc-feedback.err')).toContainText(
      'Invalid or inactive coupon code.',
    );

    expect(capturedBodies).toHaveLength(1);
    const body = capturedBodies[0];
    expect(Object.keys(body).sort()).toEqual(['p_code', 'p_subtotal']);
    expect(body.p_code).toBe('CONTRACTCHECK');
    expect(typeof body.p_subtotal).toBe('number');
    expect(body.p_subtotal).toBe(MOCK_CART_SUBTOTAL);

    for (const forbidden of ['email', 'phone', 'mobile', 'name', 'address', 'user_id', 'p_email', 'p_phone']) {
      expect(body).not.toHaveProperty(forbidden);
    }
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('E. recovery allows retrying coupon after transient HTTP 500 failure', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    await page.route(VALIDATE_COUPON_URL, async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated transient server error.' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCouponValid()),
      });
    });

    await seedMockCart(page);

    await page.locator('#hbcCouponInput').fill(MOCK_COUPON_CODE);
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.err')).toContainText(
      /simulated transient server error/i,
    );
    await expect(page.locator('#hbcRemoveCoupon')).toHaveCount(0);
    expect(attempts).toBe(1);

    // Retry with same coupon after backend recovers
    await page.locator('#hbcCouponInput').fill(MOCK_COUPON_CODE);
    await page.locator('#hbcApplyCouponBtn').click();

    await expect(page.locator('.hbc-feedback.ok')).toContainText(
      `Coupon ${MOCK_COUPON_CODE} applied — saving ₹50!`,
    );
    await expect(page.locator('#hbcPageRoot')).toContainText(`₹${MOCK_CART_SUBTOTAL - 50}`);
    expect(attempts).toBe(2);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
