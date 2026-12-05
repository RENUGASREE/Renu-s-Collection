-- ============================================================================
-- MIGRATION 011: Studio Material Library
-- ============================================================================
-- Purpose:
-- Create the shared material system for Studio designs.
-- These tables depend on configuration tables from Migration 010.
--
-- Tables Created (3):
-- 1. studio_materials - Shared material catalog
-- 2. studio_material_variants - Material variants with attributes
-- 3. studio_variant_inventory - Inventory tracking per variant
--
-- Dependencies:
-- - studio_materials → studio_material_types, studio_measurement_units (Migration 010)
-- - studio_material_variants → studio_materials
-- - studio_variant_inventory → studio_material_variants, studio_measurement_units
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- - Purchase costs hidden from customer-facing views (created in later migration)
-- ============================================================================

-- ============================================================================
-- 1. studio_materials
-- ============================================================================
CREATE TABLE studio_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_type_id UUID NOT NULL REFERENCES studio_material_types(id) ON DELETE RESTRICT,
    material_code VARCHAR(100) UNIQUE NOT NULL,
    material_name VARCHAR(255) NOT NULL,
    description TEXT,
    base_selling_rate NUMERIC(10,2) NOT NULL DEFAULT 0,
    purchase_cost NUMERIC(10,2),
    purchase_cost_modifier NUMERIC(10,2),
    internal_labour_cost NUMERIC(10,2),
    base_unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_materials_type ON studio_materials(material_type_id);
CREATE INDEX idx_materials_unit ON studio_materials(base_unit_id);
CREATE INDEX idx_materials_active ON studio_materials(is_active);

-- ============================================================================
-- 2. studio_material_variants
-- ============================================================================
CREATE TABLE studio_material_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE RESTRICT,
    variant_sku VARCHAR(100) UNIQUE,
    variant_name VARCHAR(255),
    variant_attributes JSONB,
    selling_rate_modifier NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_variants_material ON studio_material_variants(material_id);
CREATE INDEX idx_variants_active ON studio_material_variants(is_active);
CREATE INDEX idx_variants_sku ON studio_material_variants(variant_sku) WHERE variant_sku IS NOT NULL;

-- ============================================================================
-- 3. studio_variant_inventory
-- ============================================================================
CREATE TABLE studio_variant_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID NOT NULL REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    on_hand_quantity NUMERIC(12,6) NOT NULL DEFAULT 0,
    reserved_quantity NUMERIC(12,6) NOT NULL DEFAULT 0,
    last_restocked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(variant_id, unit_id)
);

CREATE INDEX idx_inventory_variant ON studio_variant_inventory(variant_id);
CREATE INDEX idx_inventory_unit ON studio_variant_inventory(unit_id);

-- Check constraint to ensure quantities are valid
ALTER TABLE studio_variant_inventory
ADD CONSTRAINT chk_inventory_quantities_valid
CHECK (
    on_hand_quantity >= 0 AND
    reserved_quantity >= 0 AND
    reserved_quantity <= on_hand_quantity
);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_materials
BEFORE UPDATE ON studio_materials
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_material_variants
BEFORE UPDATE ON studio_material_variants
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_variant_inventory
BEFORE UPDATE ON studio_variant_inventory
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_materials FROM anon;
REVOKE ALL ON studio_materials FROM authenticated;

REVOKE ALL ON studio_material_variants FROM anon;
REVOKE ALL ON studio_material_variants FROM authenticated;

REVOKE ALL ON studio_variant_inventory FROM anon;
REVOKE ALL ON studio_variant_inventory FROM authenticated;
