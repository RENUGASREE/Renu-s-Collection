-- ============================================================================
-- MIGRATION 018: Studio Media
-- ============================================================================
-- Purpose:
-- Create the media system for Studio designs.
-- Media tracks images and other assets for materials, base designs, and customer designs.
--
-- Tables Created (3):
-- 1. studio_media - Media file records
-- 2. studio_material_media - Media assignments to materials
-- 3. studio_design_media - Media assignments to designs (base and customer)
--
-- Dependencies:
-- - studio_media → media_types (Migration 010)
-- - studio_material_media → studio_media, studio_materials (Migration 011)
-- - studio_design_media → studio_media, studio_base_designs (Migration 013), studio_customer_designs (Migration 016)
--
-- Security:
-- - No RLS (use Express backend authorization)
-- - Direct database access restricted through application layer
-- ============================================================================

-- ============================================================================
-- 1. studio_media
-- ============================================================================
CREATE TABLE studio_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_type_id UUID NOT NULL REFERENCES media_types(id) ON DELETE RESTRICT,
    storage_path VARCHAR(500) NOT NULL,
    storage_url VARCHAR(500),
    alt_text VARCHAR(255),
    file_size_bytes BIGINT,
    width INTEGER,
    height INTEGER,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_media_type ON studio_media(media_type_id);
CREATE INDEX idx_media_primary ON studio_media(is_primary);

-- ============================================================================
-- 2. studio_material_media
-- ============================================================================
CREATE TABLE studio_material_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id UUID NOT NULL REFERENCES studio_media(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE CASCADE,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(media_id, material_id)
);

CREATE INDEX idx_material_media_media ON studio_material_media(media_id);
CREATE INDEX idx_material_media_material ON studio_material_media(material_id);

-- ============================================================================
-- 3. studio_design_media
-- ============================================================================
CREATE TABLE studio_design_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id UUID NOT NULL REFERENCES studio_media(id) ON DELETE CASCADE,
    base_design_id UUID REFERENCES studio_base_designs(id) ON DELETE CASCADE,
    customer_design_id UUID REFERENCES studio_customer_designs(id) ON DELETE CASCADE,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(media_id, base_design_id),
    UNIQUE(media_id, customer_design_id)
);

CREATE INDEX idx_design_media_media ON studio_design_media(media_id);
CREATE INDEX idx_design_media_base ON studio_design_media(base_design_id);
CREATE INDEX idx_design_media_customer ON studio_design_media(customer_design_id);

-- Check constraint to ensure at least one design reference is present
ALTER TABLE studio_design_media
ADD CONSTRAINT chk_design_media_reference_present
CHECK (
    (base_design_id IS NOT NULL AND customer_design_id IS NULL) OR
    (base_design_id IS NULL AND customer_design_id IS NOT NULL)
);

-- ============================================================================
-- Apply updated_at trigger to all new tables
-- ============================================================================
CREATE TRIGGER trg_set_updated_at_studio_media
BEFORE UPDATE ON studio_media
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_material_media
BEFORE UPDATE ON studio_material_media
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_set_updated_at_studio_design_media
BEFORE UPDATE ON studio_design_media
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- ============================================================================
-- Revoke direct access from anon and authenticated roles
-- ============================================================================
REVOKE ALL ON studio_media FROM anon;
REVOKE ALL ON studio_media FROM authenticated;

REVOKE ALL ON studio_material_media FROM anon;
REVOKE ALL ON studio_material_media FROM authenticated;

REVOKE ALL ON studio_design_media FROM anon;
REVOKE ALL ON studio_design_media FROM authenticated;
