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

/* ─── Synthetic Admin Executive Dashboard Fixtures (T31) ─── */

export const MOCK_ADMIN_USER = {
  id: '00000000-0000-4000-8000-000000000999',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e-admin@example.test',
  email_confirmed_at: '2026-01-01T00:00:00.000Z',
  user_metadata: {
    full_name: 'E2E Synthetic Admin',
    name: 'E2E Synthetic Admin',
  },
};

export function mockAdminSession() {
  return {
    access_token: 'mock-e2e-admin-non-jwt-token',
    refresh_token: 'mock-e2e-admin-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: MOCK_ADMIN_USER,
  };
}

/** Matches public.admin_allowlist SELECT columns in js/admin/core.js */
export function mockAdminAllowlistRows(overrides: Array<Record<string, unknown>> = []) {
  if (overrides.length > 0) return overrides;
  return [
    {
      email: MOCK_ADMIN_USER.email,
      role: 'owner',
      display_name: 'E2E Synthetic Admin',
      is_active: true,
    },
  ];
}

/**
 * Matches all 26 keys returned by public.get_v2_dashboard_summary(p_days)
 * in supabase/migrations/20261229000006_fix_dashboard_metrics_statuses.sql.
 */
export function mockDashboardSummary(days = 30, overrides: Record<string, unknown> = {}) {
  return {
    days,
    total_orders: 12,
    pending_orders: 3,
    confirmed_orders: 5,
    completed_orders: 4,
    cancelled_orders: 0,
    revenue_paid: 2500,
    revenue_pipeline: 3999,
    failed_notifications: 2,
    total_customers: 48,
    total_bee_points: 6400,
    active_themes: 18,
    total_themes: 20,
    active_products: 32,
    total_products: 36,
    active_variants: 96,
    low_stock_variants: 2,
    out_of_stock_variants: 1,
    pending_reviews: 4,
    sessions: 310,
    unique_visitors: 180,
    page_views: 1250,
    form_submissions: 14,
    recent_orders: [
      {
        id: '00000000-0000-4000-8000-000000000401',
        order_number: 'E2E-ORDER-0001',
        customer_name: 'E2E Synthetic Customer',
        customer_phone: '9000000004',
        customer_email: 'e2e-customer@example.test',
        order_status: 'pending',
        payment_status: 'unpaid',
        total_amount: 1499,
        traffic_source: 'Instagram',
        created_at: '2027-01-02T07:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8000-000000000402',
        order_number: 'E2E-ORDER-0002',
        customer_name: 'E2E Synthetic Parent Two',
        customer_phone: '9000000005',
        customer_email: 'e2e-customer2@example.test',
        order_status: 'completed',
        payment_status: 'paid',
        total_amount: 2500,
        traffic_source: 'Direct',
        created_at: '2027-01-01T11:15:00.000Z',
      },
    ],
    popular_themes: [
      {
        name: 'E2E Mock Learning Theme',
        orders: 7,
        units: 11,
        revenue: 2800,
      },
      {
        name: 'E2E Mock Space Workbook',
        orders: 5,
        units: 6,
        revenue: 1199,
      },
    ],
    top_sources: [
      { source: 'Direct', visits: 150 },
      { source: 'Instagram', visits: 100 },
      { source: 'Google Search', visits: 60 },
    ],
    ...overrides,
  };
}

export function mockEmptyDashboardSummary(days = 30) {
  return mockDashboardSummary(days, {
    total_orders: 0,
    pending_orders: 0,
    confirmed_orders: 0,
    completed_orders: 0,
    cancelled_orders: 0,
    revenue_paid: 0,
    revenue_pipeline: 0,
    failed_notifications: 0,
    total_customers: 0,
    total_bee_points: 0,
    active_themes: 0,
    total_themes: 0,
    active_products: 0,
    total_products: 0,
    active_variants: 0,
    low_stock_variants: 0,
    out_of_stock_variants: 0,
    pending_reviews: 0,
    sessions: 0,
    unique_visitors: 0,
    page_views: 0,
    form_submissions: 0,
    recent_orders: [],
    popular_themes: [],
    top_sources: [],
  });
}

export const MOCK_DASHBOARD_RPC_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Simulated dashboard RPC failure.',
};

export const MOCK_ADMIN_AUTH_RPC_ERROR = {
  code: 'PGRST301',
  details: null,
  hint: null,
  message: 'Simulated admin auth verification failure.',
};

export function mockInjectionDashboardSummary(days = 30) {
  return mockDashboardSummary(days, {
    recent_orders: [
      {
        id: '00000000-0000-4000-8000-000000000499',
        order_number: 'E2E-XSS"><img src=x onerror="window.__hblXssHit=true">',
        customer_name: '<script>window.__hblXssHit=true</script>E2E Buyer',
        customer_phone: '9000<svg onload="window.__hblXssHit=true">99',
        customer_email: 'e2e-xss@example.test',
        order_status: 'pending',
        payment_status: 'unpaid',
        total_amount: 499,
        traffic_source: 'Direct',
        created_at: '2027-01-02T07:00:00.000Z',
      },
    ],
    popular_themes: [
      {
        name: '<img src=x onerror="window.__hblXssHit=true">Mock Theme',
        orders: 2,
        units: 3,
        revenue: 999,
      },
    ],
    top_sources: [
      {
        source: '<b><script>window.__hblXssHit=true</script>Src</b>',
        visits: 25,
      },
    ],
  });
}

/* ─── Synthetic Admin Analytics & BI Fixtures (T32) ─── */

/**
 * Matches all 19 keys of `summary` and all 12 top-level keys returned by
 * public.get_v2_bi_analytics(p_from, p_to, p_source)
 * in supabase/migrations/20261229000008_fix_bi_analytics_rpc.sql.
 */
export function mockAnalyticsSummary(overrides: Record<string, unknown> = {}) {
  return {
    visitors: 240,
    sessions: 380,
    returning_sessions: 95,
    product_views: 520,
    add_to_cart: 85,
    checkout_started: 32,
    total_orders: 15,
    completed_orders: 9,
    pending_orders: 4,
    cancelled_orders: 2,
    revenue: 14500,
    revenue_paid: 11200,
    aov: 1115.38,
    unique_buyers: 10,
    new_buyers: 7,
    repeat_buyers: 3,
    repeat_pct: 30,
    conversion_rate: 5.42,
    avg_order_frequency: 1.3,
    ...overrides,
  };
}

export function mockBiAnalyticsResponse(overrides: Record<string, unknown> = {}) {
  return {
    summary: mockAnalyticsSummary(),
    funnel: [
      { stage: 'Website Visitors', count: 240 },
      { stage: 'Product Views', count: 520 },
      { stage: 'Add to Cart', count: 85 },
      { stage: 'Checkout Started', count: 32 },
      { stage: 'Orders Completed', count: 9 },
    ],
    sources: [
      {
        source: 'Direct',
        visitors: 110,
        sessions: 175,
        views: 230,
        orders: 6,
        revenue: 6800,
        conv_rate: 5.45,
      },
      {
        source: 'Instagram',
        visitors: 80,
        sessions: 120,
        views: 190,
        orders: 5,
        revenue: 5100,
        conv_rate: 6.25,
      },
      {
        source: 'ChatGPT Search',
        visitors: 50,
        sessions: 85,
        views: 100,
        orders: 2,
        revenue: 2600,
        conv_rate: 4,
      },
    ],
    ai_sources: [
      {
        source: 'ChatGPT Search',
        visitors: 50,
        sessions: 85,
        referrers: 'chatgpt.com',
      },
      {
        source: 'Perplexity AI',
        visitors: 12,
        sessions: 16,
        referrers: 'perplexity.ai',
      },
    ],
    products_sales: [
      {
        product: 'E2E Analytics Activity Pack',
        category: 'theme_books',
        units: 12,
        orders: 8,
        revenue: 9600,
      },
      {
        product: 'E2E Analytics Ocean Kit',
        category: 'ocean_kits',
        units: 5,
        orders: 5,
        revenue: 4900,
      },
    ],
    products_viewed: [
      {
        product: 'E2E Analytics Activity Pack',
        category: 'theme_books',
        views: 310,
      },
      {
        product: 'E2E Analytics Chart Set',
        category: 'charts',
        views: 140,
      },
    ],
    categories: [
      { category: 'theme_books', units: 12, revenue: 9600 },
      { category: 'ocean_kits', units: 5, revenue: 4900 },
    ],
    age_groups: [
      { age_group: '3-5', units: 10, revenue: 8500 },
      { age_group: '6-8', units: 7, revenue: 6000 },
    ],
    editions: [
      { edition: 'customized', units: 11, revenue: 10200 },
      { edition: 'standard', units: 6, revenue: 4300 },
    ],
    daily: [
      { day: '2026-12-31', sessions: 110, visitors: 72, page_views: 420 },
      { day: '2027-01-01', sessions: 145, visitors: 92, page_views: 560 },
      { day: '2027-01-02', sessions: 125, visitors: 76, page_views: 470 },
    ],
    devices: [
      { name: 'mobile', count: 255 },
      { name: 'desktop', count: 125 },
    ],
    browsers: [
      { name: 'Chrome', count: 240 },
      { name: 'Safari', count: 140 },
    ],
    ...overrides,
  };
}

export function mockEmptyBiAnalyticsResponse() {
  return {
    summary: mockAnalyticsSummary({
      visitors: 0,
      sessions: 0,
      returning_sessions: 0,
      product_views: 0,
      add_to_cart: 0,
      checkout_started: 0,
      total_orders: 0,
      completed_orders: 0,
      pending_orders: 0,
      cancelled_orders: 0,
      revenue: 0,
      revenue_paid: 0,
      aov: 0,
      unique_buyers: 0,
      new_buyers: 0,
      repeat_buyers: 0,
      repeat_pct: 0,
      conversion_rate: 0,
      avg_order_frequency: 0,
    }),
    funnel: [],
    sources: [],
    ai_sources: [],
    products_sales: [],
    products_viewed: [],
    categories: [],
    age_groups: [],
    editions: [],
    daily: [],
    devices: [],
    browsers: [],
  };
}

export function mockIncompleteBiAnalyticsResponse() {
  return {
    summary: null,
    sources: [
      {
        source: 'E2E Partial Source',
        visitors: 5,
        sessions: 7,
        views: 9,
        orders: 1,
        revenue: null,
      },
    ],
    // Intentionally omit funnel, ai_sources, products_sales, products_viewed,
    // categories, age_groups, editions, daily, devices, browsers
  };
}

export function mockInjectionBiAnalyticsResponse() {
  return mockBiAnalyticsResponse({
    sources: [
      {
        source: '<img src=x onerror="window.__hblXssHit=true">E2E Src',
        visitors: 10,
        sessions: 12,
        views: 18,
        orders: 1,
        revenue: 500,
        conv_rate: 10,
      },
    ],
    ai_sources: [
      {
        source: '<script>window.__hblXssHit=true</script>AI Bot',
        visitors: 4,
        sessions: 6,
        referrers: '<svg onload="window.__hblXssHit=true">ref.test',
      },
    ],
    products_sales: [
      {
        product: '<b>E2E Prod<img src=x onerror="window.__hblXssHit=true"></b>',
        category: '<script>window.__hblXssHit=true</script>cat',
        units: 2,
        orders: 1,
        revenue: 600,
      },
    ],
    products_viewed: [
      {
        product: '<i>Viewed<script>window.__hblXssHit=true</script></i>',
        category: '<img src=x onerror="window.__hblXssHit=true">vcat',
        views: 33,
      },
    ],
    categories: [
      {
        category: '<svg onload="window.__hblXssHit=true">CatX</svg>',
        units: 2,
        revenue: 600,
      },
    ],
    devices: [
      {
        name: '<img src=x onerror="window.__hblXssHit=true">E2E Device',
        count: 15,
      },
    ],
    browsers: [
      {
        name: '<script>window.__hblXssHit=true</script>E2E Browser',
        count: 20,
      },
    ],
  });
}

export function mockCsvSafetyBiAnalyticsResponse() {
  return mockBiAnalyticsResponse({
    sources: [
      {
        source: 'Direct, Organic',
        visitors: 10,
        sessions: 12,
        views: 20,
        orders: 2,
        revenue: 1000,
        conv_rate: 20,
      },
      {
        source: 'Quoted "Source"\nLine2',
        visitors: 5,
        sessions: 6,
        views: 8,
        orders: 1,
        revenue: 500,
        conv_rate: 20,
      },
      {
        source: '=CMD|\' /C calc\'!A0',
        visitors: 1,
        sessions: 1,
        views: 1,
        orders: 0,
        revenue: 0,
        conv_rate: 0,
      },
      {
        source: '+1+1',
        visitors: 2,
        sessions: 2,
        views: 3,
        orders: 0,
        revenue: 0,
        conv_rate: 0,
      },
      {
        source: '-2-3',
        visitors: 3,
        sessions: 3,
        views: 4,
        orders: 0,
        revenue: 0,
        conv_rate: 0,
      },
      {
        source: '@SUM(A1:A2)',
        visitors: 4,
        sessions: 4,
        views: 5,
        orders: 0,
        revenue: 0,
        conv_rate: 0,
      },
    ],
  });
}

export const MOCK_ANALYTICS_RPC_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Simulated BI analytics RPC failure.',
};
