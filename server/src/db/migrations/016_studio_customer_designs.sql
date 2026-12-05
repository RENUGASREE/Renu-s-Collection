-- ============================================================================
-- MIGRATION 016: Studio Customer Designs
-- ============================================================================
-- Purpose:
-- Create the customer design system for Studio designs.
-- Customer designs are user-created designs based on base designs or from scratch.
--
-- Tables Created (2):
-- 1. studio_customer_designs - Customer design definitions
-- 2. studio_customer_design_materials - Material selections per customer design
--
-- Dependencies:
-- - studio_customer_designs → users (existing), studio_base_designs (Migration 013)
-- - studio_customer_design_materials → studio_customer_designs, studio_material_variants (Migration 011)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_customer_designs
-- ============================================================================
CREATE TABLE studio_customer_designs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    base_design_id UUID REFERENCES studio_base_designs(id) ON DELETE SET NULL,
    design_name VARCHAR(255) NOT NULL,
    description TEXT,
    calculated_price NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_favourite BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customer_designs_user ON studio_customer_designs(user_id);
CREATE INDEX idx_customer_designs_base ON studio_customer_designs(base_design_id);
CREATE INDEX idx_customer_designs_favourite ON studio_customer_designs(is_favourite);

-- ============================================================================
-- 2. studio_customer_design_materials
-- ============================================================================
CREATE TABLE studio_customer_design_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_design_id UUID NOT NULL REFERENCES studio_customer_designs(id) ON DELETE CASCADE,
    construction_method_id UUID NOT NULL REFERENCES studio_construction_methods(id) ON DELETE RESTRICT,
    variant_id UUID NOT NULL REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    quantity NUMERIC(12,6) NOT NULL DEFAULT 1,
    position_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(customer_design_id, construction_method_id, variant_id)
);

CREATE INDEX idx_customer_materials_design ON studio_customer_design_materials(customer_design_id);
CREATE INDEX idx_customer_materials_method ON studio_customer_design_materials(construction_method_id);
CREATE INDEX idx_customer_materials_variant ON studio_customer_design_materials(variant_id);

-- Check constraint to ensure quantity is positive
ALTER TABLE studio_customer_design_materials
ADD CONSTRAINT chk_customer_material_quantity_positive
CHECK (quantity > 0);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_customer_designs
BEFORE UPDATE ON studio_customer_designs
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_customer_design_materials
BEFORE UPDATE ON studio_customer_design_materials
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_customer_designs FROM anon;
REVOKE ALL ON studio_customer_designs FROM authenticated;

REVOKE ALL ON studio_customer_design_materials FROM anon;
REVOKE ALL ON studio_customer_design_materials FROM authenticated;
