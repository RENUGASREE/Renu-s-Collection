-- ============================================================================
-- MIGRATION 010: Studio Configuration Tables
-- ============================================================================
-- Purpose:
-- Create foundational configuration tables for the new Studio system.
-- These tables have no foreign key dependencies to other Studio tables.
--
-- Tables Created (9):
-- 1. studio_material_types
-- 2. studio_measurement_units
-- 3. studio_component_roles
-- 4. pricing_charge_behaviors
-- 5. pricing_rule_behaviors
-- 6. pricing_scope_types
-- 7. compatibility_rule_behaviors
-- 8. ui_behaviors
-- 9. media_types
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- - Customer-safe views created for sensitive data (in later migration)
-- ============================================================================

-- ============================================================================
-- 1. studio_material_types
-- ============================================================================
CREATE TABLE studio_material_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_code VARCHAR(100) UNIQUE NOT NULL,
    type_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_material_types_active ON studio_material_types(is_active);

-- ============================================================================
-- 2. studio_measurement_units
-- ============================================================================
CREATE TABLE studio_measurement_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_code VARCHAR(50) UNIQUE NOT NULL,
    unit_name VARCHAR(100) NOT NULL,
    unit_type VARCHAR(50) NOT NULL,
    base_unit_id UUID REFERENCES studio_measurement_units(id) ON DELETE SET NULL,
    conversion_factor DECIMAL(12,6) NOT NULL DEFAULT 1,
    decimal_precision INTEGER NOT NULL DEFAULT 6,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_measurement_units_active ON studio_measurement_units(is_active);

-- ============================================================================
-- 3. studio_component_roles
-- ============================================================================
CREATE TABLE studio_component_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_code VARCHAR(100) UNIQUE NOT NULL,
    role_name VARCHAR(255) NOT NULL,
    description TEXT,
    default_unit_id UUID REFERENCES studio_measurement_units(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_component_roles_active ON studio_component_roles(is_active);

-- ============================================================================
-- 4. pricing_charge_behaviors
-- ============================================================================
CREATE TABLE pricing_charge_behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    behavior_code VARCHAR(50) UNIQUE NOT NULL,
    behavior_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. pricing_rule_behaviors
-- ============================================================================
CREATE TABLE pricing_rule_behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    behavior_code VARCHAR(100) UNIQUE NOT NULL,
    behavior_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. pricing_scope_types
-- ============================================================================
CREATE TABLE pricing_scope_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_type VARCHAR(50) UNIQUE NOT NULL,
    scope_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. compatibility_rule_behaviors
-- ============================================================================
CREATE TABLE compatibility_rule_behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    behavior_code VARCHAR(100) UNIQUE NOT NULL,
    behavior_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. ui_behaviors
-- ============================================================================
CREATE TABLE ui_behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    behavior_code VARCHAR(100) UNIQUE NOT NULL,
    behavior_name VARCHAR(255) NOT NULL,
    component_name VARCHAR(100) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 9. media_types
-- ============================================================================
CREATE TABLE media_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_type VARCHAR(50) UNIQUE NOT NULL,
    type_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_material_types
BEFORE UPDATE ON studio_material_types
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_measurement_units
BEFORE UPDATE ON studio_measurement_units
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_component_roles
BEFORE UPDATE ON studio_component_roles
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_pricing_charge_behaviors
BEFORE UPDATE ON pricing_charge_behaviors
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_pricing_rule_behaviors
BEFORE UPDATE ON pricing_rule_behaviors
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_pricing_scope_types
BEFORE UPDATE ON pricing_scope_types
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_compatibility_rule_behaviors
BEFORE UPDATE ON compatibility_rule_behaviors
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_ui_behaviors
BEFORE UPDATE ON ui_behaviors
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_media_types
BEFORE UPDATE ON media_types
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_material_types FROM anon;
REVOKE ALL ON studio_material_types FROM authenticated;

REVOKE ALL ON studio_measurement_units FROM anon;
REVOKE ALL ON studio_measurement_units FROM authenticated;

REVOKE ALL ON studio_component_roles FROM anon;
REVOKE ALL ON studio_component_roles FROM authenticated;

REVOKE ALL ON pricing_charge_behaviors FROM anon;
REVOKE ALL ON pricing_charge_behaviors FROM authenticated;

REVOKE ALL ON pricing_rule_behaviors FROM anon;
REVOKE ALL ON pricing_rule_behaviors FROM authenticated;

REVOKE ALL ON pricing_scope_types FROM anon;
REVOKE ALL ON pricing_scope_types FROM authenticated;

REVOKE ALL ON compatibility_rule_behaviors FROM anon;
REVOKE ALL ON compatibility_rule_behaviors FROM authenticated;

REVOKE ALL ON ui_behaviors FROM anon;
REVOKE ALL ON ui_behaviors FROM authenticated;

REVOKE ALL ON media_types FROM anon;
REVOKE ALL ON media_types FROM authenticated;
