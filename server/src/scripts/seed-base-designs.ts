import { PostgresDatabase } from "../db/postgres.js";

async function seedBaseDesigns() {
  await PostgresDatabase.initialize();

  console.log("Seeding base designs for Memory Wire and Elastic Thread...");

  // Get category IDs
  const { rows: categories } = await PostgresDatabase.query(
    `SELECT id, slug FROM studio_categories WHERE slug IN ('memory-wire', 'elastic-thread')`
  );

  const memoryWireCategory = categories.find((c: any) => c.slug === "memory-wire");
  const elasticThreadCategory = categories.find((c: any) => c.slug === "elastic-thread");

  if (!memoryWireCategory || !elasticThreadCategory) {
    console.error("Categories not found. Please create them first.");
    return;
  }

  console.log("Memory Wire Category ID:", memoryWireCategory.id);
  console.log("Elastic Thread Category ID:", elasticThreadCategory.id);

  // Create Memory Wire Base Design (360° circular loop)
  const memoryWireBase = await PostgresDatabase.query(
    `INSERT INTO studio_base_designs 
     (name, description, category_id, canvas_width, canvas_height, view_box, base_type, base_shape_data, is_published, is_active, display_order)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      "Memory Wire - Circular Base",
      "360° circular memory wire loop base for bracelets",
      memoryWireCategory.id,
      500,
      500,
      "0 0 500 500",
      "memory_wire_loop",
      JSON.stringify({
        radius: 150,
        center_x: 250,
        center_y: 250,
        wire_thickness_mm: 0.8,
        inner_diameter_mm: 65,
      }),
      true,
      true,
      1,
    ]
  );

  const memoryWireBaseId = memoryWireBase.rows[0].id;
  console.log("✓ Created Memory Wire Base Design:", memoryWireBaseId);

  // Create Memory Wire nodes (connectors at ends)
  const connectorA = await PostgresDatabase.query(
    `INSERT INTO studio_base_design_nodes 
     (base_design_id, node_key, role, display_name, x, y, width, height, rotation_deg, z_index, visible, is_customer_selectable, is_required, config_data, closure_applicability, finish_applicability)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      memoryWireBaseId,
      "connector-a",
      "connector",
      "Connector A (Left End)",
      100,
      250,
      16,
      16,
      0,
      10,
      true,
      false,
      true,
      {},
      ["no_hanging", "single_hanging", "double_hanging"],
      ["silver", "gold"],
    ]
  );

  const connectorB = await PostgresDatabase.query(
    `INSERT INTO studio_base_design_nodes 
     (base_design_id, node_key, role, display_name, x, y, width, height, rotation_deg, z_index, visible, is_customer_selectable, is_required, config_data, closure_applicability, finish_applicability)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      memoryWireBaseId,
      "connector-b",
      "connector",
      "Connector B (Right End)",
      400,
      250,
      16,
      16,
      0,
      10,
      true,
      false,
      true,
      {},
      ["no_hanging", "single_hanging", "double_hanging"],
      ["silver", "gold"],
    ]
  );

  console.log("✓ Created Memory Wire connectors");

  // Create Elastic Thread Base Design (circular loop)
  const elasticThreadBase = await PostgresDatabase.query(
    `INSERT INTO studio_base_designs 
     (name, description, category_id, canvas_width, canvas_height, view_box, base_type, base_shape_data, is_published, is_active, display_order)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      "Elastic Thread - Circular Base",
      "Circular elastic thread loop base for bracelets",
      elasticThreadCategory.id,
      500,
      500,
      "0 0 500 500",
      "elastic_loop",
      JSON.stringify({
        radius: 150,
        center_x: 250,
        center_y: 250,
        cord_diameter_mm: 1,
      }),
      true,
      true,
      1,
    ]
  );

  const elasticThreadBaseId = elasticThreadBase.rows[0].id;
  console.log("✓ Created Elastic Thread Base Design:", elasticThreadBaseId);

  // Create Elastic Thread nodes (bottom connector)
  const bottomConnector = await PostgresDatabase.query(
    `INSERT INTO studio_base_design_nodes 
     (base_design_id, node_key, role, display_name, x, y, width, height, rotation_deg, z_index, visible, is_customer_selectable, is_required, config_data, closure_applicability, finish_applicability)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      elasticThreadBaseId,
      "bottom-connector",
      "connector",
      "Bottom Connector",
      250,
      405,
      16,
      16,
      0,
      10,
      true,
      false,
      true,
      {},
      ["no_hanging", "single_hanging"],
      ["none"],
    ]
  );

  console.log("✓ Created Elastic Thread bottom connector");

  // Create Memory Wire variants (no_hanging, single_hanging, double_hanging)
  const memoryWireVariants = [
    {
      variant_name: "No Hanging - Silver",
      closure_config: "no_hanging",
      metal_finish: "silver",
      override_nodes: {},
      override_connections: {},
      additional_nodes: [
        {
          node_key: "clasp",
          role: "lobster_clasp",
          display_name: "Lobster Clasp",
          x: 100,
          y: 270,
          width: 24,
          height: 36,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "charm-slot",
          role: "charm_slot",
          display_name: "Charm Slot",
          x: 400,
          y: 330,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
      additional_connections: [
        {
          connection_key: "conn-a-to-clasp",
          from_node_key: "connector-a",
          to_node_key: "clasp",
          connection_type: "connector_to_clasp",
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-b-to-charm",
          from_node_key: "connector-b",
          to_node_key: "charm-slot",
          connection_type: "interlocking",
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
    },
    {
      variant_name: "Single Hanging - Silver",
      closure_config: "single_hanging",
      metal_finish: "silver",
      override_nodes: {},
      override_connections: {},
      additional_nodes: [
        {
          node_key: "clasp",
          role: "lobster_clasp",
          display_name: "Lobster Clasp",
          x: 100,
          y: 270,
          width: 24,
          height: 36,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "extension-chain",
          role: "extension_chain",
          display_name: "Extension Chain",
          x: 400,
          y: 270,
          width: 30,
          height: 70,
          rotation_deg: 0,
          z_index: 11,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {
            chain_config: {
              length_mm: 30,
              curvature: 14,
              link_spacing_px: 7,
              link_width_px: 5,
              link_height_px: 9,
            },
          },
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "charm-slot",
          role: "charm_slot",
          display_name: "Charm Slot",
          x: 400,
          y: 340,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
      additional_connections: [
        {
          connection_key: "conn-a-to-clasp",
          from_node_key: "connector-a",
          to_node_key: "clasp",
          connection_type: "connector_to_clasp",
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-b-to-chain",
          from_node_key: "connector-b",
          to_node_key: "extension-chain",
          connection_type: "jumpring_to_chain",
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-chain-to-charm",
          from_node_key: "extension-chain",
          to_node_key: "charm-slot",
          connection_type: "chain_to_charm",
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
    },
    {
      variant_name: "Double Hanging - Silver",
      closure_config: "double_hanging",
      metal_finish: "silver",
      override_nodes: {},
      override_connections: {},
      additional_nodes: [
        {
          node_key: "clasp",
          role: "lobster_clasp",
          display_name: "Lobster Clasp",
          x: 100,
          y: 270,
          width: 24,
          height: 36,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "extension-chain-a",
          role: "extension_chain",
          display_name: "Extension Chain A (Left)",
          x: 100,
          y: 310,
          width: 30,
          height: 70,
          rotation_deg: -10,
          z_index: 11,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {
            chain_config: {
              length_mm: 30,
              curvature: -14,
              link_spacing_px: 7,
              link_width_px: 5,
              link_height_px: 9,
            },
          },
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "charm-slot-a",
          role: "charm_slot",
          display_name: "Charm Slot A (Left)",
          x: 84,
          y: 380,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver", "gold"],
        },
        {
          node_key: "extension-chain-b",
          role: "extension_chain",
          display_name: "Extension Chain B (Right)",
          x: 400,
          y: 270,
          width: 30,
          height: 70,
          rotation_deg: 0,
          z_index: 11,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {
            chain_config: {
              length_mm: 30,
              curvature: 14,
              link_spacing_px: 7,
              link_width_px: 5,
              link_height_px: 9,
            },
          },
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          node_key: "charm-slot-b",
          role: "charm_slot",
          display_name: "Charm Slot B (Right)",
          x: 416,
          y: 340,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
      additional_connections: [
        {
          connection_key: "conn-a-to-clasp",
          from_node_key: "connector-a",
          to_node_key: "clasp",
          connection_type: "connector_to_clasp",
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-clasp-to-chain-a",
          from_node_key: "clasp",
          to_node_key: "extension-chain-a",
          connection_type: "jumpring_to_chain",
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-chain-a-to-charm-a",
          from_node_key: "extension-chain-a",
          to_node_key: "charm-slot-a",
          connection_type: "chain_to_charm",
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver", "gold"],
        },
        {
          connection_key: "conn-b-to-chain-b",
          from_node_key: "connector-b",
          to_node_key: "extension-chain-b",
          connection_type: "jumpring_to_chain",
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver"],
        },
        {
          connection_key: "conn-chain-b-to-charm-b",
          from_node_key: "extension-chain-b",
          to_node_key: "charm-slot-b",
          connection_type: "chain_to_charm",
          config_data: {},
          closure_applicability: ["double_hanging"],
          finish_applicability: ["silver", "gold"],
        },
      ],
    },
  ];

  for (const variant of memoryWireVariants) {
    await PostgresDatabase.query(
      `INSERT INTO studio_base_design_variants 
       (base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        memoryWireBaseId,
        variant.variant_name,
        variant.closure_config,
        variant.metal_finish,
        JSON.stringify(variant.override_nodes),
        JSON.stringify(variant.override_connections),
        JSON.stringify(variant.additional_nodes),
        JSON.stringify(variant.additional_connections),
        true,
        true,
        1,
      ]
    );
    console.log(`✓ Created Memory Wire variant: ${variant.variant_name}`);
  }

  // Create Elastic Thread variants
  const elasticThreadVariants = [
    {
      variant_name: "No Hanging",
      closure_config: "no_hanging",
      metal_finish: "none",
      override_nodes: {},
      override_connections: {},
      additional_nodes: [
        {
          node_key: "charm-slot",
          role: "charm_slot",
          display_name: "Charm Slot",
          x: 250,
          y: 485,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["none"],
        },
      ],
      additional_connections: [
        {
          connection_key: "conn-connector-to-charm",
          from_node_key: "bottom-connector",
          to_node_key: "charm-slot",
          connection_type: "interlocking",
          config_data: {},
          closure_applicability: ["no_hanging"],
          finish_applicability: ["none"],
        },
      ],
    },
    {
      variant_name: "Single Hanging",
      closure_config: "single_hanging",
      metal_finish: "none",
      override_nodes: {},
      override_connections: {},
      additional_nodes: [
        {
          node_key: "extension-chain",
          role: "extension_chain",
          display_name: "Extension Chain",
          x: 250,
          y: 412,
          width: 30,
          height: 70,
          rotation_deg: 0,
          z_index: 11,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          config_data: {
            chain_config: {
              length_mm: 30,
              curvature: 0,
              link_spacing_px: 7,
              link_width_px: 5,
              link_height_px: 9,
            },
          },
          closure_applicability: ["single_hanging"],
          finish_applicability: ["none"],
        },
        {
          node_key: "charm-slot",
          role: "charm_slot",
          display_name: "Charm Slot",
          x: 250,
          y: 485,
          width: 32,
          height: 32,
          rotation_deg: 0,
          z_index: 12,
          visible: true,
          is_customer_selectable: true,
          is_required: false,
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["none"],
        },
      ],
      additional_connections: [
        {
          connection_key: "conn-connector-to-chain",
          from_node_key: "bottom-connector",
          to_node_key: "extension-chain",
          connection_type: "interlocking",
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["none"],
        },
        {
          connection_key: "conn-chain-to-charm",
          from_node_key: "extension-chain",
          to_node_key: "charm-slot",
          connection_type: "chain_to_charm",
          config_data: {},
          closure_applicability: ["single_hanging"],
          finish_applicability: ["none"],
        },
      ],
    },
  ];

  for (const variant of elasticThreadVariants) {
    await PostgresDatabase.query(
      `INSERT INTO studio_base_design_variants 
       (base_design_id, variant_name, closure_config, metal_finish, override_nodes, override_connections, additional_nodes, additional_connections, is_published, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        elasticThreadBaseId,
        variant.variant_name,
        variant.closure_config,
        variant.metal_finish,
        JSON.stringify(variant.override_nodes),
        JSON.stringify(variant.override_connections),
        JSON.stringify(variant.additional_nodes),
        JSON.stringify(variant.additional_connections),
        true,
        true,
        1,
      ]
    );
    console.log(`✓ Created Elastic Thread variant: ${variant.variant_name}`);
  }

  console.log("\n✅ Base design seeding complete!");
  console.log("\nNext steps:");
  console.log("1. Open admin panel to edit base designs visually");
  console.log("2. Use BaseDesignCanvasEditor to modify nodes and connections");
  console.log("3. Frontend will render exactly what you configure");

  await PostgresDatabase.close();
}

seedBaseDesigns().catch(console.error);
