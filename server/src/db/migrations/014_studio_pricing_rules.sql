-- ============================================================================
-- MIGRATION 014: Studio Pricing Rules
-- ============================================================================
-- Purpose:
-- Create the pricing rule system for Studio designs.
-- Pricing rules define how material costs, labour costs, and other charges are calculated.
--
-- Tables Created (4):
-- 1. studio_pricing_rules - Pricing rule definitions
-- 2. studio_pricing_rule_conditions - Conditions for rule application
-- 3. studio_pricing_charges - Charge definitions (fixed, percentage, per-unit)
-- 4. studio_pricing_rule_charges - Link rules to charges
--
-- Dependencies:
-- - studio_pricing_rules → pricing_rule_behaviors, pricing_scope_types (Migration 010)
-- - studio_pricing_rule_conditions → studio_pricing_rules, studio_materials (Migration 011)
-- - studio_pricing_charges → pricing_charge_behaviors (Migration 010)
-- - studio_pricing_rule_charges → studio_pricing_rules, studio_pricing_charges
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_pricing_rules
-- ============================================================================
CREATE TABLE studio_pricing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code VARCHAR(100) UNIQUE NOT NULL,
    rule_name VARCHAR(255) NOT NULL,
    description TEXT,
    behavior_id UUID NOT NULL REFERENCES pricing_rule_behaviors(id) ON DELETE RESTRICT,
    scope_type_id UUID NOT NULL REFERENCES pricing_scope_types(id) ON DELETE RESTRICT,
    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pricing_rules_behavior ON studio_pricing_rules(behavior_id);
CREATE INDEX idx_pricing_rules_scope ON studio_pricing_rules(scope_type_id);
CREATE INDEX idx_pricing_rules_active ON studio_pricing_rules(is_active);
CREATE INDEX idx_pricing_rules_priority ON studio_pricing_rules(priority);

-- ============================================================================
-- 2. studio_pricing_rule_conditions
-- ============================================================================
CREATE TABLE studio_pricing_rule_conditions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pricing_rule_id UUID NOT NULL REFERENCES studio_pricing_rules(id) ON DELETE CASCADE,
    material_id UUID REFERENCES studio_materials(id) ON DELETE CASCADE,
    condition_type VARCHAR(50) NOT NULL,
    condition_value JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pricing_conditions_rule ON studio_pricing_rule_conditions(pricing_rule_id);
CREATE INDEX idx_pricing_conditions_material ON studio_pricing_rule_conditions(material_id);

-- ============================================================================
-- 3. studio_pricing_charges
-- ============================================================================
CREATE TABLE studio_pricing_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    charge_code VARCHAR(100) UNIQUE NOT NULL,
    charge_name VARCHAR(255) NOT NULL,
    description TEXT,
    behavior_id UUID NOT NULL REFERENCES pricing_charge_behaviors(id) ON DELETE RESTRICT,
    charge_value NUMERIC(12,6) NOT NULL DEFAULT 0,
    is_taxable BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pricing_charges_behavior ON studio_pricing_charges(behavior_id);
CREATE INDEX idx_pricing_charges_active ON studio_pricing_charges(is_active);

-- ============================================================================
-- 4. studio_pricing_rule_charges
-- ============================================================================
CREATE TABLE studio_pricing_rule_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pricing_rule_id UUID NOT NULL REFERENCES studio_pricing_rules(id) ON DELETE CASCADE,
    charge_id UUID NOT NULL REFERENCES studio_pricing_charges(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(pricing_rule_id, charge_id)
);

CREATE INDEX idx_pricing_rule_charges_rule ON studio_pricing_rule_charges(pricing_rule_id);
CREATE INDEX idx_pricing_rule_charges_charge ON studio_pricing_rule_charges(charge_id);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_pricing_rules
BEFORE UPDATE ON studio_pricing_rules
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_pricing_rule_conditions
BEFORE UPDATE ON studio_pricing_rule_conditions
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_pricing_charges
BEFORE UPDATE ON studio_pricing_charges
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_pricing_rule_charges
BEFORE UPDATE ON studio_pricing_rule_charges
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_pricing_rules FROM anon;
REVOKE ALL ON studio_pricing_rules FROM authenticated;

REVOKE ALL ON studio_pricing_rule_conditions FROM anon;
REVOKE ALL ON studio_pricing_rule_conditions FROM authenticated;

REVOKE ALL ON studio_pricing_charges FROM anon;
REVOKE ALL ON studio_pricing_charges FROM authenticated;

REVOKE ALL ON studio_pricing_rule_charges FROM anon;
REVOKE ALL ON studio_pricing_rule_charges FROM authenticated;
