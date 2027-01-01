-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — QA-Audit V2 Fix: BUG-058 (DB Hygiene, Indexes & Guards)
--
-- Non-breaking maintenance migration:
--   1. Adds missing FK / hot-filter indexes (IF NOT EXISTS).
--   2. Escapes LIKE wildcards ('\', '%', '_') in is_storage_path_referenced().
--   3. Adds minimum-1-active-owner guard to admin_manage_allowlist().
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Missing FK & hot-filter indexes ──
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_variation_id ON public.order_items (product_variation_id) WHERE product_variation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_age_group_id ON public.order_items (age_group_id) WHERE age_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bp_tx_order_id ON public.bee_points_transactions (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_product_variations_age_group_id ON public.product_variations (age_group_id) WHERE age_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_product_images_variation_id ON public.product_images (variation_id) WHERE variation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_coupon_code ON public.orders (upper(coupon_code)) WHERE coupon_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders (order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_adj_order_ref ON public.inventory_adjustments (order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_automation_logs_rule_key ON public.automation_logs (rule_key);
CREATE INDEX IF NOT EXISTS idx_telegram_notifs_related_user ON public.telegram_notifications (related_user_id) WHERE related_user_id IS NOT NULL;

-- ── 2. Escape LIKE wildcards in is_storage_path_referenced() ──
CREATE OR REPLACE FUNCTION public.is_storage_path_referenced(p_bucket text, p_path text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_path TEXT := trim(coalesce(p_path, ''));
  v_base_path TEXT;
  v_path_like TEXT;
  v_base_like TEXT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_path = '' THEN
    RETURN false;
  END IF;

  v_base_path := regexp_replace(v_path, '_thumb(\.[^./]+)$', '\1');
  v_path_like := replace(replace(replace(v_path, '\', '\\'), '%', '\%'), '_', '\_');
  v_base_like := replace(replace(replace(v_base_path, '\', '\\'), '%', '\%'), '_', '\_');

  RETURN (
    EXISTS (
      SELECT 1 FROM public.products
      WHERE default_image_path IN (v_path, v_base_path)
         OR default_image_url LIKE '%' || v_path_like ESCAPE '\'
         OR default_thumbnail_url LIKE '%' || v_path_like ESCAPE '\'
    )
    OR EXISTS (
      SELECT 1 FROM public.product_images
      WHERE storage_bucket = coalesce(nullif(trim(p_bucket), ''), 'product-images')
        AND (storage_path IN (v_path, v_base_path) OR thumbnail_path IN (v_path, v_base_path))
    )
    OR EXISTS (SELECT 1 FROM public.product_included_items WHERE image_path IN (v_path, v_base_path))
    OR EXISTS (
      SELECT 1 FROM public.product_categories
      WHERE banner_path IN (v_path, v_base_path) OR thumbnail_path IN (v_path, v_base_path)
    )
    OR EXISTS (
      SELECT 1 FROM public.site_content
      WHERE image_path IN (v_path, v_base_path)
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(coalesce(gallery, '[]'::jsonb)) elem
          WHERE elem->>'path' IN (v_path, v_base_path) OR elem->>'thumbnail_path' IN (v_path, v_base_path)
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.order_items
      WHERE selected_image_url IS NOT NULL
        AND (
          selected_image_url LIKE '%' || v_path_like || '%' ESCAPE '\'
          OR selected_image_url LIKE '%' || v_base_like || '%' ESCAPE '\'
        )
    )
  );
END;
$function$;

-- ── 3. Min-1-active-owner guard in admin_manage_allowlist() ──
CREATE OR REPLACE FUNCTION public.admin_manage_allowlist(
  p_action text,
  p_email text,
  p_role text DEFAULT 'admin'::text,
  p_display_name text DEFAULT NULL::text,
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_target TEXT := lower(trim(coalesce(p_email, '')));
  v_other_owners INTEGER := 0;
BEGIN
  IF NOT public.is_hbl_owner() THEN
    RAISE EXCEPTION 'Only store owners can manage admin accounts.';
  END IF;

  IF v_target = '' OR position('@' in v_target) = 0 THEN
    RAISE EXCEPTION 'Please provide a valid email address.';
  END IF;

  IF p_action = 'upsert' THEN
    IF p_role NOT IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Invalid role. Must be owner or admin.';
    END IF;
    IF v_target = v_caller AND (NOT coalesce(p_is_active, true) OR p_role <> 'owner') THEN
      RAISE EXCEPTION 'You cannot deactivate or downgrade your own owner account.';
    END IF;

    IF NOT coalesce(p_is_active, true) OR p_role <> 'owner' THEN
      SELECT count(*)::integer INTO v_other_owners
      FROM public.admin_allowlist
      WHERE role = 'owner' AND is_active = true AND lower(email) <> v_target;
      IF v_other_owners = 0 THEN
        RAISE EXCEPTION 'Cannot remove or downgrade the last active store owner.';
      END IF;
    END IF;

    INSERT INTO public.admin_allowlist (email, role, display_name, is_active)
    VALUES (v_target, p_role, nullif(trim(coalesce(p_display_name, '')), ''), coalesce(p_is_active, true))
    ON CONFLICT (email) DO UPDATE SET
      role = EXCLUDED.role,
      display_name = coalesce(EXCLUDED.display_name, public.admin_allowlist.display_name),
      is_active = EXCLUDED.is_active,
      updated_at = now();

    RETURN jsonb_build_object('ok', true, 'action', 'upsert', 'email', v_target);

  ELSIF p_action = 'remove' THEN
    IF v_target = v_caller THEN
      RAISE EXCEPTION 'You cannot remove your own owner account.';
    END IF;
    SELECT count(*)::integer INTO v_other_owners
    FROM public.admin_allowlist
    WHERE role = 'owner' AND is_active = true AND lower(email) <> v_target;
    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'Cannot remove the last active store owner.';
    END IF;
    DELETE FROM public.admin_allowlist WHERE lower(email) = v_target;
    RETURN jsonb_build_object('ok', true, 'action', 'remove', 'email', v_target);
  ELSE
    RAISE EXCEPTION 'Unsupported action: %', p_action;
  END IF;
END;
$function$;

COMMIT;
