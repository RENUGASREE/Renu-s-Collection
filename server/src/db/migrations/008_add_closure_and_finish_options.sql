-- ============================================================================
-- MIGRATION 008: Add Finish and Closure Options to Construction Methods
-- ============================================================================
-- Purpose:
-- Adds finish_options and closure_options columns to studio_construction_methods
-- to allow admin configuration of available finish and closure/loop options
-- for each construction method independently.
-- ============================================================================

-- Add finish_options column (array of strings like ["silver", "gold"] or ["elastic_thread"])
ALTER TABLE studio_construction_methods
    ADD COLUMN IF NOT EXISTS finish_options TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Add closure_options column (array of strings like ["double_chain", "single_chain", "no_hanging"] or ["standard_loop", "adjustable_loop"])
ALTER TABLE studio_construction_methods
    ADD COLUMN IF NOT EXISTS closure_options TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Add closure_config to studio_assembly_structures to distinguish different assembly layouts
ALTER TABLE studio_assembly_structures
    ADD COLUMN IF NOT EXISTS closure_config VARCHAR(50);

-- Create index for faster lookups by closure_config
CREATE INDEX IF NOT EXISTS idx_studio_assembly_closure ON studio_assembly_structures (construction_method_id, subcategory_id, closure_config, is_published);

-- ============================================================================
-- ROLLBACK SCRIPT (Documented for safety; do not run in production):
-- ============================================================================
-- DROP INDEX IF EXISTS idx_studio_assembly_closure;
-- ALTER TABLE studio_assembly_structures DROP COLUMN IF EXISTS closure_config;
-- ALTER TABLE studio_construction_methods DROP COLUMN IF EXISTS closure_options;
-- ALTER TABLE studio_construction_methods DROP COLUMN IF EXISTS finish_options;
