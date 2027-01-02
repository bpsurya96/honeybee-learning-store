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

/* ─── Synthetic Checkout & Order Fixtures (T21) ─── */

export interface MockCheckoutCustomer {
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
}

export const MOCK_CHECKOUT_CUSTOMER: MockCheckoutCustomer = {
  name: 'E2E Synthetic Parent',
  email: 'e2e.synthetic@example.test',
  phone: '9000000001',
  address: '42 Synthetic Test Avenue, Adyar, Chennai, TN 600020',
  notes: 'Automated E2E mocked checkout — do not fulfill',
};

export const MOCK_ORDER_NUMBER = 'HB-20270102-E2E1';

/** Matches public.create_store_order() JSONB return in 20270102000002_rate_limit_create_store_order.sql */
export function mockOrderConfirmation(overrides: Record<string, unknown> = {}) {
  return {
    duplicate: false,
    order_number: MOCK_ORDER_NUMBER,
    order_status: 'pending',
    payment_status: 'unpaid',
    subtotal_amount: MOCK_CART_SUBTOTAL,
    combo_discount: 0,
    combo_summary: null,
    coupon_code: null,
    coupon_discount: 0,
    coupon_warning: null,
    points_redeemed: 0,
    points_discount: 0,
    total_amount: MOCK_CART_SUBTOTAL,
    customer_name: MOCK_CHECKOUT_CUSTOMER.name,
    customer_email: MOCK_CHECKOUT_CUSTOMER.email,
    customer_phone: MOCK_CHECKOUT_CUSTOMER.phone,
    billing_address: MOCK_CHECKOUT_CUSTOMER.address,
    customer_notes: MOCK_CHECKOUT_CUSTOMER.notes,
    created_at: '2027-01-02T07:00:00.000Z',
    items: [
      {
        product_name: MOCK_CART_ITEM.title,
        material: null,
        product_type: MOCK_CART_ITEM.product_type,
        age_band: null,
        child_age: null,
        child_name: null,
        has_photo_attachment: false,
        customization_details: {},
        quantity: MOCK_CART_ITEM.quantity,
        unit_price: MOCK_CART_ITEM.unit_price,
        total_price: MOCK_CART_SUBTOTAL,
      },
    ],
    ...overrides,
  };
}

/* ─── Synthetic Photo Delivery & Retry Fixtures (T23) ─── */

/** Minimal valid 1×1 PNG buffer — strictly synthetic, zero real customer photos. */
export const SYNTHETIC_CHILD_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export const MOCK_CUSTOMIZED_PHOTO_ITEM = {
  item_kind: 'theme_books',
  product_id: '00000000-0000-4000-8000-000000000202',
  product_slug: 'e2e-mock-dino-book',
  theme_slug: 'e2e-mock-dino-book',
  material: 'paper',
  age_group_slug: '3-5',
  age_band: '3-5',
  product_type: 'customized' as const,
  title: 'E2E Mock Customized Dino Book',
  unit_price: 299,
  quantity: 1,
  min_qty: 1,
  child_name: 'E2E Child',
  needs_photo: true,
  image_url: '/images/logo/logo.png',
  emoji: '🦕',
};

export const MOCK_PHOTO_ORDER_NUMBER = 'HB-20270102-PHT1';

export function mockPhotoOrderConfirmation(overrides: Record<string, unknown> = {}) {
  return mockOrderConfirmation({
    order_number: MOCK_PHOTO_ORDER_NUMBER,
    subtotal_amount: MOCK_CUSTOMIZED_PHOTO_ITEM.unit_price,
    total_amount: MOCK_CUSTOMIZED_PHOTO_ITEM.unit_price,
    items: [
      {
        product_name: MOCK_CUSTOMIZED_PHOTO_ITEM.title,
        material: 'paper',
        product_type: 'customized',
        age_band: '3-5',
        child_age: null,
        child_name: MOCK_CUSTOMIZED_PHOTO_ITEM.child_name,
        has_photo_attachment: true,
        customization_details: {},
        quantity: 1,
        unit_price: MOCK_CUSTOMIZED_PHOTO_ITEM.unit_price,
        total_price: MOCK_CUSTOMIZED_PHOTO_ITEM.unit_price,
      },
    ],
    ...overrides,
  });
}
