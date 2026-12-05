-- ============================================================================
-- MIGRATION 023: Studio schema drift reconciliation (production parity)
-- ============================================================================
-- Purpose:
-- Production's studio schema predates two columns that exist on staging and
-- are required by current server code:
--
-- 1. studio_material_types.display_order — selected by
--    PostgresStudioConfigRepository (admin /config/lookups and the public
--    /studio/config/material-types endpoint). Without it both endpoints
--    return 500, which breaks customer-facing type classification
--    (bead/charm rendering and placement UX).
-- 2. studio_customer_designs.is_favourite — part of the customer-designs
--    schema (migration 016) and the v_studio_customer_designs_customer view
--    (migration 021). Added for parity; harmless if unused.
--
-- Also refreshes v_studio_customer_designs_customer so it exposes
-- is_favourite consistently with migration 021.
--
-- Idempotent: safe to run more than once. No data is deleted or overwritten.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. studio_material_types.display_order
-- ---------------------------------------------------------------------------
ALTER TABLE studio_material_types
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 2. studio_customer_designs.is_favourite
-- ---------------------------------------------------------------------------
ALTER TABLE studio_customer_designs
  ADD COLUMN IF NOT EXISTS is_favourite BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_customer_designs_favourite
  ON studio_customer_designs(is_favourite);

-- ---------------------------------------------------------------------------
-- 3. Refresh customer-safe view to include is_favourite (matches 021 intent)
-- ---------------------------------------------------------------------------
-- DROP + CREATE (not OR REPLACE): staging's view already lists is_favourite
-- mid-select while production's older view lacks it entirely — column order
-- differs, so a plain replace would fail on one of the two databases.
DROP VIEW IF EXISTS v_studio_customer_designs_customer;

CREATE VIEW v_studio_customer_designs_customer AS
SELECT
    id,
    user_id,
    base_design_id,
    design_name,
    description,
    calculated_price,
    is_favourite,
    created_at,
    updated_at
FROM studio_customer_designs;

GRANT SELECT ON v_studio_customer_designs_customer TO authenticated;
