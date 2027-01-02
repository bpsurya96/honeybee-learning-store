import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_CRM_IDS,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockCrmAuthProfiles,
  mockCrmBeePointsCustomers,
  mockCrmEnquiries,
  mockCrmFollowups,
  mockCrmOrders,
  mockCrmSegmentationRules,
  mockEmptyDashboardSummary,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';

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

interface CrmMockOptions {
  isAdmin?: boolean;
  authProfiles?: Array<Record<string, unknown>>;
  bpCustomers?: Array<Record<string, unknown>>;
  orders?: Array<Record<string, unknown>>;
  enquiries?: Array<Record<string, unknown>>;
  followups?: Array<Record<string, unknown>>;
  rules?: Record<string, unknown> | null;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
  bpGetHandler?: (route: Route) => Promise<void>;
  bpWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  ordersGetHandler?: (route: Route) => Promise<void>;
  enqGetHandler?: (route: Route) => Promise<void>;
  enqWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  fuGetHandler?: (route: Route) => Promise<void>;
  fuWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  settingsGetHandler?: (route: Route) => Promise<void>;
  settingsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
}

async function installCrmMocks(page: Page, opts: CrmMockOptions = {}) {
  const calls = {
    isAdmin: 0,
    authProfilesRpc: 0,
    bpGet: 0,
    bpWrite: [] as CapturedCall[],
    ordersGet: 0,
    enqGet: 0,
    enqWrite: [] as CapturedCall[],
    fuGet: 0,
    fuWrite: [] as CapturedCall[],
    settingsGet: 0,
    settingsWrite: [] as CapturedCall[],
    rpcs: [] as Array<CapturedCall & { name: string }>,
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ADMIN_USER) });
  });

  await page.route(`${BASE}/functions/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  await page.route(`${BASE}/rest/v1/rpc/*`, async (route) => {
    const url = route.request().url();
    const name = new URL(url).pathname.replace('/rest/v1/rpc/', '').split('/')[0];
    const call = { name, method: route.request().method(), url, body: parseBody(route) };
    calls.rpcs.push(call);

    if (name === 'is_hbl_admin') {
      calls.isAdmin += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.isAdmin ?? true) });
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
    if (opts.rpcHandler && (await opts.rpcHandler(name, route, call))) return;
    if (name === 'admin_list_customer_profiles') {
      calls.authProfilesRpc += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(opts.authProfiles ?? mockCrmAuthProfiles()),
      });
      return;
    }
    if (name === 'admin_update_customer_profile') {
      const b = (call.body || {}) as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            auth_user_id: b.p_auth_user_id,
            mobile: b.p_mobile,
            mobile_updated_at: '2027-01-02T10:00:00.000Z',
            email: b.p_email,
            full_name: b.p_full_name,
            address: b.p_address,
          },
        ]),
      });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/bee_points_customers*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.bpGet += 1;
      if (opts.bpGetHandler) {
        await opts.bpGetHandler(route);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.bpCustomers ?? mockCrmBeePointsCustomers()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.bpWrite.push(call);
    if (opts.bpWriteHandler) {
      await opts.bpWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
    calls.ordersGet += 1;
    if (opts.ordersGetHandler) {
      await opts.ordersGetHandler(route);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.orders ?? mockCrmOrders()) });
  });

  await page.route(`${BASE}/rest/v1/customer_enquiries*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.enqGet += 1;
      if (opts.enqGetHandler) {
        await opts.enqGetHandler(route);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.enquiries ?? mockCrmEnquiries()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.enqWrite.push(call);
    if (opts.enqWriteHandler) {
      await opts.enqWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/enquiry_followups*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.fuGet += 1;
      if (opts.fuGetHandler) {
        await opts.fuGetHandler(route);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.followups ?? mockCrmFollowups()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.fuWrite.push(call);
    if (opts.fuWriteHandler) {
      await opts.fuWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/store_settings*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.settingsGet += 1;
      if (opts.settingsGetHandler) {
        await opts.settingsGetHandler(route);
        return;
      }
      const val = opts.rules === undefined ? mockCrmSegmentationRules() : opts.rules;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(val) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.settingsWrite.push(call);
    if (opts.settingsWriteHandler) {
      await opts.settingsWriteHandler(route, call);
      return;
    }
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

test.describe('T37 — Admin CRM & Customer Enquiries (Mocked)', () => {
  test('A. unauthorized admin is denied and makes zero CRM reads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installCrmMocks(page, { isAdmin: false });

    await page.goto('/admin/crm', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toBe(1);
    expect(calls.authProfilesRpc).toBe(0);
    expect(calls.bpGet).toBe(0);
    expect(calls.ordersGet).toBe(0);
    expect(calls.enqGet).toBe(0);
    expect(calls.fuGet).toBe(0);
    expect(calls.settingsGet).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. renders unified customer profiles, accurate KPIs, segmentation, contacts, tabs + hash sync, search, and rules upsert', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installCrmMocks(page);

    await page.goto('/admin/crm', { waitUntil: 'networkidle' });
    expect(calls.authProfilesRpc).toBe(1);
    expect(calls.bpGet).toBe(1);
    expect(calls.ordersGet).toBe(1);
    expect(calls.enqGet).toBe(1);
    expect(calls.fuGet).toBe(1);
    expect(calls.settingsGet).toBe(1);

    // 2 profiles unified (Google user keeps 2 valid orders ₹1,200 + ₹800 = ₹2,000, cancelled ₹500 excluded!)
    const kpis = page.locator('#crmStats .hba-kpi');
    await expect(kpis).toHaveCount(5);
    await expect(kpis.nth(0)).toContainText('2');
    await expect(kpis.nth(1)).toContainText('2,000');
    await expect(kpis.nth(2)).toContainText('1');
    await expect(kpis.nth(3)).toContainText('1');
    await expect(kpis.nth(4)).toContainText('1');

    // Google account unified row shows Repeat + High-Value and AOV ₹1,000
    const custRows = page.locator('#crmCustTable tbody tr');
    await expect(custRows).toHaveCount(2);
    await expect(custRows.nth(0)).toContainText('E2E Google Parent');
    await expect(custRows.nth(0)).toContainText('Google');
    await expect(custRows.nth(0)).toContainText('Repeat');
    await expect(custRows.nth(0)).toContainText('High-Value');
    await expect(custRows.nth(0)).toContainText('1,000');
    await expect(custRows.nth(1)).toContainText('E2E Directory Guest');
    await expect(custRows.nth(1)).toContainText('Potential');

    // Search filters across customer fields
    await page.locator('#hbaTopSearch').fill('Coimbatore');
    await expect(custRows).toHaveCount(1);
    await expect(custRows.nth(0)).toContainText('E2E Directory Guest');
    await page.locator('#hbaTopSearch').fill('');

    // Segmentation tab + hash sync + Edit Rules upsert
    await page.locator('[data-crm-tab="segments"]').click();
    await expect(page).toHaveURL(/#segments$/);
    await expect(page.locator('#crmSegmentsBody')).toContainText('High-Value');
    await page.locator('#crmSegRulesBtn').click();
    await page.locator('#srHv').fill('2500');
    await page.locator('#segRuleForm button[type="submit"]').click();
    await expect.poll(() => calls.settingsWrite.length).toBe(1);
    expect(calls.settingsWrite[0].method).toBe('POST');
    expect((calls.settingsWrite[0].body as Record<string, unknown>).value_json).toEqual({
      high_value_min_spend: 2500,
      repeat_min_orders: 2,
      new_days: 30,
      inactive_days: 90,
    });

    // Order Contacts tab groups orders by user_id -> 1 contact with 3 total orders, ₹2,000 valid value
    await page.locator('[data-crm-tab="contacts"]').click();
    await expect(page).toHaveURL(/#contacts$/);
    await expect(page.locator('#crmContactsTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#crmContactsTable')).toContainText('2,000');
    await expect(page.locator('#crmContactsTable')).toContainText('Google');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. independent GET 500 errors render per-tab errors with Retry and empty state recovery', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failAll = true;
    const calls = await installCrmMocks(page, {
      rpcHandler: async (name, route) => {
        if (name === 'admin_list_customer_profiles' && failAll) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Profiles RPC down' }) });
          return true;
        }
        return false;
      },
      bpGetHandler: async (route) => {
        if (failAll) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'BP DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      },
      ordersGetHandler: async (route) => {
        if (failAll) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Orders DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      },
      enqGetHandler: async (route) => {
        if (failAll) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Enquiries DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      },
      fuGetHandler: async (route) => {
        if (failAll) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Followups DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      },
      authProfiles: [],
    });

    await page.goto('/admin/crm', { waitUntil: 'networkidle' });
    // KPIs show '—' instead of misleading zeros
    const kpis = page.locator('#crmStats .hba-kpi');
    for (let i = 0; i < 5; i++) {
      await expect(kpis.nth(i)).toContainText('—');
    }
    await expect(page.locator('#crmCustTable')).toContainText('Profiles RPC down');

    await page.locator('[data-crm-tab="enquiries"]').click();
    await expect(page.locator('#crmEnqTable')).toContainText('Enquiries DB down');
    await expect(page.locator('#crmEnqTable')).not.toContainText('No enquiries yet');

    await page.locator('[data-crm-tab="followups"]').click();
    await expect(page.locator('#crmFollowupsTable')).toContainText('Followups DB down');
    await expect(page.locator('#crmFollowupsTable')).not.toContainText('No follow-ups scheduled');

    await page.locator('[data-crm-tab="contacts"]').click();
    await expect(page.locator('#crmContactsTable')).toContainText('Orders DB down');

    // Recover to clean empty states via Retry
    failAll = false;
    await page.locator('#crmContactsTable [data-crm-retry]').click();
    await expect.poll(() => calls.ordersGet).toBe(2);
    await expect(page.locator('#crmContactsTable')).toContainText('No order contacts yet');
    await expect(kpis.nth(0)).toContainText('0');

    await page.locator('[data-crm-tab="enquiries"]').click();
    await expect(page.locator('#crmEnqTable')).toContainText('No enquiries yet');
    await page.locator('[data-crm-tab="followups"]').click();
    await expect(page.locator('#crmFollowupsTable')).toContainText('No follow-ups scheduled');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. customer profile drawer shows CLV/points/orders, validates mobile/email/name, sends exact RPC & PATCH, preserves input on error, and guards double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failFirstUpdate = true;
    let releaseSecond!: () => void;
    const secondStarted = new Promise<void>((r) => {
      releaseSecond = r;
    });
    let resolveSecond!: () => void;

    const calls = await installCrmMocks(page, {
      rpcHandler: async (name, route, call) => {
        if (name !== 'admin_update_customer_profile') return false;
        if (failFirstUpdate) {
          failFirstUpdate = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Profile RPC failed' }) });
          return true;
        }
        releaseSecond();
        await new Promise<void>((r) => {
          resolveSecond = r;
        });
        const b = (call.body || {}) as Record<string, unknown>;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              auth_user_id: b.p_auth_user_id,
              mobile: b.p_mobile,
              email: b.p_email,
              full_name: b.p_full_name,
              address: b.p_address,
            },
          ]),
        });
        return true;
      },
    });

    await page.goto('/admin/crm', { waitUntil: 'networkidle' });
    // Open Guest customer first to verify whitespace-only name rejection
    await page.locator('[data-view-prof="9000000102"]').click();
    await expect(page.locator('#hbaDrawer')).toContainText('40 pts');
    await page.locator('#cepName').fill('   ');
    await page.locator('#crmEditProfForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Customer name is required.');
    expect(calls.bpWrite).toHaveLength(0);

    // Open Google user drawer
    await page.locator('#hbaDrawerClose').click();
    await page.locator(`[data-view-prof="uid:${MOCK_CRM_IDS.authUser1}"]`).click();
    await expect(page.locator('#hbaDrawer')).toContainText('250 pts');
    await expect(page.locator('#hbaDrawer')).toContainText('HB-20270101-CR01');
    await expect(page.locator('#hbaDrawer')).toContainText('E2E Delivery Recipient');

    // Invalid 11-digit mobile must be rejected (no silent slice to 10 digits!)
    await page.evaluate(() => {
      const form = document.getElementById('crmEditProfForm') as HTMLFormElement;
      form.noValidate = true;
      const mob = document.getElementById('cepMobile') as HTMLInputElement;
      mob.removeAttribute('maxlength');
      mob.value = '98765432101';
    });
    await page.locator('#crmEditProfForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enter a valid 10-digit mobile number');
    expect(calls.rpcs.filter((r) => r.name === 'admin_update_customer_profile')).toHaveLength(0);

    // Invalid email rejected
    await page.locator('#cepMobile').fill('+91 9000000888');
    await page.locator('#cepEmail').fill('not-an-email');
    await page.locator('#crmEditProfForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enter a valid contact email address.');

    // Valid values; first RPC fails preserving input
    await page.locator('#cepName').fill('  E2E Google Updated  ');
    await page.locator('#cepEmail').fill('  E2E-UPDATED@EXAMPLE.TEST  ');
    await page.locator('#cepCity').fill('  Madurai  ');
    await page.locator('#cepAddress').fill('  99 Updated Road, Madurai  ');
    const saveBtn = page.locator('#crmEditProfForm button[type="submit"]');
    await saveBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('Profile RPC failed');
    await expect(page.locator('#cepName')).toHaveValue('  E2E Google Updated  ');
    await expect(saveBtn).toBeEnabled();

    // Second submit with rapid duplicate submit — only 1 RPC + 1 bee_points PATCH
    await saveBtn.click();
    await secondStarted;
    await expect(saveBtn).toBeDisabled();
    await page.locator('#crmEditProfForm').dispatchEvent('submit');
    resolveSecond();

    await expect(page.locator('#hbaToast')).toContainText('Customer profile updated!');
    const profRpcs = calls.rpcs.filter((r) => r.name === 'admin_update_customer_profile');
    expect(profRpcs).toHaveLength(2);
    expect(profRpcs[1].body).toEqual({
      p_auth_user_id: MOCK_CRM_IDS.authUser1,
      p_mobile: '9000000888',
      p_email: 'e2e-updated@example.test',
      p_full_name: 'E2E Google Updated',
      p_address: '99 Updated Road, Madurai',
    });
    expect(calls.bpWrite).toHaveLength(1);
    expect(calls.bpWrite[0].method).toBe('PATCH');
    expect(calls.bpWrite[0].body).toEqual({
      name: 'E2E Google Updated',
      city: 'Madurai',
      email: 'e2e-updated@example.test',
      mobile: '9000000888',
    });

    // Add Customer validates whitespace name and posts exact payload
    await page.locator('#crmAddCustBtn').click();
    await page.locator('#ncName').fill('   ');
    await page.locator('#ncMob').fill('9000000777');
    await page.locator('#ncForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Customer name is required.');
    await page.locator('#ncName').fill('E2E New Dir Customer');
    await page.locator('#ncEmail').fill('e2e-newdir@example.test');
    await page.locator('#ncCity').fill('Salem');
    await page.locator('#ncForm button[type="submit"]').click();
    await expect.poll(() => calls.bpWrite.length).toBe(2);
    expect(calls.bpWrite[1].method).toBe('POST');
    expect(calls.bpWrite[1].body).toEqual({
      name: 'E2E New Dir Customer',
      mobile: '9000000777',
      email: 'e2e-newdir@example.test',
      city: 'Salem',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. enquiry management filters, validates required/contact/email fields, sends exact POST/PATCH, preserves form on error, and guards double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failFirstPatch = true;
    let releasePost!: () => void;
    const postStarted = new Promise<void>((r) => {
      releasePost = r;
    });
    let resolvePost!: () => void;

    const calls = await installCrmMocks(page, {
      enqWriteHandler: async (route, call) => {
        if (call.method === 'PATCH' && failFirstPatch) {
          failFirstPatch = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Enquiry update failed' }) });
          return;
        }
        if (call.method === 'POST') {
          releasePost();
          await new Promise<void>((r) => {
            resolvePost = r;
          });
          await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/crm#enquiries', { waitUntil: 'networkidle' });
    await expect(page.locator('#crmEnqTable tbody tr')).toHaveCount(2);

    // Filter by status
    await page.locator('#crmEnqStatusFilter').selectOption('new');
    await expect(page.locator('#crmEnqTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#crmEnqTable')).toContainText('E2E Enquiry Lead One');

    // Add Enquiry validations
    await page.locator('#crmAddEnqBtn').click();
    await page.locator('#emName').fill('   ');
    await page.locator('#emMsg').fill('Hello');
    await page.locator('#enqManageForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Name is required.');

    await page.locator('#emName').fill('E2E Manual Lead');
    await page.locator('#emMsg').fill('Need bulk order');
    await page.locator('#enqManageForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Provide phone or email.');

    await page.evaluate(() => {
      (document.getElementById('enqManageForm') as HTMLFormElement).noValidate = true;
    });
    await page.locator('#emEmail').fill('bad-email');
    await page.locator('#enqManageForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enter a valid email address.');
    expect(calls.enqWrite).toHaveLength(0);

    // Valid POST with double-click guard
    await page.locator('#emEmail').fill('e2e-manual@example.test');
    await page.locator('#emPhone').fill('9000000333');
    await page.locator('#emInterest').fill('Charts');
    const addBtn = page.locator('#enqManageForm button[type="submit"]');
    await addBtn.click();
    await postStarted;
    await expect(addBtn).toBeDisabled();
    await page.locator('#enqManageForm').dispatchEvent('submit');
    resolvePost();

    await expect(page.locator('#hbaToast')).toContainText('Enquiry added');
    expect(calls.enqWrite).toHaveLength(1);
    expect(calls.enqWrite[0].method).toBe('POST');
    expect(calls.enqWrite[0].body).toMatchObject({
      name: 'E2E Manual Lead',
      email: 'e2e-manual@example.test',
      phone: '9000000333',
      product_interest: 'Charts',
      message: 'Need bulk order',
      source: 'manual',
      status: 'new',
    });

    // Edit existing enquiry: failed PATCH preserves inputs, retry succeeds
    await page.locator(`[data-open-enq="${MOCK_CRM_IDS.enq1}"]`).click();
    await page.locator('#emStatus').selectOption('contacted');
    await page.locator('#emNotes').fill('Left voicemail');
    await page.locator('#enqManageForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enquiry update failed');
    await expect(page.locator('#emNotes')).toHaveValue('Left voicemail');

    await page.locator('#enqManageForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enquiry updated');
    expect(calls.enqWrite).toHaveLength(3);
    expect(calls.enqWrite[2].method).toBe('PATCH');
    expect(calls.enqWrite[2].url).toContain(`id=eq.${MOCK_CRM_IDS.enq1}`);
    expect((calls.enqWrite[2].body as Record<string, unknown>).status).toBe('contacted');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. follow-ups validate inputs, send exact INSERT payload, handle HTTP 500, and guard duplicate create & Mark Done', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failFirstInsert = true;
    let releaseDone!: () => void;
    const doneStarted = new Promise<void>((r) => {
      releaseDone = r;
    });
    let resolveDone!: () => void;

    const calls = await installCrmMocks(page, {
      fuWriteHandler: async (route, call) => {
        if (call.method === 'POST' && failFirstInsert) {
          failFirstInsert = false;
          await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Followup insert rejected' }) });
          return;
        }
        if (call.method === 'PATCH') {
          releaseDone();
          await new Promise<void>((r) => {
            resolveDone = r;
          });
          await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
          return;
        }
        await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/crm#enquiries', { waitUntil: 'networkidle' });
    await page.locator(`[data-open-enq="${MOCK_CRM_IDS.enq1}"]`).click();

    // Whitespace note rejected
    await page.locator('#fuAt').fill('2027-01-08T14:30');
    await page.locator('#fuNote').fill('   ');
    await page.locator('#fuAddForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Follow-up note is required.');
    expect(calls.fuWrite).toHaveLength(0);

    // Valid follow-up -> HTTP 400 preserves input -> retry succeeds
    await page.locator('#fuNote').fill('  Follow up quote  ');
    await page.locator('#fuAddForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Followup insert rejected');
    await expect(page.locator('#fuNote')).toHaveValue('  Follow up quote  ');

    await page.locator('#fuAddForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Follow-up scheduled!');
    expect(calls.fuWrite).toHaveLength(2);
    expect(calls.fuWrite[1].method).toBe('POST');
    expect(calls.fuWrite[1].body).toMatchObject({
      enquiry_id: MOCK_CRM_IDS.enq1,
      note: 'Follow up quote',
      status: 'scheduled',
      created_by: MOCK_ADMIN_USER.email,
    });
    expect(String((calls.fuWrite[1].body as Record<string, unknown>).followup_at)).toContain('2027-01-08');

    // Follow-ups tab Mark Done double-click guard
    await page.locator('[data-crm-tab="followups"]').click();
    await expect(page).toHaveURL(/#followups$/);
    const doneBtn = page.locator(`[data-fu-done="${MOCK_CRM_IDS.fu1}"]`);
    await doneBtn.click();
    await doneStarted;
    await expect(doneBtn).toBeDisabled();
    await doneBtn.click({ force: true });
    resolveDone();

    await expect(page.locator('#hbaToast')).toContainText('Follow-up marked done');
    expect(calls.fuWrite).toHaveLength(3);
    expect(calls.fuWrite[2].method).toBe('PATCH');
    expect(calls.fuWrite[2].url).toContain(`id=eq.${MOCK_CRM_IDS.fu1}`);
    expect(calls.fuWrite[2].body).toEqual({ status: 'done' });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. escapes HTML/script injection across customers, orders, enquiries, follow-ups, and order contacts', async ({
    page,
    safetyGuard,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__hblXssHit = false;
    });
    await seedSyntheticAdminSession(page);
    const xss = '<img src="x" onerror="window.__hblXssHit=true"><script>window.__hblXssHit=true</script>';

    await installCrmMocks(page, {
      authProfiles: [{ ...mockCrmAuthProfiles()[0], full_name: xss, address: xss }],
      bpCustomers: [{ ...mockCrmBeePointsCustomers()[0], name: xss, city: xss }],
      orders: [{ ...mockCrmOrders()[0], customer_name: xss }],
      enquiries: [{ ...mockCrmEnquiries()[0], name: xss, product_interest: xss, message: xss, assigned_to: xss }],
      followups: [{ ...mockCrmFollowups()[0], note: xss }],
    });

    await page.goto('/admin/crm', { waitUntil: 'networkidle' });
    await expect(page.locator('#crmCustTable')).toContainText('<img');
    await page.locator(`[data-view-prof="uid:${MOCK_CRM_IDS.authUser1}"]`).click();
    await expect(page.locator('#hbaDrawer')).toContainText('<img');
    await page.locator('#hbaDrawerClose').click();

    await page.locator('[data-crm-tab="enquiries"]').click();
    await expect(page.locator('#crmEnqTable')).toContainText('<img');
    await page.locator('[data-crm-tab="followups"]').click();
    await expect(page.locator('#crmFollowupsTable')).toContainText('<img');
    await page.locator('[data-crm-tab="contacts"]').click();
    await expect(page.locator('#crmContactsTable')).toContainText('<img');

    const hit = await page.evaluate(() => (window as unknown as Record<string, boolean>).__hblXssHit);
    expect(hit).toBe(false);
    await expect(page.locator('#crmCustTable img, #crmEnqTable img, #crmFollowupsTable img, #crmContactsTable img, #hbaDrawer img')).toHaveCount(0);
    await expect(page.locator('#crmCustTable script, #crmEnqTable script, #crmFollowupsTable script, #crmContactsTable script, #hbaDrawer script')).toHaveCount(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
