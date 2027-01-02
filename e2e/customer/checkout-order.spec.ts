import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';
import {
  MOCK_CART_ITEM,
  MOCK_CART_SUBTOTAL,
  MOCK_CHECKOUT_CUSTOMER,
  MOCK_ORDER_NUMBER,
  mockOrderConfirmation,
} from '../fixtures/mock-data';
import { clearCartStorage, readCart } from '../helpers/storage-utils';

const CREATE_ORDER_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/create_store_order`;
const ABANDONED_CART_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/upsert_abandoned_cart`;
const ORDER_NOTIFICATIONS_URL = `https://${SUPABASE_HOST}/functions/v1/order-notifications`;
const TELEGRAM_NOTIFY_URL = `https://${SUPABASE_HOST}/functions/v1/telegram-notify`;

interface CapturedRequest {
  method: string;
  url: string;
  body: Record<string, unknown>;
}

async function seedCheckoutCartAndFillForm(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/about.html', { waitUntil: 'networkidle' });
  await clearCartStorage(page);
  await page.evaluate((item) => {
    window.sessionStorage.removeItem('hbl_last_order');
    window.localStorage.setItem('hbl_v3_cart', JSON.stringify([item]));
  }, MOCK_CART_ITEM);

  await page.goto('/cart.html', { waitUntil: 'networkidle' });
  await expect(page.locator('#hbcPageOrderForm')).toBeVisible();

  await page.locator('#hbcPageName').fill(MOCK_CHECKOUT_CUSTOMER.name);
  await page.locator('#hbcPagePhone').fill(MOCK_CHECKOUT_CUSTOMER.phone);
  await page.locator('#hbcPageEmail').fill(MOCK_CHECKOUT_CUSTOMER.email);
  await page.locator('#hbcPageAddress').fill(MOCK_CHECKOUT_CUSTOMER.address);
  await page.locator('#hbcPageNotes').fill(MOCK_CHECKOUT_CUSTOMER.notes);
}

/**
 * Installs explicit local mocks for every write-capable request checkout can emit.
 * Never calls route.continue() for any write endpoint.
 */
async function installCheckoutMocks(
  page: import('@playwright/test').Page,
  opts: {
    orderHandler?: (route: import('@playwright/test').Route, captured: CapturedRequest) => Promise<void>;
  } = {},
) {
  const orderCalls: CapturedRequest[] = [];
  const abandonedCartCalls: CapturedRequest[] = [];
  const orderNotifyCalls: CapturedRequest[] = [];
  const telegramCalls: CapturedRequest[] = [];

  await page.route(CREATE_ORDER_URL, async (route) => {
    const req = route.request();
    const rec: CapturedRequest = {
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    };
    orderCalls.push(rec);
    if (opts.orderHandler) {
      await opts.orderHandler(route, rec);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockOrderConfirmation()),
    });
  });

  await page.route(ABANDONED_CART_URL, async (route) => {
    const req = route.request();
    abandonedCartCalls.push({
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, mocked: true }),
    });
  });

  await page.route(ORDER_NOTIFICATIONS_URL, async (route) => {
    const req = route.request();
    orderNotifyCalls.push({
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, mocked: true }),
    });
  });

  await page.route(TELEGRAM_NOTIFY_URL, async (route) => {
    const req = route.request();
    telegramCalls.push({
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, mocked: true }),
    });
  });

  return { orderCalls, abandonedCartCalls, orderNotifyCalls, telegramCalls };
}

test.describe('T21 — Mocked Checkout & Order Placement', () => {
  test('A & B & E & F. successful checkout matches SQL RPC contract, isolates Edge Functions, clears cart, redirects, and reload does not re-submit', async ({
    page,
    safetyGuard,
  }) => {
    const mocks = await installCheckoutMocks(page);

    await seedCheckoutCartAndFillForm(page);
    await page.locator('#hbcPageSubmitBtn').click();

    await page.waitForURL(new RegExp(`/order-confirmation\\?order=${MOCK_ORDER_NUMBER}`));
    await expect(page.locator('#ocOrderNum')).toHaveText(MOCK_ORDER_NUMBER);
    await expect(page.locator('#ocDetails')).toContainText(MOCK_CHECKOUT_CUSTOMER.name);
    await expect(page.locator('#ocDetails')).toContainText(MOCK_CHECKOUT_CUSTOMER.email);
    await expect(page.locator('#ocDetails')).toContainText(MOCK_CART_ITEM.title);
    await expect(page.locator('#ocDetails')).toContainText(`₹${MOCK_CART_SUBTOTAL}`);

    // B. Exact SQL RPC contract verification
    expect(mocks.orderCalls).toHaveLength(1);
    const call = mocks.orderCalls[0];
    expect(call.method).toBe('POST');
    expect(call.url).toBe(CREATE_ORDER_URL);
    expect(Object.keys(call.body).sort()).toEqual([
      'p_attribution',
      'p_customer',
      'p_idempotency_key',
      'p_items',
    ]);

    const idemKey = call.body.p_idempotency_key as string;
    expect(typeof idemKey).toBe('string');
    expect(idemKey).toMatch(/^cart-.+/);

    const customer = call.body.p_customer as Record<string, unknown>;
    expect(customer).toEqual({
      name: MOCK_CHECKOUT_CUSTOMER.name,
      email: MOCK_CHECKOUT_CUSTOMER.email,
      phone: MOCK_CHECKOUT_CUSTOMER.phone,
      billing_address: MOCK_CHECKOUT_CUSTOMER.address,
      notes: MOCK_CHECKOUT_CUSTOMER.notes,
      coupon_code: '',
      redeem_points: 0,
    });

    const items = call.body.p_items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      item_kind: MOCK_CART_ITEM.item_kind,
      product_id: MOCK_CART_ITEM.product_id,
      product_slug: MOCK_CART_ITEM.product_slug,
      product_type: MOCK_CART_ITEM.product_type,
      quantity: MOCK_CART_ITEM.quantity,
      has_photo_attachment: false,
      child_photo_path: null,
    });
    // Server computes prices/discounts/totals authoritatively — client must NOT send price fields
    expect(items[0]).not.toHaveProperty('unit_price');
    expect(items[0]).not.toHaveProperty('total_price');
    expect(call.body).not.toHaveProperty('total_amount');

    const attr = call.body.p_attribution as Record<string, unknown>;
    expect(Object.keys(attr).sort()).toEqual([
      'landing_page',
      'traffic_source',
      'utm_campaign',
      'utm_medium',
      'utm_source',
    ]);

    // E. Edge Function & abandoned-cart notification isolation + exact contracts
    expect(mocks.orderNotifyCalls).toHaveLength(1);
    expect(mocks.orderNotifyCalls[0].method).toBe('POST');
    expect(mocks.orderNotifyCalls[0].body).toEqual({
      order_number: MOCK_ORDER_NUMBER,
      idempotency_key: idemKey,
    });
    expect(mocks.abandonedCartCalls).toHaveLength(1);
    expect(mocks.abandonedCartCalls[0].body).toMatchObject({
      p_consent: false,
      p_customer_name: null,
      p_customer_email: null,
      p_customer_phone: null,
      p_converted_order_number: MOCK_ORDER_NUMBER,
    });
    expect(mocks.telegramCalls).toHaveLength(0);

    // F. Cart cleared & confirmation reload does not re-submit order
    expect(await readCart(page)).toEqual([]);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#ocOrderNum')).toHaveText(MOCK_ORDER_NUMBER);
    await expect(page.locator('#ocDetails')).toContainText(MOCK_CART_ITEM.title);
    expect(mocks.orderCalls).toHaveLength(1);
    expect(mocks.orderNotifyCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C1. duplicate submit while first order request is pending is ignored', async ({
    page,
    safetyGuard,
  }) => {
    let releaseResponse: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });

    const mocks = await installCheckoutMocks(page, {
      orderHandler: async (route) => {
        await gate;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockOrderConfirmation()),
        });
      },
    });

    await seedCheckoutCartAndFillForm(page);
    const submitBtn = page.locator('#hbcPageSubmitBtn');
    await submitBtn.click();

    // Button disables immediately and shows in-flight status
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toContainText(/placing order/i);

    // Force a second form submit event while request is in flight (_submitting guard)
    await page.evaluate(() => {
      const form = document.getElementById('hbcPageOrderForm') as HTMLFormElement | null;
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(200);
    expect(mocks.orderCalls).toHaveLength(1);

    releaseResponse!();
    await page.waitForURL(new RegExp(`/order-confirmation\\?order=${MOCK_ORDER_NUMBER}`));
    expect(mocks.orderCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C2 & D. failed HTTP 500 preserves cart, shows error, blocks redirect, and retry reuses the SAME idempotency key', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    const mocks = await installCheckoutMocks(page, {
      orderHandler: async (route) => {
        attempts += 1;
        if (attempts === 1) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Simulated transient order server error.' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockOrderConfirmation()),
        });
      },
    });

    await seedCheckoutCartAndFillForm(page);
    await page.locator('#hbcPageSubmitBtn').click();

    // D. Failure UX: useful error shown, stayed on /cart.html, cart preserved, no order-notifications fired
    await expect(page.locator('#hbcPageErr')).toBeVisible();
    await expect(page.locator('#hbcPageErr')).toContainText(
      /simulated transient order server error/i,
    );
    expect(page.url()).toContain('/cart.html');
    expect((await readCart(page)).length).toBe(1);
    await expect(page.locator('#hbcPageSubmitBtn')).toBeEnabled();
    expect(mocks.orderCalls).toHaveLength(1);
    expect(mocks.orderNotifyCalls).toHaveLength(0);
    // Failure alert to telegram-notify was intercepted locally (never sent)
    expect(mocks.telegramCalls).toHaveLength(1);
    expect(mocks.telegramCalls[0].url).toBe(TELEGRAM_NOTIFY_URL);

    const firstKey = mocks.orderCalls[0].body.p_idempotency_key;
    expect(typeof firstKey).toBe('string');

    // C2. Retry reuses the EXACT same idempotency key and succeeds cleanly
    await page.locator('#hbcPageSubmitBtn').click();
    await page.waitForURL(new RegExp(`/order-confirmation\\?order=${MOCK_ORDER_NUMBER}`));
    expect(mocks.orderCalls).toHaveLength(2);
    expect(mocks.orderCalls[1].body.p_idempotency_key).toBe(firstKey);
    expect(mocks.orderNotifyCalls).toHaveLength(1);
    expect(await readCart(page)).toEqual([]);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
