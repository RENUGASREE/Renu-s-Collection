import { PostgresDatabase } from "../db/postgres.js";

// Elastic Thread construction method ID
const ELASTIC_THREAD_METHOD_ID = '954bb799-aef3-4e52-b5fc-5f6546572717';

// Elastic Thread assembly structures
const elasticThreadAssemblies = [
  {
    name: 'Elastic Thread - No Hanging (Continuous Loop with Bottom Connector)',
    closure_config: 'no_hanging',
    description: 'Continuous elastic thread loop with bottom connector and charm slot attached to connector. No extension chains, no lobster clasp.',
    nodes: [
      {
        id: 'node-elastic-base',
        role: 'bracelet_base',
        displayName: 'Elastic Thread Base',
        x: 250,
        y: 250,
        width: 310,
        height: 310,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      },
      {
        id: 'node-bottom-connector',
        role: 'connector',
        displayName: 'Bottom Connector',
        x: 250,
        y: 405,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-charm-slot',
        role: 'charm',
        displayName: 'Charm Slot (Attached to Connector)',
        x: 250,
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
        id: 'conn-base-to-connector',
        fromNodeId: 'node-elastic-base',
        toNodeId: 'node-bottom-connector',
        connectionType: 'structural',
      },
      {
        id: 'conn-connector-to-charm',
        fromNodeId: 'node-bottom-connector',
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
  {
    name: 'Elastic Thread - Single Hanging (Continuous Loop with Extension Chain)',
    closure_config: 'single_hanging',
    description: 'Continuous elastic thread loop with bottom connector, extension chain, and charm slot at end of chain. No lobster clasp.',
    nodes: [
      {
        id: 'node-elastic-base',
        role: 'bracelet_base',
        displayName: 'Elastic Thread Base',
        x: 250,
        y: 250,
        width: 310,
        height: 310,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      },
      {
        id: 'node-bottom-connector',
        role: 'connector',
        displayName: 'Bottom Connector',
        x: 250,
        y: 405,
        width: 16,
        height: 16,
        rotationDeg: 0,
        zIndex: 10,
        visible: true,
      },
      {
        id: 'node-extension-chain',
        role: 'extension_chain',
        displayName: 'Extension Chain',
        x: 250,
        y: 412,
        width: 30,
        height: 70,
        rotationDeg: 0,
        zIndex: 11,
        visible: true,
        chainConfig: {
          lengthMm: 30,
          curvature: 0,
          linkWidthPx: 5,
          linkHeightPx: 9,
          linkSpacingPx: 7,
        },
      },
      {
        id: 'node-charm-slot',
        role: 'charm',
        displayName: 'Charm Slot (End of Chain)',
        x: 250,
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
        id: 'conn-base-to-connector',
        fromNodeId: 'node-elastic-base',
        toNodeId: 'node-bottom-connector',
        connectionType: 'structural',
      },
      {
        id: 'conn-connector-to-chain',
        fromNodeId: 'node-bottom-connector',
        toNodeId: 'node-extension-chain',
        connectionType: 'interlocking',
      },
      {
        id: 'conn-chain-to-charm',
        fromNodeId: 'node-extension-chain',
        toNodeId: 'node-charm-slot',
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
];

async function recreateElasticThreadAssemblies() {
  console.log('Starting Elastic Thread assembly recreation...');
  PostgresDatabase.initialize();

  // Delete existing Elastic Thread assemblies
  const { rows: existingAssemblies } = await PostgresDatabase.query(
    `SELECT id, name FROM studio_assembly_structures
     WHERE construction_method_id = $1`,
    [ELASTIC_THREAD_METHOD_ID]
  );

  if (existingAssemblies.length > 0) {
    console.log(`Deleting ${existingAssemblies.length} existing Elastic Thread assemblies...`);
    await PostgresDatabase.query(
      `DELETE FROM studio_assembly_structures
       WHERE construction_method_id = $1`,
      [ELASTIC_THREAD_METHOD_ID]
    );
    console.log('Existing assemblies deleted successfully.');
  }

  // Create new assemblies
  for (const assembly of elasticThreadAssemblies) {
    console.log(`Creating assembly: ${assembly.name}`);

    const { rows: [newAssembly] } = await PostgresDatabase.query(
      `INSERT INTO studio_assembly_structures
       (name, construction_method_id, closure_config, canvas_config, nodes, connections, is_published)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       RETURNING id, name`,
      [
        assembly.name,
        ELASTIC_THREAD_METHOD_ID,
        assembly.closure_config,
        JSON.stringify(assembly.canvas_config),
        JSON.stringify(assembly.nodes),
        JSON.stringify(assembly.connections),
      ]
    );

    console.log(`✓ Created: ${newAssembly.name} (ID: ${newAssembly.id})`);
  }

  console.log('\nElastic Thread assembly recreation complete!');
}

recreateElasticThreadAssemblies().catch(console.error);
