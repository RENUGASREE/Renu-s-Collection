/**
 * Applies a SQL migration file to the database using the DIRECT_URL
 * session connection (required for DDL). Run:
 *   ENV_FILE=.env.staging npx tsx src/scripts/apply-sql-file.ts <file.sql>
 */
import { config } from "dotenv";
import path from "path";
import fs from "fs";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: apply-sql-file.ts <file.sql>");
    process.exit(1);
  }
  const sql = fs.readFileSync(path.resolve(process.cwd(), file), "utf8");
  const { createDirectMigrationClient } = await import("../db/postgres.js");
  const client = createDirectMigrationClient();
  await client.connect();
  console.log(`Applying ${file} via direct connection…`);
  try {
    const res = await client.query(sql);
    const results = Array.isArray(res) ? res : [res];
    for (const r of results) {
      if (r.rows?.length) console.table(r.rows.slice(0, 20));
    }
    console.log("APPLIED OK");
  } finally {
    await client.end();
  }
  process.exit(0);
}

main().catch((e) => { console.error("APPLY FAILED:", e.message ?? e); process.exit(1); });
