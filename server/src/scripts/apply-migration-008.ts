import path from "path";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "server/.env") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Applying Migration 008: Add Finish and Closure Options to Construction Methods...");
  PostgresDatabase.initialize();

  const migrationSql = fs.readFileSync(
    path.resolve(process.cwd(), "src/db/migrations/008_add_closure_and_finish_options.sql"),
    "utf8"
  );

  await PostgresDatabase.query(migrationSql);
  console.log("Migration 008 applied successfully.");

  // Verify finish_options and closure_options columns
  const colRes = await PostgresDatabase.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'studio_construction_methods' AND column_name IN ('finish_options', 'closure_options') ORDER BY column_name;"
  );
  console.log("New columns verified on studio_construction_methods:");
  console.table(colRes.rows);

  // Verify closure_config column on assembly structures
  const asmRes = await PostgresDatabase.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'studio_assembly_structures' AND column_name = 'closure_config';"
  );
  console.log("closure_config column verified on studio_assembly_structures:");
  console.table(asmRes.rows);

  // Update existing Memory Wire method with default finish and closure options
  const mwUpdate = await PostgresDatabase.query(
    `UPDATE studio_construction_methods 
     SET finish_options = ARRAY['silver', 'gold']::TEXT[],
         closure_options = ARRAY['double_chain', 'single_chain', 'no_hanging']::TEXT[]
     WHERE base_material_type = 'memory_wire' 
     RETURNING id, name, finish_options, closure_options;`
  );
  console.log("Memory Wire methods updated with defaults:");
  console.table(mwUpdate.rows);

  // Update existing Elastic Thread method with default finish and closure options
  const etUpdate = await PostgresDatabase.query(
    `UPDATE studio_construction_methods 
     SET finish_options = ARRAY['elastic_thread']::TEXT[],
         closure_options = ARRAY['standard_loop', 'adjustable_loop']::TEXT[]
     WHERE base_material_type = 'elastic_thread' 
     RETURNING id, name, finish_options, closure_options;`
  );
  console.log("Elastic Thread methods updated with defaults:");
  console.table(etUpdate.rows);

  await PostgresDatabase.close();
}

main().catch(err => {
  console.error("Migration error:", err);
  process.exit(1);
});
