import { PostgresDatabase } from "../db/postgres.js";

// Memory Wire construction method ID
const MEMORY_WIRE_METHOD_ID = '25adb787-1dad-4f84-8b05-706bc1b770b8';

// Memory Wire assembly structures
const memoryWireAssemblies = [
  {
    name: 'Memory Wire - Double Hanging (Double Extension Chains)',
    closure_config: 'double_hanging',
    description: 'Memory wire with end loops, connectors. Left side: connector + lobster clasp + extension chain + charm. Right side: connector + extension chain + charm.',
    nodes: [
      {
        id: 'node-mw-base',
        role: 'bracelet_base',
        displayName: 'Memory Wire Loop Base',
        x: 250,
        y: 250,
        width: 310,
        height: 310,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      },
      {
        id: 'node-connector-a',
        role: 'connector',
        displayName: 'Connector Loop A (Left End - with Clasp)',
        x: 185,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-connector-b',
        role: 'connector',
        displayName: 'Connector Loop B (Right End - with Chain)',
        x: 315,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-clasp',
        role: 'lobster_clasp',
        displayName: 'Lobster Clasp (Left Side)',
        x: 185,
        y: 410,
        width: 24,
        height: 36,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
      {
        id: 'node-chain-a',
        role: 'extension_chain',
        displayName: 'Extension Chain A (Left - from Clasp)',
        x: 185,
        y: 424,
        width: 30,
        height: 70,
        rotationDeg: 10,
        zIndex: 11,
        visible: true,
        chainConfig: {
          lengthMm: 30,
          curvature: -14,
          linkWidthPx: 5,
          linkHeightPx: 9,
          linkSpacingPx: 7,
        },
      },
      {
        id: 'node-chain-b',
        role: 'extension_chain',
        displayName: 'Extension Chain B (Right)',
        x: 315,
        y: 424,
        width: 30,
        height: 70,
        rotationDeg: -10,
        zIndex: 11,
        visible: true,
        chainConfig: {
          lengthMm: 30,
          curvature: 14,
          linkWidthPx: 5,
          linkHeightPx: 9,
          linkSpacingPx: 7,
        },
      },
      {
        id: 'node-charm-slot-a',
        role: 'charm',
        displayName: 'Charm Slot A (Bottom of Left Chain)',
        x: 169,
        y: 485,
        width: 32,
        height: 32,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
      {
        id: 'node-charm-slot-b',
        role: 'charm',
        displayName: 'Charm Slot B (Bottom of Right Chain)',
        x: 331,
        y: 485,
        width: 32,
        height: 32,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
    ],
    connections: [
      {
        id: 'conn-mw-to-conn-a',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-a',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-conn-a-to-clasp',
        fromNodeId: 'node-connector-a',
        toNodeId: 'node-clasp',
        connectionType: 'connector_to_clasp',
      },
      {
        id: 'conn-clasp-to-chain-a',
        fromNodeId: 'node-clasp',
        toNodeId: 'node-chain-a',
        connectionType: 'clasp_to_chain',
      },
      {
        id: 'conn-chain-a-to-charm-a',
        fromNodeId: 'node-chain-a',
        toNodeId: 'node-charm-slot-a',
        connectionType: 'chain_to_charm',
      },
      {
        id: 'conn-mw-to-conn-b',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-b',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-conn-b-to-chain-b',
        fromNodeId: 'node-connector-b',
        toNodeId: 'node-chain-b',
        connectionType: 'jumpring_to_chain',
      },
      {
        id: 'conn-chain-b-to-charm-b',
        fromNodeId: 'node-chain-b',
        toNodeId: 'node-charm-slot-b',
        connectionType: 'chain_to_charm',
      },
    ],
    canvas_config: {
      width: 500,
      height: 500,
      viewBox: '0 0 500 500',
      closureConfig: 'double_hanging',
      metalFinish: 'silver',
    },
  },
  {
    name: 'Memory Wire - Single Hanging (Single Extension Chain)',
    closure_config: 'single_hanging',
    description: 'Memory wire with end loops, connectors. Left side: connector + lobster clasp. Right side: connector + extension chain + charm.',
    nodes: [
      {
        id: 'node-mw-base',
        role: 'bracelet_base',
        displayName: 'Memory Wire Loop Base',
        x: 250,
        y: 250,
        width: 310,
        height: 310,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      },
      {
        id: 'node-connector-a',
        role: 'connector',
        displayName: 'Connector Loop A (Left End - with Clasp)',
        x: 185,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-connector-b',
        role: 'connector',
        displayName: 'Connector Loop B (Right End - with Chain)',
        x: 315,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-clasp',
        role: 'lobster_clasp',
        displayName: 'Lobster Clasp (Left Side)',
        x: 185,
        y: 410,
        width: 24,
        height: 36,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
      {
        id: 'node-chain-b',
        role: 'extension_chain',
        displayName: 'Extension Chain B (Right)',
        x: 315,
        y: 412,
        width: 30,
        height: 70,
        rotationDeg: -10,
        zIndex: 11,
        visible: true,
        chainConfig: {
          lengthMm: 30,
          curvature: 14,
          linkWidthPx: 5,
          linkHeightPx: 9,
          linkSpacingPx: 7,
        },
      },
      {
        id: 'node-charm-slot-b',
        role: 'charm',
        displayName: 'Charm Slot B (Bottom of Right Chain)',
        x: 331,
        y: 485,
        width: 32,
        height: 32,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
    ],
    connections: [
      {
        id: 'conn-mw-to-conn-a',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-a',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-conn-a-to-clasp',
        fromNodeId: 'node-connector-a',
        toNodeId: 'node-clasp',
        connectionType: 'connector_to_clasp',
      },
      {
        id: 'conn-mw-to-conn-b',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-b',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-conn-b-to-chain-b',
        fromNodeId: 'node-connector-b',
        toNodeId: 'node-chain-b',
        connectionType: 'jumpring_to_chain',
      },
      {
        id: 'conn-chain-b-to-charm-b',
        fromNodeId: 'node-chain-b',
        toNodeId: 'node-charm-slot-b',
        connectionType: 'chain_to_charm',
      },
    ],
    canvas_config: {
      width: 500,
      height: 500,
      viewBox: '0 0 500 500',
      closureConfig: 'single_hanging',
      metalFinish: 'silver',
    },
  },
  {
    name: 'Memory Wire - No Hanging (Direct Clasp)',
    closure_config: 'no_hanging',
    description: 'Memory wire with end loops, connectors. Left side: connector + lobster clasp. Right side: connector + charm. No extension chains.',
    nodes: [
      {
        id: 'node-mw-base',
        role: 'bracelet_base',
        displayName: 'Memory Wire Loop Base',
        x: 250,
        y: 250,
        width: 310,
        height: 310,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      },
      {
        id: 'node-connector-a',
        role: 'connector',
        displayName: 'Connector Loop A (Left End - with Clasp)',
        x: 185,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-connector-b',
        role: 'connector',
        displayName: 'Connector Loop B (Right End - with Charm)',
        x: 315,
        y: 395,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-clasp',
        role: 'lobster_clasp',
        displayName: 'Lobster Clasp (Left Side)',
        x: 185,
        y: 410,
        width: 24,
        height: 36,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
      {
        id: 'node-charm-slot',
        role: 'charm',
        displayName: 'Charm Slot (Right Side - Attached to Connector)',
        x: 315,
        y: 475,
        width: 32,
        height: 32,
        rotationDeg: 0,
        zIndex: 12,
        visible: true,
      },
    ],
    connections: [
      {
        id: 'conn-mw-to-conn-a',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-a',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-conn-a-to-clasp',
        fromNodeId: 'node-connector-a',
        toNodeId: 'node-clasp',
        connectionType: 'connector_to_clasp',
      },
      {
        id: 'conn-mw-to-conn-b',
        fromNodeId: 'node-mw-base',
        toNodeId: 'node-connector-b',
        connectionType: 'endpoint_to_connector',
      },
      {
        id: 'conn-connector-b-to-charm',
        fromNodeId: 'node-connector-b',
        toNodeId: 'node-charm-slot',
        connectionType: 'interlocking',
      },
    ],
    canvas_config: {
      width: 500,
      height: 500,
      viewBox: '0 0 500 500',
      closureConfig: 'no_hanging',
      metalFinish: 'silver',
    },
  },
];

async function recreateMemoryWireAssemblies() {
  console.log('Starting Memory Wire assembly recreation...');
  PostgresDatabase.initialize();

  // Delete existing Memory Wire assemblies
  const { rows: existingAssemblies } = await PostgresDatabase.query(
    `SELECT id, name FROM studio_assembly_structures
     WHERE construction_method_id = $1`,
    [MEMORY_WIRE_METHOD_ID]
  );

  if (existingAssemblies.length > 0) {
    console.log(`Deleting ${existingAssemblies.length} existing Memory Wire assemblies...`);
    await PostgresDatabase.query(
      `DELETE FROM studio_assembly_structures
       WHERE construction_method_id = $1`,
      [MEMORY_WIRE_METHOD_ID]
    );
    console.log('Existing assemblies deleted successfully.');
  }

  // Create new assemblies
  for (const assembly of memoryWireAssemblies) {
    console.log(`Creating assembly: ${assembly.name}`);

    const { rows: [newAssembly] } = await PostgresDatabase.query(
      `INSERT INTO studio_assembly_structures
       (name, construction_method_id, closure_config, canvas_config, nodes, connections, is_published)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       RETURNING id, name`,
      [
        assembly.name,
        MEMORY_WIRE_METHOD_ID,
        assembly.closure_config,
        JSON.stringify(assembly.canvas_config),
        JSON.stringify(assembly.nodes),
        JSON.stringify(assembly.connections),
      ]
    );

    console.log(`✓ Created: ${newAssembly.name} (ID: ${newAssembly.id})`);
  }

  console.log('\nMemory Wire assembly recreation complete!');
}

recreateMemoryWireAssemblies().catch(console.error);
