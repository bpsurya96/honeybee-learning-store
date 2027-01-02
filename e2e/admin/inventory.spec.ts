import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_DELETE_BLOCKED_ERROR,
  MOCK_INV_IDS,
  MOCK_INVENTORY_ERROR,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockInventoryAdjustments,
  mockInventoryCategories,
  mockInventoryInjectionFixtures,
  mockInventoryProducts,
  mockInventoryWithManyVariations,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';
import fs from 'node:fs/promises';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const BASE = `https://${SUPABASE_HOST}`;

interface CapturedCall {
  method: string;
  url: string;
  body: unknown;
}

function parseBody(route: Route): unknown {
  const raw = route.request().postData();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function seedSyntheticAdminSession(page: Page): Promise<void> {
  const session = mockAdminSession();
  await page.addInitScript(
    ({ key, sess }) => {
      window.localStorage.setItem(key, JSON.stringify(sess));
    },
    { key: AUTH_STORAGE_KEY, sess: session },
  );
}

interface InventoryMockConfig {
  isAdmin?: boolean;
  products?: Array<Record<string, unknown>>;
  categories?: Array<Record<string, unknown>>;
  adjustments?: Array<Record<string, unknown>>;
  productsGetHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  categoriesGetHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  adjustmentsGetHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  productsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  categoriesWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  variationsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  ageGroupsHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  rpcHandler?: (rpcName: string, route: Route, call: CapturedCall) => Promise<boolean>;
  telegramHandler?: (route: Route, call: CapturedCall) => Promise<void>;
}

async function installInventoryMocks(page: Page, cfg: InventoryMockConfig = {}) {
  const calls = {
    isAdmin: [] as CapturedCall[],
    productsGet: [] as CapturedCall[],
    productsWrite: [] as CapturedCall[],
    categoriesGet: [] as CapturedCall[],
    categoriesWrite: [] as CapturedCall[],
    adjustmentsGet: [] as CapturedCall[],
    variationsWrite: [] as CapturedCall[],
    ageGroups: [] as CapturedCall[],
    images: [] as CapturedCall[],
    includedItems: [] as CapturedCall[],
    rpcs: [] as Array<CapturedCall & { name: string }>,
    telegram: [] as CapturedCall[],
    storage: [] as CapturedCall[],
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ADMIN_USER),
    });
  });

  await page.route(`${BASE}/storage/v1/**`, async (route) => {
    calls.storage.push({ method: route.request().method(), url: route.request().url(), body: null });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/functions/v1/telegram-notify`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.telegram.push(call);
    if (cfg.telegramHandler) {
      await cfg.telegramHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, status: 'sent' }),
    });
  });

  await page.route(`${BASE}/rest/v1/rpc/*`, async (route) => {
    const url = route.request().url();
    const name = new URL(url).pathname.replace('/rest/v1/rpc/', '').split('/')[0];
    const call = { name, method: route.request().method(), url, body: parseBody(route) };
    calls.rpcs.push(call);

    if (name === 'is_hbl_admin') {
      calls.isAdmin.push(call);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cfg.isAdmin ?? true) });
      return;
    }
    if (name === 'is_hbl_owner') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(true) });
      return;
    }
    if (name === 'get_v2_dashboard_summary') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockEmptyDashboardSummary(30)) });
      return;
    }
    if (cfg.rpcHandler && (await cfg.rpcHandler(name, route, call))) {
      return;
    }
    if (name === 'admin_duplicate_product') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, product_id: MOCK_INV_IDS.newProd, slug: 'e2e-dino-book-copy', name: 'E2E Dino Activity Book (Copy)' }) });
      return;
    }
    if (name === 'admin_delete_product_safe') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deleted: true, product_id: (call.body as Record<string, unknown>)?.p_product_id, unreferenced_storage_paths: [] }) });
      return;
    }
    if (name === 'admin_bulk_update_prices') {
      const updates = ((call.body as Record<string, unknown>)?.p_updates as unknown[]) || [];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, updated: updates.length }) });
      return;
    }
    if (name === 'admin_adjust_variation_stock') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ variation_id: (call.body as Record<string, unknown>)?.p_variation_id, new_qty: (call.body as Record<string, unknown>)?.p_new_qty }) });
      return;
    }
    if (name === 'admin_adjust_product_stock') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ product_id: (call.body as Record<string, unknown>)?.p_product_id, new_qty: (call.body as Record<string, unknown>)?.p_new_qty }) });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/products*`, async (route) => {
    const method = route.request().method();
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    if (method === 'GET' || method === 'HEAD') {
      calls.productsGet.push(call);
      if (cfg.productsGetHandler) {
        await cfg.productsGetHandler(route, call);
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(cfg.products ?? mockInventoryProducts()),
      });
      return;
    }
    calls.productsWrite.push(call);
    if (cfg.productsWriteHandler) {
      await cfg.productsWriteHandler(route, call);
      return;
    }
    if (method === 'POST') {
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: MOCK_INV_IDS.newProd }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  await page.route(`${BASE}/rest/v1/product_categories*`, async (route) => {
    const method = route.request().method();
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    if (method === 'GET' || method === 'HEAD') {
      calls.categoriesGet.push(call);
      if (cfg.categoriesGetHandler) {
        await cfg.categoriesGetHandler(route, call);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cfg.categories ?? mockInventoryCategories()) });
      return;
    }
    calls.categoriesWrite.push(call);
    if (cfg.categoriesWriteHandler) {
      await cfg.categoriesWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/inventory_adjustments*`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: null };
    calls.adjustmentsGet.push(call);
    if (cfg.adjustmentsGetHandler) {
      await cfg.adjustmentsGetHandler(route, call);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cfg.adjustments ?? mockInventoryAdjustments()) });
  });

  await page.route(`${BASE}/rest/v1/product_age_groups*`, async (route) => {
    const method = route.request().method();
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.ageGroups.push(call);
    if (cfg.ageGroupsHandler) {
      await cfg.ageGroupsHandler(route, call);
      return;
    }
    await route.fulfill({
      status: method === 'POST' ? 201 : 200,
      contentType: 'application/json',
      body: JSON.stringify(method === 'POST' ? { id: MOCK_INV_IDS.newAg } : []),
    });
  });

  await page.route(`${BASE}/rest/v1/product_variations*`, async (route) => {
    const method = route.request().method();
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.variationsWrite.push(call);
    if (cfg.variationsWriteHandler) {
      await cfg.variationsWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/product_images*`, async (route) => {
    calls.images.push({ method: route.request().method(), url: route.request().url(), body: parseBody(route) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/product_included_items*`, async (route) => {
    calls.includedItems.push({ method: route.request().method(), url: route.request().url(), body: parseBody(route) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  return calls;
}

function assertZeroEscapedTraffic(safetyGuard: {
  blocked: Array<{ category: string }>;
  unexpectedWrites: Array<unknown>;
  allowedSupabaseReads: Array<{ url: string }>;
}) {
  expect(safetyGuard.blocked.filter((b) => b.category === 'blocked_edge_function')).toEqual([]);
  expect(safetyGuard.unexpectedWrites).toEqual([]);
  expect(safetyGuard.allowedSupabaseReads).toEqual([]);
}

test.describe('T33 — Admin Inventory Management (Mocked)', () => {
  test('A. authorization denial (is_hbl_admin = false) hides app shell and makes zero inventory calls', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page, { isAdmin: false });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toHaveLength(1);
    expect(calls.productsGet).toHaveLength(0);
    expect(calls.categoriesGet).toHaveLength(0);
    expect(calls.adjustmentsGet).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B & C. initial load renders KPIs, Theme Books tab, and exact read contracts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    await expect(page.locator('#hbaApp')).toBeVisible();
    expect(calls.productsGet).toHaveLength(1);
    expect(calls.productsGet[0].url).toContain('product_age_groups');
    expect(calls.productsGet[0].url).toContain('product_variations');
    expect(calls.productsGet[0].url).toContain('product_images');
    expect(calls.productsGet[0].url).toContain('product_included_items');
    expect(calls.categoriesGet).toHaveLength(1);
    expect(calls.adjustmentsGet).toHaveLength(1);

    // 7 KPIs rendered (T33.1: Charts KPI added & archived products excluded from category counts)
    const kpis = page.locator('#invStats .hba-kpi');
    await expect(kpis).toHaveCount(7);
    await expect(kpis.nth(0)).toContainText('Theme Books');
    await expect(kpis.nth(0)).toContainText('2');
    await expect(kpis.nth(1)).toContainText('Ocean Kits');
    await expect(kpis.nth(1)).toContainText('1');
    await expect(kpis.nth(2)).toContainText('Divine Stories');
    await expect(kpis.nth(2)).toContainText('1');
    await expect(kpis.nth(3)).toContainText('Return Gifts');
    await expect(kpis.nth(3)).toContainText('1');
    await expect(kpis.nth(4)).toContainText('Charts');
    await expect(kpis.nth(4)).toContainText('1');
    await expect(kpis.nth(5)).toContainText('Low Stock');
    await expect(kpis.nth(5)).toContainText('2'); // var2 (3<=5) + ocean1 (4<=5)
    await expect(kpis.nth(6)).toContainText('Out of Stock');
    await expect(kpis.nth(6)).toContainText('2'); // var3 (0) + returnGift1 (0)

    // Theme Books table shows non-archived products only
    const table = page.locator('#invProductsTable');
    await expect(table).toContainText('E2E Dino Activity Book');
    await expect(table).toContainText('2 age group(s)');
    await expect(table).toContainText('From ₹299');
    await expect(table).toContainText('3 variation(s)');
    await expect(table).toContainText('E2E Space Explorer Book');
    await expect(table).not.toContainText('E2E Archived Theme Book');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D, E & F. Ocean Kits, Divine Stories, Return Gifts, and Charts tabs render category details', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    await page.locator('[data-inv-tab="ocean_kits"]').click();
    await expect(page.locator('#invCatTitle')).toHaveText('Ocean Kits');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Ocean Discovery Kit');
    await expect(page.locator('#invProductsTable')).toContainText('Ages 3–6 Years');
    await expect(page.locator('#invProductsTable')).toContainText('1 item(s)');
    await expect(page.locator('#invProductsTable')).toContainText('₹440');

    await page.locator('[data-inv-tab="divine_stories"]').click();
    await expect(page.locator('#invCatTitle')).toHaveText('Divine Stories');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Little Krishna Stories');
    await expect(page.locator('#invProductsTable')).toContainText('Krishna');
    await expect(page.locator('#invProductsTable')).toContainText('Std ₹75');
    await expect(page.locator('#invProductsTable')).toContainText('Cust ₹90');

    await page.locator('[data-inv-tab="return_gifts"]').click();
    await expect(page.locator('#invCatTitle')).toHaveText('Return Gifts');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Birthday Return Gift Pack');
    await expect(page.locator('#invProductsTable')).toContainText('MOQ 10 sets');
    await expect(page.locator('#invProductsTable')).toContainText('Custom tag');

    await page.locator('[data-inv-tab="charts"]').click();
    await expect(page.locator('#invCatTitle')).toHaveText('Reusable Charts');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Wipe-Clean Alphabet Chart');
    await expect(page.locator('#invProductsTable')).toContainText('₹149');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. Theme Book editor steps expose Standard, Customized, Age-wise images & live preview switching', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator(`[data-p-edit="${MOCK_INV_IDS.theme1}"]`).click();

    await expect(page.locator('#hbaDrawer')).toBeVisible();
    await page.locator('[data-ed-step="images"]').click();
    await expect(page.locator('#hbaDrawerBody')).toContainText('A. Standard Version Images');
    await expect(page.locator('#hbaDrawerBody')).toContainText('B. Customized Version Images');
    await expect(page.locator('#hbaDrawerBody')).toContainText('C. Age-wise Versions');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Age 2–5 — Main Cover Image');

    await page.locator('[data-ed-step="variations"]').click();
    await expect(page.locator('#hbaDrawerBody')).toContainText('Pricing & Stock Variations');
    await expect(page.locator('#hbaDrawerBody table tbody tr')).toHaveCount(3);

    // Switch to Storefront Preview modal and toggle Edition / Age buttons
    await page.locator('#edPreviewBtn').click();
    await expect(page.locator('#hbaDrawerTitle')).toContainText('Storefront Preview: E2E Dino Activity Book');
    await page.locator('[data-pv-ed="customized"]').click();
    await expect(page.locator('[data-pv-ed="customized"]')).toHaveClass(/active/);
    await page.locator(`[data-pv-ag="${MOCK_INV_IDS.ag1}"]`).click();
    await expect(page.locator(`[data-pv-ag="${MOCK_INV_IDS.ag1}"]`)).toHaveClass(/active/);
    await page.locator('#pvBackBtn').click();
    await expect(page.locator('#edSaveBtn')).toBeVisible();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. product creation validates required fields/discount/duplicate slug and sends exact POST contracts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invAddProductBtn').click();

    // 1. Empty name rejected
    await page.locator('#edSaveBtn').click();
    await expect(page.locator('#edError')).toContainText('Product name is required.');

    // 2. Discount > regular price rejected
    await page.locator('#edName').fill('E2E New Unique Book');
    await page.locator('#edPrice').fill('200');
    await page.locator('#edDiscPrice').fill('250');
    await page.locator('#edSaveBtn').click();
    await expect(page.locator('#edError')).toContainText('Discounted price cannot exceed the regular price.');

    // 3. Duplicate slug rejected
    await page.locator('#edDiscPrice').fill('');
    await page.locator('#edSlug').fill('e2e-dino-book');
    await page.locator('#edSaveBtn').click();
    await expect(page.locator('#edError')).toContainText('already exists');

    expect(calls.productsWrite).toHaveLength(0);

    // 4. Valid creation persists product + age groups + variations
    await page.locator('#edSlug').fill('e2e-jungle-book');
    await page.locator('#edName').fill('E2E Jungle Activity Book');
    await page.locator('#edThemeName').fill('Jungle');
    await page.locator('#edPrice').fill('299');
    await page.locator('#edSaveBtn').click();

    await expect(page.locator('#hbaDrawer')).toBeHidden();
    expect(calls.productsWrite).toHaveLength(1);
    expect(calls.productsWrite[0].method).toBe('POST');
    expect(calls.productsWrite[0].body).toMatchObject({
      slug: 'e2e-jungle-book',
      category_slug: 'theme_books',
      name: 'E2E Jungle Activity Book',
      base_price: 299,
      is_active: true,
      is_customizable: true,
    });
    expect(calls.ageGroups.filter((c) => c.method === 'POST')).toHaveLength(3);
    expect(calls.variationsWrite.filter((c) => c.method === 'POST')).toHaveLength(6);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I. editing product, active toggle, archive/restore, reorder, and duplicate send exact contracts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    // Edit existing product (slug must be readonly)
    await page.locator(`[data-p-edit="${MOCK_INV_IDS.theme1}"]`).click();
    await expect(page.locator('#edSlug')).toHaveAttribute('readonly', '');
    await page.locator('#edName').fill('E2E Dino Activity Book Updated');
    await page.locator('#edBadge').fill('Bestseller');
    await page.locator('#edSaveBtn').click();

    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].method).toBe('PATCH');
    expect(calls.productsWrite[0].url).toContain(`id=eq.${MOCK_INV_IDS.theme1}`);
    expect(calls.productsWrite[0].body).toMatchObject({
      name: 'E2E Dino Activity Book Updated',
      badge: 'Bestseller',
      slug: 'e2e-dino-book',
    });

    // Active toggle
    calls.productsWrite.length = 0;
    await page.locator(`[data-toggle-active="${MOCK_INV_IDS.theme1}"]`).click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].method).toBe('PATCH');
    expect(calls.productsWrite[0].body).toEqual({ is_active: false });

    // Reorder (move first down swaps sort_order)
    calls.productsWrite.length = 0;
    await page.locator(`[data-move-dn="${MOCK_INV_IDS.theme1}"]`).click();
    await expect.poll(() => calls.productsWrite.length).toBe(2);
    expect(calls.productsWrite.map((c) => c.body)).toEqual(
      expect.arrayContaining([{ sort_order: 20 }, { sort_order: 10 }]),
    );

    // Archive
    calls.productsWrite.length = 0;
    await page.locator(`[data-p-arch="${MOCK_INV_IDS.theme1}"]`).click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].body).toMatchObject({ is_archived: true, is_active: false });

    // Duplicate (with confirm modal)
    await page.locator(`[data-p-dup="${MOCK_INV_IDS.theme1}"]`).click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_duplicate_product').length).toBe(1);
    expect(calls.rpcs.find((r) => r.name === 'admin_duplicate_product')!.body).toEqual({
      p_product_id: MOCK_INV_IDS.theme1,
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('J. product delete respects cancel safeguard, sends safe-delete RPC, and handles order-referenced block', async ({
    page,
    safetyGuard,
  }) => {
    let blockDelete = false;
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page, {
      rpcHandler: async (name, route) => {
        if (name === 'admin_delete_product_safe' && blockDelete) {
          await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify(MOCK_DELETE_BLOCKED_ERROR) });
          return true;
        }
        return false;
      },
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    // 1. Cancel sends zero RPCs
    await page.locator(`[data-p-del="${MOCK_INV_IDS.theme1}"]`).click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmCancel').click();
    await expect(page.locator('#hbaConfirmModal')).toBeHidden();
    expect(calls.rpcs.filter((r) => r.name === 'admin_delete_product_safe')).toHaveLength(0);

    // 2. Confirm blocked by past orders displays toast error & keeps row
    blockDelete = true;
    await page.locator(`[data-p-del="${MOCK_INV_IDS.theme1}"]`).click();
    await page.locator('#hbaConfirmOk').click();
    await expect(page.locator('#hbaToast')).toContainText('referenced by 2 order item(s)');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Dino Activity Book');

    // 3. Allowed safe delete calls exact RPC & zero Storage calls (empty unreferenced list)
    blockDelete = false;
    await page.locator(`[data-p-del="${MOCK_INV_IDS.theme2}"]`).click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_delete_product_safe').length).toBe(2);
    expect(calls.rpcs.filter((r) => r.name === 'admin_delete_product_safe')[1].body).toEqual({
      p_product_id: MOCK_INV_IDS.theme2,
    });
    expect(calls.storage).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('K. variation and product-level price/stock updates validate inputs and call exact RPCs', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory#stock', { waitUntil: 'networkidle' });

    // Validation rejects price <= 0 and negative stock
    await page.locator(`[data-sv-price="${MOCK_INV_IDS.var1}"]`).fill('0');
    await page.locator(`[data-sv-save="${MOCK_INV_IDS.var1}"]`).click();
    await expect(page.locator('#hbaToast')).toContainText('Price must be > 0');

    await page.locator(`[data-sv-price="${MOCK_INV_IDS.var1}"]`).fill('325');
    await page.locator(`[data-sv-stock="${MOCK_INV_IDS.var1}"]`).fill('-1');
    await page.locator(`[data-sv-save="${MOCK_INV_IDS.var1}"]`).click();
    await expect(page.locator('#hbaToast')).toContainText('Stock must be a whole number >= 0');
    expect(calls.variationsWrite).toHaveLength(0);

    // Valid variation update sends PATCH + admin_adjust_variation_stock RPC
    await page.locator(`[data-sv-stock="${MOCK_INV_IDS.var1}"]`).fill('18');
    await page.locator(`[data-sv-save="${MOCK_INV_IDS.var1}"]`).click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_adjust_variation_stock').length).toBe(1);
    expect(calls.variationsWrite[0].method).toBe('PATCH');
    expect(calls.variationsWrite[0].body).toEqual({ price_inr: 325, is_active: true });
    expect(calls.rpcs.find((r) => r.name === 'admin_adjust_variation_stock')!.body).toEqual({
      p_variation_id: MOCK_INV_IDS.var1,
      p_new_qty: 18,
      p_reason: 'Admin Inventory update',
    });

    // Valid product-level stock update (Ocean Kit) sends PATCH threshold + admin_adjust_product_stock RPC
    await page.locator(`[data-ps-qty="${MOCK_INV_IDS.ocean1}"]`).fill('15');
    await page.locator(`[data-ps-thr="${MOCK_INV_IDS.ocean1}"]`).fill('6');
    await page.locator(`[data-ps-reason="${MOCK_INV_IDS.ocean1}"]`).fill('Restocked batch');
    await page.locator(`[data-ps-save="${MOCK_INV_IDS.ocean1}"]`).click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_adjust_product_stock').length).toBe(1);
    expect(calls.productsWrite[0].body).toEqual({ low_stock_threshold: 6 });
    expect(calls.rpcs.find((r) => r.name === 'admin_adjust_product_stock')!.body).toEqual({
      p_product_id: MOCK_INV_IDS.ocean1,
      p_new_qty: 15,
      p_reason: 'Restocked batch',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L. bulk price update previews adjustments and calls admin_bulk_update_prices with exact payload', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invBulkPriceBtn').click();

    await page.locator('#bpMode').selectOption('percent');
    await page.locator('#bpValue').fill('10');
    await expect(page.locator('#bpPreviewWrap')).toContainText('E2E Dino Activity Book');
    await expect(page.locator('#bpPreviewWrap')).toContainText('+30'); // 10% of 299 rounded = 329 (+30)

    await page.locator('#bpApply').click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmOk').click();

    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_bulk_update_prices').length).toBe(1);
    const payload = calls.rpcs.find((r) => r.name === 'admin_bulk_update_prices')!.body as {
      p_updates: Array<{ kind: string; id: string; price: number; discount_price: number | null }>;
    };
    expect(payload.p_updates).toHaveLength(4); // 3 vars on theme1 + 1 var on theme2
    expect(payload.p_updates[0]).toEqual({
      kind: 'variation',
      id: MOCK_INV_IDS.var1,
      price: 329,
      discount_price: null,
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('M. search, status filter, stock matrix filters, and variation pagination work accurately', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, { products: mockInventoryWithManyVariations(26) });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    // Status filter: archived
    await page.locator('#invProdStatusFilter').selectOption('archived');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Archived Theme Book');
    await page.locator('#invProdStatusFilter').selectOption('featured');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Dino Activity Book');
    await expect(page.locator('#invProductsTable')).not.toContainText('E2E Space Explorer Book');
    await page.locator('#invProdStatusFilter').selectOption('all');

    // Search
    await page.locator('#hbaTopSearch').fill('Space Explorer');
    await expect(page.locator('#invProductsTable')).toContainText('E2E Space Explorer Book');
    await expect(page.locator('#invProductsTable')).not.toContainText('E2E Dino Activity Book');
    await page.locator('#hbaTopSearch').fill('');

    // Stock matrix pagination (26 + 1 + 2 = 29 variations → page size 24)
    await page.locator('[data-inv-tab="stock"]').click();
    await expect(page.locator('#invStockPager')).toBeVisible();
    await expect(page.locator('#invStockPager')).toContainText('1–24 of 29');
    await page.locator('#svNext').click();
    await expect(page.locator('#invStockPager')).toContainText('25–29 of 29');
    await page.locator('#svPrev').click();
    await expect(page.locator('#invStockPager')).toContainText('1–24 of 29');

    // Stock level filter: out of stock
    await page.locator('#invStockLvlFilter').selectOption('out');
    await expect(page.locator('#invStockTable')).toContainText('E2E-PAGE-01');
    await expect(page.locator('#invStockPager')).toBeHidden();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('M2. Categories CRUD drawer and Stock Audit Log tab render and submit exact payloads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory#categories', { waitUntil: 'networkidle' });
    await expect(page.locator('#invCategoriesTable')).toContainText('Theme Based Books');

    // Create new category
    await page.locator('#invAddCatBtn').click();
    await page.locator('#cdLabel').fill('Flash Cards');
    await page.locator('#cdSlug').fill('flash-cards!');
    await page.locator('#cdDesc').fill('Synthetic E2E category.');
    await page.locator('#catDrawerForm button[type="submit"]').click();

    await expect.poll(() => calls.categoriesWrite.length).toBe(1);
    expect(calls.categoriesWrite[0].method).toBe('POST');
    expect(calls.categoriesWrite[0].body).toMatchObject({
      label: 'Flash Cards',
      slug: 'flash_cards_',
      description: 'Synthetic E2E category.',
      kind: 'unified',
      is_active: true,
    });

    // Audit Log tab
    await page.locator('[data-inv-tab="audit"]').click();
    await expect(page.locator('#invAuditTable')).toContainText('E2E-DINO-25-STD');
    await expect(page.locator('#invAuditTable')).toContainText('E2E restock batch');
    await expect(page.locator('#invAuditTable')).toContainText('E2E Ocean Discovery Kit');
    await expect(page.locator('#invAuditTable')).toContainText('E2E-ORDER-0001');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('N. empty inventory, categories, audit log, and no-match search states render without JS errors', async ({
    page,
    safetyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, { products: [], categories: [], adjustments: [] });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await expect(page.locator('#invProductsTable')).toContainText('No products in Theme Based Books');

    await page.locator('[data-inv-tab="stock"]').click();
    await expect(page.locator('#invStockTable')).toContainText('No matching variations');
    await expect(page.locator('#invProductStockTable')).toContainText('No non-variant products match');

    await page.locator('[data-inv-tab="categories"]').click();
    await expect(page.locator('#invCategoriesTable')).toContainText('No categories found');

    await page.locator('[data-inv-tab="audit"]').click();
    await expect(page.locator('#invAuditTable')).toContainText('No stock adjustments yet');

    expect(pageErrors).toEqual([]);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('O. products GET 500 displays migration warning and RPC failures surface error toast cleanly', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, {
      productsGetHandler: async (route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(MOCK_INVENTORY_ERROR) });
      },
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await expect(page.locator('#invMigrationWarn')).toBeVisible();
    await expect(page.locator('#invMigrationWarn')).toContainText(MOCK_INVENTORY_ERROR.message);
    await expect(page.locator('#invProductsTable')).toContainText('Migration pending');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('P. HTML/script strings in products, categories, SKUs, and audit logs are escaped safely', async ({
    page,
    safetyGuard,
  }) => {
    const xss = mockInventoryInjectionFixtures();
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, {
      products: xss.products,
      categories: xss.categories,
      adjustments: xss.adjustments,
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await expect(page.locator('#invProductsTable')).toContainText('<img src=x onerror="window.__hblXssHit=true">E2E Prod');

    await page.locator('[data-inv-tab="stock"]').click();
    await expect(page.locator('#invStockTable')).toContainText('<svg onload="window.__hblXssHit=true">SKU');

    await page.locator('[data-inv-tab="categories"]').click();
    await expect(page.locator('#invCategoriesTable')).toContainText('<img src=x onerror="window.__hblXssHit=true">XCat');

    await page.locator('[data-inv-tab="audit"]').click();
    await expect(page.locator('#invAuditTable')).toContainText('<svg onload="window.__hblXssHit=true">Reason');

    const check = await page.evaluate(() => ({
      hit: Boolean((window as unknown as Record<string, unknown>).__hblXssHit),
      injected: document.querySelectorAll(
        '#invProductsTable script, #invStockTable svg, #invCategoriesTable img, #invCategoriesTable script, #invAuditTable svg, #invAuditTable script',
      ).length,
    }));
    expect(check.hit).toBe(false);
    expect(check.injected).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('Q. product editor disables Save button while POST is pending (duplicate submit guard)', async ({
    page,
    safetyGuard,
  }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page, {
      productsWriteHandler: async (route) => {
        await gate;
        await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: MOCK_INV_IDS.newProd }) });
      },
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invAddProductBtn').click();
    await page.locator('#edName').fill('E2E Slow Save Book');
    await page.locator('#edSlug').fill('e2e-slow-save-book');

    const saveBtn = page.locator('#edSaveBtn');
    await saveBtn.click();
    await expect(saveBtn).toBeDisabled();
    await expect(saveBtn).toHaveText('Saving…');

    await saveBtn.click({ force: true });
    await page.waitForTimeout(150);
    expect(calls.productsWrite).toHaveLength(1);

    release();
    await expect(page.locator('#hbaDrawer')).toBeHidden();
    expect(calls.productsWrite).toHaveLength(1);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('R1. CSV import validates rows, skips invalid/duplicate slugs, and imports valid rows as hidden drafts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invImportCsvBtn').click();

    const csv = [
      'name,slug,category_slug,base_price,discount_price,badge,min_order_qty,short_description,stock_qty',
      'E2E Imported Valid,e2e-imported-valid,ocean_kits,399,349,New,1,Valid row,12',
      ',missing-name,ocean_kits,100,,,1,No name,5',
      'Duplicate Dino,e2e-dino-book,theme_books,299,,,1,Dup slug,5',
    ].join('\n');

    await page.locator('#impFileInput').setInputFiles({
      name: 'e2e-import.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });

    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 2 skipped');
    await expect(page.locator('#impPreviewWrap')).toContainText('Missing name');
    await expect(page.locator('#impPreviewWrap')).toContainText('Duplicate slug');

    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].method).toBe('POST');
    expect(calls.productsWrite[0].body).toEqual([
      {
        name: 'E2E Imported Valid',
        slug: 'e2e-imported-valid',
        category_slug: 'ocean_kits',
        base_price: 399,
        discount_price: 349,
        badge: 'New',
        min_order_qty: 1,
        short_description: 'Valid row',
        stock_qty: 12,
        is_active: false,
        is_archived: false,
      },
    ]);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('R2. CSV exports produce exact filenames, neutralize formulas, and fire zero network calls', async ({
    page,
    safetyGuard,
  }) => {
    const prods = mockInventoryProducts();
    prods[0].name = '=SUM(1,2)';
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page, { products: prods });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    const readsBefore = calls.productsGet.length;

    const [prodDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#invExportProdBtn').click(),
    ]);
    expect(prodDl.suggestedFilename()).toBe('honeybee-theme_books.csv');
    const prodCsv = await fs.readFile((await prodDl.path())!, 'utf-8');
    expect(prodCsv.startsWith('Slug,Name,Category,Base Price,Discount Price,Badge,MOQ,Active,Featured,Sort Order\n')).toBe(true);
    expect(prodCsv).toContain('"\'=SUM(1,2)"');

    await page.locator('[data-inv-tab="stock"]').click();
    const [varDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#invExportVarBtn').click(),
    ]);
    expect(varDl.suggestedFilename()).toBe('honeybee-variations.csv');
    const varCsv = await fs.readFile((await varDl.path())!, 'utf-8');
    expect(varCsv.startsWith('SKU,Product,Category,Age Group,Material,Edition,Price,Discount,Stock,Active\n')).toBe(true);
    expect(varCsv).toContain('E2E-DINO-25-STD');
    expect(calls.productsGet).toHaveLength(readsBefore);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('S. low-stock Telegram alert is intercepted locally and never reaches real Edge Functions', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory#stock', { waitUntil: 'networkidle' });
    await page.locator('#invSendLowStockAlertBtn').click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmOk').click();

    await expect.poll(() => calls.telegram.length).toBe(1);
    expect(calls.telegram[0].method).toBe('POST');
    expect(calls.telegram[0].body).toMatchObject({
      action: 'event',
      event_type: 'low_stock_alert',
    });
    const items = ((calls.telegram[0].body as { metadata?: { items?: unknown[] } }).metadata?.items) || [];
    expect(items.length).toBe(4); // var2, var3, ocean1, returnGift1

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-1. KPIs exclude archived products, include Charts, and handle zero products cleanly', async ({
    page,
    safetyGuard,
  }) => {
    let useEmpty = true;
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, {
      productsGetHandler: async (route) => {
        const list = useEmpty
          ? []
          : [
              ...mockInventoryProducts(),
              {
                ...mockInventoryProducts().find((p) => p.category_slug === 'charts')!,
                id: '00000000-0000-4000-8000-000000000508',
                slug: 'e2e-archived-chart',
                is_archived: true,
                is_active: false,
              },
            ];
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) });
      },
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    const kpis = page.locator('#invStats .hba-kpi');
    await expect(kpis).toHaveCount(7);
    for (let i = 0; i < 7; i += 1) {
      await expect(kpis.nth(i)).toContainText('0');
    }

    // Reload via switching hash? Navigate fresh with mixed active + archived products
    useEmpty = false;
    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await expect(kpis.nth(0)).toContainText('2'); // excludes archived theme book
    await expect(kpis.nth(4)).toContainText('1'); // Charts = 1 active (excludes archived chart)
    await expect(kpis.nth(4)).toContainText('Charts');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-2. independent loading failures surface per-tab errors without hiding healthy data and recover on Retry', async ({
    page,
    safetyGuard,
  }) => {
    let failCategories = true;
    let failAdjustments = true;
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, {
      categoriesGetHandler: async (route) => {
        if (failCategories) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Categories offline' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockInventoryCategories()) });
      },
      adjustmentsGetHandler: async (route) => {
        if (failAdjustments) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Audit offline' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockInventoryAdjustments()) });
      },
    });

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    // Products still render even though categories & audit failed
    await expect(page.locator('#invProductsTable')).toContainText('E2E Dino Activity Book');

    // Categories shows explicit error + Retry
    await page.locator('[data-inv-tab="categories"]').click();
    await expect(page.locator('#invCategoriesTable')).toContainText('Could not load categories: Categories offline');
    // Audit shows explicit error + Retry
    await page.locator('[data-inv-tab="audit"]').click();
    await expect(page.locator('#invAuditTable')).toContainText('Could not load stock audit log: Audit offline');

    // Recover categories only; audit stays errored without hiding categories
    failCategories = false;
    await page.locator('#invAuditTable [data-inv-retry]').click();
    await expect(page.locator('#invAuditTable')).toContainText('Audit offline');
    await page.locator('[data-inv-tab="categories"]').click();
    await expect(page.locator('#invCategoriesTable')).toContainText('Theme Based Books');

    // Recover audit via Retry button (no browser reload)
    failAdjustments = false;
    await page.locator('[data-inv-tab="audit"]').click();
    await page.locator('#invAuditTable [data-inv-retry]').click();
    await expect(page.locator('#invAuditTable')).toContainText('E2E restock batch');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-3. product-level stock Save sends only changed fields, guards double-click, and restores on failure', async ({
    page,
    safetyGuard,
  }) => {
    let failRpc = false;
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page, {
      rpcHandler: async (name, route) => {
        if (name !== 'admin_adjust_product_stock') return false;
        if (failRpc) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Stock RPC failed' }) });
          return true;
        }
        return false;
      },
    });

    await page.goto('/admin/inventory#stock', { waitUntil: 'networkidle' });
    const qtyInp = page.locator(`[data-ps-qty="${MOCK_INV_IDS.ocean1}"]`);
    const thrInp = page.locator(`[data-ps-thr="${MOCK_INV_IDS.ocean1}"]`);
    const saveBtn = page.locator(`[data-ps-save="${MOCK_INV_IDS.ocean1}"]`);

    // 1. Unchanged Save sends zero requests
    await saveBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('No stock changes to save');
    expect(calls.productsWrite).toHaveLength(0);
    expect(calls.rpcs.filter((r) => r.name === 'admin_adjust_product_stock')).toHaveLength(0);

    // 2. Threshold-only change sends PATCH only, zero RPC
    await thrInp.fill('8');
    await saveBtn.click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].body).toEqual({ low_stock_threshold: 8 });
    expect(calls.rpcs.filter((r) => r.name === 'admin_adjust_product_stock')).toHaveLength(0);

    // 3. Qty-only change sends RPC only, zero PATCH (and restores on error)
    calls.productsWrite.length = 0;
    failRpc = true;
    await thrInp.fill('5'); // matches original mock low_stock_threshold
    await qtyInp.fill('99');
    await saveBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('Stock RPC failed');
    expect(calls.productsWrite).toHaveLength(0);
    await expect(qtyInp).toHaveValue('4');
    await expect(thrInp).toHaveValue('5');
    await expect(saveBtn).toBeEnabled();

    // 4. Rapid double-click while RPC pending submits only 1 call
    failRpc = false;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    await page.unroute(`${BASE}/rest/v1/rpc/*`);
    const extraAdjCalls: number[] = [];
    await page.route(`${BASE}/rest/v1/rpc/admin_adjust_product_stock`, async (route) => {
      extraAdjCalls.push(1);
      await gate;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ product_id: MOCK_INV_IDS.ocean1, new_qty: 20 }) });
    });
    await qtyInp.fill('20');
    await saveBtn.click();
    await expect(saveBtn).toBeDisabled();
    await expect(saveBtn).toHaveText('Saving…');
    await saveBtn.click({ force: true });
    await page.waitForTimeout(100);
    expect(extraAdjCalls).toHaveLength(1);
    release();
    await expect(saveBtn).toBeEnabled();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-4. mutation in-flight guards prevent duplicate reorder, duplicate, delete, bulk price, variation, and category calls', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);
    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    // 1. Reorder guard
    let releaseReorder!: () => void;
    const reorderGate = new Promise<void>((r) => { releaseReorder = r; });
    let reorderHits = 0;
    await page.route(`${BASE}/rest/v1/products*`, async (route) => {
      if (route.request().method() === 'PATCH') {
        reorderHits += 1;
        await reorderGate;
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Reorder failed' }) });
        return;
      }
      await route.fallback();
    });
    const dnBtn = page.locator(`[data-move-dn="${MOCK_INV_IDS.theme1}"]`);
    await dnBtn.click();
    await expect(dnBtn).toBeDisabled();
    await dnBtn.click({ force: true });
    await page.waitForTimeout(100);
    expect(reorderHits).toBe(2); // 1 swap = 2 parallel PATCHes (not 4)
    releaseReorder();
    await expect(dnBtn).toBeEnabled();

    // 2. Variation save guard
    await page.locator('[data-inv-tab="stock"]').click();
    let releaseVar!: () => void;
    const varGate = new Promise<void>((r) => { releaseVar = r; });
    let varHits = 0;
    await page.route(`${BASE}/rest/v1/product_variations*`, async (route) => {
      varHits += 1;
      await varGate;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Var failed' }) });
    });
    const svSave = page.locator(`[data-sv-save="${MOCK_INV_IDS.var1}"]`);
    await svSave.click();
    await expect(svSave).toBeDisabled();
    await svSave.click({ force: true });
    await page.waitForTimeout(100);
    expect(varHits).toBe(1);
    releaseVar();
    await expect(svSave).toBeEnabled();

    // 3. Category submit guard
    await page.locator('[data-inv-tab="categories"]').click();
    let releaseCat!: () => void;
    const catGate = new Promise<void>((r) => { releaseCat = r; });
    let catHits = 0;
    await page.route(`${BASE}/rest/v1/product_categories*`, async (route) => {
      if (route.request().method() === 'POST') {
        catHits += 1;
        await catGate;
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Cat failed' }) });
        return;
      }
      await route.fallback();
    });
    await page.locator('#invAddCatBtn').click();
    await page.locator('#cdLabel').fill('Guard Cat');
    await page.locator('#cdSlug').fill('guard_cat');
    const catSubmit = page.locator('#catDrawerForm button[type="submit"]');
    await catSubmit.click();
    await expect(catSubmit).toBeDisabled();
    await catSubmit.click({ force: true });
    await page.waitForTimeout(100);
    expect(catHits).toBe(1);
    releaseCat();
    await expect(catSubmit).toBeEnabled();
    await page.locator('#hbaDrawerClose').click();

    // 4. Bulk price & Duplicate/Delete confirm guard re-enable on cancel
    await page.locator('[data-inv-tab="theme_books"]').click();
    await page.locator('#invBulkPriceBtn').click();
    const bpApply = page.locator('#bpApply');
    await bpApply.click();
    await expect(bpApply).toBeDisabled();
    await page.locator('#hbaConfirmCancel').click();
    await expect(bpApply).toBeEnabled();
    await page.locator('#bpCancel').click();

    const dupBtn = page.locator(`[data-p-dup="${MOCK_INV_IDS.theme1}"]`);
    await dupBtn.click();
    await expect(dupBtn).toBeDisabled();
    await page.locator('#hbaConfirmCancel').click();
    await expect(dupBtn).toBeEnabled();

    const delBtn = page.locator(`[data-p-del="${MOCK_INV_IDS.theme1}"]`);
    await delBtn.click();
    await expect(delBtn).toBeDisabled();
    await page.locator('#hbaConfirmCancel').click();
    await expect(delBtn).toBeEnabled();

    expect(calls.rpcs.filter((r) => r.name === 'admin_duplicate_product' || r.name === 'admin_delete_product_safe' || r.name === 'admin_bulk_update_prices')).toHaveLength(0);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-5. bulk price clamps variation preview and payload to >= ₹1 while simple products allow ₹0', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invBulkPriceBtn').click();
    await page.locator('#bpMode').selectOption('percent');
    await page.locator('#bpValue').fill('-100');
    await expect(page.locator('#bpPreviewWrap')).toContainText('₹1');

    await page.locator('#bpApply').click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_bulk_update_prices').length).toBe(1);
    const varUpdates = (calls.rpcs.find((r) => r.name === 'admin_bulk_update_prices')!.body as { p_updates: Array<{ kind: string; price: number }> }).p_updates;
    expect(varUpdates.every((u) => u.kind === 'variation' && u.price === 1)).toBe(true);

    // Simple product (Charts) allows ₹0
    await page.locator('[data-inv-tab="charts"]').click();
    await page.locator('#invBulkPriceBtn').click();
    await page.locator('#bpMode').selectOption('flat');
    await page.locator('#bpValue').fill('-500');
    await expect(page.locator('#bpPreviewWrap')).toContainText('₹0');
    await page.locator('#bpApply').click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_bulk_update_prices').length).toBe(2);
    const prodUpdates = (calls.rpcs.filter((r) => r.name === 'admin_bulk_update_prices')[1].body as { p_updates: Array<{ kind: string; price: number }> }).p_updates;
    expect(prodUpdates).toEqual([
      expect.objectContaining({ kind: 'product', price: 0 }),
    ]);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-6. Charts details column renders real attributes, handles missing fields, and escapes HTML injection', async ({
    page,
    safetyGuard,
  }) => {
    const chartBase = mockInventoryProducts().find((p) => p.category_slug === 'charts')!;
    const charts = [
      {
        ...chartBase,
        id: '00000000-0000-4000-8000-000000000551',
        slug: 'e2e-chart-rich',
        name: 'E2E Rich Chart',
        sort_order: 10,
        stock_qty: 12,
        attributes: { subject: 'English', topic: 'A-Z Tracing', age_group: 'Ages 2-6' },
      },
      {
        ...chartBase,
        id: '00000000-0000-4000-8000-000000000552',
        slug: 'e2e-chart-empty',
        name: 'E2E Minimal Chart',
        sort_order: 20,
        stock_qty: null,
        attributes: {},
      },
      {
        ...chartBase,
        id: '00000000-0000-4000-8000-000000000553',
        slug: 'e2e-chart-xss',
        name: 'E2E XSS Chart',
        sort_order: 30,
        stock_qty: 5,
        attributes: { subject: '<img src=x onerror="window.__hblXssHit=true">Subj', topic: '<script>window.__hblXssHit=true</script>Top' },
      },
    ];
    await seedSyntheticAdminSession(page);
    await installInventoryMocks(page, { products: charts });

    await page.goto('/admin/inventory#charts', { waitUntil: 'networkidle' });
    const table = page.locator('#invProductsTable');
    await expect(table).toContainText('English');
    await expect(table).toContainText('A-Z Tracing · Ages 2-6 · 0 image(s) · Stock 12');
    await expect(table).toContainText('Chart');
    await expect(table).toContainText('<img src=x onerror="window.__hblXssHit=true">Subj');
    await expect(table).toContainText('<script>window.__hblXssHit=true</script>Top');

    const check = await page.evaluate(() => ({
      hit: Boolean((window as unknown as Record<string, unknown>).__hblXssHit),
      injected: document.querySelectorAll('#invProductsTable script').length,
    }));
    expect(check.hit).toBe(false);
    expect(check.injected).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.1-7. CSV import rejects unknown categories, handles empty CSV, and blocks import when categories failed to load', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invImportCsvBtn').click();

    // 1. Empty CSV
    await page.locator('#impFileInput').setInputFiles({
      name: 'empty.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('name,slug,category_slug,base_price\n', 'utf-8'),
    });
    await expect(page.locator('#impSummary')).toContainText('at least 1 data row');
    await expect(page.locator('#impCommit')).toBeDisabled();

    // 2. Mixed valid + unknown category
    const mixedCsv = [
      'name,slug,category_slug,base_price,discount_price',
      'Good Ocean,e2e-good-ocean,ocean_kits,299,',
      'Bad Cat,e2e-bad-cat,bogus_cat,199,',
    ].join('\n');
    await page.locator('#impFileInput').setInputFiles({
      name: 'mixed.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(mixedCsv, 'utf-8'),
    });
    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 1 skipped');
    await expect(page.locator('#impPreviewWrap')).toContainText('Unknown category "bogus_cat"');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect((calls.productsWrite[0].body as Array<{ slug: string }>).map((r) => r.slug)).toEqual(['e2e-good-ocean']);

    // 3. Category load failure blocks CSV import completely
    await page.unroute(`${BASE}/rest/v1/product_categories*`);
    await page.route(`${BASE}/rest/v1/product_categories*`, async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Cats down' }) });
    });
    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });
    await page.locator('#invImportCsvBtn').click();
    await page.locator('#impFileInput').setInputFiles({
      name: 'valid.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('name,slug,category_slug,base_price,discount_price\nValid Row,e2e-blocked-cat,ocean_kits,299,\n', 'utf-8'),
    });
    await expect(page.locator('#impSummary')).toContainText('categories failed to load');
    await expect(page.locator('#impCommit')).toBeDisabled();
    expect(calls.productsWrite).toHaveLength(1); // no new insert

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('T33.2. CSV import handles absent/empty/zero/invalid optional columns and unknown categories with exact POST payloads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installInventoryMocks(page);

    async function uploadAndCommit(csv: string) {
      await page.locator('#invImportCsvBtn').click();
      await page.locator('#impFileInput').setInputFiles({
        name: 't332.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf-8'),
      });
    }

    await page.goto('/admin/inventory', { waitUntil: 'networkidle' });

    // A. Standard CSV with all template columns
    await uploadAndCommit([
      'name,slug,category_slug,base_price,discount_price,badge,min_order_qty,short_description,stock_qty',
      'T332 Full Row,e2e-t332-full,ocean_kits,449,399,New,1,Full desc,20',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 0 skipped');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(1);
    expect(calls.productsWrite[0].body).toEqual([
      {
        name: 'T332 Full Row',
        slug: 'e2e-t332-full',
        category_slug: 'ocean_kits',
        base_price: 449,
        discount_price: 399,
        badge: 'New',
        min_order_qty: 1,
        short_description: 'Full desc',
        stock_qty: 20,
        is_active: false,
        is_archived: false,
      },
    ]);

    // B. CSV without discount_price column (must send discount_price: null, never NaN)
    await uploadAndCommit([
      'name,slug,category_slug,base_price,stock_qty',
      'T332 No Disc,e2e-t332-nodisc,charts,149,15',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 0 skipped');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(2);
    expect(calls.productsWrite[1].body).toEqual([
      expect.objectContaining({ slug: 'e2e-t332-nodisc', base_price: 149, discount_price: null, stock_qty: 15 }),
    ]);

    // C. CSV without stock_qty column (must send stock_qty: null, never 0)
    await uploadAndCommit([
      'name,slug,category_slug,base_price,discount_price',
      'T332 No Stock,e2e-t332-nostock,charts,199,149',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 0 skipped');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(3);
    expect(calls.productsWrite[2].body).toEqual([
      expect.objectContaining({ slug: 'e2e-t332-nostock', base_price: 199, discount_price: 149, stock_qty: null }),
    ]);

    // D. CSV without BOTH optional columns
    await uploadAndCommit([
      'name,slug,category_slug,base_price',
      'T332 Minimal,e2e-t332-minimal,return_gifts,49',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('1 valid row(s), 0 skipped');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(4);
    expect(calls.productsWrite[3].body).toEqual([
      expect.objectContaining({
        slug: 'e2e-t332-minimal',
        category_slug: 'return_gifts',
        base_price: 49,
        discount_price: null,
        stock_qty: null,
        min_order_qty: 10,
      }),
    ]);

    // E & F. Explicit empty optional values + valid zero values
    await uploadAndCommit([
      'name,slug,category_slug,base_price,discount_price,stock_qty',
      'T332 Empty Opts,e2e-t332-empty,ocean_kits,250,,',
      'T332 Zero Opts,e2e-t332-zero,ocean_kits,0,0,0',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('2 valid row(s), 0 skipped');
    await page.locator('#impCommit').click();
    await expect.poll(() => calls.productsWrite.length).toBe(5);
    expect(calls.productsWrite[4].body).toEqual([
      expect.objectContaining({ slug: 'e2e-t332-empty', base_price: 250, discount_price: null, stock_qty: null }),
      expect.objectContaining({ slug: 'e2e-t332-zero', base_price: 0, discount_price: 0, stock_qty: 0 }),
    ]);

    // G & H. Invalid numeric values (base_price blank/abc, discount_price abc/>base, stock_qty abc/-1/decimal) + unknown category
    await uploadAndCommit([
      'name,slug,category_slug,base_price,discount_price,stock_qty',
      'Bad Base Empty,e2e-t332-b1,ocean_kits,,0,5',
      'Bad Base Text,e2e-t332-b2,ocean_kits,abc,,5',
      'Bad Disc Text,e2e-t332-b3,ocean_kits,200,xyz,5',
      'Bad Disc High,e2e-t332-b4,ocean_kits,200,250,5',
      'Bad Stock Text,e2e-t332-b5,ocean_kits,200,,ten',
      'Bad Stock Neg,e2e-t332-b6,ocean_kits,200,,-2',
      'Bad Stock Dec,e2e-t332-b7,ocean_kits,200,,2.5',
      'Unknown Cat,e2e-t332-b8,nonexistent_cat,200,,5',
    ].join('\n'));
    await expect(page.locator('#impSummary')).toContainText('0 valid row(s), 8 skipped');
    await expect(page.locator('#impPreviewWrap')).toContainText('Invalid base_price');
    await expect(page.locator('#impPreviewWrap')).toContainText('Invalid discount_price');
    await expect(page.locator('#impPreviewWrap')).toContainText('Invalid stock_qty');
    await expect(page.locator('#impPreviewWrap')).toContainText('Unknown category "nonexistent_cat"');
    await expect(page.locator('#impCommit')).toBeDisabled();
    expect(calls.productsWrite).toHaveLength(5);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
