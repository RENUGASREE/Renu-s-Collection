-- ============================================================================
-- Migration 035: expose material finish on the customer-safe materials view
-- ============================================================================
--
-- `finish` (added in migration 033) is customer-facing metadata — it drives
-- per-charm jump-ring finish matching in the Studio designer. The
-- customer-safe view predates the column, so add it (appended last, since
-- CREATE OR REPLACE VIEW cannot reorder existing columns).
--
-- Idempotent: safe to run on both prod and staging.

BEGIN;

DROP VIEW IF EXISTS v_studio_materials_customer;

CREATE VIEW v_studio_materials_customer AS
SELECT
    id,
    material_type_id,
    material_code,
    material_name,
    description,
    base_selling_rate,
    base_unit_id,
    is_active,
    created_at,
    updated_at,
    finish
FROM studio_materials
WHERE is_active = true;

GRANT SELECT ON v_studio_materials_customer TO authenticated;

COMMIT;
