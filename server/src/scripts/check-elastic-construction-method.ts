import { PostgresDatabase } from "../db/postgres.js";

async function checkElasticConstructionMethod() {
  await PostgresDatabase.initialize();

  const result = await PostgresDatabase.query(
    `SELECT * FROM studio_construction_methods WHERE id = '954bb799-aef3-4e52-b5fc-5f6546572717'`
  );

  console.log('Elastic Thread Construction Method:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

checkElasticConstructionMethod().catch(console.error);
