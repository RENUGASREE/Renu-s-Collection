/**
 * READ-ONLY production preflight inspection.
 * Usage: ENV_FILE=.env npx tsx src/scripts/prod-preflight.ts
 * Never prints credentials — only project ref, table names, counts, statuses.
 */
import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

const envFile = process.env.ENV_FILE || ".env";
const envPath = path.resolve(__dirname, "..", "..", envFile);
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("no db url");
const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function q(sql: string, params: any[] = []) {
  const r = await pool.query(sql, params);
  return r.rows;
}
async function cnt(table: string): Promise<number | string> {
  try { const r = await q(`SELECT count(*)::int c FROM ${table}`); return r[0].c; }
  catch { return "n/a"; }
}

async function main() {
  const id = await q(`SELECT current_database() db, current_user usr, version() v`);
  console.log("DB:", id[0].db, "| user:", id[0].usr, "|", String(id[0].v).split(" ").slice(0, 2).join(" "));

  const tables = await q(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'studio%' ORDER BY 1`);
  console.log("\nSTUDIO TABLES (" + tables.length + "):");
  for (const t of tables) console.log("  " + t.table_name);

  // migration-ish markers
  for (const probe of [
    ["selection_policy col", `SELECT count(*)::int c FROM information_schema.columns WHERE table_name='studio_construction_materials' AND column_name='selection_policy'`],
    ["low_stock_threshold col", `SELECT count(*)::int c FROM information_schema.columns WHERE table_name='studio_material_variants' AND column_name='low_stock_threshold'`],
  ]) {
    try { const r = await q(probe[1]); console.log(`  ${probe[0]}: ${r[0].c}`); } catch (e: any) { console.log(`  ${probe[0]}: ERR ${e.message}`); }
  }

  for (const t of ["studio_materials", "studio_material_variants", "studio_material_types",
    "studio_construction_methods", "studio_construction_materials", "studio_base_designs",
    "studio_base_design_components", "studio_variant_inventory", "studio_inventory_movements",
    "studio_customer_designs", "studio_orders", "studio_order_snapshots", "studio_reservations",
    "products", "orders", "users", "carts", "cart_items"]) {
    console.log(`  rows ${t}: ${await cnt(t)}`);
  }

  // MAT-* conflicts
  try {
    const mat = await q(`SELECT material_code, count(*)::int variants FROM studio_materials m LEFT JOIN studio_material_variants v ON v.material_id=m.id WHERE m.material_code LIKE 'MAT-%' GROUP BY 1 ORDER BY 1`);
    console.log("\nMAT-* materials:", mat.length ? JSON.stringify(mat) : "none");
    const dup = await q(`SELECT material_code, count(*)::int c FROM studio_materials GROUP BY 1 HAVING count(*)>1`);
    console.log("duplicate material codes:", dup.length);
  } catch (e: any) { console.log("MAT probe err:", e.message); }

  // construction methods + designs summary
  try {
    const m = await q(`SELECT method_code, is_active FROM studio_construction_methods ORDER BY method_code`);
    console.log("\nmethods:", JSON.stringify(m));
    const d = await q(`SELECT design_code, is_active FROM studio_base_designs ORDER BY design_code`);
    console.log("designs:", JSON.stringify(d));
  } catch (e: any) { console.log("cm err:", e.message); }

  await pool.end();
}
main().catch((e) => { console.error("FATAL", e.message); process.exit(1); });
