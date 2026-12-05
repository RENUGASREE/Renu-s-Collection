/**
 * Post-seed catalogue verification against staging.
 * Run: ENV_FILE=.env.staging npx tsx src/scripts/verify-material-catalogue.ts
 */
import { config } from "dotenv";
import path from "path";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

async function main() {
  const { PostgresDatabase } = await import("../db/postgres.js");
  const pool = PostgresDatabase.getPool();
  const q = async (label: string, sql: string, params: any[] = []) => {
    const r = await pool.query(sql, params);
    console.log(`\n=== ${label} ===`);
    console.table(r.rows.slice(0, 100));
    return r.rows;
  };

  await q("totals", `
    SELECT (SELECT count(*) FROM studio_materials) AS materials,
           (SELECT count(*) FROM studio_material_variants) AS variants,
           (SELECT count(*) FROM studio_materials WHERE material_code LIKE 'MAT-%') AS mat_catalogue`);

  await q("charm materials + variant counts", `
    SELECT m.material_code, m.material_name, count(v.id) AS variants
    FROM studio_materials m JOIN studio_material_types t ON t.id = m.material_type_id
    LEFT JOIN studio_material_variants v ON v.material_id = m.id
    WHERE t.type_code = 'charm' GROUP BY m.id ORDER BY m.material_code`);

  await q("per-material variant counts (all)", `
    SELECT m.material_code, count(v.id) AS variants
    FROM studio_materials m LEFT JOIN studio_material_variants v ON v.material_id = m.id
    GROUP BY m.material_code ORDER BY m.material_code`);

  await q("stock by material (pieces)", `
    SELECT m.material_code, u.unit_code, sum(i.on_hand_quantity) AS on_hand, sum(i.reserved_quantity) AS reserved
    FROM studio_variant_inventory i
    JOIN studio_material_variants v ON v.id = i.variant_id
    JOIN studio_materials m ON m.id = v.material_id
    JOIN studio_measurement_units u ON u.id = i.unit_id
    GROUP BY m.material_code, u.unit_code ORDER BY m.material_code`);

  await q("Jelly Beads detail", `
    SELECT v.variant_sku, i.on_hand_quantity, v.low_stock_threshold, m.purchase_cost
    FROM studio_material_variants v
    JOIN studio_materials m ON m.id = v.material_id
    LEFT JOIN studio_variant_inventory i ON i.variant_id = v.id
    WHERE m.material_code = 'MAT-JELLY-01' ORDER BY v.variant_sku`);

  await q("duplicates (expect 0 rows each)", `
    SELECT 'material_code' AS kind, material_code AS val, count(*) FROM studio_materials GROUP BY material_code HAVING count(*)>1
    UNION ALL
    SELECT 'variant_sku', variant_sku, count(*) FROM studio_material_variants GROUP BY variant_sku HAVING count(*)>1`);

  await q("duplicate opening-stock movements (expect 0)", `
    SELECT movement_key, count(*) FROM studio_inventory_movements
    WHERE movement_key LIKE 'seed-materials-%' GROUP BY movement_key HAVING count(*)>1`);

  await q("purchase_cost non-null (expect 0 rows)", `
    SELECT material_code FROM studio_materials WHERE material_code LIKE 'MAT-%' AND purchase_cost IS NOT NULL`);

  await q("low-stock thresholds spot check", `
    SELECT m.material_code, v.variant_sku, v.low_stock_threshold
    FROM studio_material_variants v JOIN studio_materials m ON m.id=v.material_id
    WHERE m.material_code IN ('MAT-CRACKLE-01','MAT-CHARM-UNICORN-01','MAT-JUMP-RING-01',
      'MAT-LOBSTER-CLASP-01','MAT-EXTENSION-CHAIN-01','MAT-MEMORY-WIRE-01','MAT-ELASTIC-THREAD-01',
      'MAT-JELLY-01') ORDER BY m.material_code, v.variant_sku`);

  await q("Butterfly pricing", `
    SELECT v.variant_sku, v.selling_rate_modifier, m.base_selling_rate,
           m.base_selling_rate + v.selling_rate_modifier AS effective_rate
    FROM studio_material_variants v JOIN studio_materials m ON m.id=v.material_id
    WHERE m.material_code='MAT-CHARM-BUTTERFLY-01' ORDER BY v.variant_sku`);

  await q("Elastic + Memory Wire", `
    SELECT m.material_code, t.type_code, u.unit_code, m.base_selling_rate,
           v.variant_sku, i.on_hand_quantity, v.low_stock_threshold
    FROM studio_materials m
    JOIN studio_material_types t ON t.id=m.material_type_id
    JOIN studio_material_variants v ON v.material_id=m.id
    LEFT JOIN studio_variant_inventory i ON i.variant_id=v.id
    LEFT JOIN studio_measurement_units u ON u.id=i.unit_id
    WHERE m.material_code IN ('MAT-ELASTIC-THREAD-01','MAT-MEMORY-WIRE-01')
    ORDER BY m.material_code, v.variant_sku`);

  await q("Crackle colour->stock", `
    SELECT v.variant_sku, v.variant_name, i.on_hand_quantity
    FROM studio_material_variants v
    JOIN studio_materials m ON m.id=v.material_id
    JOIN studio_variant_inventory i ON i.variant_id=v.id
    WHERE m.material_code='MAT-CRACKLE-01' ORDER BY v.variant_sku`);

  await q("seller_random policies on construction materials", `
    SELECT cm.selection_policy, count(*) FROM studio_construction_materials cm GROUP BY cm.selection_policy`);

  await q("no Connector material / single elastic variant", `
    SELECT m.material_code, count(v.id) AS variants
    FROM studio_materials m LEFT JOIN studio_material_variants v ON v.material_id=m.id
    WHERE m.material_code IN ('MAT-ELASTIC-THREAD-01') OR m.material_name ILIKE '%connector%'
    GROUP BY m.material_code`);

  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
