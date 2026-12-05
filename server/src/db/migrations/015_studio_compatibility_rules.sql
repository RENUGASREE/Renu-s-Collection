-- ============================================================================
-- MIGRATION 015: Studio Compatibility Rules
-- ============================================================================
-- Purpose:
-- Create the compatibility rule system for Studio designs.
-- Compatibility rules define which materials can be combined in valid designs.
--
-- Tables Created (2):
-- 1. studio_compatibility_rules - Compatibility rule definitions
-- 2. studio_compatibility_rule_materials - Material assignments per rule
--
-- Dependencies:
-- - studio_compatibility_rules → compatibility_rule_behaviors (Migration 010)
-- - studio_compatibility_rule_materials → studio_compatibility_rules, studio_materials (Migration 011)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_compatibility_rules
-- ============================================================================
CREATE TABLE studio_compatibility_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code VARCHAR(100) UNIQUE NOT NULL,
    rule_name VARCHAR(255) NOT NULL,
    description TEXT,
    behavior_id UUID NOT NULL REFERENCES compatibility_rule_behaviors(id) ON DELETE RESTRICT,
    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_compatibility_rules_behavior ON studio_compatibility_rules(behavior_id);
CREATE INDEX idx_compatibility_rules_active ON studio_compatibility_rules(is_active);
CREATE INDEX idx_compatibility_rules_priority ON studio_compatibility_rules(priority);

-- ============================================================================
-- 2. studio_compatibility_rule_materials
-- ============================================================================
CREATE TABLE studio_compatibility_rule_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    compatibility_rule_id UUID NOT NULL REFERENCES studio_compatibility_rules(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE CASCADE,
    material_group VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(compatibility_rule_id, material_id)
);

CREATE INDEX idx_compatibility_materials_rule ON studio_compatibility_rule_materials(compatibility_rule_id);
CREATE INDEX idx_compatibility_materials_material ON studio_compatibility_rule_materials(material_id);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_compatibility_rules
BEFORE UPDATE ON studio_compatibility_rules
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_compatibility_rule_materials
BEFORE UPDATE ON studio_compatibility_rule_materials
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_compatibility_rules FROM anon;
REVOKE ALL ON studio_compatibility_rules FROM authenticated;

REVOKE ALL ON studio_compatibility_rule_materials FROM anon;
REVOKE ALL ON studio_compatibility_rule_materials FROM authenticated;
