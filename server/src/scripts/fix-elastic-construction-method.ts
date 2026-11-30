import { PostgresDatabase } from "../db/postgres.js";

async function fixElasticConstructionMethod() {
  await PostgresDatabase.initialize();

  // Update Elastic Thread construction method to have correct closure options
  const result = await PostgresDatabase.query(
    `UPDATE studio_construction_methods
     SET closure_options = ARRAY['no_hanging', 'single_hanging', 'double_hanging']
     WHERE id = '954bb799-aef3-4e52-b5fc-5f6546572717'
     RETURNING id, name, finish_options, closure_options;`
  );

  console.log('Updated Elastic Thread Construction Method:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

fixElasticConstructionMethod().catch(console.error);
