import { PostgresDatabase } from "../db/postgres.js";

async function checkElasticAssemblies() {
  await PostgresDatabase.initialize();

  const result = await PostgresDatabase.query(
    `SELECT id, name, subcategory_id, closure_config, nodes, connections FROM studio_assembly_structures WHERE construction_method_id = '954bb799-aef3-4e52-b5fc-5f6546572717'`
  );

  console.log('Elastic Thread Assembly Structures:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

checkElasticAssemblies().catch(console.error);
