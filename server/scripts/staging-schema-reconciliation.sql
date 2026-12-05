-- ============================================================================
-- ONE-TIME staging schema reconciliation (project nazwamqrniywcnnhhhcf)
-- Idempotent | single transaction | no CASCADE | aborts cleanly on any error
-- ============================================================================
BEGIN;

-- --------------------------------------------------------------------------
-- PRECONDITION GUARDS
-- --------------------------------------------------------------------------
-- Base-design tables must be empty (guard against data loss on drop/recreate)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM studio_base_designs LIMIT 1)
     OR EXISTS (SELECT 1 FROM studio_base_design_components LIMIT 1) THEN
    RAISE EXCEPTION 'studio_base_designs/components contain rows - aborting';
  END IF;
END $$;

-- ============================================================================
-- 1) studio_reservations — add V2 columns
-- ============================================================================
ALTER TABLE studio_reservations
  ADD COLUMN IF NOT EXISTS reservation_type VARCHAR(50) NOT NULL DEFAULT 'checkout',
  ADD COLUMN IF NOT EXISTS payment_processing_started_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'studio_reservations'::regclass
      AND conname = 'chk_reservation_type_valid'
  ) THEN
    ALTER TABLE studio_reservations
      ADD CONSTRAINT chk_reservation_type_valid
      CHECK (reservation_type IN ('checkout','order'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reservations_type
  ON studio_reservations(reservation_type);

-- ============================================================================
-- 2) studio_inventory_movements — add V2 audit columns, fix reference_id
-- ============================================================================
ALTER TABLE studio_inventory_movements
  ADD COLUMN IF NOT EXISTS operation_id UUID,
  ADD COLUMN IF NOT EXISTS sequence_number INTEGER,
  ADD COLUMN IF NOT EXISTS movement_key VARCHAR(200),
  ADD COLUMN IF NOT EXISTS balance_type VARCHAR(20);

-- Precondition: cannot backfill NOT NULL columns if rows already exist
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM studio_inventory_movements
    WHERE operation_id IS NULL OR sequence_number IS NULL
       OR movement_key IS NULL OR balance_type IS NULL
  ) THEN
    RAISE EXCEPTION 'studio_inventory_movements has rows that cannot be backfilled - aborting';
  END IF;
END $$;

ALTER TABLE studio_inventory_movements ALTER COLUMN operation_id SET NOT NULL;
ALTER TABLE studio_inventory_movements ALTER COLUMN sequence_number SET NOT NULL;
ALTER TABLE studio_inventory_movements ALTER COLUMN movement_key SET NOT NULL;
ALTER TABLE studio_inventory_movements ALTER COLUMN balance_type SET NOT NULL;

-- reference_id must hold polymorphic non-UUID ids (orders/users are VARCHAR)
ALTER TABLE studio_inventory_movements
  ALTER COLUMN reference_id TYPE VARCHAR(100)
  USING reference_id::text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_movements_movement_key
  ON studio_inventory_movements(movement_key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_movements_operation_seq
  ON studio_inventory_movements(operation_id, sequence_number);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_operation
  ON studio_inventory_movements(operation_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'studio_inventory_movements'::regclass
      AND conname = 'chk_balance_type_valid'
  ) THEN
    ALTER TABLE studio_inventory_movements
      ADD CONSTRAINT chk_balance_type_valid
      CHECK (balance_type IN ('on_hand','reserved'));
  END IF;
END $$;

-- ============================================================================
-- 3) studio_construction_methods — base_labour_cost -> internal_labour_cost
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='studio_construction_methods'
      AND column_name='base_labour_cost'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='studio_construction_methods'
      AND column_name='internal_labour_cost'
  ) THEN
    ALTER TABLE studio_construction_methods
      RENAME COLUMN base_labour_cost TO internal_labour_cost;
  END IF;
END $$;

-- ============================================================================
-- 4) Base designs — rebuild in V2 shape
-- ============================================================================
-- 4a. Drop dependent view (references columns being removed)
DROP VIEW IF EXISTS v_studio_base_designs_customer;

-- 4b. Drop inbound FKs (definitions preserved, recreated in step 4f)
ALTER TABLE studio_customer_designs
  DROP CONSTRAINT IF EXISTS studio_customer_designs_base_design_id_fkey;
ALTER TABLE studio_design_media
  DROP CONSTRAINT IF EXISTS studio_design_media_base_design_id_fkey;

-- 4c. Drop tables (components first — it FKs to base_designs)
DROP TABLE IF EXISTS studio_base_design_components;
DROP TABLE IF EXISTS studio_base_designs;

-- 4d. Recreate studio_base_designs (repo shape + non-negative CHECKs)
CREATE TABLE studio_base_designs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_code VARCHAR(100) UNIQUE NOT NULL,
    design_name VARCHAR(255) NOT NULL,
    description TEXT,
    additional_base_charge NUMERIC(10,2) NOT NULL DEFAULT 0,
    base_price_override NUMERIC(10,2),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_base_designs_additional_charge_nonneg
      CHECK (additional_base_charge >= 0),
    CONSTRAINT chk_base_designs_price_override_nonneg
      CHECK (base_price_override IS NULL OR base_price_override >= 0)
);

CREATE INDEX idx_base_designs_active ON studio_base_designs(is_active);

CREATE TRIGGER trg_set_updated_at_studio_base_designs
BEFORE UPDATE ON studio_base_designs
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

REVOKE ALL ON studio_base_designs FROM anon;
REVOKE ALL ON studio_base_designs FROM authenticated;

-- 4e. Recreate studio_base_design_components (repo shape)
CREATE TABLE studio_base_design_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_design_id UUID NOT NULL
      REFERENCES studio_base_designs(id) ON DELETE CASCADE,
    construction_method_id UUID NOT NULL
      REFERENCES studio_construction_methods(id) ON DELETE RESTRICT,
    variant_id UUID NOT NULL
      REFERENCES studio_material_variants(id) ON DELETE RESTRICT,
    required_quantity NUMERIC(12,6) NOT NULL DEFAULT 1,
    unit_id UUID NOT NULL
      REFERENCES studio_measurement_units(id) ON DELETE RESTRICT,
    is_primary_method BOOLEAN NOT NULL DEFAULT false,
    position_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_base_component_quantity_positive
      CHECK (required_quantity > 0)
);

CREATE INDEX idx_base_components_design
  ON studio_base_design_components(base_design_id);
CREATE INDEX idx_base_components_method
  ON studio_base_design_components(construction_method_id);
CREATE INDEX idx_base_components_variant
  ON studio_base_design_components(variant_id);
-- One primary-method component per base design
CREATE UNIQUE INDEX uq_base_components_primary_method
  ON studio_base_design_components(base_design_id)
  WHERE is_primary_method = true;

CREATE TRIGGER trg_set_updated_at_studio_base_design_components
BEFORE UPDATE ON studio_base_design_components
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

REVOKE ALL ON studio_base_design_components FROM anon;
REVOKE ALL ON studio_base_design_components FROM authenticated;

-- 4f. Recreate inbound FKs with ORIGINAL definitions (016/018)
ALTER TABLE studio_customer_designs
  ADD CONSTRAINT studio_customer_designs_base_design_id_fkey
  FOREIGN KEY (base_design_id) REFERENCES studio_base_designs(id)
  ON DELETE SET NULL;
ALTER TABLE studio_design_media
  ADD CONSTRAINT studio_design_media_base_design_id_fkey
  FOREIGN KEY (base_design_id) REFERENCES studio_base_designs(id)
  ON DELETE CASCADE;

-- 4g. Rebuild customer-safe view in V2 shape
CREATE VIEW v_studio_base_designs_customer AS
SELECT
    id, design_code, design_name, description,
    additional_base_charge, base_price_override,
    is_active, created_at, updated_at
FROM studio_base_designs
WHERE is_active = true;

GRANT SELECT ON v_studio_base_designs_customer TO authenticated;

COMMIT;
