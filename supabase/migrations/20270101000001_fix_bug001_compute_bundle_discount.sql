-- ═══════════════════════════════════════════════════════════
-- QA-Audit V2 — BUG-001 Fix: compute_bundle_discount() qty > 500 overflow
-- Previously clamped v_qty := least(500, p_total_qty) while dividing
-- unclamped p_regular_subtotal by v_qty and subtracting v_best_total
-- (which only priced 500 units), producing massive over-discounts
-- (e.g., ₹41,050 off 1,000 ₹75 books; ₹116,050 off 2,000 books).
-- Fix: when p_total_qty > 500, peel multiples of the lowest unit-cost
-- combo rule until remainder is in [301..500], then run exact bounded DP
-- on the remainder and add peeled pack cost & labels back.
-- ═══════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.compute_bundle_discount(
  p_category_slug TEXT,
  p_edition_type TEXT,
  p_total_qty INTEGER,
  p_regular_subtotal NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_total_qty INTEGER := greatest(0, coalesce(p_total_qty, 0));
  v_dp_cap CONSTANT INTEGER := 500;
  v_dp_target CONSTANT INTEGER := 400;
  v_avg_unit NUMERIC(12,4);
  v_rules JSONB;
  v_best_rule RECORD;
  v_base_packs INTEGER := 0;
  v_base_total NUMERIC(14,2) := 0;
  v_base_label TEXT := NULL;
  v_qty INTEGER;
  v_dp NUMERIC(14,2)[];
  v_choice_qty INTEGER[];
  v_choice_label TEXT[];
  v_i INTEGER;
  v_r JSONB;
  v_rq INTEGER;
  v_rprice NUMERIC(12,2);
  v_rlabel TEXT;
  v_cand NUMERIC(14,2);
  v_rem INTEGER;
  v_counts JSONB := '{}'::jsonb;
  v_parts TEXT[] := ARRAY[]::TEXT[];
  v_k TEXT;
  v_best_total NUMERIC(14,2);
  v_disc NUMERIC(12,2);
BEGIN
  IF v_total_qty < 2 OR coalesce(p_regular_subtotal, 0) <= 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'min_qty', min_qty,
    'combo_price', combo_price,
    'label', label
  ) ORDER BY min_qty DESC, combo_price ASC), '[]'::jsonb)
  INTO v_rules
  FROM public.bundle_pricing_rules
  WHERE category_slug = p_category_slug
    AND (edition_type = p_edition_type OR edition_type = 'any')
    AND is_active = true
    AND min_qty >= 2
    AND min_qty <= v_total_qty;

  IF jsonb_array_length(v_rules) = 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  v_avg_unit := p_regular_subtotal / v_total_qty;
  v_qty := v_total_qty;

  -- For large quantities (> 500), peel multiples of the lowest unit-cost rule
  -- that is strictly cheaper than v_avg_unit, leaving a DP window of <= 500
  -- (and >= 301 for rules with min_qty <= 100) so boundary swaps stay exact.
  IF v_qty > v_dp_cap THEN
    SELECT min_qty, combo_price, label
    INTO v_best_rule
    FROM public.bundle_pricing_rules
    WHERE category_slug = p_category_slug
      AND (edition_type = p_edition_type OR edition_type = 'any')
      AND is_active = true
      AND min_qty >= 2
      AND min_qty <= v_qty
      AND (combo_price / min_qty) < v_avg_unit
    ORDER BY (combo_price / min_qty) ASC, min_qty DESC
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('discount', 0, 'summary', NULL);
    END IF;

    v_base_packs := floor((v_qty - v_dp_target)::numeric / v_best_rule.min_qty)::integer;
    IF v_base_packs < 0 THEN
      v_base_packs := 0;
    END IF;
    -- Ensure remaining quantity always fits inside v_dp_cap
    WHILE (v_qty - v_base_packs * v_best_rule.min_qty) > v_dp_cap LOOP
      v_base_packs := v_base_packs + 1;
    END LOOP;

    v_base_total := v_base_packs * v_best_rule.combo_price;
    v_base_label := v_best_rule.label;
    v_qty := v_qty - v_base_packs * v_best_rule.min_qty;
  END IF;

  v_dp := array_fill(0::numeric(14,2), ARRAY[v_qty + 1]);
  v_choice_qty := array_fill(1::integer, ARRAY[v_qty + 1]);
  v_choice_label := array_fill(NULL::text, ARRAY[v_qty + 1]);

  -- PostgreSQL arrays are 1-indexed: slot (q + 1) stores min cost for q items
  FOR v_i IN 1..v_qty LOOP
    v_dp[v_i + 1] := v_dp[v_i] + v_avg_unit;
    v_choice_qty[v_i + 1] := 1;
    v_choice_label[v_i + 1] := NULL;

    FOR v_r IN SELECT * FROM jsonb_array_elements(v_rules) LOOP
      v_rq := (v_r->>'min_qty')::integer;
      v_rprice := (v_r->>'combo_price')::numeric;
      v_rlabel := v_r->>'label';
      IF v_rq <= v_i THEN
        v_cand := v_dp[v_i - v_rq + 1] + v_rprice;
        IF v_cand < v_dp[v_i + 1] THEN
          v_dp[v_i + 1] := v_cand;
          v_choice_qty[v_i + 1] := v_rq;
          v_choice_label[v_i + 1] := v_rlabel;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  v_best_total := v_base_total + v_dp[v_qty + 1];
  v_disc := least(p_regular_subtotal, round(greatest(0, p_regular_subtotal - v_best_total), 2));
  IF v_disc <= 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  IF v_base_packs > 0 AND v_base_label IS NOT NULL THEN
    v_counts := jsonb_set(v_counts, ARRAY[v_base_label], to_jsonb(v_base_packs));
  END IF;

  v_rem := v_qty;
  WHILE v_rem > 0 LOOP
    v_rq := v_choice_qty[v_rem + 1];
    v_rlabel := v_choice_label[v_rem + 1];
    IF v_rlabel IS NOT NULL THEN
      v_counts := jsonb_set(
        v_counts,
        ARRAY[v_rlabel],
        to_jsonb(coalesce((v_counts->>v_rlabel)::integer, 0) + 1)
      );
    END IF;
    v_rem := v_rem - v_rq;
  END LOOP;

  FOR v_k IN SELECT key FROM jsonb_each(v_counts) ORDER BY key DESC LOOP
    v_parts := array_append(v_parts, (v_counts->>v_k) || '× ' || v_k);
  END LOOP;

  RETURN jsonb_build_object(
    'discount', v_disc,
    'summary', CASE WHEN array_length(v_parts, 1) > 0 THEN array_to_string(v_parts, ' + ') ELSE NULL END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.compute_bundle_discount(TEXT, TEXT, INTEGER, NUMERIC) TO anon, authenticated, service_role;

COMMIT;
