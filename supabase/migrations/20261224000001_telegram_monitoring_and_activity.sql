-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Telegram Monitoring, Activity Tracking & Daily Report
-- Migration: 20261224000001_telegram_monitoring_and_activity.sql
--
-- Forward-only, non-destructive migration:
--   1. Reuses & extends analytics_sessions / analytics_events with user_id & ended_at.
--   2. Replaces Slack in notification_config & new orders' notification_logs
--      (preserves historical rows untouched — zero data loss).
--   3. Creates central public.telegram_notifications delivery/retry/dedupe log.
--   4. Creates public.daily_summary_runs for idempotent Asia/Kolkata daily reports.
--   5. Updates public.create_store_order(...) to queue 'telegram_orders' instead of 'slack'.
--   6. Updates public.record_analytics_event(...) to bind auth.uid() & allow full event set.
--   7. Adds public.get_daily_business_metrics(p_date) using actual DB records only.
--   8. Adds public.get_activity_digest_window(p_minutes) for grouped non-spammy digests.
--   9. Adds public.cleanup_old_analytics(p_retention_days) retention helper.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. EXTEND EXISTING ANALYTICS TABLES (Preserve all existing rows & indexes)
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.analytics_sessions
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_analytics_sessions_user ON public.analytics_sessions (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_last_seen ON public.analytics_sessions (last_seen_at DESC);

ALTER TABLE public.analytics_events
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_analytics_events_session_created ON public.analytics_events (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_user_created ON public.analytics_events (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_analytics_events_name_created ON public.analytics_events (event_name, created_at DESC);

-- ───────────────────────────────────────────────────────────────────────────
-- 2. SAFE FORWARD-ONLY UPDATE TO public.notification_logs (Order Outbox)
--    Allows 'telegram_orders' & 'skipped'; prevents NEW 'slack' inserts via
--    NOT VALID constraint while preserving all historical sent/failed rows.
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_logs
  DROP CONSTRAINT IF EXISTS notification_logs_notification_type_check;

ALTER TABLE public.notification_logs
  ADD CONSTRAINT notification_logs_notification_type_check
  CHECK (notification_type IN ('email_admin', 'email_customer', 'telegram_orders'))
  NOT VALID;

ALTER TABLE public.notification_logs
  DROP CONSTRAINT IF EXISTS notification_logs_delivery_status_check;

ALTER TABLE public.notification_logs
  ADD CONSTRAINT notification_logs_delivery_status_check
  CHECK (delivery_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));

-- Mark any still-pending legacy Slack rows as skipped (never silently deleted)
UPDATE public.notification_logs
SET
  delivery_status = 'skipped',
  error_message = 'Deprecated channel replaced by Telegram integration',
  updated_at = now()
WHERE notification_type NOT IN ('email_admin', 'email_customer', 'telegram_orders')
  AND delivery_status IN ('pending', 'failed');

-- ───────────────────────────────────────────────────────────────────────────
-- 3. CENTRAL TELEGRAM NOTIFICATIONS TABLE (All channels, retries, dedupe)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.telegram_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (char_length(channel) BETWEEN 2 AND 40 AND channel ~ '^[a-z0-9_]+$'),
  event_type TEXT NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 80),
  dedupe_key TEXT UNIQUE,
  related_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  related_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id TEXT,
  message_text TEXT NOT NULL CHECK (char_length(message_text) <= 4500),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  telegram_message_id TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tg_notif_status_retry ON public.telegram_notifications (status, next_retry_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_tg_notif_channel_created ON public.telegram_notifications (channel, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tg_notif_created ON public.telegram_notifications (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tg_notif_order ON public.telegram_notifications (related_order_id) WHERE related_order_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_telegram_notifications_updated_at ON public.telegram_notifications;
CREATE TRIGGER trg_telegram_notifications_updated_at
  BEFORE UPDATE ON public.telegram_notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.telegram_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read telegram_notifications" ON public.telegram_notifications;
CREATE POLICY "Admin read telegram_notifications" ON public.telegram_notifications
  FOR SELECT TO authenticated
  USING (public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin update telegram_notifications" ON public.telegram_notifications;
CREATE POLICY "Admin update telegram_notifications" ON public.telegram_notifications
  FOR UPDATE TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 4. IDEMPOTENT DAILY SUMMARY EXECUTION LOG
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_summary_runs (
  report_date DATE PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'sent', 'failed', 'skipped')),
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  telegram_message_id TEXT,
  error_message TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_daily_summary_runs_updated_at ON public.daily_summary_runs;
CREATE TRIGGER trg_daily_summary_runs_updated_at
  BEFORE UPDATE ON public.daily_summary_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.daily_summary_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read daily_summary_runs" ON public.daily_summary_runs;
CREATE POLICY "Admin read daily_summary_runs" ON public.daily_summary_runs
  FOR SELECT TO authenticated
  USING (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 5. REPLACE SLACK CONFIG WITH NON-SECRET TELEGRAM ROUTING CONFIG
--    (Bot token & chat IDs live strictly in Supabase Edge Function secrets.)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.store_settings (key, category, value_json, description, is_public)
VALUES (
  'notification_config',
  'store',
  '{
    "admin_order_email": "honeybeelearning.co@gmail.com",
    "email_enabled": true,
    "telegram_enabled": true,
    "telegram_activity_enabled": true,
    "telegram_daily_summary_enabled": true,
    "telegram_daily_summary_time": "21:00",
    "telegram_timezone": "Asia/Kolkata",
    "telegram_high_value_threshold_inr": 1500,
    "telegram_channels": {
      "orders": { "label": "Orders & Sales", "enabled": true },
      "activity": { "label": "Website Activity & Visitors", "enabled": true },
      "crm": { "label": "Customer & CRM Events", "enabled": true },
      "system": { "label": "System Health & Errors", "enabled": true },
      "daily_summary": { "label": "Daily Business Summary", "enabled": true }
    },
    "telegram_event_routing": {
      "order_created": "orders",
      "order_confirmed": "orders",
      "order_status_changed": "orders",
      "payment_status_changed": "orders",
      "order_cancelled": "orders",
      "high_value_order": "orders",
      "order_failed": "orders",
      "email_failed": "system",
      "login": "activity",
      "logout": "activity",
      "checkout_started": "activity",
      "activity_digest": "activity",
      "registration": "crm",
      "first_time_customer": "crm",
      "repeat_customer": "crm",
      "profile_updated": "crm",
      "customer_milestone": "crm",
      "image_upload_failed": "system",
      "auth_error": "system",
      "edge_function_error": "system",
      "supabase_error": "system",
      "telegram_failed": "system",
      "client_error": "system",
      "daily_summary": "daily_summary"
    },
    "note": "Secrets (RESEND_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_*_CHAT_ID) live strictly in Supabase Edge Function secrets."
  }'::jsonb,
  'Non-secret email and Telegram notification routing configuration.',
  false
)
ON CONFLICT (key) DO UPDATE
SET
  value_json = jsonb_strip_nulls(
    (public.store_settings.value_json - 'slack_channel' - 'slack_enabled')
    || jsonb_build_object(
      'telegram_enabled', coalesce(public.store_settings.value_json->'telegram_enabled', 'true'::jsonb),
      'telegram_activity_enabled', coalesce(public.store_settings.value_json->'telegram_activity_enabled', 'true'::jsonb),
      'telegram_daily_summary_enabled', coalesce(public.store_settings.value_json->'telegram_daily_summary_enabled', 'true'::jsonb),
      'telegram_daily_summary_time', coalesce(public.store_settings.value_json->'telegram_daily_summary_time', '"21:00"'::jsonb),
      'telegram_timezone', coalesce(public.store_settings.value_json->'telegram_timezone', '"Asia/Kolkata"'::jsonb),
      'telegram_high_value_threshold_inr', coalesce(public.store_settings.value_json->'telegram_high_value_threshold_inr', '1500'::jsonb),
      'telegram_channels', coalesce(public.store_settings.value_json->'telegram_channels', EXCLUDED.value_json->'telegram_channels'),
      'telegram_event_routing', coalesce(public.store_settings.value_json->'telegram_event_routing', EXCLUDED.value_json->'telegram_event_routing'),
      'note', EXCLUDED.value_json->>'note'
    )
  ),
  description = EXCLUDED.description,
  is_public = false,
  updated_at = now();

-- ───────────────────────────────────────────────────────────────────────────
-- 6. UPDATE create_store_order TO QUEUE 'telegram_orders' (Replaces 'slack')
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_store_order(
  p_idempotency_key TEXT,
  p_customer JSONB,
  p_items JSONB,
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_idem TEXT := nullif(left(trim(coalesce(p_idempotency_key, '')), 100), '');
  v_name TEXT := left(trim(coalesce(p_customer->>'name', '')), 120);
  v_email TEXT := lower(left(trim(coalesce(p_customer->>'email', '')), 160));
  v_phone_raw TEXT := regexp_replace(coalesce(p_customer->>'phone', ''), '[^0-9]', '', 'g');
  v_phone TEXT;
  v_notes TEXT := nullif(left(trim(coalesce(p_customer->>'notes', '')), 1500), '');
  v_coupon_in TEXT := upper(nullif(trim(coalesce(p_customer->>'coupon_code', '')), ''));
  v_pts_req INTEGER := greatest(0, coalesce(nullif(p_customer->>'redeem_points', '')::integer, 0));

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_coupon_code TEXT := NULL;
  v_coupon_disc NUMERIC(10,2) := 0;
  v_coupon_res JSONB;
  v_bp_cust public.bee_points_customers%ROWTYPE;
  v_pts_used INTEGER := 0;
  v_pts_disc NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2) := 0;

  v_item JSONB;
  v_kind TEXT;
  v_prod public.products%ROWTYPE;
  v_var public.product_variations%ROWTYPE;
  v_age public.product_age_groups%ROWTYPE;
  v_prod_slug TEXT;
  v_var_id UUID;
  v_age_slug TEXT;
  v_material TEXT;
  v_edition TEXT;
  v_age_label TEXT;
  v_child_age INTEGER;
  v_child_name TEXT;
  v_selected_img TEXT;
  v_photo_path TEXT;
  v_has_photo BOOLEAN;
  v_qty INTEGER;
  v_unit_price NUMERIC(10,2);
  v_custom_details JSONB;
  v_line_total NUMERIC(10,2);
  v_snapshot_name TEXT;
  v_items_out JSONB := '[]'::jsonb;
  v_admin_email TEXT;
  v_found_var BOOLEAN;
BEGIN
  -- 1. Idempotency check
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem LIMIT 1;
    IF FOUND THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'item_kind', oi.item_kind,
        'product_name', oi.product_name_snapshot,
        'material', oi.material,
        'product_type', oi.product_type,
        'age_band', oi.age_band,
        'child_age', oi.child_age,
        'child_name', oi.child_name,
        'selected_image_url', oi.selected_image_url,
        'has_photo_attachment', oi.has_photo_attachment,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'total_price', oi.total_price,
        'customization_details', oi.customization_details
      )), '[]'::jsonb)
      INTO v_items_out
      FROM public.order_items oi WHERE oi.order_id = v_existing.id;

      RETURN jsonb_build_object(
        'duplicate', true,
        'order_number', v_existing.order_number,
        'order_status', v_existing.order_status,
        'payment_status', v_existing.payment_status,
        'subtotal_amount', v_existing.subtotal_amount,
        'coupon_code', v_existing.coupon_code,
        'coupon_discount', v_existing.coupon_discount,
        'points_redeemed', v_existing.points_redeemed,
        'points_discount', v_existing.points_discount,
        'total_amount', v_existing.total_amount,
        'customer_name', v_existing.customer_name,
        'customer_email', v_existing.customer_email,
        'customer_phone', v_existing.customer_phone,
        'customer_notes', v_existing.customer_notes,
        'created_at', v_existing.created_at,
        'items', v_items_out
      );
    END IF;
  END IF;

  -- 2. Strict customer validation
  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your full name.'; END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN v_phone := substr(v_phone_raw, 3); ELSE v_phone := v_phone_raw; END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Your cart is empty.'; END IF;
  IF jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Maximum 30 items per order.'; END IF;

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone,
    subtotal_amount, total_amount, order_status, payment_status, customer_notes, stock_deducted,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_order_number, v_idem,
    v_name, v_email, v_phone,
    0, 0, 'pending', 'unpaid', v_notes, true,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_order_id;

  -- 3. Validate each item against unified products / product_variations
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'theme_books');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := nullif(trim(coalesce(v_item->>'child_age', '')), '')::integer;
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_selected_img := nullif(left(trim(coalesce(v_item->>'selected_image_url', '')), 600), '');
    v_photo_path := nullif(left(trim(coalesce(v_item->>'child_photo_path', '')), 400), '');
    v_has_photo := coalesce((v_item->>'has_photo_attachment')::boolean, false);
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Quantity must be between 1 and 500.'; END IF;

    v_prod_slug := coalesce(
      nullif(trim(coalesce(v_item->>'product_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'theme_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'legacy_item_id', '')), '')
    );

    v_prod := NULL;
    IF v_item->>'product_id' IS NOT NULL AND v_item->>'product_id' ~* '^[0-9a-f-]{36}$' THEN
      SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid AND is_active = true;
    END IF;
    IF v_prod.id IS NULL AND v_prod_slug IS NOT NULL THEN
      SELECT * INTO v_prod FROM public.products WHERE slug = v_prod_slug AND is_active = true;
    END IF;
    IF v_prod.id IS NULL THEN
      RAISE EXCEPTION 'Selected product (%) is no longer available.', coalesce(v_prod_slug, 'item');
    END IF;

    IF v_qty < v_prod.min_order_qty THEN
      RAISE EXCEPTION '% requires a minimum quantity of %.', v_prod.name, v_prod.min_order_qty;
    END IF;

    v_found_var := false;
    v_var := NULL;
    v_age := NULL;
    v_var_id := CASE WHEN (v_item->>'variation_id') ~* '^[0-9a-f-]{36}$' THEN (v_item->>'variation_id')::uuid ELSE NULL END;

    IF v_var_id IS NOT NULL THEN
      SELECT * INTO v_var FROM public.product_variations
      WHERE id = v_var_id AND product_id = v_prod.id AND is_active = true
      FOR UPDATE;
      IF FOUND THEN v_found_var := true; END IF;
    END IF;

    IF NOT v_found_var AND v_prod.category_slug = 'theme_books' THEN
      v_material := nullif(lower(trim(coalesce(v_item->>'material', ''))), '');
      v_edition := lower(trim(coalesce(v_item->>'product_type', v_item->>'edition_type', 'standard')));
      v_age_slug := nullif(trim(coalesce(v_item->>'age_group_slug', v_item->>'age_band', '')), '');

      IF v_age_slug IS NOT NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups
        WHERE product_id = v_prod.id AND slug = v_age_slug AND is_active = true
        LIMIT 1;
      END IF;

      SELECT * INTO v_var
      FROM public.product_variations
      WHERE product_id = v_prod.id
        AND (v_material IS NULL OR material = v_material)
        AND edition_type = v_edition
        AND (
          (v_age.id IS NOT NULL AND age_group_id = v_age.id)
          OR (v_age_slug IS NOT NULL AND age_label ILIKE '%' || replace(v_age_slug, '-', '%') || '%')
          OR (v_age.id IS NULL AND v_age_slug IS NULL)
        )
        AND is_active = true
      ORDER BY CASE WHEN material = 'paper' THEN 0 ELSE 1 END, sort_order
      LIMIT 1
      FOR UPDATE;

      IF FOUND THEN v_found_var := true; END IF;
    END IF;

    IF v_found_var THEN
      IF v_var.age_group_id IS NOT NULL AND v_age.id IS NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups WHERE id = v_var.age_group_id;
      END IF;
      v_edition := v_var.edition_type;
      v_material := v_var.material;
      v_age_label := coalesce(v_age.label, v_var.age_label, v_age_slug);

      IF v_var.edition_type = 'customized' AND v_var.requires_name AND v_child_name IS NULL THEN
        RAISE EXCEPTION 'Please enter your child''s name for customized edition of %.', v_prod.name;
      END IF;
      IF v_var.edition_type = 'standard' THEN
        v_child_name := NULL;
        v_has_photo := false;
        v_photo_path := NULL;
        v_custom_details := '{}'::jsonb;
      END IF;

      IF v_var.stock_qty < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (%). Only % left.', v_prod.name, coalesce(v_age_label, v_var.sku), v_var.stock_qty;
      END IF;

      v_unit_price := coalesce(v_var.discount_price_inr, v_var.price_inr);
      v_snapshot_name := v_prod.name
        || CASE WHEN v_var.material IN ('paper', 'reusable') THEN ' (' || initcap(v_var.material) || ')' ELSE '' END;

      UPDATE public.product_variations SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_var.id;
      INSERT INTO public.inventory_adjustments (product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by)
      VALUES (v_var.id, -v_qty, v_var.stock_qty, v_var.stock_qty - v_qty, 'Order placed', v_order_number, v_email);
    ELSE
      IF v_prod.category_slug = 'theme_books' THEN
        RAISE EXCEPTION 'Selected variation is not available for %.', v_prod.name;
      END IF;
      v_unit_price := coalesce(v_prod.discount_price, v_prod.base_price);
      v_edition := CASE WHEN v_child_name IS NOT NULL AND v_prod.is_customizable THEN 'customized' ELSE 'standard' END;
      v_material := NULL;
      v_age_label := nullif(trim(coalesce(v_prod.attributes->>'age_group', '')), '');
      v_snapshot_name := v_prod.name;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
    v_selected_img := coalesce(v_selected_img, v_prod.default_image_url);

    INSERT INTO public.order_items (
      order_id, item_kind, product_id, product_variation_id, age_group_id,
      product_name_snapshot, material, product_type, age_band, child_age,
      child_name, selected_image_url, child_photo_path, has_photo_attachment,
      quantity, unit_price, total_price, customization_details
    ) VALUES (
      v_order_id, v_prod.category_slug, v_prod.id,
      CASE WHEN v_found_var THEN v_var.id ELSE NULL END,
      v_age.id,
      v_snapshot_name, v_material, coalesce(v_edition, 'standard'), v_age_label, v_child_age,
      v_child_name, v_selected_img, v_photo_path, v_has_photo,
      v_qty, v_unit_price, v_line_total, v_custom_details
    );

    v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
      'item_kind', v_prod.category_slug,
      'product_name', v_snapshot_name,
      'material', v_material,
      'product_type', coalesce(v_edition, 'standard'),
      'age_band', v_age_label,
      'child_age', v_child_age,
      'child_name', v_child_name,
      'selected_image_url', v_selected_img,
      'has_photo_attachment', v_has_photo,
      'quantity', v_qty,
      'unit_price', v_unit_price,
      'total_price', v_line_total,
      'customization_details', v_custom_details
    ));
  END LOOP;

  -- 4. Server-side coupon validation
  IF v_coupon_in IS NOT NULL THEN
    v_coupon_res := public.validate_coupon(v_coupon_in, v_subtotal);
    IF coalesce((v_coupon_res->>'valid')::boolean, false) THEN
      v_coupon_code := v_coupon_res->>'code';
      v_coupon_disc := least(v_subtotal, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));
    END IF;
  END IF;

  -- 5. Server-side Bee Points redemption (₹0.45 per point)
  IF v_pts_req > 0 AND length(v_phone) = 10 THEN
    SELECT * INTO v_bp_cust FROM public.bee_points_customers WHERE mobile = v_phone FOR UPDATE;
    IF FOUND AND v_bp_cust.points > 0 THEN
      v_pts_used := least(v_pts_req, v_bp_cust.points);
      v_pts_disc := round(v_pts_used * 0.45, 2);
      IF v_pts_disc > (v_subtotal - v_coupon_disc) THEN
        v_pts_disc := greatest(0, v_subtotal - v_coupon_disc);
        v_pts_used := ceil(v_pts_disc / 0.45)::integer;
        v_pts_used := least(v_pts_used, v_bp_cust.points);
      END IF;
      IF v_pts_used > 0 THEN
        UPDATE public.bee_points_customers SET points = greatest(0, points - v_pts_used), updated_at = now() WHERE id = v_bp_cust.id;
        INSERT INTO public.bee_points_transactions (customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes)
        VALUES (v_bp_cust.id, 'redeem', -v_pts_used, greatest(0, v_subtotal - v_coupon_disc - v_pts_disc), v_order_number, v_order_id, 'Redeemed on cart checkout');
      END IF;
    END IF;
  END IF;

  v_total := greatest(0, v_subtotal - v_coupon_disc - v_pts_disc);

  UPDATE public.orders
  SET subtotal_amount = v_subtotal,
      coupon_code = v_coupon_code,
      coupon_discount = v_coupon_disc,
      points_redeemed = v_pts_used,
      points_discount = v_pts_disc,
      total_amount = v_total
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'pending', 'Order placed via Cart', v_email);

  SELECT coalesce(value_json->>'admin_order_email', 'honeybeelearning.co@gmail.com')
  INTO v_admin_email
  FROM public.store_settings WHERE key = 'notification_config';

  INSERT INTO public.notification_logs (order_id, notification_type, recipient, delivery_status)
  VALUES
    (v_order_id, 'email_admin', coalesce(v_admin_email, 'honeybeelearning.co@gmail.com'), 'pending'),
    (v_order_id, 'email_customer', v_email, 'pending'),
    (v_order_id, 'telegram_orders', 'telegram:orders', 'pending')
  ON CONFLICT (order_id, notification_type) DO NOTHING;

  RETURN jsonb_build_object(
    'duplicate', false,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
    'subtotal_amount', v_subtotal,
    'coupon_code', v_coupon_code,
    'coupon_discount', v_coupon_disc,
    'points_redeemed', v_pts_used,
    'points_discount', v_pts_disc,
    'total_amount', v_total,
    'customer_name', v_name,
    'customer_email', v_email,
    'customer_phone', v_phone,
    'customer_notes', v_notes,
    'created_at', now(),
    'items', v_items_out
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_store_order(TEXT, JSONB, JSONB, JSONB) TO anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. UPDATE record_analytics_event (Binds auth.uid(), adds full event set)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_analytics_event(
  p_event_id TEXT,
  p_session_id TEXT,
  p_visitor_id TEXT,
  p_event_name TEXT,
  p_is_returning BOOLEAN DEFAULT false,
  p_page_path TEXT DEFAULT NULL,
  p_page_title TEXT DEFAULT NULL,
  p_landing_page TEXT DEFAULT NULL,
  p_referrer TEXT DEFAULT NULL,
  p_referrer_domain TEXT DEFAULT NULL,
  p_traffic_source TEXT DEFAULT 'Direct',
  p_utm_source TEXT DEFAULT NULL,
  p_utm_medium TEXT DEFAULT NULL,
  p_utm_campaign TEXT DEFAULT NULL,
  p_utm_content TEXT DEFAULT NULL,
  p_utm_term TEXT DEFAULT NULL,
  p_device_type TEXT DEFAULT 'Desktop',
  p_browser TEXT DEFAULT NULL,
  p_os TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT NULL,
  p_region_hint TEXT DEFAULT NULL,
  p_duration_seconds INTEGER DEFAULT 0,
  p_product_id TEXT DEFAULT NULL,
  p_product_name TEXT DEFAULT NULL,
  p_product_category TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id TEXT := left(trim(coalesce(p_event_id, '')), 128);
  v_session_id TEXT := left(trim(coalesce(p_session_id, '')), 64);
  v_visitor_id TEXT := left(trim(coalesce(p_visitor_id, '')), 64);
  v_event_name TEXT := trim(coalesce(p_event_name, ''));
  v_clean_path TEXT := nullif(left(trim(coalesce(p_page_path, '')), 250), '');
  v_dur INTEGER := least(86400, greatest(0, coalesce(p_duration_seconds, 0)));
  v_meta JSONB := coalesce(p_metadata, '{}'::jsonb);
  v_auth_uid UUID := auth.uid();
  v_inserted UUID;
BEGIN
  IF v_event_id = '' OR v_session_id = '' OR v_visitor_id = '' OR v_event_name = '' THEN
    RETURN;
  END IF;

  IF v_event_name NOT IN (
    'website_opened',
    'page_view',
    'home_page_viewed',
    'product_category_viewed',
    'product_details_viewed',
    'product_view',
    'theme_view',
    'product_page_view',
    'order_form_started',
    'order_form_submitted',
    'order_created',
    'order_placed',
    'theme_selected',
    'age_group_selected',
    'book_type_selected',
    'personalisation_started',
    'personalisation_completed',
    'cart_updated',
    'add_to_cart',
    'remove_from_cart',
    'checkout_started',
    'search',
    'form_submitted',
    'login',
    'logout',
    'registration',
    'profile_updated',
    'client_error',
    'review_page_visited',
    'review_submitted',
    'bee_points_page_visited',
    'bee_points_lookup_performed'
  ) THEN
    RAISE EXCEPTION 'Invalid analytics event name' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR pg_column_size(v_meta) > 2048 THEN
    RAISE EXCEPTION 'Invalid metadata payload' USING ERRCODE = '22023';
  END IF;

  -- Strip any accidental sensitive keys from metadata defensively
  v_meta := v_meta - 'password' - 'token' - 'access_token' - 'refresh_token' - 'api_key' - 'secret' - 'bot_token' - 'card_number' - 'cvv';

  INSERT INTO public.analytics_sessions (
    session_id, visitor_id, user_id, is_returning, duration_seconds, landing_page, exit_page,
    referrer, referrer_domain, traffic_source, utm_source, utm_medium, utm_campaign,
    utm_content, utm_term, device_type, browser, os, timezone, region_hint
  ) VALUES (
    v_session_id, v_visitor_id, v_auth_uid, coalesce(p_is_returning, false), v_dur,
    coalesce(nullif(left(trim(coalesce(p_landing_page, '')), 250), ''), v_clean_path, '/'),
    coalesce(v_clean_path, '/'),
    nullif(left(p_referrer, 300), ''),
    nullif(left(p_referrer_domain, 120), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    nullif(left(p_utm_content, 120), ''),
    nullif(left(p_utm_term, 120), ''),
    CASE WHEN p_device_type IN ('Mobile', 'Tablet', 'Desktop') THEN p_device_type ELSE 'Desktop' END,
    nullif(left(p_browser, 60), ''),
    nullif(left(p_os, 60), ''),
    nullif(left(p_timezone, 80), ''),
    nullif(left(p_region_hint, 80), '')
  )
  ON CONFLICT (session_id) DO NOTHING;

  INSERT INTO public.analytics_events (
    event_id, session_id, visitor_id, user_id, event_name, page_path, page_title,
    product_id, product_name, product_category, traffic_source,
    utm_source, utm_medium, utm_campaign, metadata
  ) VALUES (
    v_event_id, v_session_id, v_visitor_id, v_auth_uid, v_event_name, v_clean_path,
    nullif(left(p_page_title, 160), ''),
    nullif(left(p_product_id, 80), ''),
    nullif(left(p_product_name, 160), ''),
    nullif(left(p_product_category, 80), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    v_meta
  )
  ON CONFLICT (event_id) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN RETURN; END IF;

  UPDATE public.analytics_sessions
  SET
    user_id = coalesce(user_id, v_auth_uid),
    last_seen_at = now(),
    ended_at = CASE WHEN v_event_name = 'logout' THEN now() ELSE ended_at END,
    duration_seconds = greatest(duration_seconds, v_dur),
    exit_page = coalesce(v_clean_path, exit_page),
    page_count = CASE WHEN v_event_name = 'page_view' THEN page_count + 1 ELSE page_count END,
    pages_visited = CASE
      WHEN v_event_name = 'page_view' AND v_clean_path IS NOT NULL AND jsonb_array_length(pages_visited) < 50
        THEN pages_visited || jsonb_build_array(v_clean_path)
      ELSE pages_visited
    END
  WHERE session_id = v_session_id;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 8. UPDATE DASHBOARD SUMMARY (Includes failed Telegram notifications)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_v2_dashboard_summary(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(1, least(365, coalesce(p_days, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'days', v_days,
    'total_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since),
    'pending_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'pending'),
    'confirmed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('confirmed', 'processing', 'ready', 'completed')),
    'completed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'completed'),
    'cancelled_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'cancelled'),
    'revenue_paid', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND payment_status = 'paid' AND order_status <> 'cancelled'),
    'revenue_pipeline', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND order_status <> 'cancelled'),
    'failed_notifications', (
      (SELECT count(*) FROM public.notification_logs WHERE delivery_status = 'failed')
      + (SELECT count(*) FROM public.telegram_notifications WHERE status = 'failed')
    ),
    'total_customers', (SELECT count(*) FROM public.bee_points_customers),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'active_themes', (SELECT count(*) FROM public.products WHERE is_active = true AND category_slug = 'theme_books'),
    'total_themes', (SELECT count(*) FROM public.products WHERE category_slug = 'theme_books'),
    'active_products', (SELECT count(*) FROM public.products WHERE is_active = true),
    'total_products', (SELECT count(*) FROM public.products),
    'active_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true),
    'low_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty > 0 AND stock_qty <= low_stock_threshold),
    'out_of_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty = 0),
    'pending_reviews', (SELECT count(*) FROM public.customer_reviews WHERE status = 'pending'),
    'sessions', (SELECT count(*) FROM public.analytics_sessions WHERE started_at >= v_since),
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_sessions WHERE started_at >= v_since),
    'page_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'page_view'),
    'form_submissions', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('order_form_submitted', 'order_created', 'order_placed')),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(row_to_json(o)), '[]'::jsonb)
      FROM (
        SELECT id, order_number, customer_name, customer_phone, customer_email, order_status, payment_status, total_amount, traffic_source, created_at
        FROM public.orders
        ORDER BY created_at DESC
        LIMIT 6
      ) o
    ),
    'popular_themes', (
      SELECT coalesce(jsonb_agg(row_to_json(pt)), '[]'::jsonb)
      FROM (
        SELECT
          oi.product_name_snapshot AS name,
          count(*)::int AS orders,
          coalesce(sum(oi.quantity), 0)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_since AND o.order_status <> 'cancelled'
        GROUP BY 1
        ORDER BY 3 DESC, 4 DESC
        LIMIT 6
      ) pt
    ),
    'top_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source, count(*)::int AS visits
        FROM public.analytics_sessions
        WHERE started_at >= v_since
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 6
      ) s
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_dashboard_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_dashboard_summary(INTEGER) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 9. DAILY BUSINESS METRICS RPC (Asia/Kolkata, actual database records only)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_daily_business_metrics(p_date DATE DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date DATE := coalesce(p_date, ((now() AT TIME ZONE 'Asia/Kolkata')::date));
  v_start TIMESTAMPTZ := (v_date::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end TIMESTAMPTZ := ((v_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  v_total_orders BIGINT := 0;
  v_valid_orders BIGINT := 0;
  v_cancelled_orders BIGINT := 0;
  v_total_revenue NUMERIC(12,2) := 0;
  v_paid_revenue NUMERIC(12,2) := 0;
  v_new_customers BIGINT := 0;
  v_returning_customers BIGINT := 0;

  v_unique_visitors BIGINT := 0;
  v_total_sessions BIGINT := 0;
  v_logged_in_users BIGINT := 0;
  v_registrations BIGINT := 0;
  v_logins BIGINT := 0;
  v_product_views BIGINT := 0;
  v_add_to_cart BIGINT := 0;
  v_checkout_started BIGINT := 0;
  v_cart_sessions BIGINT := 0;
  v_converted_sessions BIGINT := 0;
  v_abandoned_carts BIGINT := 0;
  v_top_viewed JSONB := '[]'::jsonb;
  v_top_ordered JSONB := '[]'::jsonb;
BEGIN
  -- Allow service_role (auth.role() = 'service_role') or authenticated admin
  IF auth.role() <> 'service_role' AND NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE order_status <> 'cancelled'),
    count(*) FILTER (WHERE order_status = 'cancelled'),
    coalesce(sum(total_amount) FILTER (WHERE order_status <> 'cancelled'), 0),
    coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid' AND order_status <> 'cancelled'), 0)
  INTO v_total_orders, v_valid_orders, v_cancelled_orders, v_total_revenue, v_paid_revenue
  FROM public.orders
  WHERE created_at >= v_start AND created_at < v_end;

  -- Distinct customers placing valid orders on v_date, classified by prior order history
  WITH todays_customers AS (
    SELECT DISTINCT lower(customer_email) AS email
    FROM public.orders
    WHERE created_at >= v_start AND created_at < v_end AND order_status <> 'cancelled'
  )
  SELECT
    count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM public.orders p
      WHERE lower(p.customer_email) = tc.email
        AND p.created_at < v_start
        AND p.order_status <> 'cancelled'
    )),
    count(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.orders p
      WHERE lower(p.customer_email) = tc.email
        AND p.created_at < v_start
        AND p.order_status <> 'cancelled'
    ))
  INTO v_new_customers, v_returning_customers
  FROM todays_customers tc;

  SELECT
    count(DISTINCT visitor_id),
    count(DISTINCT session_id),
    count(DISTINCT user_id) FILTER (WHERE user_id IS NOT NULL)
  INTO v_unique_visitors, v_total_sessions, v_logged_in_users
  FROM public.analytics_sessions
  WHERE started_at >= v_start AND started_at < v_end;

  SELECT
    count(*) FILTER (WHERE event_name = 'registration'),
    count(*) FILTER (WHERE event_name = 'login'),
    count(*) FILTER (WHERE event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')),
    count(*) FILTER (WHERE event_name IN ('add_to_cart') OR (event_name = 'cart_updated' AND coalesce(metadata->>'action', 'add') = 'add')),
    count(*) FILTER (WHERE event_name IN ('checkout_started', 'order_form_started'))
  INTO v_registrations, v_logins, v_product_views, v_add_to_cart, v_checkout_started
  FROM public.analytics_events
  WHERE created_at >= v_start AND created_at < v_end;

  -- Cart & abandoned cart sessions (strictly measurable from tracked events)
  WITH cart_s AS (
    SELECT DISTINCT session_id
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND (
        event_name IN ('add_to_cart', 'checkout_started')
        OR (event_name = 'cart_updated' AND coalesce(metadata->>'action', 'add') = 'add')
      )
  ),
  ordered_s AS (
    SELECT DISTINCT session_id
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND event_name IN ('order_created', 'order_placed', 'order_form_submitted')
  )
  SELECT
    (SELECT count(*) FROM cart_s),
    (SELECT count(*) FROM cart_s cs JOIN ordered_s os ON os.session_id = cs.session_id),
    (SELECT count(*) FROM cart_s cs WHERE NOT EXISTS (SELECT 1 FROM ordered_s os WHERE os.session_id = cs.session_id))
  INTO v_cart_sessions, v_converted_sessions, v_abandoned_carts;

  SELECT coalesce(jsonb_agg(row_to_json(tv)), '[]'::jsonb)
  INTO v_top_viewed
  FROM (
    SELECT
      coalesce(nullif(product_name, ''), nullif(product_id, ''), 'Unknown') AS name,
      count(*)::int AS views
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')
      AND coalesce(nullif(product_name, ''), nullif(product_id, '')) IS NOT NULL
    GROUP BY 1
    ORDER BY 2 DESC
    LIMIT 5
  ) tv;

  SELECT coalesce(jsonb_agg(row_to_json(tord)), '[]'::jsonb)
  INTO v_top_ordered
  FROM (
    SELECT
      oi.product_name_snapshot AS name,
      coalesce(sum(oi.quantity), 0)::int AS units,
      coalesce(sum(oi.total_price), 0)::numeric AS revenue
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.created_at >= v_start AND o.created_at < v_end
      AND o.order_status <> 'cancelled'
    GROUP BY 1
    ORDER BY 2 DESC, 3 DESC
    LIMIT 5
  ) tord;

  RETURN jsonb_build_object(
    'report_date', v_date,
    'timezone', 'Asia/Kolkata',
    'total_orders', v_total_orders,
    'valid_orders', v_valid_orders,
    'cancelled_orders', v_cancelled_orders,
    'total_revenue', v_total_revenue,
    'paid_revenue', v_paid_revenue,
    'new_customers', v_new_customers,
    'returning_customers', v_returning_customers,
    'unique_visitors', v_unique_visitors,
    'total_sessions', v_total_sessions,
    'logged_in_users', v_logged_in_users,
    'logins', v_logins,
    'registrations', v_registrations,
    'product_views', v_product_views,
    'add_to_cart', v_add_to_cart,
    'checkout_started', v_checkout_started,
    'cart_sessions', v_cart_sessions,
    'converted_sessions', v_converted_sessions,
    'abandoned_carts', v_abandoned_carts,
    'visitor_to_cart_pct', CASE WHEN v_unique_visitors > 0 THEN round((v_cart_sessions::numeric / v_unique_visitors::numeric) * 100, 1) ELSE 0 END,
    'cart_to_order_pct', CASE WHEN v_cart_sessions > 0 THEN round((v_converted_sessions::numeric / v_cart_sessions::numeric) * 100, 1) ELSE 0 END,
    'checkout_conversion_pct', CASE WHEN v_checkout_started > 0 THEN round((v_valid_orders::numeric / v_checkout_started::numeric) * 100, 1) ELSE 0 END,
    'most_viewed_products', v_top_viewed,
    'most_ordered_products', v_top_ordered
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_daily_business_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_business_metrics(DATE) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 10. GROUPED ACTIVITY DIGEST HELPER (Non-spammy periodic summaries)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_activity_digest_window(p_minutes INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mins INTEGER := greatest(5, least(1440, coalesce(p_minutes, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(mins => v_mins);
  v_abandoned_cutoff TIMESTAMPTZ := now() - interval '30 minutes';
  v_abandoned_since TIMESTAMPTZ := now() - make_interval(mins => v_mins + 60);
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'window_minutes', v_mins,
    'since', v_since,
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_events WHERE created_at >= v_since),
    'sessions', (SELECT count(DISTINCT session_id) FROM public.analytics_events WHERE created_at >= v_since),
    'page_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'page_view'),
    'product_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')),
    'add_to_cart', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND (event_name = 'add_to_cart' OR (event_name = 'cart_updated' AND coalesce(metadata->>'action', 'add') = 'add'))),
    'checkouts_started', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('checkout_started', 'order_form_started')),
    'orders_placed', (SELECT count(*) FROM public.orders WHERE created_at >= v_since),
    'logins', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'login'),
    'registrations', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'registration'),
    'top_products', (
      SELECT coalesce(jsonb_agg(row_to_json(tp)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(product_name, ''), product_id) AS name, count(*)::int AS views
        FROM public.analytics_events
        WHERE created_at >= v_since
          AND event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')
          AND coalesce(nullif(product_name, ''), product_id) IS NOT NULL
        GROUP BY 1 ORDER BY 2 DESC LIMIT 5
      ) tp
    ),
    'active_journeys', (
      SELECT coalesce(jsonb_agg(row_to_json(j)), '[]'::jsonb)
      FROM (
        SELECT
          left(s.session_id, 8) AS session_short,
          (s.user_id IS NOT NULL) AS is_logged_in,
          s.device_type,
          s.traffic_source,
          s.page_count,
          s.landing_page,
          s.exit_page,
          s.last_seen_at
        FROM public.analytics_sessions s
        WHERE s.last_seen_at >= v_since
        ORDER BY s.last_seen_at DESC
        LIMIT 8
      ) j
    ),
    'abandoned_carts', (
      SELECT count(*)
      FROM public.analytics_sessions s
      WHERE s.last_seen_at <= v_abandoned_cutoff
        AND s.last_seen_at >= v_abandoned_since
        AND EXISTS (
          SELECT 1 FROM public.analytics_events e
          WHERE e.session_id = s.session_id
            AND (e.event_name IN ('add_to_cart', 'checkout_started') OR (e.event_name = 'cart_updated' AND coalesce(e.metadata->>'action', 'add') = 'add'))
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.analytics_events e
          WHERE e.session_id = s.session_id
            AND e.event_name IN ('order_created', 'order_placed', 'order_form_submitted')
        )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_activity_digest_window(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_activity_digest_window(INTEGER) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 11. RETENTION & CLEANUP HELPER (Never touches orders, customers, or payments)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cleanup_old_analytics(p_retention_days INTEGER DEFAULT 90)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(30, least(730, coalesce(p_retention_days, 90)));
  v_cutoff TIMESTAMPTZ := now() - make_interval(days => v_days);
  v_events_deleted BIGINT := 0;
  v_sessions_deleted BIGINT := 0;
  v_logs_deleted BIGINT := 0;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  DELETE FROM public.analytics_events WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_events_deleted = ROW_COUNT;

  DELETE FROM public.analytics_sessions WHERE last_seen_at < v_cutoff;
  GET DIAGNOSTICS v_sessions_deleted = ROW_COUNT;

  DELETE FROM public.telegram_notifications
  WHERE status IN ('sent', 'skipped') AND created_at < v_cutoff;
  GET DIAGNOSTICS v_logs_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'retention_days', v_days,
    'cutoff', v_cutoff,
    'analytics_events_deleted', v_events_deleted,
    'analytics_sessions_deleted', v_sessions_deleted,
    'telegram_logs_deleted', v_logs_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_old_analytics(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_old_analytics(INTEGER) TO authenticated, service_role;

COMMIT;
