import { PostgresDatabase } from "../db/postgres.js";

async function checkSubcategoryMethods() {
  await PostgresDatabase.initialize();

  // Check studio_subcategory_methods for elastic
  const result = await PostgresDatabase.query(
    `SELECT * FROM studio_subcategory_methods WHERE subcategory_id = 'f628c158-d2c5-4532-a51b-2d4d9e528e31'`
  );

  console.log('Elastic Thread Subcategory Methods:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

checkSubcategoryMethods().catch(console.error);
