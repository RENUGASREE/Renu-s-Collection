-- Run this in Supabase SQL Editor to recreate base designs
-- This will delete existing base designs first, then recreate them

-- DELETE EXISTING BASE DESIGNS
DELETE FROM studio_base_design_variants 
WHERE base_design_id IN (
  SELECT id FROM studio_base_designs 
  WHERE name IN ('Memory Wire - Circular Base', 'Elastic Thread - Circular Base')
);

DELETE FROM studio_base_design_connections 
WHERE base_design_id IN (
  SELECT id FROM studio_base_designs 
  WHERE name IN ('Memory Wire - Circular Base', 'Elastic Thread - Circular Base')
);

DELETE FROM studio_base_design_nodes 
WHERE base_design_id IN (
  SELECT id FROM studio_base_designs 
  WHERE name IN ('Memory Wire - Circular Base', 'Elastic Thread - Circular Base')
);

DELETE FROM studio_base_designs 
WHERE name IN ('Memory Wire - Circular Base', 'Elastic Thread - Circular Base');

-- Now recreate the base designs

-- MEMORY WIRE BASE DESIGN
INSERT INTO studio_base_designs 
(name, description, category_id, canvas_width, canvas_height, view_box, base_type, base_shape_data, is_published, is_active, display_order)
VALUES (
  'Memory Wire - Circular Base',
  '360° circular memory wire loop base for bracelets',
  (SELECT id FROM studio_categories WHERE slug = 'memory-wire' LIMIT 1),
  500,
  500,
  '0 0 500 500',
  'memory_wire_loop',
  '{"radius": 150, "center_x": 250, "center_y": 250, "wire_thickness_mm": 0.8, "inner_diameter_mm": 65}',
  true,
  true,
  1
);

-- MEMORY WIRE NODES
INSERT INTO studio_base_design_nodes 
(base_design_id, node_key, role, display_name, x, y, width, height, rotation_deg, z_index, visible, is_customer_selectable, is_required, config_data, closure_applicability, finish_applicability)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Memory Wire - Circular Base' LIMIT 1),
  'connector-a',
  'connector',
  'Connector A (Left End)',
  100,
  250,
  16,
  16,
  0,
  10,
  true,
  false,
  true,
  '{}',
  ARRAY['no_hanging', 'single_hanging', 'double_hanging'],
  ARRAY['silver', 'gold']
),
(
  (SELECT id FROM studio_base_designs WHERE name = 'Memory Wire - Circular Base' LIMIT 1),
  'connector-b',
  'connector',
  'Connector B (Right End)',
  400,
  250,
  16,
  16,
  0,
  10,
  true,
  false,
  true,
  '{}',
  ARRAY['no_hanging', 'single_hanging', 'double_hanging'],
  ARRAY['silver', 'gold']
);

-- MEMORY WIRE VARIANTS
-- No Hanging - Silver
INSERT INTO studio_base_design_variants 
(base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Memory Wire - Circular Base' LIMIT 1),
  'No Hanging - Silver',
  'no_hanging',
  'silver',
  '{}',
  '{}',
  '[
    {
      "node_key": "clasp",
      "role": "lobster_clasp",
      "display_name": "Lobster Clasp",
      "x": 100,
      "y": 270,
      "width": 24,
      "height": 36,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "charm-slot",
      "role": "charm_slot",
      "display_name": "Charm Slot",
      "x": 400,
      "y": 330,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  '[
    {
      "connection_key": "conn-a-to-clasp",
      "from_node_key": "connector-a",
      "to_node_key": "clasp",
      "connection_type": "connector_to_clasp",
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-b-to-charm",
      "from_node_key": "connector-b",
      "to_node_key": "charm-slot",
      "connection_type": "interlocking",
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  true,
  true,
  1
);

-- Single Hanging - Silver
INSERT INTO studio_base_design_variants 
(base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Memory Wire - Circular Base' LIMIT 1),
  'Single Hanging - Silver',
  'single_hanging',
  'silver',
  '{}',
  '{}',
  '[
    {
      "node_key": "clasp",
      "role": "lobster_clasp",
      "display_name": "Lobster Clasp",
      "x": 100,
      "y": 270,
      "width": 24,
      "height": 36,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "extension-chain",
      "role": "extension_chain",
      "display_name": "Extension Chain",
      "x": 400,
      "y": 270,
      "width": 30,
      "height": 70,
      "rotation_deg": 0,
      "z_index": 11,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {"chain_config": {"length_mm": 30, "curvature": 14, "link_spacing_px": 7, "link_width_px": 5, "link_height_px": 9}},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "charm-slot",
      "role": "charm_slot",
      "display_name": "Charm Slot",
      "x": 400,
      "y": 340,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  '[
    {
      "connection_key": "conn-a-to-clasp",
      "from_node_key": "connector-a",
      "to_node_key": "clasp",
      "connection_type": "connector_to_clasp",
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-b-to-chain",
      "from_node_key": "connector-b",
      "to_node_key": "extension-chain",
      "connection_type": "jumpring_to_chain",
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-chain-to-charm",
      "from_node_key": "extension-chain",
      "to_node_key": "charm-slot",
      "connection_type": "chain_to_charm",
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  true,
  true,
  2
);

-- Double Hanging - Silver
INSERT INTO studio_base_design_variants 
(base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Memory Wire - Circular Base' LIMIT 1),
  'Double Hanging - Silver',
  'double_hanging',
  'silver',
  '{}',
  '{}',
  '[
    {
      "node_key": "clasp",
      "role": "lobster_clasp",
      "display_name": "Lobster Clasp",
      "x": 100,
      "y": 270,
      "width": 24,
      "height": 36,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "extension-chain-a",
      "role": "extension_chain",
      "display_name": "Extension Chain A (Left)",
      "x": 100,
      "y": 310,
      "width": 30,
      "height": 70,
      "rotation_deg": -10,
      "z_index": 11,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {"chain_config": {"length_mm": 30, "curvature": -14, "link_spacing_px": 7, "link_width_px": 5, "link_height_px": 9}},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "charm-slot-a",
      "role": "charm_slot",
      "display_name": "Charm Slot A (Left)",
      "x": 84,
      "y": 380,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver", "gold"]
    },
    {
      "node_key": "extension-chain-b",
      "role": "extension_chain",
      "display_name": "Extension Chain B (Right)",
      "x": 400,
      "y": 270,
      "width": 30,
      "height": 70,
      "rotation_deg": 0,
      "z_index": 11,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {"chain_config": {"length_mm": 30, "curvature": 14, "link_spacing_px": 7, "link_width_px": 5, "link_height_px": 9}},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "node_key": "charm-slot-b",
      "role": "charm_slot",
      "display_name": "Charm Slot B (Right)",
      "x": 416,
      "y": 340,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  '[
    {
      "connection_key": "conn-a-to-clasp",
      "from_node_key": "connector-a",
      "to_node_key": "clasp",
      "connection_type": "connector_to_clasp",
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-clasp-to-chain-a",
      "from_node_key": "clasp",
      "to_node_key": "extension-chain-a",
      "connection_type": "jumpring_to_chain",
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-chain-a-to-charm-a",
      "from_node_key": "extension-chain-a",
      "to_node_key": "charm-slot-a",
      "connection_type": "chain_to_charm",
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver", "gold"]
    },
    {
      "connection_key": "conn-b-to-chain-b",
      "from_node_key": "connector-b",
      "to_node_key": "extension-chain-b",
      "connection_type": "jumpring_to_chain",
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver"]
    },
    {
      "connection_key": "conn-chain-b-to-charm-b",
      "from_node_key": "extension-chain-b",
      "to_node_key": "charm-slot-b",
      "connection_type": "chain_to_charm",
      "config_data": {},
      "closure_applicability": ["double_hanging"],
      "finish_applicability": ["silver", "gold"]
    }
  ]',
  true,
  true,
  3
);

-- ELASTIC THREAD BASE DESIGN
INSERT INTO studio_base_designs 
(name, description, category_id, canvas_width, canvas_height, view_box, base_type, base_shape_data, is_published, is_active, display_order)
VALUES (
  'Elastic Thread - Circular Base',
  'Circular elastic thread loop base for bracelets',
  (SELECT id FROM studio_categories WHERE slug = 'elastic-thread' LIMIT 1),
  500,
  500,
  '0 0 500 500',
  'elastic_loop',
  '{"radius": 150, "center_x": 250, "center_y": 250, "cord_diameter_mm": 1}',
  true,
  true,
  1
);

-- ELASTIC THREAD NODE
INSERT INTO studio_base_design_nodes 
(base_design_id, node_key, role, display_name, x, y, width, height, rotation_deg, z_index, visible, is_customer_selectable, is_required, config_data, closure_applicability, finish_applicability)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Elastic Thread - Circular Base' LIMIT 1),
  'bottom-connector',
  'connector',
  'Bottom Connector',
  250,
  405,
  16,
  16,
  0,
  10,
  true,
  false,
  true,
  '{}',
  ARRAY['no_hanging', 'single_hanging'],
  ARRAY['none']
);

-- ELASTIC THREAD VARIANTS
-- No Hanging
INSERT INTO studio_base_design_variants 
(base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Elastic Thread - Circular Base' LIMIT 1),
  'No Hanging',
  'no_hanging',
  'none',
  '{}',
  '{}',
  '[
    {
      "node_key": "charm-slot",
      "role": "charm_slot",
      "display_name": "Charm Slot",
      "x": 250,
      "y": 485,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["none"]
    }
  ]',
  '[
    {
      "connection_key": "conn-connector-to-charm",
      "from_node_key": "bottom-connector",
      "to_node_key": "charm-slot",
      "connection_type": "interlocking",
      "config_data": {},
      "closure_applicability": ["no_hanging"],
      "finish_applicability": ["none"]
    }
  ]',
  true,
  true,
  1
);

-- Single Hanging
INSERT INTO studio_base_design_variants 
(base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
VALUES 
(
  (SELECT id FROM studio_base_designs WHERE name = 'Elastic Thread - Circular Base' LIMIT 1),
  'Single Hanging',
  'single_hanging',
  'none',
  '{}',
  '{}',
  '[
    {
      "node_key": "extension-chain",
      "role": "extension_chain",
      "display_name": "Extension Chain",
      "x": 250,
      "y": 412,
      "width": 30,
      "height": 70,
      "rotation_deg": 0,
      "z_index": 11,
      "visible": true,
      "is_customer_selectable": false,
      "is_required": true,
      "config_data": {"chain_config": {"length_mm": 30, "curvature": 0, "link_spacing_px": 7, "link_width_px": 5, "link_height_px": 9}},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["none"]
    },
    {
      "node_key": "charm-slot",
      "role": "charm_slot",
      "display_name": "Charm Slot",
      "x": 250,
      "y": 485,
      "width": 32,
      "height": 32,
      "rotation_deg": 0,
      "z_index": 12,
      "visible": true,
      "is_customer_selectable": true,
      "is_required": false,
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["none"]
    }
  ]',
  '[
    {
      "connection_key": "conn-connector-to-chain",
      "from_node_key": "bottom-connector",
      "to_node_key": "extension-chain",
      "connection_type": "interlocking",
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["none"]
    },
    {
      "connection_key": "conn-chain-to-charm",
      "from_node_key": "extension-chain",
      "to_node_key": "charm-slot",
      "connection_type": "chain_to_charm",
      "config_data": {},
      "closure_applicability": ["single_hanging"],
      "finish_applicability": ["none"]
    }
  ]',
  true,
  true,
  2
);
