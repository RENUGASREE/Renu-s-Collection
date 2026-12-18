-- ============================================================================
-- MIGRATION 037: Categories replace Studio construction methods
-- ============================================================================
-- Construction methods (studio_construction_methods +
-- studio_construction_materials) are merged into studio_categories:
--   * component_role_id + assembly_config move onto the category row
--   * permitted-material requirements move to studio_category_materials
--   * every construction_method_id FK gains a category_id counterpart
-- Old tables are left in place (deprecated) so a rolling deploy cannot break;
-- they are dropped by a later cleanup migration once verified.
-- ============================================================================

-- 1. Construction profile fields on categories -------------------------------
ALTER TABLE studio_categories
    ADD COLUMN IF NOT EXISTS component_role_id UUID NULL REFERENCES studio_component_roles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS assembly_config JSONB NULL,
    ADD COLUMN IF NOT EXISTS base_material_type VARCHAR(50) NULL;

-- 2. Permitted materials per category (was studio_construction_materials) ----
CREATE TABLE IF NOT EXISTS studio_category_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id VARCHAR(36) NULL REFERENCES studio_categories(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES studio_materials(id) ON DELETE RESTRICT,
    required_quantity NUMERIC NOT NULL DEFAULT 1,
    unit_id UUID NOT NULL,
    is_optional BOOLEAN NOT NULL DEFAULT FALSE,
    position_order INTEGER NOT NULL DEFAULT 0,
    selection_policy VARCHAR(30) NOT NULL DEFAULT 'customer_selects',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_studio_category_materials_category
    ON studio_category_materials (category_id);

-- 3. Repoint component/selection/snapshot references --------------------------
ALTER TABLE studio_base_design_components
    ADD COLUMN IF NOT EXISTS category_id VARCHAR(36) NULL REFERENCES studio_categories(id) ON DELETE RESTRICT;

ALTER TABLE studio_customer_design_materials
    ADD COLUMN IF NOT EXISTS category_id VARCHAR(36) NULL;

ALTER TABLE studio_order_snapshot_materials
    ADD COLUMN IF NOT EXISTS category_id VARCHAR(36) NULL;

-- New writes only populate category_id; relax the legacy NOT NULL columns.
ALTER TABLE studio_base_design_components
    ALTER COLUMN construction_method_id DROP NOT NULL;
ALTER TABLE studio_customer_design_materials
    ALTER COLUMN construction_method_id DROP NOT NULL;

-- 4. Data migration: methods -> categories ------------------------------------
-- Match each construction method to its root category (slug = slugified name,
-- with explicit aliases for the two seeded methods).
UPDATE studio_categories c
SET component_role_id = m.component_role_id,
    assembly_config = jsonb_build_object(
        'layoutType', m.layout_type,
        'closureConfig', m.closure_config,
        'defaultMetalFinish', m.default_metal_finish,
        'endLoopsInsideCoil', m.end_loops_inside_coil,
        'allowedMetalFinishes', m.allowed_metal_finishes,
        'leftExtension', jsonb_build_object(
            'enabled', m.left_extension_enabled,
            'lengthMm', m.left_extension_length_mm
        ),
        'rightExtension', jsonb_build_object(
            'enabled', m.right_extension_enabled,
            'lengthMm', m.right_extension_length_mm
        )
    ),
    base_material_type = CASE m.method_code
        WHEN 'MEMORY-WIRE-BRACELET' THEN 'memory_wire'
        WHEN 'ELASTIC-BRACELET' THEN 'elastic_cord'
        ELSE NULL END
FROM studio_construction_methods m
WHERE c.parent_id IS NULL
  AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
  );

-- Copy permitted materials onto the matched root categories.
INSERT INTO studio_category_materials
    (category_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at)
SELECT c.id, cm.material_id, cm.required_quantity, cm.unit_id, cm.is_optional,
       cm.position_order, cm.selection_policy, cm.created_at, cm.updated_at
FROM studio_construction_materials cm
JOIN studio_construction_methods m ON m.id = cm.construction_method_id
JOIN studio_categories c ON c.parent_id IS NULL AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
)
WHERE NOT EXISTS (
    SELECT 1 FROM studio_category_materials x
    WHERE x.category_id = c.id AND x.material_id = cm.material_id
);

-- 5. Repoint base design components ------------------------------------------
-- Prefer the design's own subcategory/category link; fall back to the
-- method -> root category map for unlinked designs.
UPDATE studio_base_design_components comp
SET category_id = COALESCE(d.subcategory_id, d.category_id)
FROM studio_base_designs d
WHERE comp.base_design_id = d.id
  AND comp.category_id IS NULL;

UPDATE studio_base_design_components comp
SET category_id = c.id
FROM studio_construction_methods m
JOIN studio_categories c ON c.parent_id IS NULL AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
)
WHERE comp.construction_method_id = m.id
  AND comp.category_id IS NULL;

-- 6. Repoint customer-design selections, order snapshots, design rules --------
UPDATE studio_customer_design_materials t
SET category_id = c.id
FROM studio_construction_methods m
JOIN studio_categories c ON c.parent_id IS NULL AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
)
WHERE t.construction_method_id = m.id AND t.category_id IS NULL;

UPDATE studio_order_snapshot_materials t
SET category_id = c.id
FROM studio_construction_methods m
JOIN studio_categories c ON c.parent_id IS NULL AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
)
WHERE t.construction_method_id = m.id AND t.category_id IS NULL;

UPDATE studio_design_rules_v2 t
SET category_id = c.id
FROM studio_construction_methods m
JOIN studio_categories c ON c.parent_id IS NULL AND (
    (m.method_code = 'ELASTIC-BRACELET' AND c.slug = 'elastic-thread-bracelet')
    OR (m.method_code = 'MEMORY-WIRE-BRACELET' AND c.slug = 'memory-wire-bracelet')
    OR c.slug = lower(regexp_replace(m.method_name, '[^a-zA-Z0-9]+', '-', 'g'))
)
WHERE t.construction_method_id = m.id::text AND t.category_id IS NULL;

-- 7. Pricing scope: construction_method -> category ---------------------------
UPDATE pricing_scope_types
SET scope_type = 'category',
    scope_name = 'Category',
    description = 'Applies to selections using a studio category'
WHERE scope_type = 'construction_method';

-- Existing rules' rule_code values are method UUIDs; remapped to category
-- UUIDs by scripts/migrate-methods-to-categories.ts (data-dependent mapping).
