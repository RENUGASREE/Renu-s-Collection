-- ============================================================================
-- Migration 036: Studio Categories (admin-managed hierarchy)
-- ============================================================================
-- Adds a real category/subcategory system for Studio V2 base designs.
-- Categories are self-referencing (parent_id) so any node can be a subcategory.
-- Designs link via studio_base_designs.category_id (root) and .subcategory_id.
--
-- Idempotent: safe to run on databases where migration 006 already created
-- studio_categories (it lacks the `status` column and design links).
-- ============================================================================

-- 1. Categories table (created here if migration 006 was never applied)
CREATE TABLE IF NOT EXISTS studio_categories (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    parent_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE RESTRICT,
    description TEXT,
    cover_image_url TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    status VARCHAR(20) NOT NULL DEFAULT 'published',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT studio_categories_status_check CHECK (status IN ('draft', 'coming_soon', 'published'))
);

-- Backfill `status` when the table predates this migration (006 shape)
ALTER TABLE studio_categories ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'published';
ALTER TABLE studio_categories DROP CONSTRAINT IF EXISTS studio_categories_status_check;
ALTER TABLE studio_categories ADD CONSTRAINT studio_categories_status_check CHECK (status IN ('draft', 'coming_soon', 'published'));
UPDATE studio_categories SET status = 'draft' WHERE is_published = false AND status = 'published';

CREATE INDEX IF NOT EXISTS idx_studio_categories_parent ON studio_categories (parent_id, display_order);
CREATE INDEX IF NOT EXISTS idx_studio_categories_slug ON studio_categories (slug);

-- 2. Design -> category links (root category + optional subcategory)
ALTER TABLE studio_base_designs
    ADD COLUMN IF NOT EXISTS category_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS subcategory_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_base_designs_category ON studio_base_designs(category_id);
CREATE INDEX IF NOT EXISTS idx_base_designs_subcategory ON studio_base_designs(subcategory_id);
