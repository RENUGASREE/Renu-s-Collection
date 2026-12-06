-- ============================================================================
-- MIGRATION 025: Per-variant min/max placement counts
-- ============================================================================
-- Purpose:
-- Optional per-variant limits controlling how many units of a variant may
-- appear in one customer design. Used by the studio for:
--   * bead strand budgets (e.g. min 18 / max 30 total beads)
--   * charm caps (max 3 charms total on a bracelet)
-- NULL = no limit. Enforcement is applied by the customer studio; these
-- columns are informational/config data for variants.
--
-- Idempotent: safe to run more than once.
-- ============================================================================

ALTER TABLE studio_material_variants
  ADD COLUMN IF NOT EXISTS min_count INT,
  ADD COLUMN IF NOT EXISTS max_count INT;
