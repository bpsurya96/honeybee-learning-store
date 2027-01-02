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

/* ─── Synthetic Admin Inventory Management Fixtures (T33) ─── */

export const MOCK_INV_IDS = {
  theme1: '00000000-0000-4000-8000-000000000501',
  theme2: '00000000-0000-4000-8000-000000000502',
  themeArchived: '00000000-0000-4000-8000-000000000503',
  ocean1: '00000000-0000-4000-8000-000000000504',
  divine1: '00000000-0000-4000-8000-000000000505',
  returnGift1: '00000000-0000-4000-8000-000000000506',
  chart1: '00000000-0000-4000-8000-000000000507',
  newProd: '00000000-0000-4000-8000-000000000599',
  ag1: '00000000-0000-4000-8000-000000000601',
  ag2: '00000000-0000-4000-8000-000000000602',
  newAg: '00000000-0000-4000-8000-000000000699',
  var1: '00000000-0000-4000-8000-000000000701',
  var2: '00000000-0000-4000-8000-000000000702',
  var3: '00000000-0000-4000-8000-000000000703',
  var4: '00000000-0000-4000-8000-000000000704',
  divVarStd: '00000000-0000-4000-8000-000000000705',
  divVarCust: '00000000-0000-4000-8000-000000000706',
  imgDefault: '00000000-0000-4000-8000-000000000801',
  imgStd: '00000000-0000-4000-8000-000000000802',
  imgCust: '00000000-0000-4000-8000-000000000803',
  imgAge: '00000000-0000-4000-8000-000000000804',
  itemOcean: '00000000-0000-4000-8000-000000000851',
  itemGift: '00000000-0000-4000-8000-000000000852',
  adj1: '00000000-0000-4000-8000-000000000951',
  adj2: '00000000-0000-4000-8000-000000000952',
};

export function mockInventoryCategories() {
  return [
    { slug: 'theme_books', label: 'Theme Based Books', icon: '📚', description: 'Activity books by theme', sort_order: 10, is_active: true, kind: 'unified' },
    { slug: 'ocean_kits', label: 'Ocean Kits', icon: '🌊', description: 'Ocean learning kits', sort_order: 20, is_active: true, kind: 'unified' },
    { slug: 'divine_stories', label: 'Divine Stories', icon: '🪔', description: 'Devotional story books', sort_order: 30, is_active: true, kind: 'unified' },
    { slug: 'return_gifts', label: 'Return Gifts', icon: '🎁', description: 'Bulk birthday return gifts', sort_order: 40, is_active: true, kind: 'unified' },
    { slug: 'charts', label: 'Charts', icon: '📋', description: 'Laminated wipe-clean charts', sort_order: 50, is_active: true, kind: 'unified' },
  ];
}

export function mockInventoryProducts() {
  return [
    {
      id: MOCK_INV_IDS.theme1,
      slug: 'e2e-dino-book',
      category_slug: 'theme_books',
      name: 'E2E Dino Activity Book',
      short_description: 'Synthetic theme book for E2E inventory tests.',
      description: 'Full description for E2E Dino Activity Book.',
      base_price: 299,
      discount_price: null,
      badge: 'Popular',
      fallback_emoji: '🦕',
      is_featured: true,
      is_active: true,
      is_archived: false,
      archived_at: null,
      sort_order: 10,
      min_order_qty: 1,
      is_customizable: true,
      stock_qty: null,
      low_stock_threshold: 5,
      default_image_url: '/images/logo/logo.png',
      default_thumbnail_url: '/images/logo/logo.png',
      default_image_path: '',
      attributes: {
        theme_name: 'Dino Adventure',
        material_type: 'paper',
        format_label: 'Activity Book',
        pages_info: 'A4 · 50 Pages',
        highlights: ['Thick 250 GSM pages'],
      },
      product_age_groups: [
        { id: MOCK_INV_IDS.ag1, slug: '2-5', label: 'Age 2–5', min_age: 2, max_age: 5, sort_order: 10, is_active: true },
        { id: MOCK_INV_IDS.ag2, slug: '5-8', label: 'Age 5–8', min_age: 5, max_age: 8, sort_order: 20, is_active: true },
      ],
      product_variations: [
        { id: MOCK_INV_IDS.var1, age_group_id: MOCK_INV_IDS.ag1, sku: 'E2E-DINO-25-STD', material: 'paper', edition_type: 'standard', age_label: 'Age 2–5', label: 'Age 2–5 · Standard', price_inr: 299, discount_price_inr: null, stock_qty: 12, low_stock_threshold: 5, requires_name: false, requires_photo: false, is_active: true, sort_order: 10 },
        { id: MOCK_INV_IDS.var2, age_group_id: MOCK_INV_IDS.ag1, sku: 'E2E-DINO-25-CST', material: 'paper', edition_type: 'customized', age_label: 'Age 2–5', label: 'Age 2–5 · Customized', price_inr: 399, discount_price_inr: 379, stock_qty: 3, low_stock_threshold: 5, requires_name: true, requires_photo: true, is_active: true, sort_order: 20 },
        { id: MOCK_INV_IDS.var3, age_group_id: MOCK_INV_IDS.ag2, sku: 'E2E-DINO-58-STD', material: 'reusable', edition_type: 'standard', age_label: 'Age 5–8', label: 'Age 5–8 · Standard', price_inr: 449, discount_price_inr: null, stock_qty: 0, low_stock_threshold: 5, requires_name: false, requires_photo: false, is_active: true, sort_order: 30 },
      ],
      product_images: [
        { id: MOCK_INV_IDS.imgDefault, age_group_id: null, image_role: 'default', storage_bucket: 'product-images', storage_path: '', public_url: '/images/logo/logo.png', thumbnail_url: '/images/logo/logo.png', alt_text: 'Default Dino', sort_order: 10, is_primary: true },
        { id: MOCK_INV_IDS.imgStd, age_group_id: null, image_role: 'standard_main', storage_bucket: 'product-images', storage_path: '', public_url: '/images/logo/logo.png', thumbnail_url: '/images/logo/logo.png', alt_text: 'Standard Dino', sort_order: 20, is_primary: true },
        { id: MOCK_INV_IDS.imgCust, age_group_id: null, image_role: 'customized_main', storage_bucket: 'product-images', storage_path: '', public_url: '/images/logo/logo.png', thumbnail_url: '/images/logo/logo.png', alt_text: 'Customized Dino', sort_order: 30, is_primary: true },
        { id: MOCK_INV_IDS.imgAge, age_group_id: MOCK_INV_IDS.ag1, image_role: 'age_main', storage_bucket: 'product-images', storage_path: '', public_url: '/images/logo/logo.png', thumbnail_url: '/images/logo/logo.png', alt_text: 'Age 2-5 Dino', sort_order: 40, is_primary: true },
      ],
      product_included_items: [],
    },
    {
      id: MOCK_INV_IDS.theme2,
      slug: 'e2e-space-book',
      category_slug: 'theme_books',
      name: 'E2E Space Explorer Book',
      short_description: 'Second theme book for reorder/filter tests.',
      description: 'Second theme book description.',
      base_price: 349,
      discount_price: null,
      badge: 'New',
      fallback_emoji: '🚀',
      is_featured: false,
      is_active: false,
      is_archived: false,
      archived_at: null,
      sort_order: 20,
      min_order_qty: 1,
      is_customizable: true,
      stock_qty: null,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: { theme_name: 'Space Explorer', material_type: 'paper', format_label: 'Activity Book', pages_info: 'A4 · 40 Pages', highlights: [] },
      product_age_groups: [],
      product_variations: [
        { id: MOCK_INV_IDS.var4, age_group_id: null, sku: 'E2E-SPACE-STD', material: 'paper', edition_type: 'standard', age_label: 'Age 2–5', label: 'Standard', price_inr: 349, discount_price_inr: null, stock_qty: 20, low_stock_threshold: 5, requires_name: false, requires_photo: false, is_active: false, sort_order: 10 },
      ],
      product_images: [],
      product_included_items: [],
    },
    {
      id: MOCK_INV_IDS.themeArchived,
      slug: 'e2e-archived-book',
      category_slug: 'theme_books',
      name: 'E2E Archived Theme Book',
      short_description: 'Archived product.',
      description: '',
      base_price: 199,
      discount_price: null,
      badge: null,
      fallback_emoji: '📦',
      is_featured: false,
      is_active: false,
      is_archived: true,
      archived_at: '2026-12-01T00:00:00.000Z',
      sort_order: 30,
      min_order_qty: 1,
      is_customizable: true,
      stock_qty: null,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: { theme_name: 'Old Theme', material_type: 'paper' },
      product_age_groups: [],
      product_variations: [],
      product_images: [],
      product_included_items: [],
    },
    {
      id: MOCK_INV_IDS.ocean1,
      slug: 'e2e-ocean-kit',
      category_slug: 'ocean_kits',
      name: 'E2E Ocean Discovery Kit',
      short_description: 'Synthetic Ocean Kit.',
      description: 'Reusable ocean learning kit.',
      base_price: 550,
      discount_price: 440,
      badge: 'Best Value',
      fallback_emoji: '🌊',
      is_featured: true,
      is_active: true,
      is_archived: false,
      archived_at: null,
      sort_order: 10,
      min_order_qty: 1,
      is_customizable: false,
      stock_qty: 4,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: { age_group: 'Ages 3–6 Years', worth_price: 850, skills: ['Logic', 'Focus'], freebies: ['Free Pencil'] },
      product_age_groups: [],
      product_variations: [],
      product_images: [],
      product_included_items: [
        { id: MOCK_INV_IDS.itemOcean, name: 'A5 Reusable Lesson Book', description: 'Wipe-clean', quantity: 1, image_url: null, thumbnail_url: null, image_path: null, sort_order: 10 },
      ],
    },
    {
      id: MOCK_INV_IDS.divine1,
      slug: 'e2e-krishna-story',
      category_slug: 'divine_stories',
      name: 'E2E Little Krishna Stories',
      short_description: 'Synthetic Divine Story.',
      description: 'Moral stories for children.',
      base_price: 75,
      discount_price: null,
      badge: null,
      fallback_emoji: '🪔',
      is_featured: false,
      is_active: true,
      is_archived: false,
      archived_at: null,
      sort_order: 10,
      min_order_qty: 1,
      is_customizable: true,
      stock_qty: 25,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: { series_name: 'Krishna', deity_emoji: '🦚', series_color: '#1e3a8a', learning_value: 'Kindness & Joy', age_group: 'Ages 2–10' },
      product_age_groups: [],
      product_variations: [
        { id: MOCK_INV_IDS.divVarStd, age_group_id: null, sku: 'E2E-KRISHNA-STD', material: 'standard', edition_type: 'standard', age_label: 'Ages 2–10', label: 'Standard Edition', price_inr: 75, discount_price_inr: null, stock_qty: 9999, low_stock_threshold: 0, requires_name: false, requires_photo: false, is_active: true, sort_order: 10 },
        { id: MOCK_INV_IDS.divVarCust, age_group_id: null, sku: 'E2E-KRISHNA-CST', material: 'standard', edition_type: 'customized', age_label: 'Ages 2–10', label: 'Customized Edition', price_inr: 90, discount_price_inr: null, stock_qty: 9999, low_stock_threshold: 0, requires_name: true, requires_photo: false, is_active: true, sort_order: 20 },
      ],
      product_images: [],
      product_included_items: [],
    },
    {
      id: MOCK_INV_IDS.returnGift1,
      slug: 'e2e-birthday-gift',
      category_slug: 'return_gifts',
      name: 'E2E Birthday Return Gift Pack',
      short_description: 'Bulk return gift pack.',
      description: 'Personalised birthday party pack.',
      base_price: 49,
      discount_price: null,
      badge: 'Party Pick',
      fallback_emoji: '🎁',
      is_featured: false,
      is_active: true,
      is_archived: false,
      archived_at: null,
      sort_order: 10,
      min_order_qty: 10,
      is_customizable: true,
      stock_qty: 0,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: { price_tier: 'under50', print_type: 'Colour', is_premium: false, custom_tag_available: true, custom_name_options: ['Birthday Child Name'] },
      product_age_groups: [],
      product_variations: [],
      product_images: [],
      product_included_items: [
        { id: MOCK_INV_IDS.itemGift, name: 'Activity Booklet', description: '', quantity: 1, image_url: null, thumbnail_url: null, image_path: null, sort_order: 10 },
      ],
    },
    {
      id: MOCK_INV_IDS.chart1,
      slug: 'e2e-alphabet-chart',
      category_slug: 'charts',
      name: 'E2E Wipe-Clean Alphabet Chart',
      short_description: 'Reusable chart.',
      description: 'Double-sided laminated chart.',
      base_price: 199,
      discount_price: 149,
      badge: null,
      fallback_emoji: '📋',
      is_featured: false,
      is_active: true,
      is_archived: false,
      archived_at: null,
      sort_order: 10,
      min_order_qty: 1,
      is_customizable: false,
      stock_qty: 18,
      low_stock_threshold: 5,
      default_image_url: null,
      default_thumbnail_url: null,
      default_image_path: '',
      attributes: {},
      product_age_groups: [],
      product_variations: [],
      product_images: [],
      product_included_items: [],
    },
  ];
}

export function mockInventoryAdjustments() {
  return [
    {
      id: MOCK_INV_IDS.adj1,
      product_variation_id: MOCK_INV_IDS.var1,
      product_id: null,
      delta: 5,
      previous_qty: 7,
      new_qty: 12,
      reason: 'E2E restock batch',
      order_ref: null,
      changed_by: 'e2e-admin@example.test',
      created_at: '2027-01-02T06:00:00.000Z',
    },
    {
      id: MOCK_INV_IDS.adj2,
      product_variation_id: null,
      product_id: MOCK_INV_IDS.ocean1,
      delta: -2,
      previous_qty: 6,
      new_qty: 4,
      reason: 'Order deduction',
      order_ref: 'E2E-ORDER-0001',
      changed_by: 'system',
      created_at: '2027-01-02T05:00:00.000Z',
    },
  ];
}

export function mockInventoryWithManyVariations(count = 26) {
  const prods = mockInventoryProducts();
  prods[0].product_variations = Array.from({ length: count }, (_, idx) => ({
    id: `00000000-0000-4000-8000-00000000a${String(idx + 1).padStart(3, '0')}`,
    age_group_id: MOCK_INV_IDS.ag1,
    sku: `E2E-PAGE-${String(idx + 1).padStart(2, '0')}`,
    material: idx % 2 === 0 ? 'paper' : 'reusable',
    edition_type: idx % 3 === 0 ? 'customized' : 'standard',
    age_label: 'Age 2–5',
    label: `Page Var ${idx + 1}`,
    price_inr: 250 + idx * 10,
    discount_price_inr: null,
    stock_qty: idx === 0 ? 0 : idx === 1 ? 2 : 15,
    low_stock_threshold: 5,
    requires_name: false,
    requires_photo: false,
    is_active: true,
    sort_order: (idx + 1) * 10,
  }));
  return prods;
}

export function mockInventoryInjectionFixtures() {
  const products = [
    {
      ...mockInventoryProducts()[0],
      name: '<img src=x onerror="window.__hblXssHit=true">E2E Prod',
      badge: '<script>window.__hblXssHit=true</script>Hot',
      product_variations: [
        {
          ...mockInventoryProducts()[0].product_variations[0],
          sku: '<svg onload="window.__hblXssHit=true">SKU',
        },
      ],
    },
  ];
  const categories = [
    {
      slug: 'xss_cat',
      label: '<img src=x onerror="window.__hblXssHit=true">XCat',
      icon: '📦',
      description: '<script>window.__hblXssHit=true</script>Desc',
      sort_order: 10,
      is_active: true,
      kind: 'unified',
    },
  ];
  const adjustments = [
    {
      ...mockInventoryAdjustments()[0],
      reason: '<svg onload="window.__hblXssHit=true">Reason',
      changed_by: '<script>window.__hblXssHit=true</script>admin',
    },
  ];
  return { products, categories, adjustments };
}

export const MOCK_INVENTORY_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'Simulated inventory database error.',
};

export const MOCK_DELETE_BLOCKED_ERROR = {
  code: 'P0001',
  details: null,
  hint: null,
  message: 'This product is referenced by 2 order item(s). Deactivate it instead of deleting so order history stays intact.',
};

/* ─── Synthetic Admin Media Library Fixtures (T34) ─── */

export function mockStorageFolderMap(): Record<
  string,
  Array<{
    name: string;
    id: string | null;
    updated_at?: string;
    created_at?: string;
    metadata?: { size: number; mimetype: string };
  }>
> {
  return {
    'theme-based': [
      { name: 'dino-book', id: null },
    ],
    'theme-based/dino-book': [
      {
        name: 'cover.webp',
        id: '00000000-0000-4000-8000-00000000m001',
        updated_at: '2027-01-01T10:00:00.000Z',
        metadata: { size: 42000, mimetype: 'image/webp' },
      },
      {
        name: 'cover_thumb.webp',
        id: '00000000-0000-4000-8000-00000000m002',
        updated_at: '2027-01-01T10:00:00.000Z',
        metadata: { size: 12000, mimetype: 'image/webp' },
      },
    ],
    'ocean-kits': [
      {
        name: 'orphan-kit.webp',
        id: '00000000-0000-4000-8000-00000000m003',
        updated_at: '2027-01-01T11:00:00.000Z',
        metadata: { size: 28000, mimetype: 'image/webp' },
      },
    ],
    'divine-stories': [],
    'return-gifts': [],
    charts: [],
    homepage: [],
    categories: [],
  };
}

export function mockMediaRefTables() {
  return {
    products: [
      {
        default_image_path: 'theme-based/dino-book/cover.webp',
        default_thumbnail_url: 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/theme-based/dino-book/cover_thumb.webp',
      },
    ],
    product_images: [],
    product_included_items: [],
    site_content: [],
    product_categories: [],
  };
}

export const MOCK_STORAGE_ERROR = {
  statusCode: '500',
  error: 'Internal Server Error',
  message: 'Simulated Storage failure.',
};

/* ─── Synthetic Admin Orders Management Fixtures (T35) ─── */

export const MOCK_ORD_IDS = {
  ord1: '00000000-0000-4000-8000-000000001001',
  ord2: '00000000-0000-4000-8000-000000001002',
  ord3: '00000000-0000-4000-8000-000000001003',
  ord4: '00000000-0000-4000-8000-000000001004',
  manualCreated: '00000000-0000-4000-8000-000000001099',
  prodPick: '00000000-0000-4000-8000-000000001101',
};

export function mockAdminOrders() {
  return [
    {
      id: MOCK_ORD_IDS.ord1,
      order_number: 'HB-20270102-E001',
      customer_name: 'E2E Order Parent One',
      customer_phone: '9000000011',
      customer_email: 'e2e-order1@example.test',
      billing_address: '12 Synthetic Street, Adyar, Chennai 600020',
      order_status: 'order_received',
      payment_status: 'paid',
      payment_method: 'UPI TRANSACTION',
      subtotal_amount: 1000,
      combo_discount: 100,
      coupon_code: 'E2E10',
      coupon_discount: 50,
      points_redeemed: 25,
      points_discount: 25,
      manual_discount: 0,
      packing_amount: 30,
      shipping_amount: 70,
      total_amount: 925,
      traffic_source: 'Instagram',
      utm_campaign: 'e2e-winter',
      landing_page: '/theme-books.html',
      customer_notes: 'Pack with ribbon',
      admin_notes: 'VIP synthetic test order',
      courier_name: '',
      tracking_number: '',
      tracking_url: '',
      bee_points_awarded: 0,
      estimated_dispatch_date: null,
      cancellation_reason: null,
      created_at: '2027-01-02T07:00:00.000Z',
      order_items: [
        {
          id: '00000000-0000-4000-8000-000000001201',
          product_name_snapshot: 'E2E Dino Activity Book',
          material: 'paper',
          product_type: 'customized',
          age_band: '2-5',
          child_name: 'Aarav',
          has_photo_attachment: true,
          customization_details: { cover_note: 'Happy Birthday' },
          quantity: 2,
          unit_price: 500,
          total_price: 1000,
        },
      ],
      notification_logs: [
        {
          notification_type: 'email_customer',
          recipient: 'e2e-order1@example.test',
          delivery_status: 'sent',
          attempts: 1,
          sent_at: '2027-01-02T07:01:00.000Z',
          error_message: null,
        },
        {
          notification_type: 'telegram_orders',
          recipient: 'telegram:orders',
          delivery_status: 'failed',
          attempts: 2,
          sent_at: null,
          error_message: 'Simulated Telegram timeout',
        },
      ],
    },
    {
      id: MOCK_ORD_IDS.ord2,
      order_number: 'HB-20270101-E002',
      customer_name: 'E2E Order Parent Two',
      customer_phone: '9000000012',
      customer_email: 'e2e-order2@example.test',
      billing_address: '88 Mock Road, Velachery, Chennai 600042',
      order_status: 'shipped',
      payment_status: 'unpaid',
      payment_method: 'CASH',
      subtotal_amount: 440,
      combo_discount: 0,
      coupon_code: null,
      coupon_discount: 0,
      points_redeemed: 0,
      points_discount: 0,
      manual_discount: 0,
      packing_amount: 0,
      shipping_amount: 0,
      total_amount: 440,
      traffic_source: 'Direct',
      customer_notes: '',
      admin_notes: '',
      courier_name: 'DTDC',
      tracking_number: 'E2ETRK123',
      tracking_url: 'https://example.test/track/E2ETRK123',
      bee_points_awarded: 10,
      estimated_dispatch_date: '2027-01-03',
      cancellation_reason: null,
      created_at: '2027-01-01T10:00:00.000Z',
      order_items: [
        {
          id: '00000000-0000-4000-8000-000000001202',
          product_name_snapshot: 'E2E Ocean Discovery Kit',
          material: 'reusable',
          product_type: 'standard',
          age_band: '3-6',
          child_name: null,
          has_photo_attachment: false,
          customization_details: {},
          quantity: 1,
          unit_price: 440,
          total_price: 440,
        },
      ],
      notification_logs: [],
    },
    {
      id: MOCK_ORD_IDS.ord3,
      order_number: 'HB-20261231-E003',
      customer_name: 'E2E Order Parent Three',
      customer_phone: '9000000013',
      customer_email: 'e2e-order3@example.test',
      billing_address: '45 Completed Lane, Chennai 600001',
      order_status: 'delivered',
      payment_status: 'paid',
      subtotal_amount: 300,
      total_amount: 300,
      traffic_source: 'Direct',
      created_at: '2026-12-31T08:00:00.000Z',
      order_items: [
        {
          id: '00000000-0000-4000-8000-000000001203',
          product_name_snapshot: 'E2E Chart Pack',
          material: 'reusable',
          product_type: 'standard',
          quantity: 2,
          unit_price: 150,
          total_price: 300,
        },
      ],
      notification_logs: [],
    },
    {
      id: MOCK_ORD_IDS.ord4,
      order_number: 'HB-20261230-E004',
      customer_name: 'E2E Order Cancelled',
      customer_phone: '9000000014',
      customer_email: 'e2e-order4@example.test',
      billing_address: '9 Cancel Lane, Chennai 600010',
      order_status: 'cancelled',
      payment_status: 'refunded',
      subtotal_amount: 200,
      total_amount: 200,
      traffic_source: 'Direct',
      created_at: '2026-12-30T08:00:00.000Z',
      order_items: [],
      notification_logs: [],
    },
  ];
}

export function mockAdminOrdersMany(count = 17) {
  const base = mockAdminOrders()[0];
  return Array.from({ length: count }, (_, idx) => ({
    ...base,
    id: `00000000-0000-4000-8000-00000000b${String(idx + 1).padStart(3, '0')}`,
    order_number: `HB-20270102-P${String(idx + 1).padStart(3, '0')}`,
    customer_name: `E2E Paged Buyer ${idx + 1}`,
    customer_phone: `900000${String(1000 + idx)}`,
    customer_email: `e2e-paged-${idx + 1}@example.test`,
    created_at: new Date(Date.UTC(2027, 0, 2, 12, 0 - idx, 0)).toISOString(),
  }));
}

export function mockOrderExpenses() {
  return [
    {
      order_id: MOCK_ORD_IDS.ord1,
      printing_cost: 200,
      binding_cost: 50,
      packaging_cost: 30,
      shipping_cost: 70,
      stationery_cost: 20,
      other_cost: 0,
      total_cost: 370,
      notes: 'Synthetic batch cost',
    },
  ];
}

export function mockManualOrderProducts() {
  return [
    {
      id: MOCK_ORD_IDS.prodPick,
      name: 'E2E Quick Pick Book',
      category_slug: 'theme_books',
      base_price: 399,
      discount_price: 349,
    },
  ];
}

export function mockOrderStatusHistory(orderId: string, label: string) {
  return [
    {
      id: `hist-${orderId}`,
      order_id: orderId,
      old_status: 'order_received',
      new_status: 'payment_confirmed',
      note: label,
      changed_by: 'e2e-admin@example.test',
      changed_at: '2027-01-02T07:30:00.000Z',
    },
  ];
}

export function mockManualOrderCreatedResponse() {
  return {
    order_id: MOCK_ORD_IDS.manualCreated,
    order_number: 'HB-20270102-MAN1',
    idempotency_key: 'admin-e2e-idem-0001',
    account_exists: false,
    stock_deducted: false,
    subtotal_amount: 698,
    manual_discount: 48,
    packing_amount: 20,
    shipping_amount: 50,
    total_amount: 720,
    created_at: '2027-01-02T09:00:00.000Z',
  };
}

/* ============================================================================
 * T36 — Admin Production & Procurement Fixtures (synthetic only)
 * ============================================================================ */

export const MOCK_PROD_IDS = {
  awaiting1: '00000000-0000-4000-8000-000000002101',
  inProd1: '00000000-0000-4000-8000-000000002102',
  qc1: '00000000-0000-4000-8000-000000002103',
  packing1: '00000000-0000-4000-8000-000000002104',
  done1: '00000000-0000-4000-8000-000000002105',
  hold1: '00000000-0000-4000-8000-000000002106',
};

export function mockProductionOrders() {
  return [
    {
      id: MOCK_PROD_IDS.awaiting1,
      order_number: 'HB-20270102-PR01',
      customer_name: 'E2E Prod Parent One',
      order_status: 'payment_confirmed',
      payment_status: 'paid',
      production_stage: 'awaiting',
      production_assigned_to: null,
      production_started_at: null,
      production_completed_at: null,
      estimated_completion_date: '2027-01-06',
      production_notes: 'First batch printing',
      created_at: '2027-01-02T06:00:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Jungle Theme Book',
          product_type: 'customized',
          age_band: '2-3',
          child_name: 'Aarav',
          quantity: 1,
        },
      ],
    },
    {
      id: MOCK_PROD_IDS.inProd1,
      order_number: 'HB-20270102-PR02',
      customer_name: 'E2E Prod Parent Two',
      order_status: 'production_started',
      payment_status: 'unpaid',
      production_stage: 'in_production',
      production_assigned_to: 'E2E Staff Alpha',
      production_started_at: '2027-01-02T07:00:00.000Z',
      production_completed_at: null,
      estimated_completion_date: '2027-01-07',
      production_notes: 'Lamination underway',
      created_at: '2027-01-02T06:30:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Space Theme Book',
          product_type: 'customized',
          age_band: '3-6',
          child_name: 'Diya',
          quantity: 2,
        },
      ],
    },
    {
      id: MOCK_PROD_IDS.qc1,
      order_number: 'HB-20270102-PR03',
      customer_name: 'E2E Prod Parent Three',
      order_status: 'quality_check',
      payment_status: 'paid',
      production_stage: 'quality_check',
      production_assigned_to: 'E2E Staff Beta',
      production_started_at: '2027-01-01T10:00:00.000Z',
      production_completed_at: null,
      estimated_completion_date: '2027-01-05',
      production_notes: 'Check binding alignment',
      created_at: '2027-01-02T07:00:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Ocean Kit',
          product_type: 'standard',
          age_band: '3-6',
          child_name: null,
          quantity: 1,
        },
      ],
    },
    {
      id: MOCK_PROD_IDS.packing1,
      order_number: 'HB-20270102-PR04',
      customer_name: 'E2E Prod Parent Four',
      order_status: 'packed',
      payment_status: 'paid',
      production_stage: 'packing',
      production_assigned_to: 'E2E Staff Alpha',
      production_started_at: '2027-01-01T08:00:00.000Z',
      production_completed_at: null,
      estimated_completion_date: '2027-01-04',
      production_notes: '',
      created_at: '2027-01-02T07:30:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Divine Story Pack',
          product_type: 'standard',
          age_band: '3-6',
          child_name: null,
          quantity: 1,
        },
      ],
    },
    {
      id: MOCK_PROD_IDS.done1,
      order_number: 'HB-20270102-PR05',
      customer_name: 'E2E Prod Parent Five',
      order_status: 'ready',
      payment_status: 'paid',
      production_stage: 'completed',
      production_assigned_to: 'E2E Staff Beta',
      production_started_at: '2026-12-31T08:00:00.000Z',
      production_completed_at: '2027-01-01T16:00:00.000Z',
      estimated_completion_date: '2027-01-02',
      production_notes: 'Passed QA',
      created_at: '2027-01-01T06:00:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Alphabet Chart',
          product_type: 'standard',
          age_band: '1-2',
          child_name: null,
          quantity: 3,
        },
      ],
    },
    {
      id: MOCK_PROD_IDS.hold1,
      order_number: 'HB-20270102-PR06',
      customer_name: 'E2E Prod Parent Six',
      order_status: 'confirmed',
      payment_status: 'partial',
      production_stage: 'on_hold',
      production_assigned_to: null,
      production_started_at: null,
      production_completed_at: null,
      estimated_completion_date: null,
      production_notes: 'Waiting for child photo confirmation',
      created_at: '2027-01-02T08:00:00.000Z',
      order_items: [
        {
          product_name_snapshot: 'E2E Farm Theme Book',
          product_type: 'customized',
          age_band: '2-3',
          child_name: 'Kabir',
          quantity: 1,
        },
      ],
    },
  ];
}

export function mockProductionHistory(orderId: string, note = 'Initial synthetic audit entry') {
  return [
    {
      id: `phist-${orderId}`,
      order_id: orderId,
      old_stage: 'awaiting',
      new_stage: 'in_production',
      assigned_to: 'E2E Staff Alpha',
      note,
      changed_by: 'e2e-admin@example.test',
      changed_at: '2027-01-02T08:15:00.000Z',
    },
  ];
}

export const MOCK_PRC_IDS = {
  matPaper: '00000000-0000-4000-8000-000000002201',
  matPouch: '00000000-0000-4000-8000-000000002202',
  matSleeve: '00000000-0000-4000-8000-000000002203',
  matInactiveLow: '00000000-0000-4000-8000-000000002204',
  mv1: '00000000-0000-4000-8000-000000002301',
  mv2: '00000000-0000-4000-8000-000000002302',
};

export function mockRawMaterials() {
  return [
    {
      id: MOCK_PRC_IDS.matPaper,
      name: 'E2E A4 250 GSM Art Sheet',
      category: 'paper',
      unit: 'sheets',
      current_qty: 500,
      min_stock_level: 100,
      unit_cost: 4,
      supplier_name: 'E2E Paper Mill',
      supplier_contact: '9000000091',
      notes: 'Synthetic paper stock',
      is_active: true,
    },
    {
      id: MOCK_PRC_IDS.matPouch,
      name: 'E2E Lamination Pouch A4',
      category: 'packaging',
      unit: 'pouches',
      current_qty: 40,
      min_stock_level: 50,
      unit_cost: 5,
      supplier_name: 'E2E Pack Co',
      supplier_contact: '9000000092',
      notes: 'Low stock active item',
      is_active: true,
    },
    {
      id: MOCK_PRC_IDS.matSleeve,
      name: 'E2E Clear Book Sleeve',
      category: 'packaging',
      unit: 'pcs',
      current_qty: 200,
      min_stock_level: 50,
      unit_cost: 2,
      supplier_name: 'E2E Pack Co',
      supplier_contact: '9000000092',
      notes: '',
      is_active: true,
    },
    {
      id: MOCK_PRC_IDS.matInactiveLow,
      name: 'E2E Discontinued Ink',
      category: 'printing',
      unit: 'bottles',
      current_qty: 0,
      min_stock_level: 10,
      unit_cost: 100,
      supplier_name: 'E2E Old Supplier',
      supplier_contact: null,
      notes: 'Inactive; must not trigger low stock count or alert',
      is_active: false,
    },
  ];
}

export function mockMaterialMovements() {
  return [
    {
      id: MOCK_PRC_IDS.mv1,
      material_id: MOCK_PRC_IDS.matPaper,
      movement_type: 'purchase',
      qty_delta: 500,
      previous_qty: 0,
      new_qty: 500,
      unit_cost: 4,
      total_cost: 2000,
      vendor: 'E2E Paper Mill',
      reference: 'INV-E2E-101',
      note: 'Opening stock',
      created_by: 'e2e-admin@example.test',
      created_at: '2027-01-01T09:00:00.000Z',
    },
    {
      id: MOCK_PRC_IDS.mv2,
      material_id: MOCK_PRC_IDS.matPouch,
      movement_type: 'consumption',
      qty_delta: -10,
      previous_qty: 50,
      new_qty: 40,
      unit_cost: 5,
      total_cost: 0,
      vendor: null,
      reference: 'HB-20270102-PR02',
      note: 'Batch lamination',
      created_by: 'e2e-admin@example.test',
      created_at: '2027-01-02T07:30:00.000Z',
    },
  ];
}

export function mockProcurementActiveOrders() {
  return [
    {
      order_number: 'HB-20270102-PR01',
      order_status: 'payment_confirmed',
      order_items: [
        { item_kind: 'theme_books', quantity: 2, material: 'paper' },
        { item_kind: 'theme_books', quantity: 3, material: 'reusable' },
      ],
    },
    {
      order_number: 'HB-20270102-PR03',
      order_status: 'quality_check',
      order_items: [
        { item_kind: 'ocean_kits', quantity: 4, material: 'reusable' },
      ],
    },
  ];
}

/* ============================================================================
 * T37 — Admin CRM & Enquiries Fixtures (synthetic only)
 * ============================================================================ */

export const MOCK_CRM_IDS = {
  authUser1: '00000000-0000-4000-8000-000000003101',
  bpCust1: '00000000-0000-4000-8000-000000003201',
  bpCustGuest: '00000000-0000-4000-8000-000000003202',
  enq1: '00000000-0000-4000-8000-000000003301',
  enq2: '00000000-0000-4000-8000-000000003302',
  fu1: '00000000-0000-4000-8000-000000003401',
  fu2: '00000000-0000-4000-8000-000000003402',
};

export function mockCrmAuthProfiles() {
  return [
    {
      auth_user_id: MOCK_CRM_IDS.authUser1,
      email: 'e2e-contact@example.test',
      auth_email: 'e2e-google@example.test',
      full_name: 'E2E Google Parent',
      mobile: '9000000101',
      address: '10 Synthetic Avenue, Adyar, Chennai 600020',
      mobile_updated_at: '2026-12-20T08:00:00.000Z',
      created_at: '2026-11-01T08:00:00.000Z',
      last_sign_in_at: '2027-01-01T08:00:00.000Z',
    },
  ];
}

export function mockCrmBeePointsCustomers() {
  return [
    {
      id: MOCK_CRM_IDS.bpCust1,
      auth_user_id: MOCK_CRM_IDS.authUser1,
      name: 'E2E Google Parent',
      mobile: '9000000101',
      email: 'e2e-contact@example.test',
      points: 250,
      city: 'Chennai',
      notes: 'Synthetic repeat VIP',
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2027-01-01T09:00:00.000Z',
    },
    {
      id: MOCK_CRM_IDS.bpCustGuest,
      auth_user_id: null,
      name: 'E2E Directory Guest',
      mobile: '9000000102',
      email: 'e2e-guest@example.test',
      points: 40,
      city: 'Coimbatore',
      notes: '',
      created_at: '2026-12-10T08:00:00.000Z',
      updated_at: '2026-12-10T08:00:00.000Z',
    },
  ];
}

export function mockCrmOrders() {
  return [
    {
      order_number: 'HB-20270101-CR01',
      user_id: MOCK_CRM_IDS.authUser1,
      customer_name: 'E2E Delivery Recipient',
      customer_email: 'e2e-google@example.test',
      customer_phone: '9000000999',
      customer_notes: '',
      total_amount: 1200,
      order_status: 'delivered',
      payment_status: 'paid',
      traffic_source: 'Instagram',
      created_at: '2027-01-01T10:00:00.000Z',
      order_items: [{ item_kind: 'theme_books', quantity: 3 }],
    },
    {
      order_number: 'HB-20261228-CR02',
      user_id: MOCK_CRM_IDS.authUser1,
      customer_name: 'E2E Google Parent',
      customer_email: 'e2e-google@example.test',
      customer_phone: '9000000101',
      customer_notes: '',
      total_amount: 800,
      order_status: 'payment_confirmed',
      payment_status: 'paid',
      traffic_source: 'Direct',
      created_at: '2026-12-28T10:00:00.000Z',
      order_items: [{ item_kind: 'ocean_kits', quantity: 2 }],
    },
    {
      order_number: 'HB-20261229-CR03',
      user_id: MOCK_CRM_IDS.authUser1,
      customer_name: 'E2E Google Parent',
      customer_email: 'e2e-google@example.test',
      customer_phone: '9000000101',
      customer_notes: '',
      total_amount: 500,
      order_status: 'cancelled',
      payment_status: 'refunded',
      traffic_source: 'Direct',
      created_at: '2026-12-29T10:00:00.000Z',
      order_items: [{ item_kind: 'charts', quantity: 1 }],
    },
  ];
}

export function mockCrmEnquiries() {
  return [
    {
      id: MOCK_CRM_IDS.enq1,
      name: 'E2E Enquiry Lead One',
      email: 'e2e-lead1@example.test',
      phone: '9000000201',
      subject: 'Bulk birthday return gifts',
      product_interest: 'Return Gifts',
      message: 'Need 40 customized packs for February.',
      source: 'website_form',
      status: 'new',
      assigned_to: 'E2E Staff Alpha',
      next_followup_at: '2027-01-05T10:00:00.000Z',
      outcome: null,
      notes: 'Requested sample quote',
      created_at: '2027-01-01T11:00:00.000Z',
    },
    {
      id: MOCK_CRM_IDS.enq2,
      name: 'E2E Enquiry Converted',
      email: 'e2e-lead2@example.test',
      phone: '9000000202',
      subject: 'Space book enquiry',
      product_interest: 'Theme Books',
      message: 'Ordered after call.',
      source: 'instagram',
      status: 'converted',
      assigned_to: null,
      next_followup_at: null,
      outcome: 'Ordered',
      notes: '',
      created_at: '2026-12-25T11:00:00.000Z',
    },
  ];
}

export function mockCrmFollowups() {
  return [
    {
      id: MOCK_CRM_IDS.fu1,
      enquiry_id: MOCK_CRM_IDS.enq1,
      followup_at: '2027-01-05T10:00:00.000Z',
      note: 'Send return gift pricing PDF',
      status: 'scheduled',
      outcome: null,
      created_by: 'e2e-admin@example.test',
      created_at: '2027-01-01T12:00:00.000Z',
    },
    {
      id: MOCK_CRM_IDS.fu2,
      enquiry_id: MOCK_CRM_IDS.enq2,
      followup_at: '2026-12-26T10:00:00.000Z',
      note: 'Confirmed order payment',
      status: 'done',
      outcome: null,
      created_by: 'e2e-admin@example.test',
      created_at: '2026-12-25T12:00:00.000Z',
    },
  ];
}

export function mockCrmSegmentationRules() {
  return {
    key: 'crm_segmentation_rules',
    value_json: {
      high_value_min_spend: 1500,
      repeat_min_orders: 2,
      inactive_days: 90,
      new_days: 30,
    },
  };
}

/* ============================================================================
 * T38 — Admin Marketing, Loyalty & Reviews Fixtures (synthetic only)
 * ============================================================================ */

export const MOCK_T38_IDS = {
  combo1: '00000000-0000-4000-8000-000000004101',
  combo2: '00000000-0000-4000-8000-000000004102',
  bpCust1: '00000000-0000-4000-8000-000000004201',
  bpCust2: '00000000-0000-4000-8000-000000004202',
  bpCreated: '00000000-0000-4000-8000-000000004203',
  revPending: '00000000-0000-4000-8000-000000004301',
  revApproved: '00000000-0000-4000-8000-000000004302',
  revRejected: '00000000-0000-4000-8000-000000004303',
};

export function mockAdminCoupons() {
  return [
    {
      code: 'E2ESAVE10',
      description: 'Synthetic 10% coupon',
      discount_type: 'percent',
      discount_value: 10,
      min_order_amount: 300,
      max_discount: 150,
      usage_limit: 50,
      per_customer_limit: 1,
      used_count: 5,
      is_first_order_only: true,
      category_slug: 'theme_books',
      expires_at: '2027-12-31T23:59:59+05:30',
      is_active: true,
      created_at: '2027-01-01T08:00:00.000Z',
    },
    {
      code: 'E2EFLAT50',
      description: 'Synthetic flat coupon',
      discount_type: 'flat',
      discount_value: 50,
      min_order_amount: 499,
      max_discount: null,
      usage_limit: null,
      per_customer_limit: null,
      used_count: 0,
      is_first_order_only: false,
      category_slug: null,
      expires_at: null,
      is_active: false,
      created_at: '2026-12-20T08:00:00.000Z',
    },
  ];
}

export function mockAdminCouponUsages() {
  return [
    { id: 'u1', coupon_code: 'E2ESAVE10', status: 'applied', discount_amount: 120, created_at: '2027-01-01T09:00:00.000Z' },
    { id: 'u2', coupon_code: 'E2ESAVE10', status: 'reverted', discount_amount: 80, created_at: '2027-01-01T10:00:00.000Z' },
  ];
}

export function mockAdminBundleRules() {
  return [
    {
      id: MOCK_T38_IDS.combo1,
      category_slug: 'divine_stories',
      edition_type: 'standard',
      label: '3 Books Standard Combo',
      min_qty: 3,
      combo_price: 215,
      savings_hint: 10,
      notes: 'Synthetic standard 3-pack',
      is_active: true,
      sort_order: 10,
    },
    {
      id: MOCK_T38_IDS.combo2,
      category_slug: 'divine_stories',
      edition_type: 'customized',
      label: '5 Books Customized Combo',
      min_qty: 5,
      combo_price: 425,
      savings_hint: 25,
      notes: 'Synthetic customized 5-pack',
      is_active: false,
      sort_order: 20,
    },
  ];
}

export function mockLoyaltyCustomers() {
  return [
    {
      id: MOCK_T38_IDS.bpCust1,
      name: 'E2E Loyalty Parent One',
      mobile: '9000000401',
      email: 'e2e-bp1@example.test',
      points: 300,
      total_orders: 3,
      total_spent: 1800,
    },
    {
      id: MOCK_T38_IDS.bpCust2,
      name: 'E2E Loyalty Parent Two',
      mobile: '9000000402',
      email: 'e2e-bp2@example.test',
      points: 50,
      total_orders: 1,
      total_spent: 400,
    },
  ];
}

export function mockLoyaltyTransactions() {
  return [
    {
      id: 'bptx-1',
      customer_id: MOCK_T38_IDS.bpCust1,
      tx_type: 'earn',
      points_delta: 350,
      order_amount: 1800,
      order_ref: 'HB-E2E-101',
      notes: 'Synthetic order earn',
      created_at: '2027-01-01T08:00:00.000Z',
    },
    {
      id: 'bptx-2',
      customer_id: MOCK_T38_IDS.bpCust1,
      tx_type: 'redeem',
      points_delta: -50,
      order_amount: 500,
      order_ref: 'HB-E2E-102',
      notes: 'Synthetic redemption',
      created_at: '2027-01-02T08:00:00.000Z',
    },
  ];
}

export function mockAdminReviews() {
  return [
    {
      id: MOCK_T38_IDS.revPending,
      name: 'E2E Pending Parent',
      location: 'Chennai',
      phone: '9000000501',
      child_info: 'Boy, 3 yrs',
      category: 'divine',
      product_name: 'E2E Krishna Book',
      overall_rating: 5,
      parent_quote: 'Wonderful bedtime story for our toddler!',
      open_feedback: 'Fast delivery and crisp print.',
      media_link: 'https://example.test/review-photo.jpg',
      status: 'pending',
      is_featured: false,
      is_visible: true,
      moderated_by: null,
      created_at: '2027-01-02T09:00:00.000Z',
    },
    {
      id: MOCK_T38_IDS.revApproved,
      name: 'E2E Approved Parent',
      location: 'Madurai',
      phone: '9000000502',
      child_info: 'Girl, 4 yrs',
      category: 'reusable',
      product_name: 'E2E Space Theme',
      overall_rating: 4,
      parent_quote: 'Durable laminated pages kids love.',
      open_feedback: null,
      media_link: 'javascript:alert(1)',
      status: 'approved',
      is_featured: true,
      is_visible: true,
      moderated_by: 'e2e-admin@example.test',
      created_at: '2027-01-01T09:00:00.000Z',
    },
    {
      id: MOCK_T38_IDS.revRejected,
      name: 'E2E Rejected Entry',
      location: 'Salem',
      phone: null,
      child_info: null,
      category: 'activity',
      product_name: 'E2E Chart Pack',
      overall_rating: 2,
      parent_quote: 'Duplicate test submission',
      open_feedback: null,
      media_link: null,
      status: 'rejected',
      is_featured: false,
      is_visible: false,
      moderated_by: 'e2e-admin@example.test',
      created_at: '2026-12-30T09:00:00.000Z',
    },
  ];
}

/* ============================================================================
 * T39 — Admin Finance, Content & Settings Fixtures (synthetic only)
 * ============================================================================ */

export const MOCK_T39_IDS = {
  ord1: '00000000-0000-4000-8000-000000005101',
  opex1: '00000000-0000-4000-8000-000000005201',
  opex2: '00000000-0000-4000-8000-000000005202',
  hero1: '00000000-0000-4000-8000-000000005301',
  promo1: '00000000-0000-4000-8000-000000005302',
  sec1: '00000000-0000-4000-8000-000000005303',
};

export function mockFinanceOrders() {
  return [
    {
      id: MOCK_T39_IDS.ord1,
      order_number: 'HB-20270102-FN01',
      customer_name: 'E2E Finance Buyer',
      subtotal_amount: 1000,
      combo_discount: 50,
      coupon_discount: 50,
      manual_discount: 0,
      points_discount: 0,
      packing_amount: 20,
      shipping_amount: 80,
      total_amount: 1000,
      order_status: 'delivered',
      payment_status: 'paid',
      created_at: '2027-01-02T06:00:00.000Z',
      order_items: [
        { product_name_snapshot: 'E2E Finance Book', item_kind: 'theme_books', quantity: 2, total_price: 1000 },
      ],
    },
  ];
}

export function mockFinanceOrderExpenses() {
  return [
    {
      order_id: MOCK_T39_IDS.ord1,
      printing_cost: 200,
      binding_cost: 50,
      packaging_cost: 30,
      shipping_cost: 70,
      stationery_cost: 0,
      other_cost: 0,
      total_cost: 350,
      notes: 'Synthetic order cost',
    },
  ];
}

export function mockOperatingExpenses() {
  return [
    {
      id: MOCK_T39_IDS.opex1,
      expense_date: '2027-01-02',
      category: 'paper',
      description: 'E2E A4 Paper Bundle',
      vendor: 'E2E Paper Co',
      amount: 250,
      payment_method: 'upi',
      receipt_path: 'receipts/2027-01-02/e2e-paper.pdf',
      receipt_name: 'e2e-paper.pdf',
      notes: 'Synthetic receipt attached',
      created_by: 'e2e-admin@example.test',
    },
    {
      id: MOCK_T39_IDS.opex2,
      expense_date: '2027-01-01',
      category: 'marketing_ads',
      description: 'E2E Instagram Ad Spend',
      vendor: 'Meta Ads',
      amount: 100,
      payment_method: 'card',
      receipt_path: null,
      receipt_name: null,
      notes: '',
      created_by: 'e2e-admin@example.test',
    },
  ];
}

export function mockSiteContentRows() {
  return [
    {
      id: MOCK_T39_IDS.hero1,
      content_key: 'hero_slide_e2e_1',
      content_type: 'hero_slide',
      eyebrow: 'E2E Eyebrow',
      title: 'E2E Hero Learning Books',
      subtitle: 'Synthetic hero subtitle',
      badge_text: 'New',
      cta_label: 'Explore Now',
      cta_url: '/products.html',
      secondary_cta_label: 'Learn More',
      secondary_cta_url: '#themes',
      gallery: [],
      metadata: { tabLabel: 'Hero 1', themeClass: 'hc-slide-honey' },
      sort_order: 10,
      is_active: true,
    },
    {
      id: MOCK_T39_IDS.promo1,
      content_key: 'promo_banner',
      content_type: 'promo_banner',
      title: '',
      subtitle: 'Use E2ESAVE10 for 10% off!',
      cta_label: 'Shop',
      cta_url: '/products.html',
      gallery: [],
      metadata: {},
      sort_order: 1,
      is_active: true,
    },
    {
      id: MOCK_T39_IDS.sec1,
      content_key: 'section_themes',
      content_type: 'section_header',
      title: 'E2E Theme Books',
      subtitle: 'Synthetic section subtitle',
      cta_label: 'View All',
      gallery: [],
      metadata: { limit: 4 },
      sort_order: 20,
      is_active: true,
    },
  ];
}

export function mockContentCategories() {
  return [
    {
      slug: 'theme_books',
      label: 'Theme Based Books',
      icon: '📚',
      description: 'Synthetic theme book description',
      banner_url: null,
      banner_path: null,
      thumbnail_url: null,
      thumbnail_path: null,
      sort_order: 10,
    },
  ];
}

export function mockStoreSettingsRows() {
  return [
    {
      key: 'store_profile',
      category: 'store',
      is_public: true,
      value_json: {
        name: 'E2E HoneyBee Store',
        tagline: 'Synthetic tagline',
        city: 'Chennai',
        state: 'TN',
        pincode: '600001',
        support_phone: '9000000000',
        support_email: 'e2e-support@example.test',
        instagram_url: 'https://example.test/insta',
      },
    },
    {
      key: 'notification_config',
      category: 'store',
      is_public: false,
      value_json: {
        admin_order_email: 'e2e-orders@example.test',
        email_enabled: true,
        telegram_enabled: true,
        telegram_daily_summary_time: '21:00',
        telegram_high_value_threshold_inr: 1500,
        telegram_channels: { orders: { label: 'Orders & Sales', enabled: true } },
        telegram_event_routing: { order_created: 'orders' },
      },
    },
    {
      key: 'loyalty_rules',
      category: 'loyalty',
      is_public: true,
      value_json: { points_per_100_inr: 10, expiry_enabled: false, redemption_channel: 'Cart Checkout' },
    },
    {
      key: 'product_config',
      category: 'products',
      is_public: false,
      value_json: { min_return_gift_qty: 10, low_stock_default_threshold: 5 },
    },
    {
      key: 'analytics_config',
      category: 'analytics',
      is_public: false,
      value_json: { ga4_measurement_id: 'G-E2ETEST001', meta_pixel_id: '000000000', first_party_tracking_enabled: true },
    },
  ];
}

export function mockAllowlistDirectory() {
  return [
    {
      email: 'e2e-admin@example.test',
      role: 'owner',
      display_name: 'E2E Owner Admin',
      is_active: true,
      created_at: '2026-12-01T08:00:00.000Z',
    },
    {
      email: 'e2e-staff@example.test',
      role: 'admin',
      display_name: 'E2E Staff Admin',
      is_active: true,
      created_at: '2026-12-10T08:00:00.000Z',
    },
  ];
}
