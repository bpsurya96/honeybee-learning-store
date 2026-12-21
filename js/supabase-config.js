/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Store (v2) — New Supabase Configuration
   IMPORTANT: Point this ONLY to your NEW v2 Supabase project.
   Never commit service_role keys or private secrets in client JS.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  global.HBL_CONFIG = global.HBL_CONFIG || {
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    ORDER_EMAIL_ENDPOINT: 'https://formsubmit.co/ajax/honeybeelearning.co@gmail.com',
    WHATSAPP_NUMBER: '918883624873',
    ADMIN_EMAILS: [
      'bpsurya96@gmail.com',
      'honeybeelearning@gmail.com',
      'natcha@honeybeelearning.co'
    ],
    GA4_MEASUREMENT_ID: 'G-R4YMNFP0WP',
    META_PIXEL_ID: '1578885053978376'
  };
})(window);
