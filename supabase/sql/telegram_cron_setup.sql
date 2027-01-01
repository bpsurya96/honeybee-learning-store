-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Optional pg_cron Setup for Telegram Monitoring Jobs
--
-- Run manually in Supabase Dashboard → SQL Editor AFTER:
--   1. Applying migration 20261224000001_telegram_monitoring_and_activity.sql
--   2. Deploying Edge Functions: order-notifications, telegram-notify, daily-summary
--   3. Setting CRON_SECRET in Supabase Edge Function Secrets
--   4. Storing your project URL and matching CRON_SECRET in Supabase Vault:
--        SELECT vault.create_secret('https://ahoxenaspjpnddpnctss.supabase.co', 'hbl_supabase_url');
--        SELECT vault.create_secret('YOUR_MATCHING_CRON_SECRET', 'hbl_cron_secret');
--
-- All schedules below use UTC internally.
-- Asia/Kolkata (IST) = UTC + 5:30 (e.g. 21:00 IST = 15:30 UTC).
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 1. Daily Business Summary (once a day at 21:00 IST = 15:30 UTC; idempotent per IST date)
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'hbl-daily-telegram-summary';

SELECT cron.schedule(
  'hbl-daily-telegram-summary',
  '30 15 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'hbl_supabase_url') || '/functions/v1/daily-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'hbl_cron_secret')
    ),
    body := jsonb_build_object('check_schedule', true)
  );
  $$
);

-- 2. Daily Website Activity Digest (once a day at 21:00 IST = 15:30 UTC — skips silent days)
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname IN ('hbl-activity-digest-30m', 'hbl-activity-digest-daily-9pm');

SELECT cron.schedule(
  'hbl-activity-digest-daily-9pm',
  '30 15 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'hbl_supabase_url') || '/functions/v1/telegram-notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'hbl_cron_secret')
    ),
    body := jsonb_build_object('action', 'activity_digest', 'window_minutes', 1440)
  );
  $$
);

-- 3. Analytics & Old Notification Log Retention Cleanup (Weekly, Sunday 03:30 IST = Saturday 22:00 UTC)
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'hbl-analytics-retention-weekly';

SELECT cron.schedule(
  'hbl-analytics-retention-weekly',
  '0 22 * * 6',
  $$
  SELECT public.cleanup_old_analytics(90);
  $$
);

-- View active jobs:
--   SELECT jobid, jobname, schedule, active FROM cron.job;
-- Remove a job if needed:
--   SELECT cron.unschedule('hbl-daily-telegram-summary');
