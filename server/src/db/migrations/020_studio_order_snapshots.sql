-- ============================================================================
-- MIGRATION 020: Studio Order Snapshots
-- ============================================================================
-- Purpose:
-- Create the order snapshot system for Studio designs.
-- Order snapshots capture the complete design state at order placement for historical records.
--
-- Tables Created (2):
-- 1. studio_order_snapshots - Order snapshot headers
-- 2. studio_order_snapshot_materials - Material selections per snapshot
--
-- Dependencies:
-- - studio_order_snapshots → orders (existing), studio_customer_designs (Migration 016)
-- - studio_order_snapshot_materials → studio_order_snapshots, studio_material_variants (Migration 011), studio_measurement_units (Migration 010)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_order_snapshots
-- ============================================================================
CREATE TABLE studio_order_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    customer_design_id UUID REFERENCES studio_customer_designs(id) ON DELETE SET NULL,
    design_name VARCHAR(255) NOT NULL,
    design_description TEXT,
    calculated_price NUMERIC(10,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_snapshots_order ON studio_order_snapshots(order_id);
CREATE INDEX idx_order_snapshots_design ON studio_order_snapshots(customer_design_id);

-- ============================================================================
-- 2. studio_order_snapshot_materials
-- ============================================================================
CREATE TABLE studio_order_snapshot_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_snapshot_id UUID NOT NULL REFERENCES studio_order_snapshots(id) ON DELETE CASCADE,
    construction_method_id UUID NOT NULL REFERENCES studio_construction_methods(id) ON DELETE RESTRICT,
    variant_id UUID NOT NULL REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    variant_snapshot JSONB,
    quantity NUMERIC(12,6) NOT NULL DEFAULT 1,
    unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    unit_price NUMERIC(10,2) NOT NULL DEFAULT 0,
    position_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_snapshot_materials_snapshot ON studio_order_snapshot_materials(order_snapshot_id);
CREATE INDEX idx_order_snapshot_materials_variant ON studio_order_snapshot_materials(variant_id);

-- Check constraint to ensure quantity is positive
ALTER TABLE studio_order_snapshot_materials
ADD CONSTRAINT chk_snapshot_material_quantity_positive
CHECK (quantity > 0);

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_order_snapshots FROM anon;
REVOKE ALL ON studio_order_snapshots FROM authenticated;

REVOKE ALL ON studio_order_snapshot_materials FROM anon;
REVOKE ALL ON studio_order_snapshot_materials FROM authenticated;
