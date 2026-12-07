-- ============================================================================
-- Migration 029: Drop legacy JSONB columns replaced by migration 028
-- ============================================================================
--
-- IMPORTANT: apply ONLY after the code that stops reading/writing these
-- columns is deployed. All data now lives in:
--   - customization_fields / customization_field_options
--   - studio_variant_attributes
--   - typed columns on studio_construction_methods / studio_base_designs /
--     studio_pricing_rule_conditions
--   - product_media
--
-- Idempotent: safe to run on both prod and staging.

BEGIN;

ALTER TABLE categories DROP COLUMN IF EXISTS customization_fields;
ALTER TABLE products DROP COLUMN IF EXISTS media;
ALTER TABLE studio_material_variants DROP COLUMN IF EXISTS variant_attributes;
ALTER TABLE studio_construction_methods DROP COLUMN IF EXISTS assembly_config;
ALTER TABLE studio_base_designs DROP COLUMN IF EXISTS assembly_config;
ALTER TABLE studio_pricing_rule_conditions DROP COLUMN IF EXISTS condition_value;

COMMIT;
