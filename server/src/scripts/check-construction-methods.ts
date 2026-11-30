import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Fixing Elastic Thread material to include elastic-thread in supported_construction_types...");
  PostgresDatabase.initialize();

  // Update Elastic Thread material to include 'elastic-thread' in supported_construction_types
  const updateRes = await PostgresDatabase.query(
    `UPDATE studio_materials
     SET supported_construction_types = ARRAY['elastic-thread']
     WHERE code = 'MAT-ELASTIC-THREAD-01'
     RETURNING id, name, code, supported_construction_types;`
  );
  console.log("Updated Elastic Thread material:");
  console.table(updateRes.rows);

  // Verify the update
  const verifyRes = await PostgresDatabase.query(
    `SELECT id, name, code, material_type, supported_construction_types
     FROM studio_materials
     WHERE code = 'MAT-ELASTIC-THREAD-01';`
  );
  console.log("\nVerified Elastic Thread material:");
  console.table(verifyRes.rows);

  // Check materials for elastic-thread construction method
  const materialsRes = await PostgresDatabase.query(
    `SELECT id, name, code, material_type, supported_construction_types
     FROM studio_materials
     WHERE 'elastic-thread' = ANY(supported_construction_types)
     ORDER BY material_type, name;`
  );
  console.log("\nMaterials for elastic-thread construction method:");
  console.table(materialsRes.rows);

  await PostgresDatabase.close();
}

main().catch(console.error);
