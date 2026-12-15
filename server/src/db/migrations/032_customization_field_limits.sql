-- ============================================================================
-- Migration 032: Subcategory-specific customization selection limits
-- ============================================================================
-- Per-field cap for multiselect customization fields (e.g. "Choose Your
-- Charm"). Fields are configured per category; subcategories override parent
-- fields by key via mergeCustomizationFields, so a subcategory can carry its
-- own limit while inheriting everything else.
--
--   max_selections : NULL = default (3); otherwise max picked options per unit
--   count_mode     : 'total_units' (default) counts every picked option;
--                    'distinct_types' counts unique option values only
--
-- Both are enforced server-side in validateCustomization and surfaced to the
-- storefront through getProductCustomization.

ALTER TABLE customization_fields
    ADD COLUMN IF NOT EXISTS max_selections INTEGER
        CHECK (max_selections IS NULL OR max_selections > 0);

ALTER TABLE customization_fields
    ADD COLUMN IF NOT EXISTS count_mode VARCHAR(20)
        CHECK (count_mode IS NULL OR count_mode IN ('total_units', 'distinct_types'));
