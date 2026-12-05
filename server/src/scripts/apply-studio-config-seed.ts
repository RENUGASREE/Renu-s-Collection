/**
 * STAGING-ONLY seed runner for Studio configuration lookup tables.
 * Run: ENV_FILE=.env.staging npx tsx src/scripts/apply-studio-config-seed.ts
 *
 * Applies scripts/studio-config-seed.sql against DATABASE_URL.
 * Idempotent (ON CONFLICT DO NOTHING). Contains lookup/config rows only —
 * no business data. Refuses to run without the environment guard passing.
 */
import fs from "fs";
import path from "path";
import pg from "pg";
import { env } from "../config/env.js";
import { assertSupabaseEnvironmentTarget, sanitizeConnectionString } from "../db/postgres.js";

async function main() {
  assertSupabaseEnvironmentTarget();
  console.log("Environment guard: PASS (staging target verified)");

  const connectionString = sanitizeConnectionString(env.DATABASE_URL || process.env.DATABASE_URL);
  if (!connectionString) {
    console.error("DATABASE_URL is not set — refusing to run.");
    process.exit(1);
  }

  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "scripts/studio-config-seed.sql"),
    "utf8"
  );

  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
    keepAlive: true,
  });
  client.on("error", (err) => console.error("pg client error:", err.message));
  await client.connect();
  console.log("Connected via DATABASE_URL (staging pooler).");

  await client.query(sql);
  console.log("Seed applied successfully (idempotent — safe to re-run).\n");

  const counts = await client.query(
    `SELECT 'studio_measurement_units' AS t, count(*)::int AS c FROM studio_measurement_units
     UNION ALL SELECT 'studio_material_types', count(*)::int FROM studio_material_types
     UNION ALL SELECT 'studio_component_roles', count(*)::int FROM studio_component_roles
     UNION ALL SELECT 'pricing_scope_types', count(*)::int FROM pricing_scope_types
     UNION ALL SELECT 'pricing_charge_behaviors', count(*)::int FROM pricing_charge_behaviors
     UNION ALL SELECT 'pricing_rule_behaviors', count(*)::int FROM pricing_rule_behaviors
     UNION ALL SELECT 'compatibility_rule_behaviors', count(*)::int FROM compatibility_rule_behaviors
     UNION ALL SELECT 'ui_behaviors', count(*)::int FROM ui_behaviors
     UNION ALL SELECT 'media_types', count(*)::int FROM media_types
     ORDER BY t`
  );
  console.table(counts.rows);

  await client.end();
}

main().catch((e) => {
  console.error("fatal:", e.message);
  process.exit(1);
});
