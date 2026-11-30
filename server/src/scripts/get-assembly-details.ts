import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Getting detailed assembly structure data...");
  PostgresDatabase.initialize();

  const asmRes = await PostgresDatabase.query(
    "SELECT id, name, construction_method_id, canvas_config, nodes, connections, closure_config FROM studio_assembly_structures ORDER BY name;"
  );

  console.log("\nAssembly Structure Details:");
  for (const asm of asmRes.rows) {
    console.log(`\n=== ${asm.name} ===`);
    console.log(`ID: ${asm.id}`);
    console.log(`Closure Config: ${asm.closure_config}`);
    console.log(`Canvas Config:`, JSON.stringify(asm.canvas_config, null, 2));
    console.log(`Nodes:`, JSON.stringify(asm.nodes, null, 2));
    console.log(`Connections:`, JSON.stringify(asm.connections, null, 2));
  }

  await PostgresDatabase.close();
}

main().catch(console.error);
