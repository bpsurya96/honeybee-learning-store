import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_STORAGE_ERROR,
  SYNTHETIC_CHILD_PNG_BUFFER,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockMediaRefTables,
  mockStorageFolderMap,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const BASE = `https://${SUPABASE_HOST}`;

interface CapturedStorageCall {
  method: string;
  url: string;
  path: string;
  contentType: string;
  bodyText: string;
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

interface MediaMockOptions {
  isAdmin?: boolean;
  folders?: Record<string, Array<Record<string, unknown>>>;
  listHandler?: (prefix: string, route: Route) => Promise<boolean>;
  uploadHandler?: (path: string, route: Route, call: CapturedStorageCall) => Promise<boolean>;
  deleteHandler?: (prefixes: string[], route: Route) => Promise<boolean>;
  refCheckHandler?: (path: string, route: Route) => Promise<boolean>;
  refTables?: ReturnType<typeof mockMediaRefTables>;
}

async function installMediaMocks(page: Page, opts: MediaMockOptions = {}) {
  const calls = {
    isAdmin: 0,
    lists: [] as string[],
    uploads: [] as CapturedStorageCall[],
    deletes: [] as Array<{ prefixes: string[]; url: string }>,
    refChecks: [] as Array<{ p_bucket: string; p_path: string }>,
    telegram: [] as Array<Record<string, unknown>>,
    publicImgGets: [] as string[],
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ADMIN_USER),
    });
  });

  await page.route(`${BASE}/functions/v1/telegram-notify`, async (route) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(route.request().postData() || '{}');
    } catch {
      parsed = {};
    }
    calls.telegram.push(parsed);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, status: 'sent' }),
    });
  });

  await page.route(`${BASE}/rest/v1/rpc/*`, async (route) => {
    const name = new URL(route.request().url()).pathname.replace('/rest/v1/rpc/', '').split('/')[0];
    let body: Record<string, unknown> = {};
    try {
      body = (route.request().postDataJSON() || {}) as Record<string, unknown>;
    } catch {
      body = {};
    }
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
    if (name === 'is_storage_path_referenced') {
      const p = String(body.p_path || '');
      calls.refChecks.push({ p_bucket: String(body.p_bucket || ''), p_path: p });
      if (opts.refCheckHandler && (await opts.refCheckHandler(p, route))) return;
      const isReferenced = p.includes('dino-book/cover');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(isReferenced) });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  // Reference scan tables
  const refTables = opts.refTables ?? mockMediaRefTables();
  for (const [table, rows] of Object.entries(refTables)) {
    await page.route(`${BASE}/rest/v1/${table}*`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    });
  }

  // Storage public image GETs served from local synthetic PNG (never leaves browser)
  await page.route(`${BASE}/storage/v1/object/public/product-images/**`, async (route) => {
    calls.publicImgGets.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'image/png', body: SYNTHETIC_CHILD_PNG_BUFFER });
  });

  // Storage list API (POST /storage/v1/object/list/product-images)
  await page.route(`${BASE}/storage/v1/object/list/product-images*`, async (route) => {
    let prefix = '';
    try {
      const json = JSON.parse(route.request().postData() || '{}') as { prefix?: string };
      prefix = String(json.prefix || '');
    } catch {
      prefix = '';
    }
    calls.lists.push(prefix);
    if (opts.listHandler && (await opts.listHandler(prefix, route))) return;
    const map = opts.folders ?? mockStorageFolderMap();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(map[prefix] || []),
    });
  });

  // Storage upload & delete API (/storage/v1/object/product-images/**)
  await page.route(`${BASE}/storage/v1/object/product-images**`, async (route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    const url = req.url();
    const pathname = new URL(url).pathname;

    if (method === 'DELETE') {
      let prefixes: string[] = [];
      try {
        const json = JSON.parse(req.postData() || '{}') as { prefixes?: string[] };
        prefixes = Array.isArray(json.prefixes) ? json.prefixes : [];
      } catch {
        prefixes = [];
      }
      calls.deletes.push({ prefixes, url });
      if (opts.deleteHandler && (await opts.deleteHandler(prefixes, route))) return;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(prefixes.map((name) => ({ name }))),
      });
      return;
    }

    const objPath = pathname.replace('/storage/v1/object/product-images/', '');
    const call: CapturedStorageCall = {
      method,
      url,
      path: objPath,
      contentType: req.headers()['content-type'] || '',
      bodyText: (req.postDataBuffer() || Buffer.alloc(0)).subarray(0, 200).toString('utf8'),
    };
    calls.uploads.push(call);
    if (opts.uploadHandler && (await opts.uploadHandler(objPath, route, call))) return;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ Key: `product-images/${objPath}` }),
    });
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

test.describe('T34 — Admin Media Library (Mocked)', () => {
  test('A. authorized load renders shell and unauthorized admin is denied with zero Storage calls', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page, { isAdmin: false });

    await page.goto('/admin/media', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toBe(1);
    expect(calls.lists).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. existing media records load, render KPIs, filter by folder/search, and handle preview & clipboard fallback', async ({
    page,
    safetyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page);

    await page.goto('/admin/media', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaApp')).toBeVisible();
    expect(calls.lists).toContain('theme-based');
    expect(calls.lists).toContain('ocean-kits');

    // KPIs: 3 files, 82000 bytes (80.1 KB), In Use = —, Orphaned = —
    const kpis = page.locator('#mlStats .hba-kpi');
    await expect(kpis).toHaveCount(4);
    await expect(kpis.nth(0)).toContainText('3');
    await expect(kpis.nth(1)).toContainText('80.1 KB');
    await expect(kpis.nth(2)).toContainText('—');
    await expect(kpis.nth(3)).toContainText('—');

    // Folder filter
    await page.locator('#mlFolderFilter').selectOption('ocean-kits');
    await expect(page.locator('#mlGrid')).toContainText('orphan-kit.webp');
    await expect(page.locator('#mlGrid')).not.toContainText('cover.webp');
    await page.locator('#mlFolderFilter').selectOption('all');

    // Search filter
    await page.locator('#hbaTopSearch').fill('cover_thumb');
    await expect(page.locator('#mlGrid')).toContainText('cover_thumb.webp');
    await expect(page.locator('#mlGrid')).not.toContainText('orphan-kit.webp');
    await page.locator('#hbaTopSearch').fill('');

    // F. Image preview drawer
    await page.locator('[data-ml-prev="ocean-kits/orphan-kit.webp"]').click();
    await expect(page.locator('#hbaDrawer')).toBeVisible();
    await expect(page.locator('#hbaDrawerTitle')).toHaveText('orphan-kit.webp');
    await expect(page.locator('#hbaDrawerBody input[readonly]')).toHaveValue(
      `${BASE}/storage/v1/object/public/product-images/ocean-kits/orphan-kit.webp`,
    );
    await page.locator('#hbaDrawerClose').click();

    // Copy URL (handles clipboard rejection gracefully without unhandled rejection)
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('Clipboard denied')) },
      });
    });
    await page.locator('[data-ml-copy*="orphan-kit.webp"]').click();
    await expect(page.locator('#hbaToast')).toContainText('orphan-kit.webp');

    expect(pageErrors).toEqual([]);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C, G & M. valid image upload converts to WebP + generates _thumb.webp in selected folder path', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page);

    await page.goto('/admin/media', { waitUntil: 'networkidle' });
    await page.locator('#mlUploadFolder').selectOption('ocean-kits/library');

    await page.locator('#mlDropzone input[type="file"]').setInputFiles({
      name: 'synthetic-sample.png',
      mimeType: 'image/png',
      buffer: SYNTHETIC_CHILD_PNG_BUFFER,
    });

    await expect.poll(() => calls.uploads.length).toBe(2);
    const [mainUp, thumbUp] = calls.uploads;
    expect(mainUp.method).toBe('POST');
    expect(mainUp.path).toMatch(/^ocean-kits\/library\/[a-z0-9]+-[a-z0-9]+\.webp$/);
    expect(thumbUp.path).toMatch(/^ocean-kits\/library\/[a-z0-9]+-[a-z0-9]+_thumb\.webp$/);
    expect(thumbUp.path).toBe(mainUp.path.replace('.webp', '_thumb.webp'));
    await expect(page.locator('#mlUploadMsg')).toContainText('Uploaded!');
    await expect(page.locator('#mlUploadMsg')).toHaveClass(/ok/);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D & E. rejects PDF, unsupported MIME types, and oversized (> 20 MB) files with zero uploads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page);

    await page.goto('/admin/media', { waitUntil: 'networkidle' });

    // 1. PDF rejected
    await page.locator('#mlDropzone input[type="file"]').setInputFiles({
      name: 'catalog.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 mock', 'utf-8'),
    });
    await expect(page.locator('#mlUploadMsg')).toContainText('PDF files cannot be uploaded');

    // 2. Unsupported image type (GIF) rejected
    await page.locator('#mlDropzone input[type="file"]').setInputFiles({
      name: 'anim.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a', 'utf-8'),
    });
    await expect(page.locator('#mlUploadMsg')).toContainText('Unsupported file type');

    // 3. Oversized (> 20 MB) synthetic File dispatched without allocating huge PNG on disk
    await page.evaluate(() => {
      const inp = document.querySelector('#mlDropzone input[type="file"]') as HTMLInputElement;
      const big = new File(['x'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
      const dt = new DataTransfer();
      dt.items.add(big);
      Object.defineProperty(inp, 'files', { configurable: true, value: dt.files });
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#mlUploadMsg')).toContainText('Maximum allowed before compression is 20 MB');

    expect(calls.uploads).toHaveLength(0);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. upload failure shows error, isolates telegram-notify, preserves grid, and allows retry', async ({
    page,
    safetyGuard,
  }) => {
    let failUpload = true;
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page, {
      uploadHandler: async (_path, route) => {
        if (failUpload) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(MOCK_STORAGE_ERROR) });
          return true;
        }
        return false;
      },
    });

    await page.goto('/admin/media', { waitUntil: 'networkidle' });
    const listsAfterBoot = calls.lists.length;

    await page.locator('#mlDropzone input[type="file"]').setInputFiles({
      name: 'retry.png',
      mimeType: 'image/png',
      buffer: SYNTHETIC_CHILD_PNG_BUFFER,
    });
    await expect(page.locator('#mlUploadMsg')).toContainText('Upload failed:');
    await expect(page.locator('#mlUploadMsg')).toHaveClass(/err/);
    // Does not needlessly wipe/reload grid when 0 files succeeded
    expect(calls.lists).toHaveLength(listsAfterBoot);
    // Telegram failure notification isolated locally
    await expect.poll(() => calls.telegram.length).toBe(1);
    expect(calls.telegram[0]).toMatchObject({ action: 'event', event_type: 'image_upload_failed' });

    // Retry succeeds cleanly
    failUpload = false;
    await page.locator('#mlDropzone input[type="file"]').setInputFiles({
      name: 'retry.png',
      mimeType: 'image/png',
      buffer: SYNTHETIC_CHILD_PNG_BUFFER,
    });
    await expect(page.locator('#mlUploadMsg')).toContainText('Uploaded!');
    await expect(page.locator('#mlUploadMsg')).toHaveClass(/ok/);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I & N. safe delete respects cancel, protects referenced files, and removes orphaned objects', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page);

    await page.goto('/admin/media', { waitUntil: 'networkidle' });

    // 1. Cancel sends zero RPCs / deletes
    await page.locator('[data-ml-del="ocean-kits/orphan-kit.webp"]').click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmCancel').click();
    expect(calls.refChecks).toHaveLength(0);
    expect(calls.deletes).toHaveLength(0);

    // 2. Referenced file is skipped (inventory image reference protected!)
    await page.locator('[data-ml-del="theme-based/dino-book/cover.webp"]').click();
    await page.locator('#hbaConfirmOk').click();
    await expect(page.locator('#hbaToast')).toContainText('still referenced');
    expect(calls.refChecks).toEqual([
      { p_bucket: 'product-images', p_path: 'theme-based/dino-book/cover.webp' },
    ]);
    expect(calls.deletes).toHaveLength(0);

    // 3. Orphaned file is deleted with exact prefix
    await page.locator('[data-ml-del="ocean-kits/orphan-kit.webp"]').click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.deletes.length).toBe(1);
    expect(calls.deletes[0].prefixes).toEqual(['ocean-kits/orphan-kit.webp']);
    await expect(page.locator('#hbaToast')).toContainText('Removed orphaned image.');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('J. reference-check RPC error and Storage DELETE 500 preserve record and report real error', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page, {
      refCheckHandler: async (path, route) => {
        if (path.includes('cover.webp')) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Ref RPC down' }) });
          return true;
        }
        return false;
      },
      deleteHandler: async (_prefixes, route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(MOCK_STORAGE_ERROR) });
        return true;
      },
    });

    await page.goto('/admin/media', { waitUntil: 'networkidle' });

    // 1. Reference check failure must NOT say "still referenced" and must NOT delete!
    await page.locator('[data-ml-del="theme-based/dino-book/cover.webp"]').click();
    await page.locator('#hbaConfirmOk').click();
    await expect(page.locator('#hbaToast')).toContainText('Reference check failed: Ref RPC down');
    expect(calls.deletes).toHaveLength(0);
    await expect(page.locator('#mlGrid')).toContainText('cover.webp');

    // 2. Storage DELETE failure preserves record and surfaces Storage error
    await page.locator('[data-ml-del="ocean-kits/orphan-kit.webp"]').click();
    await page.locator('#hbaConfirmOk').click();
    await expect(page.locator('#hbaToast')).toContainText('Simulated Storage failure.');
    await expect(page.locator('#mlGrid')).toContainText('orphan-kit.webp');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('K. in-flight guards prevent duplicate upload and delete requests', async ({
    page,
    safetyGuard,
  }) => {
    let releaseUpload!: () => void;
    const upGate = new Promise<void>((r) => { releaseUpload = r; });
    let releaseDel!: () => void;
    const delGate = new Promise<void>((r) => { releaseDel = r; });

    await seedSyntheticAdminSession(page);
    const calls = await installMediaMocks(page, {
      uploadHandler: async (path, route) => {
        if (!path.includes('_thumb.')) await upGate;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: `product-images/${path}` }) });
        return true;
      },
      refCheckHandler: async (_path, route) => {
        await delGate;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(true) });
        return true;
      },
    });

    await page.goto('/admin/media', { waitUntil: 'networkidle' });

    // 1. Upload guard disables file input while pending
    const fileInp = page.locator('#mlDropzone input[type="file"]');
    await fileInp.setInputFiles({
      name: 'slow.png',
      mimeType: 'image/png',
      buffer: SYNTHETIC_CHILD_PNG_BUFFER,
    });
    await expect.poll(() => calls.uploads.length).toBe(1);
    await expect(fileInp).toBeDisabled();
    releaseUpload();
    await expect(fileInp).toBeEnabled();

    // 2. Delete guard disables delete button while confirm/RPC is pending
    const delBtn = page.locator('[data-ml-del="ocean-kits/orphan-kit.webp"]');
    await delBtn.click();
    await expect(delBtn).toBeDisabled();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.refChecks.length).toBe(1);
    await delBtn.click({ force: true });
    await page.waitForTimeout(100);
    expect(calls.refChecks).toHaveLength(1);
    releaseDel();
    await expect(delBtn).toBeEnabled();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L. empty library, partial/full Storage list failure with Retry recovery, and reference scan filtering', async ({
    page,
    safetyGuard,
  }) => {
    let listMode: 'all_fail' | 'partial_fail' | 'empty' | 'normal' = 'all_fail';
    await seedSyntheticAdminSession(page);
    await installMediaMocks(page, {
      listHandler: async (prefix, route) => {
        if (listMode === 'all_fail') {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(MOCK_STORAGE_ERROR) });
          return true;
        }
        if (listMode === 'partial_fail' && prefix === 'charts') {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Charts offline' }) });
          return true;
        }
        if (listMode === 'empty') {
          await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
          return true;
        }
        return false;
      },
    });

    // 1. Full list failure shows explicit error + Retry (NOT empty state)
    await page.goto('/admin/media', { waitUntil: 'networkidle' });
    await expect(page.locator('#mlGrid')).toContainText('Could not list 7 folder(s)');
    await expect(page.locator('#mlGrid')).not.toContainText('No images match these filters');

    // 2. Empty state after Retry
    listMode = 'empty';
    await page.locator('[data-ml-retry]').click();
    await expect(page.locator('#mlGrid')).toContainText('No images match these filters');

    // 3. Partial folder failure shows warning banner AND healthy files
    listMode = 'partial_fail';
    await page.locator('#mlReloadBtn').click();
    await expect(page.locator('#mlGrid')).toContainText('Could not list 1 folder(s): charts: Charts offline');
    await expect(page.locator('#mlGrid')).toContainText('cover.webp');

    // 4. Full normal load + Check References scan + ref filter (protects paired _thumb.webp!)
    listMode = 'normal';
    await page.locator('[data-ml-retry]').click();
    await expect(page.locator('#mlGrid')).toContainText('cover.webp');
    await page.locator('#mlScanRefsBtn').click();
    await expect(page.locator('#mlStats .hba-kpi').nth(2)).toContainText('2'); // cover + cover_thumb
    await expect(page.locator('#mlStats .hba-kpi').nth(3)).toContainText('1'); // orphan-kit

    await page.locator('#mlRefFilter').selectOption('orphaned');
    await expect(page.locator('#mlGrid')).toContainText('orphan-kit.webp');
    await expect(page.locator('#mlGrid')).not.toContainText('cover.webp');

    await page.locator('#mlRefFilter').selectOption('referenced');
    await expect(page.locator('#mlGrid')).toContainText('cover.webp');
    await expect(page.locator('#mlGrid')).toContainText('cover_thumb.webp');
    await expect(page.locator('#mlGrid')).not.toContainText('orphan-kit.webp');

    assertZeroEscapedTraffic(safetyGuard);
  });
});
