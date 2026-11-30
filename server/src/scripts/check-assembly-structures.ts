import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Checking existing assembly structures...");
  PostgresDatabase.initialize();

  // Check schema of studio_assembly_structures
  const schemaRes = await PostgresDatabase.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'studio_assembly_structures' ORDER BY ordinal_position;"
  );
  console.log("\nstudio_assembly_structures table schema:");
  console.table(schemaRes.rows);

  // Check existing assembly structures
  const asmRes = await PostgresDatabase.query(
    "SELECT id, name, construction_method_id, canvas_config, is_published, is_active FROM studio_assembly_structures ORDER BY name;"
  );
  console.log("\nExisting assembly structures:");
  console.table(asmRes.rows);

  await PostgresDatabase.close();
}

main().catch(console.error);
