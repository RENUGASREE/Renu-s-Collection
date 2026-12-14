-- ============================================================================
-- Migration 031: Product Customization Variant Reservations
-- ============================================================================
-- Inventory tracking for ordinary Product Catalogue customization selections
-- (e.g. the "Choose Your Charm" multiselect whose options are linked to Studio
-- material variants via variant_sku).
--
-- These tables are reservation STATE headers/items only — they never store
-- stock quantities themselves. All balance mutations go through
-- studio_variant_inventory (on_hand_quantity / reserved_quantity) and every
-- change is audited in studio_inventory_movements, exactly like Studio V2
-- reservations. This avoids a second competing stock counter.
--
-- Lifecycle:
--   reserved  -> order created, payment pending (or COD awaiting fulfilment)
--   allocated -> payment captured successfully (reserved qty unchanged)
--   consumed  -> order shipped/delivered (on_hand AND reserved decreased once)
--   released  -> payment failed / order cancelled / reservation expired
--   expired   -> stale unpaid reservation swept before checkout
--
-- order_id / order_item_id are VARCHAR to match orders.id / order_items.id.

CREATE TABLE IF NOT EXISTS product_customization_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id VARCHAR(64) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'reserved'
        CHECK (status IN ('reserved', 'allocated', 'consumed', 'released', 'expired')),
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pc_reservations_order ON product_customization_reservations (order_id);
CREATE INDEX IF NOT EXISTS idx_pc_reservations_status_expiry
    ON product_customization_reservations (status, expires_at)
    WHERE status = 'reserved';

CREATE TABLE IF NOT EXISTS product_customization_reservation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL
        REFERENCES product_customization_reservations(id) ON DELETE CASCADE,
    order_item_id VARCHAR(64),
    variant_id UUID NOT NULL,
    variant_sku VARCHAR(120),
    unit_id UUID NOT NULL,
    quantity NUMERIC NOT NULL CHECK (quantity > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'reserved'
        CHECK (status IN ('reserved', 'allocated', 'consumed', 'released')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pc_reservation_items_res ON product_customization_reservation_items (reservation_id);
CREATE INDEX IF NOT EXISTS idx_pc_reservation_items_variant ON product_customization_reservation_items (variant_id);
CREATE INDEX IF NOT EXISTS idx_pc_reservation_items_order_item ON product_customization_reservation_items (order_item_id);
