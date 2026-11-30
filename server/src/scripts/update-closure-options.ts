import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Updating closure options for Memory Wire and Elastic Thread...");
  PostgresDatabase.initialize();

  // Update Memory Wire closure options
  const mwRes = await PostgresDatabase.query(
    `UPDATE studio_construction_methods
     SET closure_options = ARRAY['double_hanging', 'single_hanging', 'no_hanging']
     WHERE slug = 'memory-wire'
     RETURNING id, name, slug, closure_options;`
  );
  console.log("\nUpdated Memory Wire closure options:");
  console.table(mwRes.rows);

  // Update Elastic Thread closure options
  const etRes = await PostgresDatabase.query(
    `UPDATE studio_construction_methods
     SET closure_options = ARRAY['no_hanging', 'single_hanging']
     WHERE slug = 'elastic-thread'
     RETURNING id, name, slug, closure_options;`
  );
  console.log("\nUpdated Elastic Thread closure options:");
  console.table(etRes.rows);

  await PostgresDatabase.close();
}

main().catch(console.error);
