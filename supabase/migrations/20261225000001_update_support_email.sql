-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Standardize Store & Notification Email
-- Single unified email: support@honeybeelearning.co.in
-- (Does not modify admin_allowlist login emails.)
-- ═══════════════════════════════════════════════════════════════════════════

UPDATE public.store_settings
SET value_json = jsonb_set(
  jsonb_set(
    value_json,
    '{support_email}',
    '"support@honeybeelearning.co.in"'::jsonb,
    true
  ),
  '{order_email_endpoint}',
  '"https://formsubmit.co/ajax/support@honeybeelearning.co.in"'::jsonb,
  true
),
updated_at = now()
WHERE key = 'store_profile';

UPDATE public.store_settings
SET value_json = jsonb_set(
  value_json,
  '{admin_order_email}',
  '"support@honeybeelearning.co.in"'::jsonb,
  true
),
updated_at = now()
WHERE key = 'notification_config';
