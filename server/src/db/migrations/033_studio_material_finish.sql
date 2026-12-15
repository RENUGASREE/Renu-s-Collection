-- Material-level finish tag (e.g. "silver", "gold", "rose gold").
-- Free-text: new finishes can be introduced without schema changes.
-- Used by product-customization jump-ring resolution and available for
-- future finish-aware rules. NULL = unspecified (defaults to silver
-- behaviour for charm ring matching).
ALTER TABLE studio_materials
  ADD COLUMN IF NOT EXISTS finish VARCHAR(80) NULL;

CREATE INDEX IF NOT EXISTS idx_studio_materials_finish
  ON studio_materials (LOWER(finish))
  WHERE finish IS NOT NULL;
