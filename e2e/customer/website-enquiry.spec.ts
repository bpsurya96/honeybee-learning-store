import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';
import {
  MOCK_ENQUIRY_INPUT,
  MOCK_ENQUIRY_RATE_LIMIT_ERROR,
  MOCK_ENQUIRY_VALIDATION_ERROR,
  mockEnquirySuccess,
} from '../fixtures/mock-data';

const SUBMIT_ENQUIRY_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/submit_website_enquiry`;

interface CapturedCall {
  method: string;
  url: string;
  body: Record<string, unknown>;
}

async function fillValidEnquiryForm(page: import('@playwright/test').Page): Promise<void> {
  await page.locator('#enqName').fill(MOCK_ENQUIRY_INPUT.name);
  await page.locator('#enqProduct').selectOption(MOCK_ENQUIRY_INPUT.productInterest);
  await page.locator('#enqEmail').fill(MOCK_ENQUIRY_INPUT.email);
  await page.locator('#enqPhone').fill(MOCK_ENQUIRY_INPUT.phone);
  await page.locator('#enqSubject').fill(MOCK_ENQUIRY_INPUT.subject);
  await page.locator('#enqMessage').fill(MOCK_ENQUIRY_INPUT.message);
}

async function installEnquiryMock(
  page: import('@playwright/test').Page,
  handler?: (route: import('@playwright/test').Route, call: CapturedCall) => Promise<void>,
) {
  const calls: CapturedCall[] = [];
  await page.route(SUBMIT_ENQUIRY_URL, async (route) => {
    const req = route.request();
    const call: CapturedCall = {
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    };
    calls.push(call);
    if (handler) {
      await handler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockEnquirySuccess()),
    });
  });
  return calls;
}

test.describe('T29 — Mocked Website Enquiry Submission', () => {
  test('A & H. successful enquiry validates exact SQL RPC payload, resets form, shows success view, and triggers zero notifications', async ({
    page,
    safetyGuard,
  }) => {
    const calls = await installEnquiryMock(page);

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);
    await page.locator('#enqSubmit').click();

    await expect(page.locator('#enqSuccessView')).toBeVisible();
    await expect(page.locator('#enqFormWrap')).toBeHidden();
    await expect(page.locator('#enqSuccessView')).toContainText('Enquiry Received!');

    // Exact SQL RPC contract verification (7 parameters)
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(SUBMIT_ENQUIRY_URL);
    expect(Object.keys(calls[0].body).sort()).toEqual([
      'p_attribution',
      'p_email',
      'p_message',
      'p_name',
      'p_phone',
      'p_product_interest',
      'p_subject',
    ]);
    expect(calls[0].body).toMatchObject({
      p_name: MOCK_ENQUIRY_INPUT.name,
      p_email: MOCK_ENQUIRY_INPUT.email,
      p_phone: MOCK_ENQUIRY_INPUT.phone,
      p_subject: MOCK_ENQUIRY_INPUT.subject,
      p_product_interest: MOCK_ENQUIRY_INPUT.productInterest,
      p_message: MOCK_ENQUIRY_INPUT.message,
    });
    const attr = calls[0].body.p_attribution as Record<string, unknown>;
    expect(Object.keys(attr).sort()).toEqual(['landing_page', 'utm_campaign', 'utm_source']);

    // Reset button restores clean empty form
    await page.locator('#enqResetBtn').click();
    await expect(page.locator('#enqFormWrap')).toBeVisible();
    await expect(page.locator('#enqSuccessView')).toBeHidden();
    await expect(page.locator('#enqName')).toHaveValue('');
    await expect(page.locator('#enqMessage')).toHaveValue('');
    await expect(page.locator('#enqCharCount')).toHaveText('0 / 2500');

    // H. Zero Edge Function / notification invocations
    expect(safetyGuard.blocked.filter((b) => b.category === 'blocked_edge_function')).toEqual([]);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('B. client-side validation blocks empty/invalid submissions with zero RPC calls', async ({
    page,
    safetyGuard,
  }) => {
    const calls = await installEnquiryMock(page);
    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });

    // 1. All fields empty
    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqErr')).toContainText(
      'Please enter your name, message, and either an email address or phone number.',
    );

    // 2. Name + message without email or phone
    await page.locator('#enqName').fill(MOCK_ENQUIRY_INPUT.name);
    await page.locator('#enqMessage').fill(MOCK_ENQUIRY_INPUT.message);
    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqErr')).toContainText(
      'Please enter your name, message, and either an email address or phone number.',
    );

    // 3. Invalid email format
    await page.locator('#enqEmail').fill('not-an-email');
    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqErr')).toContainText('Please enter a valid email address.');

    // 4. Short phone (< 10 digits)
    await page.locator('#enqEmail').fill('');
    await page.locator('#enqPhone').fill('12345');
    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqErr')).toContainText(
      'Please enter a valid 10-digit phone number.',
    );

    // 5. Missing message when name + phone valid
    await page.locator('#enqPhone').fill(MOCK_ENQUIRY_INPUT.phone);
    await page.locator('#enqMessage').fill('');
    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqErr')).toContainText(
      'Please enter your name, message, and either an email address or phone number.',
    );

    expect(calls).toHaveLength(0);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C. submit button disables immediately while RPC is pending (UI duplicate click guard)', async ({
    page,
    safetyGuard,
  }) => {
    let releaseRpc: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      releaseRpc = resolve;
    });

    const calls = await installEnquiryMock(page, async (route) => {
      await gate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockEnquirySuccess()),
      });
    });

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);

    const submitBtn = page.locator('#enqSubmit');
    await submitBtn.click();
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toContainText(/sending/i);

    await submitBtn.click({ force: true });
    await page.waitForTimeout(150);
    expect(calls).toHaveLength(1);

    releaseRpc!();
    await expect(page.locator('#enqSuccessView')).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('D. server-side validation error (400 P0001) shows error, preserves input, and hides success view', async ({
    page,
    safetyGuard,
  }) => {
    const calls = await installEnquiryMock(page, async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_ENQUIRY_VALIDATION_ERROR),
      });
    });

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);
    await page.locator('#enqSubmit').click();

    await expect(page.locator('#enqErr')).toBeVisible();
    await expect(page.locator('#enqErr')).toContainText(MOCK_ENQUIRY_VALIDATION_ERROR.message);
    await expect(page.locator('#enqSuccessView')).toBeHidden();
    await expect(page.locator('#enqName')).toHaveValue(MOCK_ENQUIRY_INPUT.name);
    await expect(page.locator('#enqMessage')).toHaveValue(MOCK_ENQUIRY_INPUT.message);
    await expect(page.locator('#enqSubmit')).toBeEnabled();
    expect(calls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('E. rate-limit error (400 P0001) shows rate-limit guidance and does not show success', async ({
    page,
    safetyGuard,
  }) => {
    const calls = await installEnquiryMock(page, async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_ENQUIRY_RATE_LIMIT_ERROR),
      });
    });

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);
    await page.locator('#enqSubmit').click();

    await expect(page.locator('#enqErr')).toBeVisible();
    await expect(page.locator('#enqErr')).toContainText(MOCK_ENQUIRY_RATE_LIMIT_ERROR.message);
    await expect(page.locator('#enqSuccessView')).toBeHidden();
    await expect(page.locator('#enqSubmit')).toBeEnabled();
    expect(calls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('F. backend HTTP 500 preserves entered data, shows error, and succeeds cleanly on retry (2 calls)', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    const calls = await installEnquiryMock(page, async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated enquiry server error.' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockEnquirySuccess()),
      });
    });

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);
    await page.locator('#enqSubmit').click();

    await expect(page.locator('#enqErr')).toContainText(/simulated enquiry server error/i);
    await expect(page.locator('#enqMessage')).toHaveValue(MOCK_ENQUIRY_INPUT.message);
    await expect(page.locator('#enqSubmit')).toBeEnabled();
    expect(calls).toHaveLength(1);

    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqSuccessView')).toBeVisible();
    expect(calls).toHaveLength(2);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('G. network failure displays error, preserves form data, and recovers cleanly on retry', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    const calls = await installEnquiryMock(page, async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockEnquirySuccess()),
      });
    });

    await page.goto('/enquiry.html', { waitUntil: 'networkidle' });
    await fillValidEnquiryForm(page);
    await page.locator('#enqSubmit').click();

    await expect(page.locator('#enqErr')).toBeVisible();
    await expect(page.locator('#enqErr')).toContainText(/failed to fetch|network|could not submit/i);
    await expect(page.locator('#enqMessage')).toHaveValue(MOCK_ENQUIRY_INPUT.message);
    await expect(page.locator('#enqSubmit')).toBeEnabled();
    expect(calls).toHaveLength(1);

    await page.locator('#enqSubmit').click();
    await expect(page.locator('#enqSuccessView')).toBeVisible();
    expect(calls).toHaveLength(2);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
