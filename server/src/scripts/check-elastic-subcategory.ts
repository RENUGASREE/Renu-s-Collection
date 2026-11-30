import { PostgresDatabase } from "../db/postgres.js";

async function checkElasticSubcategory() {
  await PostgresDatabase.initialize();

  // Check studio_categories for elastic
  const categories = await PostgresDatabase.query(
    `SELECT id, slug, name FROM studio_categories WHERE slug LIKE '%elastic%' OR name ILIKE '%elastic%'`
  );

  console.log('Elastic Thread Categories:');
  console.table(categories.rows);

  // Check studio_construction_methods for elastic
  const methods = await PostgresDatabase.query(
    `SELECT id, slug, name FROM studio_construction_methods WHERE slug LIKE '%elastic%' OR name ILIKE '%elastic%'`
  );

  console.log('\nElastic Thread Construction Methods:');
  console.table(methods.rows);

  await PostgresDatabase.close();
}

checkElasticSubcategory().catch(console.error);
