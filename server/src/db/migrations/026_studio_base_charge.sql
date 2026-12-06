-- ============================================================================
-- MIGRATION 026: Per-design base charge
-- ============================================================================
-- Purpose:
-- Optional flat "Base charge" amount per base design. When set, the studio
-- price quote collapses the itemized recipe-component lines into a single
-- "Base charge" line (value typically = sum of the base materials' selling
-- cost, admin-adjustable per design). NULL = itemized recipe lines (legacy).
--
-- Idempotent: safe to run more than once.
-- ============================================================================

ALTER TABLE studio_base_designs
  ADD COLUMN IF NOT EXISTS base_charge NUMERIC(12,2);
