-- ============================================================================
-- MIGRATION 022: Studio selection policy + variant low-stock threshold
-- ============================================================================
-- Purpose:
-- 1. studio_construction_materials.selection_policy — per-requirement customer
--    selection behaviour:
--      'customer_selects' — customer picks an individual variant (default).
--      'seller_random'    — customer cannot pick; the seller/system allocates
--                           the actual variant from eligible stock at
--                           fulfillment (existing assortment + fulfill flow).
-- 2. studio_material_variants.low_stock_threshold — authoritative numeric
--    low-stock threshold (available = on_hand - reserved). Backfilled from
--    variant_attributes->>'lowStockThreshold' where present; the JSON
--    attribute is kept for backward compatibility but is no longer the
--    source of truth.
--
-- Idempotent: safe to run more than once.
-- No data is deleted or overwritten except the one-time backfill below,
-- which only fills NULL thresholds.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Selection policy on construction material requirements
-- ---------------------------------------------------------------------------
ALTER TABLE studio_construction_materials
  ADD COLUMN IF NOT EXISTS selection_policy VARCHAR(30) NOT NULL DEFAULT 'customer_selects';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_selection_policy_valid'
  ) THEN
    ALTER TABLE studio_construction_materials
      ADD CONSTRAINT chk_selection_policy_valid
      CHECK (selection_policy IN ('customer_selects', 'seller_random'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_construction_materials_policy
  ON studio_construction_materials(selection_policy);

-- ---------------------------------------------------------------------------
-- 2. Authoritative low-stock threshold on variants
-- ---------------------------------------------------------------------------
ALTER TABLE studio_material_variants
  ADD COLUMN IF NOT EXISTS low_stock_threshold NUMERIC(12,6);

ALTER TABLE studio_material_variants
  DROP CONSTRAINT IF EXISTS chk_variant_low_stock_nonneg;

ALTER TABLE studio_material_variants
  ADD CONSTRAINT chk_variant_low_stock_nonneg
  CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0);

-- One-time backfill from the legacy JSON attribute (only where the column
-- is still NULL so re-runs never overwrite admin-edited values).
UPDATE studio_material_variants
SET low_stock_threshold = NULLIF(variant_attributes->>'lowStockThreshold', '')::numeric
WHERE low_stock_threshold IS NULL
  AND variant_attributes ? 'lowStockThreshold'
  AND variant_attributes->>'lowStockThreshold' ~ '^-?[0-9]+(\.[0-9]+)?$';

-- Verification
SELECT 'studio_construction_materials.selection_policy' AS item,
       count(*) FILTER (WHERE selection_policy = 'seller_random') AS seller_random,
       count(*) AS total
FROM studio_construction_materials;

SELECT 'studio_material_variants.low_stock_threshold' AS item,
       count(*) FILTER (WHERE low_stock_threshold IS NOT NULL) AS with_threshold,
       count(*) AS total
FROM studio_material_variants;
