-- Studio design-level customization limits.
--
-- Replaces the per-variant min_count/max_count mechanism (which conflated
-- "how many of THIS variant" with "how many pieces the DESIGN allows")
-- with explicit rules scoped like product customization fields:
--
--   family : design_code prefix            e.g. 'MW', 'EL'
--   style  : prefix + hanging style        e.g. 'MW-NOHANG', 'EL-SINGLE'
--   design : full design_code              e.g. 'MW-NOHANG-GOLD'
--
-- Resolution order for a design: design -> style -> family -> defaults
-- (min 18 / max 30 beads, max 3 charms, total_units).

CREATE TABLE IF NOT EXISTS studio_design_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type VARCHAR(20) NOT NULL CHECK (scope_type IN ('family', 'style', 'design')),
  scope_key VARCHAR(100) NOT NULL,
  min_beads INTEGER,
  max_beads INTEGER,
  max_charms INTEGER,
  charm_count_mode VARCHAR(20) CHECK (charm_count_mode IN ('total_units', 'distinct_types') OR charm_count_mode IS NULL),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scope_type, scope_key)
);

CREATE INDEX IF NOT EXISTS idx_studio_design_limits_scope
  ON studio_design_limits (scope_type, scope_key) WHERE is_active;
