import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Updating closure_config values in assembly structures...");
  PostgresDatabase.initialize();

  // Update Memory Wire Double Extension: double_chain -> double_hanging
  const doubleRes = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures
     SET closure_config = 'double_hanging',
         canvas_config = jsonb_set(canvas_config, '{closureConfig}', '"double_hanging"')
     WHERE name = 'Memory Wire Visual Assembly (Double Extension)'
     RETURNING id, name, closure_config;`
  );
  console.log("\nUpdated Memory Wire Double Extension:");
  console.table(doubleRes.rows);

  // Update Memory Wire Single Extension: null -> single_hanging
  const singleRes = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures
     SET closure_config = 'single_hanging',
         canvas_config = jsonb_set(canvas_config, '{closureConfig}', '"single_hanging"')
     WHERE name = 'Memory Wire Visual Assembly (Single Extension)'
     RETURNING id, name, closure_config;`
  );
  console.log("\nUpdated Memory Wire Single Extension:");
  console.table(singleRes.rows);

  // Update Memory Wire No Hanging: null -> no_hanging
  const noHangingRes = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures
     SET closure_config = 'no_hanging',
         canvas_config = jsonb_set(canvas_config, '{closureConfig}', '"no_hanging"')
     WHERE name = 'Memory Wire Visual Assembly (Direct Clasp - No Hanging)'
     RETURNING id, name, closure_config;`
  );
  console.log("\nUpdated Memory Wire No Hanging:");
  console.table(noHangingRes.rows);

  // Update Elastic Thread No Extension: standard_loop -> no_hanging
  const etNoRes = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures
     SET closure_config = 'no_hanging',
         canvas_config = jsonb_set(canvas_config, '{closureConfig}', '"no_hanging"')
     WHERE name = 'Elastic Thread With No Extension'
     RETURNING id, name, closure_config;`
  );
  console.log("\nUpdated Elastic Thread No Extension:");
  console.table(etNoRes.rows);

  // Update Elastic Thread Single Extension: null -> single_hanging
  const etSingleRes = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures
     SET closure_config = 'single_hanging',
         canvas_config = jsonb_set(canvas_config, '{closureConfig}', '"single_hanging"')
     WHERE name = 'Elastic Thread With Single Extension'
     RETURNING id, name, closure_config;`
  );
  console.log("\nUpdated Elastic Thread Single Extension:");
  console.table(etSingleRes.rows);

  // Verify all updates
  const verifyRes = await PostgresDatabase.query(
    `SELECT id, name, closure_config
     FROM studio_assembly_structures
     ORDER BY name;`
  );
  console.log("\nAll assembly structures after update:");
  console.table(verifyRes.rows);

  await PostgresDatabase.close();
}

main().catch(console.error);
