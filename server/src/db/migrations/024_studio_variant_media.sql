-- ============================================================================
-- MIGRATION 024: Variant-level studio media links
-- ============================================================================
-- Purpose:
-- Allow studio_material_media rows to target a specific material variant
-- (variant_id NULL = whole-material image). Required so admins can upload an
-- optional image per material AND per variant; the customer studio then shows
-- the variant image when present.
--
-- Changes:
-- 1. Add nullable variant_id FK -> studio_material_variants (CASCADE on
--    variant delete; material link rows are unaffected).
-- 2. Replace UNIQUE(media_id, material_id) — it would block a material image
--    and variant images coexisting — with a uniqueness rule that includes
--    variant_id (NULL variant treated as the all-zero UUID).
--
-- Idempotent: safe to run more than once. No data is deleted or overwritten.
-- ============================================================================

ALTER TABLE studio_material_media
  ADD COLUMN IF NOT EXISTS variant_id UUID
  REFERENCES studio_material_variants(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_material_media_variant
  ON studio_material_media(variant_id);

ALTER TABLE studio_material_media
  DROP CONSTRAINT IF EXISTS studio_material_media_media_id_material_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_material_media_link
  ON studio_material_media(
    media_id,
    material_id,
    COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
