-- ============================================================================
-- STAGING-ONLY SEED: Studio Configuration Lookup Tables (Migration 010)
-- ============================================================================
-- Purpose: Populate the nine empty configuration tables required before any
-- Studio materials, variants, construction methods, pricing or compatibility
-- rules can be created through the admin API.
--
-- Safety:
-- - Idempotent: every INSERT uses ON CONFLICT (<unique code>) DO NOTHING.
-- - Contains NO business data: no materials, variants, inventory, costs,
--   pricing rules, construction methods or base designs.
-- - Codes are derived from actual application requirements
--   (studio-pricing.service.ts, studio-compatibility.service.ts,
--   studio-media.service.ts, legacy component_types backup).
--
-- Execute against STAGING ONLY:
--   ENV_FILE=.env.staging npx tsx src/scripts/apply-studio-config-seed.ts
-- (or via psql "$DIRECT_URL" -f scripts/studio-config-seed.sql)
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. studio_measurement_units
-- unit_type groups units; base_unit_id + conversion_factor express the unit
-- in terms of the type's base unit (piece / gram / millimetre).
-- ============================================================================
-- Base units first (subsequent INSERTs can reference them within the txn).
INSERT INTO studio_measurement_units (unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active) VALUES
  ('piece',    'Piece',    'count',  NULL, 1,    0, true),
  ('gram',     'Gram',     'weight', NULL, 1,    3, true),
  ('millimetre','Millimetre','length', NULL, 1,   2, true)
ON CONFLICT (unit_code) DO NOTHING;

INSERT INTO studio_measurement_units (unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active) VALUES
  ('pair',       'Pair',       'count',  (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'),      2,    0, true),
  ('dozen',      'Dozen',      'count',  (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'),      12,   0, true),
  ('carat',      'Carat',      'weight', (SELECT id FROM studio_measurement_units WHERE unit_code = 'gram'),       0.2,  3, true),
  ('kilogram',   'Kilogram',   'weight', (SELECT id FROM studio_measurement_units WHERE unit_code = 'gram'),       1000, 3, true),
  ('centimetre', 'Centimetre', 'length', (SELECT id FROM studio_measurement_units WHERE unit_code = 'millimetre'), 10,   2, true)
ON CONFLICT (unit_code) DO NOTHING;

-- ============================================================================
-- 2. studio_material_types
-- Free-form catalogue categories; admins assign one per material.
-- Codes follow the legacy component/material vocabulary.
-- ============================================================================
INSERT INTO studio_material_types (type_code, type_name, description, is_active) VALUES
  ('bead',      'Bead',      'Beads and roundels used in strands and wraps',            true),
  ('charm',     'Charm',     'Decorative charms and pendants',                          true),
  ('pendant',   'Pendant',   'Pendant drops and focal pieces',                          true),
  ('spacer',    'Spacer',    'Spacer beads and separator elements',                     true),
  ('finding',   'Finding',   'Clasps, connectors, ear wires and findings',              true),
  ('chain',     'Chain',     'Chains, curb, cable and link chains',                     true),
  ('cord',      'Cord',      'Elastic cord, thread, wire and stringing',                true),
  ('wire',      'Wire',      'Wire for wrapping, linking and structural work',          true),
  ('stone',     'Stone',     'Loose stones, cabochons and crystal components',          true),
  ('other',     'Other',     'Miscellaneous studio materials',                          true)
ON CONFLICT (type_code) DO NOTHING;

-- ============================================================================
-- 3. studio_component_roles
-- role_code is referenced by studio_construction_methods.component_role_id.
-- Codes mirror the proven legacy component_types vocabulary.
-- default_unit_id is a hint only (nullable); count-based roles get 'piece'.
-- ============================================================================
INSERT INTO studio_component_roles (role_code, role_name, description, default_unit_id, is_active) VALUES
  ('bead',                 'Bead',                 'Stringed or wrapped bead components',            (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('charm',                'Charm',                'Decorative charm elements',                     (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('spacer',               'Spacer',               'Spacing and separator components',              (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('connector',            'Connector',            'Links, jump rings and connectors',              (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('clasp',                'Clasp',                'Bracelet/necklace closures',                     (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('extension_chain',      'Extension Chain',      'Extension chain segments',                      NULL, true),
  ('decorative_component', 'Decorative Component', 'Ornaments and decorative additions',            (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true),
  ('memory_wire',          'Memory Wire',          'Memory wire forms and hoops',                  (SELECT id FROM studio_measurement_units WHERE unit_code = 'piece'), true)
ON CONFLICT (role_code) DO NOTHING;

-- ============================================================================
-- 4. pricing_scope_types
-- scope_type values are matched by studio-pricing.service.ts scopeMatches().
-- ============================================================================
INSERT INTO pricing_scope_types (scope_type, scope_name, description, is_active) VALUES
  ('global',               'Global',               'Applies to every priced design',                          true),
  ('base_design',          'Base Design',          'Applies to a specific base design',                       true),
  ('construction_method',  'Construction Method',  'Applies to selections using a construction method',       true),
  ('material',             'Material',             'Applies to selections using a material (via conditions)', true),
  ('variant',              'Variant',              'Applies to selections using a variant (via conditions)',  true)
ON CONFLICT (scope_type) DO NOTHING;

-- ============================================================================
-- 5. pricing_charge_behaviors
-- behavior_code values are matched by applyChargeValue() and charge filtering.
-- ============================================================================
INSERT INTO pricing_charge_behaviors (behavior_code, behavior_name, description, is_active) VALUES
  ('fixed',      'Fixed Amount',   'Flat charge value added once',                                  true),
  ('per_unit',   'Per Unit',       'Charge value multiplied by component quantity',                 true),
  ('percentage', 'Percentage',     'Charge value applied as a percentage of the running subtotal', true),
  ('included',   'Included',       'Charge already covered — never billed to the customer',         true),
  ('waived',     'Waived',         'Charge explicitly waived — never billed to the customer',       true)
ON CONFLICT (behavior_code) DO NOTHING;

-- ============================================================================
-- 6. pricing_rule_behaviors
-- behavior_code values drive rule application in studio-pricing.service.ts.
-- ============================================================================
INSERT INTO pricing_rule_behaviors (behavior_code, behavior_name, description, is_active) VALUES
  ('add_charge', 'Add Charge',  'Apply the linked charges to the design price',            true),
  ('discount',   'Discount',    'Apply the linked charges as a price reduction',           true),
  ('include',    'Include',     'Mark matching customization options as included (free)',  true)
ON CONFLICT (behavior_code) DO NOTHING;

-- ============================================================================
-- 7. compatibility_rule_behaviors
-- behavior_code values drive studio-compatibility.service.ts validation.
-- ============================================================================
INSERT INTO compatibility_rule_behaviors (behavior_code, behavior_name, description, is_active) VALUES
  ('allow',  'Allow',  'Informational rule — never produces a violation',          true),
  ('deny',   'Deny',   'Violation when all listed materials are selected together', true),
  ('require', 'Require', 'Violation when none of the listed materials are used',   true)
ON CONFLICT (behavior_code) DO NOTHING;

-- ============================================================================
-- 8. ui_behaviors
-- Generic UI behaviour lookup. No application code requires specific codes;
-- these starter rows cover the Studio customization UI concepts. Extend via
-- SQL as needed (no write API exists for this table).
-- ============================================================================
INSERT INTO ui_behaviors (behavior_code, behavior_name, component_name, description, is_active) VALUES
  ('single_select',        'Single Select',        'material_selector',   'Customer picks exactly one option',                  true),
  ('variant_picker',       'Variant Picker',       'variant_selector',    'Customer picks a specific variant or "any variant"', true),
  ('quantity_stepper',     'Quantity Stepper',     'quantity_input',      'Customer adjusts component quantity',                true),
  ('optional_toggle',      'Optional Toggle',      'component_optional',  'Customer may include or skip an optional component', true)
ON CONFLICT (behavior_code) DO NOTHING;

-- ============================================================================
-- 9. media_types
-- media_type 'image' is REQUIRED: studio-media.service.ts DEFAULT_MEDIA_TYPE.
-- ============================================================================
INSERT INTO media_types (media_type, type_name, description, is_active) VALUES
  ('image', 'Image', 'Raster image assets (uploads restricted to image/*)', true)
ON CONFLICT (media_type) DO NOTHING;

COMMIT;

-- ============================================================================
-- Verification queries (run after COMMIT)
-- ============================================================================
-- SELECT 'units' t, count(*) FROM studio_measurement_units
-- UNION ALL SELECT 'material_types', count(*) FROM studio_material_types
-- UNION ALL SELECT 'component_roles', count(*) FROM studio_component_roles
-- UNION ALL SELECT 'scope_types', count(*) FROM pricing_scope_types
-- UNION ALL SELECT 'charge_behaviors', count(*) FROM pricing_charge_behaviors
-- UNION ALL SELECT 'rule_behaviors', count(*) FROM pricing_rule_behaviors
-- UNION ALL SELECT 'compat_behaviors', count(*) FROM compatibility_rule_behaviors
-- UNION ALL SELECT 'ui_behaviors', count(*) FROM ui_behaviors
-- UNION ALL SELECT 'media_types', count(*) FROM media_types;
--
-- SELECT unit_code, unit_name, unit_type, conversion_factor FROM studio_measurement_units ORDER BY unit_type, unit_code;
-- SELECT role_code, role_name, (SELECT unit_code FROM studio_measurement_units u WHERE u.id = r.default_unit_id) AS default_unit FROM studio_component_roles r ORDER BY role_code;
