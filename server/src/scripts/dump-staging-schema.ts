/** TEMPORARY read-only staging schema dump. DELETE AFTER USE. */
import pg from "pg";
import { env } from "../config/env.js";
import { assertSupabaseEnvironmentTarget, sanitizeConnectionString } from "../db/postgres.js";

async function main() {
  assertSupabaseEnvironmentTarget();
  const c = new pg.Client({
    connectionString: sanitizeConnectionString(env.DIRECT_URL || process.env.DIRECT_URL),
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  });
  await c.connect();

  const cols = await c.query(
    `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema='public' AND (
       table_name LIKE 'studio\\_%' ESCAPE '\\'
       OR table_name IN ('pricing_charge_behaviors','pricing_rule_behaviors','pricing_scope_types',
         'compatibility_rule_behaviors','ui_behaviors','media_types',
         'v_studio_materials_customer','v_studio_base_designs_customer',
         'v_studio_customer_designs_customer','v_studio_design_media_customer')
     )
     ORDER BY table_name, ordinal_position`
  );
  let cur = "";
  for (const r of cols.rows) {
    if (r.table_name !== cur) { cur = r.table_name; console.log(`\n## ${cur}`); }
    console.log(`  ${r.column_name} | ${r.udt_name} | null=${r.is_nullable} | def=${r.column_default ?? "-"}`);
  }

  const cons = await c.query(
    `SELECT tc.table_name, tc.constraint_name, tc.constraint_type
     FROM information_schema.table_constraints tc
     WHERE tc.table_schema='public' AND tc.table_name LIKE 'studio\\_%' ESCAPE '\\'
     ORDER BY tc.table_name, tc.constraint_type`
  );
  console.log("\n## CONSTRAINTS");
  for (const r of cons.rows) console.log(`  ${r.table_name} | ${r.constraint_type} | ${r.constraint_name}`);

  const trg = await c.query(
    `SELECT event_object_table AS tbl, trigger_name FROM information_schema.triggers
     WHERE trigger_schema='public' AND event_object_table LIKE 'studio\\_%' ESCAPE '\\' ORDER BY 1`
  );
  console.log("\n## TRIGGERS");
  for (const r of trg.rows) console.log(`  ${r.tbl} | ${r.trigger_name}`);

  await c.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
