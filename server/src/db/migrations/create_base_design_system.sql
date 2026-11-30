-- ============================================================================
-- NEW BASE DESIGN SYSTEM - FUTURE-ORIENTED ADMIN-DRIVEN ARCHITECTURE
-- ============================================================================
-- This system allows admin to create base designs (bracelet shapes) visually
-- Frontend renders exactly what admin configures - no hardcoding
-- Supports future product types beyond Memory Wire and Elastic Thread

-- 1. Base Designs Table - Stores the bracelet base shape (canvas)
CREATE TABLE IF NOT EXISTS studio_base_designs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  
  -- Category linkage (studio_categories uses VARCHAR id)
  category_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE CASCADE,
  subcategory_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE SET NULL,
  
  -- Canvas configuration
  canvas_width INTEGER NOT NULL DEFAULT 500,
  canvas_height INTEGER NOT NULL DEFAULT 500,
  view_box VARCHAR(50) NOT NULL DEFAULT '0 0 500 500',
  
  -- Base type configuration
  base_type VARCHAR(50) NOT NULL, -- 'circular_360', 'linear', 'custom', etc.
  base_shape_data JSONB, -- Stores shape-specific data (radius, arc, etc.)
  
  -- Metadata
  is_published BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Constraints
  CONSTRAINT base_design_name_unique UNIQUE (name, category_id)
);

-- 2. Base Design Nodes Table - Stores individual nodes (connectors, attachment points)
CREATE TABLE IF NOT EXISTS studio_base_design_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_design_id UUID NOT NULL REFERENCES studio_base_designs(id) ON DELETE CASCADE,
  
  -- Node identification
  node_key VARCHAR(100) NOT NULL, -- e.g., 'connector-a', 'connector-b', 'bottom-connector'
  role VARCHAR(100) NOT NULL, -- 'connector', 'attachment_point', 'charm_slot', etc.
  display_name VARCHAR(255) NOT NULL,
  
  -- Position and dimensions (on 500x500 canvas)
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 16,
  height INTEGER NOT NULL DEFAULT 16,
  rotation_deg NUMERIC(5,2) DEFAULT 0,
  z_index INTEGER DEFAULT 10,
  
  -- Visibility and configuration
  visible BOOLEAN DEFAULT true,
  is_customer_selectable BOOLEAN DEFAULT false,
  is_required BOOLEAN DEFAULT false,
  
  -- Material linkage (studio_materials uses VARCHAR id)
  default_material_id VARCHAR(36) REFERENCES studio_materials(id) ON DELETE SET NULL,
  default_variant_sku VARCHAR(100),
  allowed_material_ids VARCHAR(36)[] DEFAULT '{}',
  allowed_variant_skus VARCHAR(100)[] DEFAULT '{}',
  
  -- Custom configuration
  config_data JSONB DEFAULT '{}', -- Stores role-specific config (chain config, etc.)
  
  -- Closure/finish applicability
  closure_applicability VARCHAR(100)[] DEFAULT '{}', -- ['no_hanging', 'single_hanging', 'double_hanging']
  finish_applicability VARCHAR(50)[] DEFAULT '{}', -- ['silver', 'gold']
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  CONSTRAINT base_design_node_key_unique UNIQUE (base_design_id, node_key)
);

-- 3. Base Design Connections Table - Stores connections between nodes
CREATE TABLE IF NOT EXISTS studio_base_design_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_design_id UUID NOT NULL REFERENCES studio_base_designs(id) ON DELETE CASCADE,
  
  -- Connection identification
  connection_key VARCHAR(100) NOT NULL,
  from_node_key VARCHAR(100) NOT NULL,
  to_node_key VARCHAR(100) NOT NULL,
  connection_type VARCHAR(100) NOT NULL, -- 'structural', 'interlocking', 'chain_to_charm', etc.
  
  -- Connection configuration
  config_data JSONB DEFAULT '{}',
  
  -- Closure/finish applicability
  closure_applicability VARCHAR(100)[] DEFAULT '{}',
  finish_applicability VARCHAR(50)[] DEFAULT '{}',
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  CONSTRAINT base_design_connection_key_unique UNIQUE (base_design_id, connection_key)
);

-- 4. Base Design Variants Table - Stores closure/finish combinations
CREATE TABLE IF NOT EXISTS studio_base_design_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_design_id UUID NOT NULL REFERENCES studio_base_designs(id) ON DELETE CASCADE,
  
  -- Variant identification
  variant_name VARCHAR(255) NOT NULL,
  closure_config VARCHAR(50) NOT NULL, -- 'no_hanging', 'single_hanging', 'double_hanging'
  metal_finish VARCHAR(50) NOT NULL, -- 'silver', 'gold', 'none'
  
  -- Variant-specific overrides
  override_nodes JSONB DEFAULT '{}', -- Override node properties for this variant
  override_connections JSONB DEFAULT '{}', -- Override connections for this variant
  additional_nodes JSONB DEFAULT '[]', -- Additional nodes for this variant
  additional_connections JSONB DEFAULT '[]', -- Additional connections for this variant
  
  -- Metadata
  is_published BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  CONSTRAINT base_design_variant_unique UNIQUE (base_design_id, closure_config, metal_finish)
);

-- 5. Design Rules Table - Enhanced for new system
CREATE TABLE IF NOT EXISTS studio_design_rules_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  
  -- Applicability
  base_design_id UUID REFERENCES studio_base_designs(id) ON DELETE CASCADE,
  category_id VARCHAR(36) REFERENCES studio_categories(id) ON DELETE SET NULL,
  construction_method_id VARCHAR(36) REFERENCES studio_construction_methods(id) ON DELETE SET NULL,
  
  -- Design constraints
  min_wrist_mm NUMERIC(6,2),
  max_wrist_mm NUMERIC(6,2),
  min_components INTEGER,
  max_components INTEGER,
  max_charms INTEGER,
  charm_count_mode VARCHAR(50) DEFAULT 'total_units', -- 'total_units' or 'distinct_types'
  fit_allowance_mm NUMERIC(6,2),
  
  -- Material constraints
  permitted_bead_sizes_mm NUMERIC(5,2)[],
  allowed_material_types VARCHAR(100)[],
  
  -- Custom rules
  custom_rules JSONB DEFAULT '{}',
  
  -- Metadata
  is_published BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_base_designs_category ON studio_base_designs(category_id);
CREATE INDEX IF NOT EXISTS idx_base_designs_subcategory ON studio_base_designs(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_base_design_nodes_base ON studio_base_design_nodes(base_design_id);
CREATE INDEX IF NOT EXISTS idx_base_design_connections_base ON studio_base_design_connections(base_design_id);
CREATE INDEX IF NOT EXISTS idx_base_design_variants_base ON studio_base_design_variants(base_design_id);
CREATE INDEX IF NOT EXISTS idx_design_rules_v2_base ON studio_design_rules_v2(base_design_id);
CREATE INDEX IF NOT EXISTS idx_design_rules_v2_category ON studio_design_rules_v2(category_id);

-- Comments for documentation
COMMENT ON TABLE studio_base_designs IS 'Stores bracelet base shapes (canvas) configured by admin';
COMMENT ON TABLE studio_base_design_nodes IS 'Stores individual nodes (connectors, attachment points) within a base design';
COMMENT ON TABLE studio_base_design_connections IS 'Stores connections between nodes in a base design';
COMMENT ON TABLE studio_base_design_variants IS 'Stores closure/finish variants of base designs';
COMMENT ON TABLE studio_design_rules_v2 IS 'Enhanced design rules for the new base design system';
