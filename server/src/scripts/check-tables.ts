import { PostgresDatabase } from "../db/postgres.js";

async function checkTables() {
  await PostgresDatabase.initialize();

  const result = await PostgresDatabase.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE '%studio%'`
  );

  console.log('Studio-related tables:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

checkTables().catch(console.error);
