-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Route Website Activity to Daily 9:00 PM IST Digest Only
--
-- Keeps all event tracking active in public.analytics_events /
-- public.analytics_sessions, while disabling real-time login/logout/
-- checkout_started Telegram pings so the Website Activity channel receives
-- only the consolidated daily 24h digest sent at 21:00 IST (15:30 UTC).
-- ═══════════════════════════════════════════════════════════════════════════

UPDATE public.store_settings
SET value_json = jsonb_set(
  value_json,
  '{telegram_event_routing}',
  coalesce(value_json->'telegram_event_routing', '{}'::jsonb) || jsonb_build_object(
    'login', 'disabled',
    'logout', 'disabled',
    'checkout_started', 'disabled',
    'activity_digest', 'activity'
  ),
  true
),
updated_at = now()
WHERE key = 'notification_config';
