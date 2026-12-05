-- ============================================================================
-- Studio V2: admin-controlled assembly/visual configuration per construction
-- method. Drives the customer-facing design preview (layout, closure, metal
-- finish, extension chains, end-loop placement). JSONB keeps it flexible so
-- new construction types can be added without schema changes.
-- ============================================================================

ALTER TABLE studio_construction_methods
  ADD COLUMN IF NOT EXISTS assembly_config JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN studio_construction_methods.assembly_config IS
  'Admin-defined visual/physical construction config consumed by the customer studio renderer. Keys: layoutType, closureConfig, defaultMetalFinish, allowedMetalFinishes, endLoopsInsideCoil, leftExtension/rightExtension {enabled,lengthMm}, wireStyle, previewImageUrl.';
