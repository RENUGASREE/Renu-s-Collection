-- ============================================================================
-- MIGRATION 019: Studio Inventory Movements
-- ============================================================================
-- Purpose:
-- Create the inventory movement audit trail for Studio designs.
-- Inventory movements track all changes to material inventory (restocks, reservations, consumption).
--
-- Tables Created (1):
-- 1. studio_inventory_movements - Inventory movement records
--
-- Dependencies:
-- - studio_inventory_movements → studio_material_variants (Migration 011), studio_measurement_units (Migration 010), studio_reservation_items (Migration 017)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_inventory_movements
-- ============================================================================
CREATE TABLE studio_inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID NOT NULL REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    reservation_item_id UUID REFERENCES studio_reservation_items(id) ON DELETE SET NULL,
    movement_type VARCHAR(50) NOT NULL,
    quantity_change NUMERIC(12,6) NOT NULL,
    balance_before NUMERIC(12,6) NOT NULL,
    balance_after NUMERIC(12,6) NOT NULL,
    reference_type VARCHAR(50),
    reference_id UUID,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inventory_movements_variant ON studio_inventory_movements(variant_id);
CREATE INDEX idx_inventory_movements_unit ON studio_inventory_movements(unit_id);
CREATE INDEX idx_inventory_movements_reservation ON studio_inventory_movements(reservation_item_id);
CREATE INDEX idx_inventory_movements_type ON studio_inventory_movements(movement_type);
CREATE INDEX idx_inventory_movements_created ON studio_inventory_movements(created_at DESC);

-- Check constraint for valid movement types
ALTER TABLE studio_inventory_movements
ADD CONSTRAINT chk_movement_type_valid
CHECK (movement_type IN ('restock', 'reserve', 'release', 'consume', 'adjustment', 'return'));

-- Check constraint to ensure balance consistency
ALTER TABLE studio_inventory_movements
ADD CONSTRAINT chk_balance_consistency
CHECK (balance_after = balance_before + quantity_change);

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_inventory_movements FROM anon;
REVOKE ALL ON studio_inventory_movements FROM authenticated;
