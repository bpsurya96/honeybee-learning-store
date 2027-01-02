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

/* ─── Synthetic Customer Profile & Monthly-Limit Fixtures (T26) ─── */

export const MOCK_AUTH_USER = {
  id: '00000000-0000-4000-8000-000000000901',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e.profile@example.test',
  email_confirmed_at: '2026-01-01T00:00:00.000Z',
  user_metadata: {
    full_name: 'E2E Profile Parent',
    name: 'E2E Profile Parent',
  },
};

export function mockSupabaseSession() {
  return {
    access_token: 'mock-e2e-non-jwt-access-token',
    refresh_token: 'mock-e2e-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: MOCK_AUTH_USER,
  };
}

export const MOCK_PROFILE_MOBILE = '9000000001';
export const MOCK_PROFILE_UPDATED_MOBILE = '9123456789';
export const MOCK_PROFILE_ADDRESS = '42 Synthetic Test Avenue, Adyar, Chennai, TN 600020';
export const MOCK_PROFILE_UPDATED_ADDRESS = '99 Updated Mock Lane, Velachery, Chennai, TN 600042';

/** Matches public.get_my_profile() in 20261229000015_bill_of_supply_address_and_manual_orders.sql */
export function mockGetMyProfileRow(overrides: Record<string, unknown> = {}) {
  return {
    mobile: MOCK_PROFILE_MOBILE,
    mobile_updated_at: '2026-11-01T00:00:00.000Z',
    next_edit_at: null,
    can_edit_mobile: true,
    email: MOCK_AUTH_USER.email,
    full_name: 'E2E Profile Parent',
    address: MOCK_PROFILE_ADDRESS,
    ...overrides,
  };
}

/** Matches public.get_my_bee_points() */
export function mockGetMyBeePointsRow(overrides: Record<string, unknown> = {}) {
  return {
    points: 200,
    total_orders: 2,
    total_spent: 1000,
    mobile: MOCK_PROFILE_MOBILE,
    ...overrides,
  };
}

/** Matches public.update_my_profile_mobile() success row in 20261229000013_fix_profile_sync_name_email.sql */
export function mockUpdateMobileSuccess(mobile = MOCK_PROFILE_UPDATED_MOBILE) {
  return [
    {
      mobile,
      mobile_updated_at: '2027-01-02T08:00:00.000Z',
      next_edit_at: '2027-02-01T08:00:00.000Z',
      can_edit_mobile: false,
    },
  ];
}

/** Matches PostgreSQL RAISE EXCEPTION JSON returned by update_my_profile_mobile() when locked */
export const MOCK_MOBILE_MONTHLY_LIMIT_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Mobile number can only be edited once per month. Next edit available after 01 Feb 2027.',
};

/** Matches public.update_my_profile_address() success row in 20261229000015_bill_of_supply_address_and_manual_orders.sql */
export function mockUpdateAddressSuccess(address = MOCK_PROFILE_UPDATED_ADDRESS) {
  return [
    {
      address,
      updated_at: '2027-01-02T08:00:00.000Z',
    },
  ];
}

/* ─── Synthetic Customer Review Fixtures (T28) ─── */

export const MOCK_REVIEW_INPUT = {
  name: 'E2E Synthetic Reviewer',
  location: 'Chennai',
  phone: '9000000002',
  childInfo: 'Aarav, 4 years',
  categoryKey: 'activity',
  categoryLabel: 'Theme Activity Books',
  productName: 'E2E Mock Dino Activity Book',
  overallRating: 5,
  quote: 'Wonderful synthetic E2E review — great thick pages and joyful learning!',
  suggestions: 'More space-themed puzzles please.',
  mediaLink: 'https://example.test/e2e-review-photo',
  highlight: 'Great print quality',
};

/** PostgREST constraint violation error shape matching public.customer_reviews CHECKs */
export const MOCK_REVIEW_VALIDATION_ERROR = {
  code: '23514',
  details: 'Failing row contains invalid review constraint.',
  hint: null,
  message: 'new row for relation "customer_reviews" violates check constraint "customer_reviews_parent_quote_check"',
};

/** Matches actual review-notify HTTP 403 error (triggered in prod by parent_name column bug) */
export const MOCK_REVIEW_NOTIFY_403 = {
  error: 'Matching pending review not found.',
};

/* ─── Synthetic Website Enquiry Fixtures (T29) ─── */

export const MOCK_ENQUIRY_INPUT = {
  name: 'E2E Synthetic Enquirer',
  email: 'e2e-enquiry@example.test',
  phone: '9000000003',
  productInterest: 'Return Gifts (Bulk)',
  subject: 'Synthetic E2E Return Gift Enquiry',
  message: 'Synthetic enquiry generated by automated Playwright testing.',
};

export const MOCK_ENQUIRY_ID = '00000000-0000-4000-8000-000000000301';

/** Matches public.submit_website_enquiry() success JSONB in 20270102000001_rate_limiting_and_data_cleanup.sql */
export function mockEnquirySuccess(enquiryId = MOCK_ENQUIRY_ID) {
  return {
    ok: true,
    enquiry_id: enquiryId,
  };
}

/** Matches PostgreSQL RAISE EXCEPTION validation error from submit_website_enquiry() */
export const MOCK_ENQUIRY_VALIDATION_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Please enter a valid email address.',
};

/** Matches actual server-side rate-limit RAISE EXCEPTION from submit_website_enquiry() */
export const MOCK_ENQUIRY_RATE_LIMIT_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Too many enquiries submitted. Please wait a few minutes and try again.',
};
