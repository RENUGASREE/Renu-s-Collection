-- Studio V2: immutable order snapshot design payload
-- Preserves the full purchased design (components + individual beadSequence
-- + pricing) inside studio_order_snapshots so the exact bead arrangement
-- survives independently of catalogue changes. Backward-compatible: nullable
-- JSONB, existing rows unaffected.
ALTER TABLE studio_order_snapshots
  ADD COLUMN IF NOT EXISTS design_payload JSONB;
