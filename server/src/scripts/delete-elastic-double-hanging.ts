import { PostgresDatabase } from "../db/postgres.js";

async function deleteElasticDoubleHanging() {
  await PostgresDatabase.initialize();

  // Delete Elastic Thread double_hanging assembly
  const result = await PostgresDatabase.query(
    `DELETE FROM studio_assembly_structures 
     WHERE construction_method_id = '954bb799-aef3-4e52-b5fc-5f6546572717' 
     AND closure_config = 'double_hanging'
     RETURNING id, name, closure_config;`
  );

  console.log('Deleted Elastic Thread double_hanging assembly:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

deleteElasticDoubleHanging().catch(console.error);
