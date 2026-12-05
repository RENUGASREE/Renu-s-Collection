-- ============================================================================
-- MIGRATION 013: Studio Base Designs
-- ============================================================================
-- Purpose:
-- Create the base design system for Studio designs.
-- Base designs are pre-configured jewelry templates that customers can customize.
--
-- Tables Created (2):
-- 1. studio_base_designs - Base design definitions
-- 2. studio_base_design_components - Component assignments per base design
--
-- Dependencies:
-- - studio_base_designs → studio_construction_methods (Migration 012)
-- - studio_base_design_components → studio_base_designs, studio_construction_methods, studio_materials (Migration 011)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_base_designs
-- ============================================================================
CREATE TABLE studio_base_designs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_code VARCHAR(100) UNIQUE NOT NULL,
    design_name VARCHAR(255) NOT NULL,
    description TEXT,
    default_construction_method_id UUID NOT NULL REFERENCES studio_construction_methods(id) ON DELETE RESTRICT,
    base_price NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_base_designs_method ON studio_base_designs(default_construction_method_id);
CREATE INDEX idx_base_designs_active ON studio_base_designs(is_active);

-- ============================================================================
-- 2. studio_base_design_components
-- ============================================================================
CREATE TABLE studio_base_design_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_design_id UUID NOT NULL REFERENCES studio_base_designs(id) ON DELETE CASCADE,
    construction_method_id UUID NOT NULL REFERENCES studio_construction_methods(id) ON DELETE RESTRICT,
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE RESTRICT,
    is_default BOOLEAN NOT NULL DEFAULT false,
    position_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(base_design_id, construction_method_id, material_id)
);

CREATE INDEX idx_base_components_design ON studio_base_design_components(base_design_id);
CREATE INDEX idx_base_components_method ON studio_base_design_components(construction_method_id);
CREATE INDEX idx_base_components_material ON studio_base_design_components(material_id);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_base_designs
BEFORE UPDATE ON studio_base_designs
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_base_design_components
BEFORE UPDATE ON studio_base_design_components
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_base_designs FROM anon;
REVOKE ALL ON studio_base_designs FROM authenticated;

REVOKE ALL ON studio_base_design_components FROM anon;
REVOKE ALL ON studio_base_design_components FROM authenticated;
