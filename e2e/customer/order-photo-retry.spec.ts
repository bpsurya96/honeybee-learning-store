import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';
import {
  MOCK_CHECKOUT_CUSTOMER,
  MOCK_CUSTOMIZED_PHOTO_ITEM,
  MOCK_PHOTO_ORDER_NUMBER,
  SYNTHETIC_CHILD_PNG_BUFFER,
  mockPhotoOrderConfirmation,
} from '../fixtures/mock-data';
import { clearCartStorage, countIndexedDbPhotos, readCart } from '../helpers/storage-utils';

const CREATE_ORDER_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/create_store_order`;
const ABANDONED_CART_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/upsert_abandoned_cart`;
const ORDER_NOTIFICATIONS_URL = `https://${SUPABASE_HOST}/functions/v1/order-notifications`;
const TELEGRAM_NOTIFY_URL = `https://${SUPABASE_HOST}/functions/v1/telegram-notify`;

/** Adds a synthetic customized item + PNG File directly via HBLCart.addItem (stores photo in IndexedDB). */
async function addCustomizedItemWithPhoto(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(
    async ({ item, pngBase64 }) => {
      const bin = atob(pngBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], 'synthetic-child.png', { type: 'image/png' });
      const cartApi = (
        window as unknown as {
          HBLCart: {
            addItem: (it: Record<string, unknown>, f?: File, opts?: { open?: boolean }) => void;
            getItems: () => Array<{ cart_key: string }>;
          };
        }
      ).HBLCart;
      cartApi.addItem({ ...item }, file, { open: false });
      await new Promise((r) => setTimeout(r, 250));
      const all = cartApi.getItems();
      return all[0]?.cart_key || '';
    },
    {
      item: MOCK_CUSTOMIZED_PHOTO_ITEM,
      pngBase64: SYNTHETIC_CHILD_PNG_BUFFER.toString('base64'),
    },
  );
}

async function fillCheckoutForm(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('#hbcPageOrderForm')).toBeVisible();
  await page.locator('#hbcPageName').fill(MOCK_CHECKOUT_CUSTOMER.name);
  await page.locator('#hbcPagePhone').fill(MOCK_CHECKOUT_CUSTOMER.phone);
  await page.locator('#hbcPageEmail').fill(MOCK_CHECKOUT_CUSTOMER.email);
  await page.locator('#hbcPageAddress').fill(MOCK_CHECKOUT_CUSTOMER.address);
  await page.locator('#hbcPageNotes').fill(MOCK_CHECKOUT_CUSTOMER.notes);
}

function parseMultipartSummary(rawBody: string, contentType: string) {
  const match = contentType.match(/boundary=([^;\s]+)/i);
  const boundary = match ? match[1].replace(/^"|"$/g, '') : '';
  const fields: Record<string, string> = {};
  const filenames: string[] = [];

  if (boundary && rawBody) {
    const parts = rawBody.split(`--${boundary}`);
    for (const part of parts) {
      if (!part.includes('Content-Disposition')) continue;
      const nameMatch = part.match(/name="([^"]+)"/);
      if (!nameMatch) continue;
      const fileMatch = part.match(/filename="([^"]+)"/);
      if (fileMatch) {
        filenames.push(fileMatch[1]);
      } else {
        const sep = part.indexOf('\r\n\r\n');
        if (sep !== -1) {
          fields[nameMatch[1]] = part.slice(sep + 4).replace(/\r\n$/, '');
        }
      }
    }
  }
  return { fields, filenames };
}

test.describe('T23 — Mocked Order Photo Delivery & Retry', () => {
  test('A. child photo persists in IndexedDB across navigation and reload, hydrating in Cart', async ({
    page,
    safetyGuard,
  }) => {
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await clearCartStorage(page);

    const cartKey = await addCustomizedItemWithPhoto(page);
    expect(cartKey).toBeTruthy();
    expect(await countIndexedDbPhotos(page)).toBe(1);

    // Navigate away and back to cart
    await page.goto('/faq.html', { waitUntil: 'networkidle' });
    expect(await countIndexedDbPhotos(page)).toBe(1);

    await page.goto('/cart.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbcPageRoot')).toContainText(MOCK_CUSTOMIZED_PHOTO_ITEM.title);
    await expect(page.locator('#hbcPageRoot')).toContainText(/photo/i);
    expect(await countIndexedDbPhotos(page)).toBe(1);

    // Refresh cart and confirm photo remains persisted in IndexedDB
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#hbcPageRoot')).toContainText(MOCK_CUSTOMIZED_PHOTO_ITEM.title);
    expect(await countIndexedDbPhotos(page)).toBe(1);

    await clearCartStorage(page);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('B. checkout is blocked when customized item requires a child photo that is missing', async ({
    page,
    safetyGuard,
  }) => {
    let orderCalls = 0;
    await page.route(CREATE_ORDER_URL, async (route) => {
      orderCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockPhotoOrderConfirmation()),
      });
    });

    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await clearCartStorage(page);
    await page.evaluate((item) => {
      window.localStorage.setItem(
        'hbl_v3_cart',
        JSON.stringify([{ ...item, cart_key: 'e2e-missing-photo-key' }]),
      );
    }, MOCK_CUSTOMIZED_PHOTO_ITEM);

    await page.goto('/cart.html', { waitUntil: 'networkidle' });
    await fillCheckoutForm(page);
    await page.locator('#hbcPageSubmitBtn').click();

    await expect(page.locator('#hbcPageErr')).toBeVisible();
    await expect(page.locator('#hbcPageErr')).toContainText(
      `Please re-select the child photo for "${MOCK_CUSTOMIZED_PHOTO_ITEM.title}" in your cart before placing the order.`,
    );
    expect(orderCalls).toBe(0);
    expect(page.url()).toContain('/cart.html');
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C, D, E, F. photo delivery failure retains retry state & IDB; failed retry keeps button; successful retry clears IDB & retry key without re-creating order', async ({
    page,
    safetyGuard,
  }) => {
    const orderCalls: Array<Record<string, unknown>> = [];
    const abandonedCalls: number[] = [];
    const telegramCalls: Array<Record<string, unknown>> = [];
    const photoCalls: Array<{ fields: Record<string, string>; filenames: string[] }> = [];
    const jsonNotifyCalls: Array<Record<string, unknown>> = [];

    let photoAttempt = 0;

    await page.route(CREATE_ORDER_URL, async (route) => {
      orderCalls.push((route.request().postDataJSON() || {}) as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockPhotoOrderConfirmation()),
      });
    });

    await page.route(ABANDONED_CART_URL, async (route) => {
      abandonedCalls.push(1);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, mocked: true }),
      });
    });

    await page.route(TELEGRAM_NOTIFY_URL, async (route) => {
      telegramCalls.push((route.request().postDataJSON() || {}) as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, mocked: true }),
      });
    });

    await page.route(ORDER_NOTIFICATIONS_URL, async (route) => {
      const req = route.request();
      const ct = req.headers()['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        photoAttempt += 1;
        const buf = req.postDataBuffer();
        const parsed = parseMultipartSummary(buf ? buf.toString('latin1') : '', ct);
        photoCalls.push(parsed);

        // Attempt 1 (checkout) & Attempt 2 (first manual retry) fail; Attempt 3 succeeds.
        if (photoAttempt <= 2) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false, error: 'Simulated photo delivery failure.' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, mocked: true }),
        });
        return;
      }

      jsonNotifyCalls.push((req.postDataJSON() || {}) as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, mocked: true }),
      });
    });

    // Seed customized item WITH synthetic PNG in IndexedDB
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    await clearCartStorage(page);
    await page.evaluate(() => window.sessionStorage.removeItem('hbl_last_order'));
    await addCustomizedItemWithPhoto(page);
    expect(await countIndexedDbPhotos(page)).toBe(1);

    await page.goto('/cart.html', { waitUntil: 'networkidle' });
    await fillCheckoutForm(page);
    await page.locator('#hbcPageSubmitBtn').click();

    // C. Order succeeded & redirected, while photo delivery failure shows warning + retains IDB & retry state
    await page.waitForURL(new RegExp(`/order-confirmation\\?order=${MOCK_PHOTO_ORDER_NUMBER}`));
    await expect(page.locator('#ocOrderNum')).toHaveText(MOCK_PHOTO_ORDER_NUMBER);
    await expect(page.locator('#ocPhotoRecovery')).toBeVisible();
    await expect(page.locator('#ocRetryPhotosBtn')).toBeVisible({ timeout: 10_000 });

    expect(orderCalls).toHaveLength(1);
    const orderIdemKey = orderCalls[0].p_idempotency_key as string;
    expect(orderIdemKey).toMatch(/^cart-.+/);

    // Cart cleared on order success, but IndexedDB photo MUST remain saved
    expect(await readCart(page)).toEqual([]);
    expect(await countIndexedDbPhotos(page)).toBe(1);

    // Verify checkout-time send_order_photos multipart request contract
    expect(photoCalls).toHaveLength(1);
    expect(photoCalls[0].fields).toMatchObject({
      action: 'send_order_photos',
      order_number: MOCK_PHOTO_ORDER_NUMBER,
      idempotency_key: orderIdemKey,
    });
    expect(photoCalls[0].filenames).toHaveLength(1);
    expect(photoCalls[0].filenames[0]).toMatch(/synthetic-child\.png$/i);

    // Failure alert to telegram-notify was mocked locally; JSON order-notifications fired once
    expect(jsonNotifyCalls).toHaveLength(1);
    expect(telegramCalls).toHaveLength(1);
    expect(abandonedCalls).toHaveLength(1);

    // Confirm retry state stored in sessionStorage
    const stateAfterCheckout = await page.evaluate(() =>
      JSON.parse(window.sessionStorage.getItem('hbl_last_order') || '{}'),
    );
    expect(stateAfterCheckout.photo_delivery_warning).toBe(true);
    expect(stateAfterCheckout.photo_delivery_status).toBe('failed');
    expect(stateAfterCheckout.photo_retry_key).toBe(orderIdemKey);

    // E. First manual retry fails — retry button remains enabled, IDB preserved, no new order
    await page.locator('#ocRetryPhotosBtn').click();
    await expect(page.locator('#ocRetryStatus')).toContainText(
      /could not send automatically/i,
    );
    await expect(page.locator('#ocRetryPhotosBtn')).toBeVisible();
    await expect(page.locator('#ocRetryPhotosBtn')).toBeEnabled();
    expect(await countIndexedDbPhotos(page)).toBe(1);
    expect(photoCalls).toHaveLength(2);
    expect(photoCalls[1].fields).toMatchObject({
      action: 'send_order_photos',
      is_retry: '1',
      order_number: MOCK_PHOTO_ORDER_NUMBER,
      idempotency_key: orderIdemKey,
    });
    expect(orderCalls).toHaveLength(1);

    // D. Second manual retry succeeds — IDB cleared, retry key removed, status updated, button hidden
    await page.locator('#ocRetryPhotosBtn').click();
    await expect(page.locator('#ocRetryStatus')).toContainText(/photo sent successfully/i);
    await expect(page.locator('#ocRetryPhotosBtn')).toBeHidden();

    expect(photoCalls).toHaveLength(3);
    expect(photoCalls[2].fields).toMatchObject({
      action: 'send_order_photos',
      is_retry: '1',
      order_number: MOCK_PHOTO_ORDER_NUMBER,
      idempotency_key: orderIdemKey,
    });
    expect(photoCalls[2].filenames).toHaveLength(1);

    // Allow IDB clear transaction to settle
    await expect.poll(() => countIndexedDbPhotos(page)).toBe(0);

    const stateAfterRetry = await page.evaluate(() =>
      JSON.parse(window.sessionStorage.getItem('hbl_last_order') || '{}'),
    );
    expect(stateAfterRetry.photo_delivery_warning).toBe(false);
    expect(stateAfterRetry.photo_delivery_status).toBe('emailed');
    expect(stateAfterRetry.photo_retry_key).toBeUndefined();

    // Still strictly 1 order created — zero duplicate orders
    expect(orderCalls).toHaveLength(1);
    // F. Safety guard saw zero unmocked writes
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
