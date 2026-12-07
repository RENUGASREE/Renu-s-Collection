-- ============================================================================
-- Migration 028: Normalize Group A JSON columns into relational structures
-- ============================================================================
--
-- Converts admin-maintained JSONB blobs into real tables/columns while keeping
-- the legacy JSONB columns in place (dual-write period). A later cleanup
-- migration drops the legacy columns once the new code is verified.
--
-- 1. categories.customization_fields        -> customization_fields
--                                            + customization_field_options
-- 2. studio_material_variants.variant_attributes -> studio_variant_attributes
-- 3. studio_construction_methods.assembly_config -> typed columns
-- 4. studio_base_designs.assembly_config    -> typed columns + assembly_structure
-- 5. studio_pricing_rule_conditions.condition_value -> typed columns
-- 6. studio_design_rules_v2.custom_rules    -> dropped (dead column, no code refs)
--
-- Idempotent: safe to run on both prod and staging (staging has schema drift,
-- so every statement is guarded).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Customization fields (per-category product customization builder)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customization_fields (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id  varchar NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  field_key    text NOT NULL,
  label        text NOT NULL,
  field_type   text NOT NULL,
  is_required  boolean NOT NULL DEFAULT false,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_customization_fields_category_key
  ON customization_fields (category_id, field_key);
CREATE INDEX IF NOT EXISTS ix_customization_fields_category
  ON customization_fields (category_id, sort_order);

CREATE TABLE IF NOT EXISTS customization_field_options (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id            uuid NOT NULL REFERENCES customization_fields(id) ON DELETE CASCADE,
  label               text NOT NULL,
  value               text NOT NULL,
  material_id         uuid REFERENCES studio_materials(id) ON DELETE SET NULL,
  variant_id          uuid REFERENCES studio_material_variants(id) ON DELETE SET NULL,
  variant_sku         text,
  material_name       text,
  material_image_url  text,
  image_url           text,
  price_modifier      numeric NOT NULL DEFAULT 0,
  sort_order          integer NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_customization_field_options_field
  ON customization_field_options (field_id, sort_order);
CREATE INDEX IF NOT EXISTS ix_customization_field_options_material
  ON customization_field_options (material_id);
CREATE INDEX IF NOT EXISTS ix_customization_field_options_variant
  ON customization_field_options (variant_id);

-- Backfill fields from categories.customization_fields JSONB array.
INSERT INTO customization_fields (category_id, field_key, label, field_type, is_required, sort_order)
SELECT
  c.id,
  f.item ->> 'key',
  COALESCE(NULLIF(f.item ->> 'label', ''), f.item ->> 'key', 'Field'),
  COALESCE(NULLIF(f.item ->> 'type', ''), 'select'),
  COALESCE((f.item ->> 'required')::boolean, false),
  COALESCE((f.item ->> 'sortOrder')::int, f.ord::int - 1)
FROM categories c
CROSS JOIN LATERAL jsonb_array_elements(c.customization_fields) WITH ORDINALITY AS f(item, ord)
WHERE jsonb_typeof(c.customization_fields) = 'array'
  AND COALESCE(f.item ->> 'key', '') <> ''
ON CONFLICT (category_id, field_key) DO NOTHING;

-- Backfill options, resolving material/variant FKs where possible.
INSERT INTO customization_field_options (
  field_id, label, value, material_id, variant_id, variant_sku,
  material_name, material_image_url, image_url, price_modifier, sort_order
)
SELECT
  cf.id,
  COALESCE(NULLIF(o.item ->> 'label', ''), o.item ->> 'value', 'Option'),
  COALESCE(o.item ->> 'value', ''),
  CASE
    WHEN o.item ->> 'materialId' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      THEN (o.item ->> 'materialId')::uuid
    ELSE NULL
  END,
  v.id,
  NULLIF(o.item ->> 'variantSku', ''),
  NULLIF(o.item ->> 'materialName', ''),
  NULLIF(o.item ->> 'materialImageUrl', ''),
  NULLIF(o.item ->> 'imageUrl', ''),
  COALESCE((o.item ->> 'priceModifier')::numeric, 0),
  COALESCE(o.ord::int - 1, 0)
FROM categories c
CROSS JOIN LATERAL jsonb_array_elements(c.customization_fields) WITH ORDINALITY AS f(item, ord)
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(f.item -> 'options') = 'array' THEN f.item -> 'options' ELSE '[]'::jsonb END
) WITH ORDINALITY AS o(item, ord)
JOIN customization_fields cf
  ON cf.category_id = c.id AND cf.field_key = f.item ->> 'key'
LEFT JOIN studio_material_variants v
  ON v.variant_sku = NULLIF(o.item ->> 'variantSku', '')
WHERE jsonb_typeof(c.customization_fields) = 'array'
  AND COALESCE(o.item ->> 'value', '') <> '';

-- ---------------------------------------------------------------------------
-- 2. Variant attributes -> EAV table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS studio_variant_attributes (
  variant_id      uuid NOT NULL REFERENCES studio_material_variants(id) ON DELETE CASCADE,
  attr_key        text NOT NULL,
  attr_value      text,
  attr_value_num  numeric,
  sort_order      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (variant_id, attr_key)
);

INSERT INTO studio_variant_attributes (variant_id, attr_key, attr_value, attr_value_num, sort_order)
SELECT
  v.id,
  e.key,
  CASE WHEN jsonb_typeof(e.value) = 'null' THEN NULL ELSE e.value #>> '{}' END,
  CASE WHEN jsonb_typeof(e.value) = 'number' THEN (e.value #>> '{}')::numeric ELSE NULL END,
  e.ord::int - 1
FROM studio_material_variants v
CROSS JOIN LATERAL jsonb_each(v.variant_attributes) WITH ORDINALITY AS e(key, value, ord)
WHERE jsonb_typeof(v.variant_attributes) = 'object'
ON CONFLICT (variant_id, attr_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Construction method assembly config -> typed columns
-- ---------------------------------------------------------------------------

ALTER TABLE studio_construction_methods
  ADD COLUMN IF NOT EXISTS layout_type text,
  ADD COLUMN IF NOT EXISTS closure_config text,
  ADD COLUMN IF NOT EXISTS default_metal_finish text,
  ADD COLUMN IF NOT EXISTS end_loops_inside_coil boolean,
  ADD COLUMN IF NOT EXISTS allowed_metal_finishes text[],
  ADD COLUMN IF NOT EXISTS left_extension_enabled boolean,
  ADD COLUMN IF NOT EXISTS left_extension_length_mm numeric,
  ADD COLUMN IF NOT EXISTS right_extension_enabled boolean,
  ADD COLUMN IF NOT EXISTS right_extension_length_mm numeric;

UPDATE studio_construction_methods
SET
  layout_type = assembly_config ->> 'layoutType',
  closure_config = assembly_config ->> 'closureConfig',
  default_metal_finish = assembly_config ->> 'defaultMetalFinish',
  end_loops_inside_coil = COALESCE((assembly_config ->> 'endLoopsInsideCoil')::boolean, false),
  allowed_metal_finishes = CASE
    WHEN jsonb_typeof(assembly_config -> 'allowedMetalFinishes') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(assembly_config -> 'allowedMetalFinishes'))
    ELSE NULL
  END,
  left_extension_enabled = COALESCE((assembly_config #>> '{leftExtension,enabled}')::boolean, false),
  left_extension_length_mm = COALESCE((assembly_config #>> '{leftExtension,lengthMm}')::numeric, 30),
  right_extension_enabled = COALESCE((assembly_config #>> '{rightExtension,enabled}')::boolean, false),
  right_extension_length_mm = COALESCE((assembly_config #>> '{rightExtension,lengthMm}')::numeric, 30)
WHERE assembly_config IS NOT NULL
  AND jsonb_typeof(assembly_config) = 'object';

-- ---------------------------------------------------------------------------
-- 4. Base design assembly config -> typed columns + structure JSONB
-- ---------------------------------------------------------------------------

ALTER TABLE studio_base_designs
  ADD COLUMN IF NOT EXISTS layout_type text,
  ADD COLUMN IF NOT EXISTS metal_finish text,
  ADD COLUMN IF NOT EXISTS closure_config text,
  ADD COLUMN IF NOT EXISTS assembly_structure jsonb;

UPDATE studio_base_designs
SET
  layout_type = assembly_config ->> 'layoutType',
  metal_finish = assembly_config ->> 'metalFinish',
  closure_config = assembly_config ->> 'closureConfig',
  assembly_structure = assembly_config -> 'assemblyStructure'
WHERE assembly_config IS NOT NULL
  AND jsonb_typeof(assembly_config) = 'object';

-- ---------------------------------------------------------------------------
-- 5. Pricing rule condition value -> typed columns
-- ---------------------------------------------------------------------------

ALTER TABLE studio_pricing_rule_conditions
  ADD COLUMN IF NOT EXISTS condition_min numeric,
  ADD COLUMN IF NOT EXISTS condition_key text,
  ADD COLUMN IF NOT EXISTS condition_operand text;

UPDATE studio_pricing_rule_conditions
SET
  condition_min = CASE
    WHEN jsonb_typeof(condition_value) = 'number' THEN (condition_value #>> '{}')::numeric
    WHEN condition_value ? 'min' AND jsonb_typeof(condition_value -> 'min') = 'number'
      THEN (condition_value ->> 'min')::numeric
    ELSE NULL
  END,
  condition_key = COALESCE(
    NULLIF(condition_value ->> 'key', ''),
    NULLIF(condition_value ->> 'attribute', '')
  ),
  condition_operand = COALESCE(
    NULLIF(condition_value ->> 'value', ''),
    NULLIF(condition_value ->> 'prefix', ''),
    CASE WHEN jsonb_typeof(condition_value) = 'string' THEN condition_value #>> '{}' ELSE NULL END
  )
WHERE condition_value IS NOT NULL
  AND jsonb_typeof(condition_value) IN ('object', 'number', 'string')
  AND condition_value <> '{}'::jsonb
  AND condition_value <> 'null'::jsonb;

-- ---------------------------------------------------------------------------
-- 6. Dead column cleanup
-- ---------------------------------------------------------------------------

ALTER TABLE IF EXISTS studio_design_rules_v2
  DROP COLUMN IF EXISTS custom_rules;

COMMIT;
