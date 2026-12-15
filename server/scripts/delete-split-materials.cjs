// Deletes the 4 deactivated pre-split materials (Jump Ring / Extension Chain /
// Lobster Clasp / Memory Wire "01" versions) and their 8 variants.
// All historical/live references are first remapped to the per-finish
// replacements created by split-finish-materials.cjs.
// Idempotent: safe to re-run.
const { Client } = require("pg");
require("dotenv").config();

const OLD_TO_NEW_SKU = [
  ["MAT-JUMP-RING-01-SILVER-4MM",       "MAT-JUMP-RING-SILVER-01-4MM"],
  ["MAT-JUMP-RING-01-GOLD-4MM",         "MAT-JUMP-RING-GOLD-01-4MM"],
  ["MAT-EXTENSION-CHAIN-01-SILVER-30MM","MAT-EXTENSION-CHAIN-SILVER-01-30MM"],
  ["MAT-EXTENSION-CHAIN-01-GOLD-30MM",  "MAT-EXTENSION-CHAIN-GOLD-01-30MM"],
  ["MAT-LOBSTER-CLASP-01-SILVER-12MM",  "MAT-LOBSTER-CLASP-SILVER-01-12MM"],
  ["MAT-LOBSTER-CLASP-01-GOLD-12MM",    "MAT-LOBSTER-CLASP-GOLD-01-12MM"],
  ["MAT-MEMORY-WIRE-01-SILVER",         "MAT-MEMORY-WIRE-SILVER-01-SILVER"],
  ["MAT-MEMORY-WIRE-01-GOLD",           "MAT-MEMORY-WIRE-GOLD-01-GOLD"],
];

const VARIANT_REF_TABLES = [
  "studio_base_design_components",
  "studio_customer_design_materials",
  "studio_inventory_movements",
  "studio_order_snapshot_materials",
  "studio_reservation_items",
  "product_customization_reservation_items",
];

let client;
async function main() {
  client = new Client({ connectionString: process.env.DIRECT_URL });
  await client.connect();
  const c = client;
  await c.query("BEGIN");

  // Resolve old/new variant + material ids
  const pairs = [];
  for (const [oldSku, newSku] of OLD_TO_NEW_SKU) {
    const o = await c.query("SELECT id, material_id, variant_sku FROM studio_material_variants WHERE variant_sku=$1", [oldSku]);
    const n = await c.query("SELECT id, material_id, variant_sku FROM studio_material_variants WHERE variant_sku=$1", [newSku]);
    if (o.rows.length === 0) { console.log(`skip ${oldSku} (already gone)`); continue; }
    if (n.rows.length === 0) throw new Error(`new variant ${newSku} not found`);
    pairs.push({ oldVar: o.rows[0].id, newVar: n.rows[0].id, oldMat: o.rows[0].material_id, newMat: n.rows[0].material_id, oldSku, newSku });
  }
  const oldMatIds = [...new Set(pairs.map(p => p.oldMat))];
  console.log(`pairs to process: ${pairs.length}, old materials: ${oldMatIds.length}`);

  // 1. Remap every variant-level reference to the new variant
  for (const p of pairs) {
    for (const t of VARIANT_REF_TABLES) {
      const r = await c.query(`UPDATE ${t} SET variant_id=$1 WHERE variant_id=$2`, [p.newVar, p.oldVar]);
      if (r.rowCount) console.log(`  ${t}: remapped ${r.rowCount} (${p.oldSku} -> ${p.newSku})`);
    }
    // Drop old per-variant stock rows (balances were copied by the split script)
    await c.query("DELETE FROM studio_variant_inventory WHERE variant_id=$1", [p.oldVar]);
    // Delete old variant (attributes + variant media cascade)
    await c.query("DELETE FROM studio_material_variants WHERE id=$1", [p.oldVar]);
    console.log(`  deleted variant ${p.oldSku}`);
  }

  // 2. Material-level references. compatibility rules that named the old
  //    material now need ALL replacement materials (e.g. "memory wire" rule
  //    must cover both silver and gold).
  const newMatsByOld = new Map();
  for (const p of pairs) {
    if (!newMatsByOld.has(p.oldMat)) newMatsByOld.set(p.oldMat, new Set());
    newMatsByOld.get(p.oldMat).add(p.newMat);
  }
  for (const [oldMat, newMats] of newMatsByOld) {
    const crm = await c.query("SELECT id, compatibility_rule_id, material_group FROM studio_compatibility_rule_materials WHERE material_id=$1", [oldMat]);
    for (const row of crm.rows) {
      await c.query("DELETE FROM studio_compatibility_rule_materials WHERE id=$1", [row.id]);
      for (const nm of newMats) {
        await c.query(
          "INSERT INTO studio_compatibility_rule_materials (compatibility_rule_id, material_id, material_group) VALUES ($1,$2,$3)",
          [row.compatibility_rule_id, nm, row.material_group]
        );
      }
      console.log(`  compatibility rule ${row.compatibility_rule_id}: material ref expanded to ${newMats.size} new materials`);
    }
    // Fail loudly on unexpected remaining blockers
    for (const t of ["studio_construction_materials", "studio_pricing_rule_conditions"]) {
      const r = await c.query(`SELECT count(*)::int n FROM ${t} WHERE material_id=$1`, [oldMat]);
      if (r.rows[0].n > 0) throw new Error(`${t} still references ${oldMat} (${r.rows[0].n} rows) - resolve manually`);
    }
    // Material-level media links can simply be dropped (split script copied them)
    await c.query("DELETE FROM studio_material_media WHERE material_id=$1", [oldMat]);
    await c.query("DELETE FROM studio_materials WHERE id=$1", [oldMat]);
    console.log(`  deleted material ${oldMat}`);
  }

  await c.query("COMMIT");
  console.log("delete-split-materials complete");
  await c.end();
}

main().catch(async (e) => {
  console.error("FAILED:", e.message);
  try { if (client) { await client.query("ROLLBACK"); await client.end(); } } catch {}
  process.exit(1);
});
