/**
 * HoneyBee Learning Store — Deterministic Synthetic Mock Data (Phase 2)
 *
 * Strictly synthetic test records — zero production customer data,
 * zero real coupon codes, zero secrets.
 */

export interface MockCartItem {
  item_kind: string;
  product_id: string;
  product_slug: string;
  product_type: 'standard' | 'customized';
  title: string;
  unit_price: number;
  quantity: number;
  min_qty: number;
  image_url: string;
  emoji: string;
}

export interface ValidateCouponResponse {
  valid: boolean;
  code?: string;
  description?: string;
  discount_type?: 'flat' | 'percent';
  discount_value?: number;
  discount_amount?: number;
  category_slug?: string | null;
  product_id?: string | null;
  message?: string;
}

/** Deterministic local cart item (2 × ₹200 = ₹400 subtotal, no combo discount). */
export const MOCK_CART_ITEM: MockCartItem = {
  item_kind: 'charts',
  product_id: '00000000-0000-4000-8000-000000000201',
  product_slug: 'e2e-mock-chart-pack',
  product_type: 'standard',
  title: 'E2E Mock Learning Chart Pack',
  unit_price: 200,
  quantity: 2,
  min_qty: 1,
  image_url: '/images/logo/logo.png',
  emoji: '📋',
};

export const MOCK_CART_SUBTOTAL = MOCK_CART_ITEM.unit_price * MOCK_CART_ITEM.quantity;

export const MOCK_COUPON_CODE = 'MOCKSAVE50';

/** Matches public.validate_coupon() success JSONB in 20270102000001_rate_limiting_and_data_cleanup.sql */
export function mockCouponValid(overrides: Partial<ValidateCouponResponse> = {}): ValidateCouponResponse {
  return {
    valid: true,
    code: MOCK_COUPON_CODE,
    description: 'Synthetic E2E test coupon (flat ₹50 off)',
    discount_type: 'flat',
    discount_value: 50,
    discount_amount: 50,
    category_slug: null,
    product_id: null,
    ...overrides,
  };
}

/** Matches public.validate_coupon() invalid JSONB contract */
export function mockCouponInvalid(
  message = 'Invalid or inactive coupon code.',
): ValidateCouponResponse {
  return {
    valid: false,
    message,
  };
}

/** Matches public.validate_coupon() actual server-side rate-limit JSONB contract (HTTP 200) */
export function mockCouponRateLimitedSql(): ValidateCouponResponse {
  return {
    valid: false,
    message: 'Too many coupon checks. Please wait a few minutes and try again.',
  };
}

/** Synthetic HTTP 429 gateway/proxy rate-limit payload */
export const MOCK_COUPON_HTTP_429 = {
  code: '429',
  message: 'Too many requests. Please try again later.',
};
