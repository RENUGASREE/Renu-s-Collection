-- ============================================================================
-- MIGRATION 017: Studio Reservations
-- ============================================================================
-- Purpose:
-- Create the reservation system for Studio designs.
-- Reservations hold inventory for customer designs during checkout.
--
-- Tables Created (2):
-- 1. studio_reservations - Reservation headers
-- 2. studio_reservation_items - Material reservations per item
--
-- Dependencies:
-- - studio_reservations → users (existing), studio_customer_designs (Migration 016)
-- - studio_reservation_items → studio_reservations, studio_material_variants (Migration 011), studio_measurement_units (Migration 010)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_reservations
-- ============================================================================
CREATE TABLE studio_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    customer_design_id UUID NOT NULL REFERENCES studio_customer_designs(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    reservation_status VARCHAR(50) NOT NULL DEFAULT 'reserved',
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reservations_user ON studio_reservations(user_id);
CREATE INDEX idx_reservations_design ON studio_reservations(customer_design_id);
CREATE INDEX idx_reservations_order ON studio_reservations(order_id);
CREATE INDEX idx_reservations_status ON studio_reservations(reservation_status);
CREATE INDEX idx_reservations_expires ON studio_reservations(expires_at) WHERE expires_at IS NOT NULL;

-- Check constraint for valid reservation statuses
ALTER TABLE studio_reservations
ADD CONSTRAINT chk_reservation_status_valid
CHECK (reservation_status IN ('reserved', 'allocated', 'released', 'consumed', 'expired'));

-- ============================================================================
-- 2. studio_reservation_items
-- ============================================================================
CREATE TABLE studio_reservation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES studio_reservations(id) ON DELETE CASCADE,
    variant_id UUID NOT NULL REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    unit_id UUID NOT NULL REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    quantity NUMERIC(12,6) NOT NULL DEFAULT 1,
    item_status VARCHAR(50) NOT NULL DEFAULT 'reserved',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(reservation_id, variant_id, unit_id)
);

CREATE INDEX idx_reservation_items_reservation ON studio_reservation_items(reservation_id);
CREATE INDEX idx_reservation_items_variant ON studio_reservation_items(variant_id);
CREATE INDEX idx_reservation_items_status ON studio_reservation_items(item_status);

-- Check constraint to ensure quantity is positive
ALTER TABLE studio_reservation_items
ADD CONSTRAINT chk_reservation_item_quantity_positive
CHECK (quantity > 0);

-- Check constraint for valid item statuses
ALTER TABLE studio_reservation_items
ADD CONSTRAINT chk_reservation_item_status_valid
CHECK (item_status IN ('reserved', 'allocated', 'released', 'consumed'));

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_reservations
BEFORE UPDATE ON studio_reservations
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_reservation_items
BEFORE UPDATE ON studio_reservation_items
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_reservations FROM anon;
REVOKE ALL ON studio_reservations FROM authenticated;

REVOKE ALL ON studio_reservation_items FROM anon;
REVOKE ALL ON studio_reservation_items FROM authenticated;
