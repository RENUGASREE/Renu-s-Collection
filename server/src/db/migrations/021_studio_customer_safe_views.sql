-- ============================================================================
-- MIGRATION 021: Studio Customer-Safe Views
-- ============================================================================
-- Purpose:
-- Create customer-safe views that hide sensitive business data (purchase costs,
-- inventory levels, internal pricing) while exposing customer-facing information.
--
-- Views Created (4):
-- 1. v_studio_materials_customer - Customer-safe materials view
-- 2. v_studio_base_designs_customer - Customer-safe base designs view
-- 3. v_studio_customer_designs_customer - Customer-safe customer designs view
-- 4. v_studio_design_media_customer - Customer-safe media view
--
-- Security:
-- - Views exclude purchase_cost, purchase_cost_modifier, internal_labour_cost
-- - Views exclude inventory quantities and reservation details
-- - Views expose only selling prices and public information
-- - Grant SELECT to authenticated role for customer access
-- ============================================================================

-- ============================================================================
-- 1. v_studio_materials_customer
-- ============================================================================
CREATE OR REPLACE VIEW v_studio_materials_customer AS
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
    updated_at
FROM studio_materials
WHERE is_active = true;

-- ============================================================================
-- 2. v_studio_base_designs_customer
-- ============================================================================
CREATE OR REPLACE VIEW v_studio_base_designs_customer AS
SELECT
    id,
    design_code,
    design_name,
    description,
    default_construction_method_id,
    base_price,
    is_active,
    created_at,
    updated_at
FROM studio_base_designs
WHERE is_active = true;

-- ============================================================================
-- 3. v_studio_customer_designs_customer
-- ============================================================================
CREATE OR REPLACE VIEW v_studio_customer_designs_customer AS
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

-- ============================================================================
-- 4. v_studio_design_media_customer
-- ============================================================================
CREATE OR REPLACE VIEW v_studio_design_media_customer AS
SELECT
    m.id,
    m.media_type_id,
    m.storage_path,
    m.storage_url,
    m.alt_text,
    m.width,
    m.height,
    m.is_primary,
    m.created_at,
    m.updated_at,
    bm.material_id,
    dd.base_design_id,
    dd.customer_design_id,
    bm.display_order as material_display_order,
    dd.display_order as design_display_order
FROM studio_media m
LEFT JOIN studio_material_media bm ON bm.media_id = m.id
LEFT JOIN studio_design_media dd ON dd.media_id = m.id;

-- ============================================================================
-- Grant SELECT to authenticated role for customer access
-- ============================================================================
GRANT SELECT ON v_studio_materials_customer TO authenticated;
GRANT SELECT ON v_studio_base_designs_customer TO authenticated;
GRANT SELECT ON v_studio_customer_designs_customer TO authenticated;
GRANT SELECT ON v_studio_design_media_customer TO authenticated;
