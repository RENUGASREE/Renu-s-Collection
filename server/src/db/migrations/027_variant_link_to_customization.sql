-- ============================================================================
-- MIGRATION 027: Per-variant "link with customization" flag
-- ============================================================================
-- Purpose:
-- Controls whether a studio material variant is offered in the legacy
-- customization-option admin form's variant picker (which links options to
-- studio variants without re-uploading photos). Admin toggles it per variant
-- next to the existing Active on/off switch.
--
-- DEFAULT true preserves current behaviour: every active variant remains
-- linkable until the admin explicitly opts a variant out.
--
-- Idempotent: safe to run more than once.
-- ============================================================================

ALTER TABLE studio_material_variants
  ADD COLUMN IF NOT EXISTS link_to_customization BOOLEAN NOT NULL DEFAULT true;
