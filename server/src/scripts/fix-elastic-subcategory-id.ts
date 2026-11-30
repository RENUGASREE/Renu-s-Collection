import { PostgresDatabase } from "../db/postgres.js";

async function fixElasticSubcategoryId() {
  await PostgresDatabase.initialize();

  const ELASTIC_CATEGORY_ID = 'f628c158-d2c5-4532-a51b-2d4d9e528e31';

  // Update Elastic Thread assembly structures to have the correct subcategory_id
  const result = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures 
     SET subcategory_id = $1 
     WHERE construction_method_id = '954bb799-aef3-4e52-b5fc-5f6546572717'
     RETURNING id, name, subcategory_id`,
    [ELASTIC_CATEGORY_ID]
  );

  console.log('Updated Elastic Thread Assembly Structures:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

fixElasticSubcategoryId().catch(console.error);
