import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_AUTH_USER,
  MOCK_MOBILE_MONTHLY_LIMIT_ERROR,
  MOCK_PROFILE_ADDRESS,
  MOCK_PROFILE_MOBILE,
  MOCK_PROFILE_UPDATED_ADDRESS,
  MOCK_PROFILE_UPDATED_MOBILE,
  mockGetMyBeePointsRow,
  mockGetMyProfileRow,
  mockSupabaseSession,
  mockUpdateAddressSuccess,
  mockUpdateMobileSuccess,
} from '../fixtures/mock-data';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const GET_PROFILE_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/get_my_profile`;
const GET_BEE_POINTS_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/get_my_bee_points`;
const UPDATE_MOBILE_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/update_my_profile_mobile`;
const UPDATE_ADDRESS_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/update_my_profile_address`;
const TELEGRAM_NOTIFY_URL = `https://${SUPABASE_HOST}/functions/v1/telegram-notify`;

interface CapturedCall {
  method: string;
  url: string;
  body: Record<string, unknown>;
}

async function seedSyntheticAuthSession(page: import('@playwright/test').Page): Promise<void> {
  const session = mockSupabaseSession();
  await page.addInitScript(
    ({ key, sess }) => {
      window.localStorage.setItem(key, JSON.stringify(sess));
    },
    { key: AUTH_STORAGE_KEY, sess: session },
  );
}

async function installProfileMocks(
  page: import('@playwright/test').Page,
  opts: {
    profileRow?: Record<string, unknown>;
    updateMobileHandler?: (
      route: import('@playwright/test').Route,
      call: CapturedCall,
    ) => Promise<void>;
    updateAddressHandler?: (
      route: import('@playwright/test').Route,
      call: CapturedCall,
    ) => Promise<void>;
  } = {},
) {
  const getProfileCalls: CapturedCall[] = [];
  const getBeePointsCalls: CapturedCall[] = [];
  const updateMobileCalls: CapturedCall[] = [];
  const updateAddressCalls: CapturedCall[] = [];
  const telegramCalls: CapturedCall[] = [];

  // Block/mock any /auth/v1/* calls cleanly so no real auth request can ever leave the browser
  await page.route(`https://${SUPABASE_HOST}/auth/v1/**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_AUTH_USER),
    });
  });

  await page.route(GET_PROFILE_URL, async (route) => {
    getProfileCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([opts.profileRow || mockGetMyProfileRow()]),
    });
  });

  await page.route(GET_BEE_POINTS_URL, async (route) => {
    getBeePointsCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([mockGetMyBeePointsRow()]),
    });
  });

  await page.route(UPDATE_MOBILE_URL, async (route) => {
    const call: CapturedCall = {
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    };
    updateMobileCalls.push(call);
    if (opts.updateMobileHandler) {
      await opts.updateMobileHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockUpdateMobileSuccess()),
    });
  });

  await page.route(UPDATE_ADDRESS_URL, async (route) => {
    const call: CapturedCall = {
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    };
    updateAddressCalls.push(call);
    if (opts.updateAddressHandler) {
      await opts.updateAddressHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockUpdateAddressSuccess()),
    });
  });

  await page.route(TELEGRAM_NOTIFY_URL, async (route) => {
    telegramCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, mocked: true }),
    });
  });

  return {
    getProfileCalls,
    getBeePointsCalls,
    updateMobileCalls,
    updateAddressCalls,
    telegramCalls,
  };
}

test.describe('T26 — Mocked Customer Profile Update & Monthly Limit', () => {
  test('A & B. loads profile, validates mobile client-side, updates mobile with exact RPC contract, locks edit, and preserves address', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAuthSession(page);
    const mocks = await installProfileMocks(page);

    await page.goto('/profile.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#profCard')).toBeVisible();
    await expect(page.locator('#profName')).toHaveText('E2E Profile Parent');
    await expect(page.locator('#profEmail')).toHaveText(MOCK_AUTH_USER.email);
    await expect(page.locator('#profPts')).toContainText('200 pts');
    await expect(page.locator('#profMobileText')).toHaveText('+91 90000 00001');
    await expect(page.locator('#profAddrText')).toHaveText(MOCK_PROFILE_ADDRESS);
    expect(mocks.getProfileCalls).toHaveLength(1);
    expect(mocks.getBeePointsCalls).toHaveLength(1);

    // Invalid/incomplete mobile rejected client-side without calling RPC
    await page.locator('#profEditMobileBtn').click();
    await page.locator('#profMobile').fill('12345');
    await page.locator('#profSaveMobileBtn').click();
    await expect(page.locator('#profMsg')).toContainText(
      'Please enter a valid 10-digit mobile number.',
    );
    expect(mocks.updateMobileCalls).toHaveLength(0);

    // Valid mobile update
    await page.locator('#profMobile').fill(MOCK_PROFILE_UPDATED_MOBILE);
    await page.locator('#profSaveMobileBtn').click();

    await expect(page.locator('#profMsg')).toContainText(
      'Mobile number saved! You can edit it again after 30 days.',
    );
    await expect(page.locator('#profMobileText')).toHaveText('+91 91234 56789');
    await expect(page.locator('#profEditMobileBtn')).toBeDisabled();
    // Unrelated profile fields must remain intact
    await expect(page.locator('#profAddrText')).toHaveText(MOCK_PROFILE_ADDRESS);
    await expect(page.locator('#profName')).toHaveText('E2E Profile Parent');

    // Exact RPC request contract
    expect(mocks.updateMobileCalls).toHaveLength(1);
    expect(mocks.updateMobileCalls[0].method).toBe('POST');
    expect(mocks.updateMobileCalls[0].url).toBe(UPDATE_MOBILE_URL);
    expect(mocks.updateMobileCalls[0].body).toEqual({
      p_mobile: MOCK_PROFILE_UPDATED_MOBILE,
    });
    expect(mocks.telegramCalls).toHaveLength(1);

    const cachedMob = await page.evaluate(() => window.localStorage.getItem('hbl_saved_mobile'));
    expect(cachedMob).toBe(MOCK_PROFILE_UPDATED_MOBILE);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C. address update validates min length, submits exact RPC contract, updates UI, and preserves mobile', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAuthSession(page);
    const mocks = await installProfileMocks(page);

    await page.goto('/profile.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#profCard')).toBeVisible();

    await page.locator('#profEditAddrBtn').click();
    await page.locator('#profAddress').fill('Short');
    await page.locator('#profSaveAddrBtn').click();
    await expect(page.locator('#profAddrMsg')).toContainText(
      'Please enter your complete billing / delivery address (including city & pincode).',
    );
    expect(mocks.updateAddressCalls).toHaveLength(0);

    await page.locator('#profAddress').fill(MOCK_PROFILE_UPDATED_ADDRESS);
    await page.locator('#profSaveAddrBtn').click();

    await expect(page.locator('#profAddrMsg')).toContainText(
      'Billing / delivery address saved!',
    );
    await expect(page.locator('#profAddrText')).toHaveText(MOCK_PROFILE_UPDATED_ADDRESS);
    // Unrelated mobile field remains intact
    await expect(page.locator('#profMobileText')).toHaveText('+91 90000 00001');

    expect(mocks.updateAddressCalls).toHaveLength(1);
    expect(mocks.updateAddressCalls[0].method).toBe('POST');
    expect(mocks.updateAddressCalls[0].url).toBe(UPDATE_ADDRESS_URL);
    expect(mocks.updateAddressCalls[0].body).toEqual({
      p_address: MOCK_PROFILE_UPDATED_ADDRESS,
    });

    const cachedAddr = await page.evaluate(() => window.localStorage.getItem('hbl_saved_address'));
    expect(cachedAddr).toBe(MOCK_PROFILE_UPDATED_ADDRESS);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('D1. monthly limit returned by get_my_profile disables Edit and blocks forced submit', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAuthSession(page);
    const mocks = await installProfileMocks(page, {
      profileRow: mockGetMyProfileRow({
        mobile_updated_at: '2027-01-01T00:00:00.000Z',
        next_edit_at: '2027-01-31T00:00:00.000Z',
        can_edit_mobile: false,
      }),
    });

    await page.goto('/profile.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#profCard')).toBeVisible();
    await expect(page.locator('#profEditMobileBtn')).toBeDisabled();
    await expect(page.locator('#profMobileLockMeta')).toContainText(/locked/i);
    await expect(page.locator('#profMobileLockMeta')).toContainText(/next edit available after/i);

    // Forced programmatic submit must still be rejected client-side without calling RPC
    await page.evaluate(() => {
      const inp = document.getElementById('profMobile') as HTMLInputElement | null;
      const form = document.getElementById('profForm') as HTMLFormElement | null;
      if (inp) inp.value = '9888877777';
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await expect(page.locator('#profMsg')).toContainText(
      'Mobile number can only be edited once per month.',
    );
    expect(mocks.updateMobileCalls).toHaveLength(0);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('D2. server-side monthly limit RPC error (P0001) displays exact message and does not overwrite UI/storage', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAuthSession(page);
    const mocks = await installProfileMocks(page, {
      updateMobileHandler: async (route) => {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_MOBILE_MONTHLY_LIMIT_ERROR),
        });
      },
    });

    await page.goto('/profile.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#profCard')).toBeVisible();

    await page.locator('#profEditMobileBtn').click();
    await page.locator('#profMobile').fill(MOCK_PROFILE_UPDATED_MOBILE);
    await page.locator('#profSaveMobileBtn').click();

    await expect(page.locator('#profMsg')).toHaveClass(/is-err/);
    await expect(page.locator('#profMsg')).toContainText(MOCK_MOBILE_MONTHLY_LIMIT_ERROR.message);
    // Unsaved value stays in edit input; committed display/localStorage stay unchanged
    await expect(page.locator('#profMobile')).toHaveValue(MOCK_PROFILE_UPDATED_MOBILE);
    await expect(page.locator('#profMobileText')).toHaveText('+91 90000 00001');
    const cachedMob = await page.evaluate(() => window.localStorage.getItem('hbl_saved_mobile'));
    expect(cachedMob).toBe(MOCK_PROFILE_MOBILE);
    expect(mocks.updateMobileCalls).toHaveLength(1);
    expect(mocks.telegramCalls).toHaveLength(0);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('E. HTTP 500 on mobile & address saves preserves unsaved values, shows errors, and allows clean retry', async ({
    page,
    safetyGuard,
  }) => {
    let mobAttempts = 0;
    let addrAttempts = 0;

    await seedSyntheticAuthSession(page);
    const mocks = await installProfileMocks(page, {
      updateMobileHandler: async (route) => {
        mobAttempts += 1;
        if (mobAttempts === 1) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Simulated mobile save server error.' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockUpdateMobileSuccess()),
        });
      },
      updateAddressHandler: async (route) => {
        addrAttempts += 1;
        if (addrAttempts === 1) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Simulated address save server error.' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockUpdateAddressSuccess()),
        });
      },
    });

    await page.goto('/profile.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#profCard')).toBeVisible();

    // Mobile HTTP 500 → error shown, unsaved value preserved → Retry succeeds
    await page.locator('#profEditMobileBtn').click();
    await page.locator('#profMobile').fill(MOCK_PROFILE_UPDATED_MOBILE);
    await page.locator('#profSaveMobileBtn').click();
    await expect(page.locator('#profMsg')).toContainText(/simulated mobile save server error/i);
    await expect(page.locator('#profMobile')).toHaveValue(MOCK_PROFILE_UPDATED_MOBILE);
    expect(mocks.updateMobileCalls).toHaveLength(1);

    await page.locator('#profSaveMobileBtn').click();
    await expect(page.locator('#profMsg')).toContainText(/mobile number saved/i);
    await expect(page.locator('#profMobileText')).toHaveText('+91 91234 56789');
    expect(mocks.updateMobileCalls).toHaveLength(2);

    // Address HTTP 500 → error shown, unsaved value preserved → Retry succeeds
    await page.locator('#profEditAddrBtn').click();
    await page.locator('#profAddress').fill(MOCK_PROFILE_UPDATED_ADDRESS);
    await page.locator('#profSaveAddrBtn').click();
    await expect(page.locator('#profAddrMsg')).toContainText(
      /simulated address save server error/i,
    );
    await expect(page.locator('#profAddress')).toHaveValue(MOCK_PROFILE_UPDATED_ADDRESS);
    expect(mocks.updateAddressCalls).toHaveLength(1);

    await page.locator('#profSaveAddrBtn').click();
    await expect(page.locator('#profAddrMsg')).toContainText(/billing \/ delivery address saved/i);
    await expect(page.locator('#profAddrText')).toHaveText(MOCK_PROFILE_UPDATED_ADDRESS);
    expect(mocks.updateAddressCalls).toHaveLength(2);

    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
