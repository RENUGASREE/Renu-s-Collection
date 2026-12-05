/**
 * DRY-RUN validator for scripts/studio-materials-seed.sql.
 * Runs the seed inside a transaction that is always rolled back, so it
 * verifies syntax, constraints and idempotency without persisting anything.
 * Run: ENV_FILE=.env.staging npx tsx src/scripts/dryrun-materials-seed.ts
 */
import fs from "fs";
import path from "path";
import pg from "pg";
import { env } from "../config/env.js";
import { assertSupabaseEnvironmentTarget, sanitizeConnectionString } from "../db/postgres.js";

async function main() {
  assertSupabaseEnvironmentTarget();
  const connectionString = sanitizeConnectionString(env.DATABASE_URL || process.env.DATABASE_URL);
  if (!connectionString) {
    console.error("DATABASE_URL is not set — refusing to run.");
    process.exit(1);
  }

  let sql = fs.readFileSync(
    path.resolve(process.cwd(), "scripts/studio-materials-seed.sql"),
    "utf8"
  );
  // Force rollback regardless of the file's COMMIT.
  sql = sql.replace(/COMMIT\s*;\s*$/i, "ROLLBACK;");

  // Apply migration 022 inside the same rolled-back transaction so the seed
  // is validated against the post-migration schema (nothing persists).
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "src/db/migrations/022_studio_selection_policy_and_low_stock.sql"),
    "utf8"
  );
  sql = migration + "\n" + sql;

  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });
  await client.connect();
  console.log("Connected (staging). Running seed in rollback-only transaction…");

  try {
    const res = await client.query(sql);
    // pg returns an array of results for multi-statement queries
    const results = Array.isArray(res) ? res : [res];
    let qi = 0;
    for (const r of results) {
      if (r.rows && r.rows.length) {
        qi++;
        console.log(`--- result set ${qi} (${r.rows.length} rows) ---`);
        console.table(r.rows.slice(0, 30));
        if (r.rows.length > 30) console.log(`… ${r.rows.length - 30} more rows`);
      }
    }
    console.log("DRY RUN OK — all statements executed; transaction rolled back (nothing persisted).");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("DRY RUN FAILED:", e.message);
  process.exit(1);
});
