-- ============================================================================
-- MIGRATION 009: Remove Legacy Studio Tables
-- ============================================================================
-- Purpose:
-- Remove all existing legacy Studio tables to prepare for the new Studio rebuild.
--
-- Safety:
-- - Uses DROP TABLE ... RESTRICT (never CASCADE)
-- - Respects foreign-key dependency order
-- - Preserves shared application tables (users, products, orders, carts, order_items)
-- - Preserves set_updated_at_timestamp() function
-- - Preserves orders.studio_reservation_id column
-- - Does not modify authentication, checkout, payment, or Product Catalogue
--
-- Tables to Drop (13 existing tables from preflight):
-- 1. studio_design_orders (has FK to studio_assembly_structures)
-- 2. studio_assembly_structures
-- 3. studio_material_links
-- 4. studio_material_variants (93 records)
-- 5. studio_reservation_items
-- 6. studio_subcategory_methods (2 records)
-- 7. component_types (8 records)
-- 8. customization_configs (2 records)
-- 9. making_charges (2 records)
-- 10. saved_designs
-- 11. design_templates
-- 12. design_rules
-- 13. jewellery_types
--
-- Note: studio_materials and studio_reservations do NOT exist (already absent)
-- ============================================================================

-- Step 1: Drop legacy trigger on studio_material_variants
DROP TRIGGER IF EXISTS trg_set_updated_at_studio_material_variants ON studio_material_variants;

-- Step 2: Drop tables in dependency order (child tables first)

-- Drop studio_design_orders first (has FK to studio_assembly_structures)
DROP TABLE IF EXISTS studio_design_orders RESTRICT;

-- Drop studio_assembly_structures (parent of studio_design_orders)
DROP TABLE IF EXISTS studio_assembly_structures RESTRICT;

-- Drop studio_material_links (independent)
DROP TABLE IF EXISTS studio_material_links RESTRICT;

-- Drop child tables that may have dependencies
DROP TABLE IF EXISTS studio_reservation_items RESTRICT;
DROP TABLE IF EXISTS studio_material_variants RESTRICT;

-- Drop remaining parent tables
DROP TABLE IF EXISTS studio_subcategory_methods RESTRICT;
DROP TABLE IF EXISTS saved_designs RESTRICT;
DROP TABLE IF EXISTS design_templates RESTRICT;
DROP TABLE IF EXISTS design_rules RESTRICT;
DROP TABLE IF EXISTS making_charges RESTRICT;
DROP TABLE IF EXISTS customization_configs RESTRICT;
DROP TABLE IF EXISTS jewellery_types RESTRICT;
DROP TABLE IF EXISTS component_types RESTRICT;
