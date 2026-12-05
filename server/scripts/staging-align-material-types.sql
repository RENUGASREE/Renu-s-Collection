-- Staging-only schema alignment: studio_material_types.display_order
-- Required by postgres-studio-config.repository.ts (prod schema has it;
-- migration 010 does not). Idempotent.
ALTER TABLE studio_material_types
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
