-- ============================================================================
-- MIGRATION 012: Studio Construction Methods
-- ============================================================================
-- Purpose:
-- Create the construction method system for Studio designs.
-- These tables define how materials are assembled into jewelry pieces.
--
-- Tables Created (2):
-- 1. studio_construction_methods - Construction method definitions
-- 2. studio_construction_materials - Material requirements per construction method
--
-- Dependencies:
-- - studio_construction_methods → studio_component_roles (Migration 010)
-- - studio_construction_materials → studio_construction_methods, studio_materials (Migration 011)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_construction_methods
-- ============================================================================
CREATE TABLE studio_construction_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    method_code VARCHAR(100) UNIQUE NOT NULL,
    method_name VARCHAR(255) NOT NULL,
    description TEXT,
    component_role_id UUID NOT NULL REFERENCES studio_component_roles(id) ON DELETE RESTRICT,
    base_labour_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_construction_role ON studio_construction_methods(component_role_id);
CREATE INDEX idx_construction_active ON studio_construction_methods(is_active);

-- ============================================================================
-- 2. studio_construction_materials
-- ============================================================================
CREATE TABLE studio_construction_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    construction_method_id UUID NOT NULL REFERENCES studio_construction_methods(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE RESTRICT,
    required_quantity NUMERIC(12,6) NOT NULL DEFAULT 1,
    unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    is_optional BOOLEAN NOT NULL DEFAULT false,
    position_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(construction_method_id, material_id)
);

CREATE INDEX idx_construction_materials_method ON studio_construction_materials(construction_method_id);
CREATE INDEX idx_construction_materials_material ON studio_construction_materials(material_id);
CREATE INDEX idx_construction_materials_unit ON studio_construction_materials(unit_id);

-- Check constraint to ensure required_quantity is positive
ALTER TABLE studio_construction_materials
ADD CONSTRAINT chk_required_quantity_positive
CHECK (required_quantity > 0);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_construction_methods
BEFORE UPDATE ON studio_construction_methods
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_construction_materials
BEFORE UPDATE ON studio_construction_materials
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_construction_methods FROM anon;
REVOKE ALL ON studio_construction_methods FROM authenticated;

REVOKE ALL ON studio_construction_materials FROM anon;
REVOKE ALL ON studio_construction_materials FROM authenticated;
