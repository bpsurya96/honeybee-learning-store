import { test, expect, SUPABASE_HOST } from '../fixtures/safety-guard';
import {
  MOCK_REVIEW_INPUT,
  MOCK_REVIEW_NOTIFY_403,
  MOCK_REVIEW_VALIDATION_ERROR,
} from '../fixtures/mock-data';

const CUSTOMER_REVIEWS_URL = `https://${SUPABASE_HOST}/rest/v1/customer_reviews**`;
const REVIEW_NOTIFY_URL = `https://${SUPABASE_HOST}/functions/v1/review-notify`;

interface CapturedCall {
  method: string;
  url: string;
  body: Record<string, unknown>;
}

async function fillValidReviewForm(page: import('@playwright/test').Page): Promise<void> {
  await page.locator('#revName').fill(MOCK_REVIEW_INPUT.name);
  await page.locator('#revLoc').fill(MOCK_REVIEW_INPUT.location);
  await page.locator('#revPhone').fill(MOCK_REVIEW_INPUT.phone);
  await page.locator('#revChild').fill(MOCK_REVIEW_INPUT.childInfo);
  await page.locator(`[data-cat-key="${MOCK_REVIEW_INPUT.categoryKey}"]`).click();
  await page.locator('#revProductName').fill(MOCK_REVIEW_INPUT.productName);
  await page.locator(`#wrOverallStars [data-star="${MOCK_REVIEW_INPUT.overallRating}"]`).click();
  await page.locator('.wr-aspect[data-aspect="print_quality"] [data-ms="4"]').click();
  await page.locator(`#wrHighlightChips [data-chip="${MOCK_REVIEW_INPUT.highlight}"]`).click();
  await page.locator('#revQuote').fill(MOCK_REVIEW_INPUT.quote);
  await page.locator('#revOpen').fill(MOCK_REVIEW_INPUT.suggestions);
  await page.locator('#revMediaLink').fill(MOCK_REVIEW_INPUT.mediaLink);
}

async function installReviewMocks(
  page: import('@playwright/test').Page,
  opts: {
    dbHandler?: (route: import('@playwright/test').Route, call: CapturedCall) => Promise<void>;
    notifyHandler?: (route: import('@playwright/test').Route, call: CapturedCall) => Promise<void>;
  } = {},
) {
  const dbCalls: CapturedCall[] = [];
  const notifyCalls: CapturedCall[] = [];

  await page.route(CUSTOMER_REVIEWS_URL, async (route) => {
    const req = route.request();
    const call: CapturedCall = {
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    };
    dbCalls.push(call);
    if (opts.dbHandler) {
      await opts.dbHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: '',
    });
  });

  await page.route(REVIEW_NOTIFY_URL, async (route) => {
    const req = route.request();
    const call: CapturedCall = {
      method: req.method(),
      url: req.url(),
      body: (req.postDataJSON() || {}) as Record<string, unknown>,
    };
    notifyCalls.push(call);
    if (opts.notifyHandler) {
      await opts.notifyHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, mocked: true }),
    });
  });

  return { dbCalls, notifyCalls };
}

test.describe('T28 — Mocked Customer Reviews & Review Notification', () => {
  test('A. successful review submission validates exact DB & review-notify payloads and shows success state', async ({
    page,
    safetyGuard,
  }) => {
    const mocks = await installReviewMocks(page);

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);
    await page.locator('#wrSubmitBtn').click();

    await expect(page.locator('#wrSuccessBox')).toBeVisible();
    await expect(page.locator('#wrFormWrap')).toBeHidden();
    await expect(page.locator('#wrSuccessStars')).toHaveText('★★★★★');
    await expect(page.locator('#wrSuccessText')).toContainText(
      'Your review has been saved safely and emailed to our team.',
    );

    // Exact customer_reviews INSERT contract
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.dbCalls[0].method).toBe('POST');
    expect(mocks.dbCalls[0].url).toContain('/rest/v1/customer_reviews');
    expect(mocks.dbCalls[0].body).toEqual({
      name: MOCK_REVIEW_INPUT.name,
      location: MOCK_REVIEW_INPUT.location,
      phone: MOCK_REVIEW_INPUT.phone,
      child_info: MOCK_REVIEW_INPUT.childInfo,
      category: MOCK_REVIEW_INPUT.categoryKey,
      product_name: MOCK_REVIEW_INPUT.productName,
      overall_rating: MOCK_REVIEW_INPUT.overallRating,
      ratings_json: { overall: 5, print_quality: 4 },
      choices_json: { highlights: [MOCK_REVIEW_INPUT.highlight] },
      open_feedback: MOCK_REVIEW_INPUT.suggestions,
      parent_quote: MOCK_REVIEW_INPUT.quote,
      media_link: MOCK_REVIEW_INPUT.mediaLink,
      status: 'pending',
    });

    // Exact review-notify Edge Function contract
    expect(mocks.notifyCalls).toHaveLength(1);
    expect(mocks.notifyCalls[0].method).toBe('POST');
    expect(mocks.notifyCalls[0].url).toBe(REVIEW_NOTIFY_URL);
    expect(mocks.notifyCalls[0].body).toEqual({
      name: MOCK_REVIEW_INPUT.name,
      location: MOCK_REVIEW_INPUT.location,
      contact: MOCK_REVIEW_INPUT.phone,
      child_info: MOCK_REVIEW_INPUT.childInfo,
      category: MOCK_REVIEW_INPUT.categoryLabel,
      product: MOCK_REVIEW_INPUT.productName,
      overall_rating: MOCK_REVIEW_INPUT.overallRating,
      aspect_ratings: 'print quality: 4/5',
      highlights: MOCK_REVIEW_INPUT.highlight,
      review: MOCK_REVIEW_INPUT.quote,
      suggestions: MOCK_REVIEW_INPUT.suggestions,
      media_link: MOCK_REVIEW_INPUT.mediaLink,
      website: '',
    });

    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('B. client-side validation blocks incomplete/invalid submissions with zero write requests', async ({
    page,
    safetyGuard,
  }) => {
    const mocks = await installReviewMocks(page);
    await page.goto('/write-review.html', { waitUntil: 'networkidle' });

    // 1. Empty name & location
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrErr')).toContainText('Please enter your name and city/location.');

    // 2. Missing category
    await page.locator('#revName').fill(MOCK_REVIEW_INPUT.name);
    await page.locator('#revLoc').fill(MOCK_REVIEW_INPUT.location);
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrErr')).toContainText(
      'Please select which product category you ordered.',
    );

    // 3. Missing overall star rating
    await page.locator(`[data-cat-key="${MOCK_REVIEW_INPUT.categoryKey}"]`).click();
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrErr')).toContainText(
      'Please tap an overall star rating (1 to 5).',
    );

    // 4. Empty review text
    await page.locator('#wrOverallStars [data-star="5"]').click();
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrErr')).toContainText(
      'Please share a few words about your experience.',
    );

    // 5. Invalid media link scheme
    await page.locator('#revQuote').fill(MOCK_REVIEW_INPUT.quote);
    await page.locator('#revMediaLink').fill('javascript:alert(1)');
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrErr')).toContainText(
      'Please enter a valid link starting with https:// or http://',
    );

    expect(mocks.dbCalls).toHaveLength(0);
    expect(mocks.notifyCalls).toHaveLength(0);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('C. submit button disables immediately while DB request is pending (UI duplicate click guard)', async ({
    page,
    safetyGuard,
  }) => {
    let releaseDb: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      releaseDb = resolve;
    });

    const mocks = await installReviewMocks(page, {
      dbHandler: async (route) => {
        await gate;
        await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
      },
    });

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);

    const submitBtn = page.locator('#wrSubmitBtn');
    await submitBtn.click();
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toContainText(/saving review/i);

    // Attempt a second UI click while pending (must be blocked by disabled state)
    await submitBtn.click({ force: true });
    await page.waitForTimeout(150);
    expect(mocks.dbCalls).toHaveLength(1);

    releaseDb!();
    await expect(page.locator('#wrSuccessBox')).toBeVisible();
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.notifyCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('D. server-side validation error (400) shows error and preserves entered values', async ({
    page,
    safetyGuard,
  }) => {
    const mocks = await installReviewMocks(page, {
      dbHandler: async (route) => {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_REVIEW_VALIDATION_ERROR),
        });
      },
    });

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);
    await page.locator('#wrSubmitBtn').click();

    await expect(page.locator('#wrErr')).toBeVisible();
    await expect(page.locator('#wrErr')).toContainText(/violates check constraint/i);
    await expect(page.locator('#wrSuccessBox')).toBeHidden();
    await expect(page.locator('#revName')).toHaveValue(MOCK_REVIEW_INPUT.name);
    await expect(page.locator('#revQuote')).toHaveValue(MOCK_REVIEW_INPUT.quote);
    await expect(page.locator('#wrSubmitBtn')).toBeEnabled();
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.notifyCalls).toHaveLength(0);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('E. notification failure (HTTP 403 matching real review-notify bug) keeps review success state and creates no duplicate', async ({
    page,
    safetyGuard,
  }) => {
    const mocks = await installReviewMocks(page, {
      notifyHandler: async (route) => {
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_REVIEW_NOTIFY_403),
        });
      },
    });

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);
    await page.locator('#wrSubmitBtn').click();

    await expect(page.locator('#wrSuccessBox')).toBeVisible();
    await expect(page.locator('#wrSuccessText')).toContainText(
      'Your review has been saved safely in our system for moderation. (Email notification could not be sent right now, but your review is NOT lost!)',
    );
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.notifyCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('F. database HTTP 500 shows error, preserves content, and allows successful retry (exact 2 inserts)', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    const mocks = await installReviewMocks(page, {
      dbHandler: async (route) => {
        attempts += 1;
        if (attempts === 1) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Simulated review database outage.' }),
          });
          return;
        }
        await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
      },
    });

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);
    await page.locator('#wrSubmitBtn').click();

    await expect(page.locator('#wrErr')).toContainText(/simulated review database outage/i);
    await expect(page.locator('#revQuote')).toHaveValue(MOCK_REVIEW_INPUT.quote);
    await expect(page.locator('#wrSubmitBtn')).toBeEnabled();
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.notifyCalls).toHaveLength(0);

    // Retry succeeds cleanly
    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrSuccessBox')).toBeVisible();
    expect(mocks.dbCalls).toHaveLength(2);
    expect(mocks.notifyCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });

  test('G. network failure displays meaningful error, preserves content, and recovers cleanly on retry', async ({
    page,
    safetyGuard,
  }) => {
    let attempts = 0;
    const mocks = await installReviewMocks(page, {
      dbHandler: async (route) => {
        attempts += 1;
        if (attempts === 1) {
          await route.abort('failed');
          return;
        }
        await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
      },
    });

    await page.goto('/write-review.html', { waitUntil: 'networkidle' });
    await fillValidReviewForm(page);
    await page.locator('#wrSubmitBtn').click();

    await expect(page.locator('#wrErr')).toBeVisible();
    await expect(page.locator('#wrErr')).toContainText(/failed to fetch|network|could not save/i);
    await expect(page.locator('#revQuote')).toHaveValue(MOCK_REVIEW_INPUT.quote);
    expect(mocks.dbCalls).toHaveLength(1);
    expect(mocks.notifyCalls).toHaveLength(0);

    await page.locator('#wrSubmitBtn').click();
    await expect(page.locator('#wrSuccessBox')).toBeVisible();
    expect(mocks.dbCalls).toHaveLength(2);
    expect(mocks.notifyCalls).toHaveLength(1);
    expect(safetyGuard.unexpectedWrites).toEqual([]);
  });
});
