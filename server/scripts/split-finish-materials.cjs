/**
 * Split per-finish finding/chain materials into dedicated materials.
 *
 * For each mapping: creates a new studio_materials row (finish set) + one
 * variant (details copied from the old variant), copies variant attributes,
 * moves inventory balances (on_hand/reserved) into a new inventory row,
 * remaps studio_base_design_components / active reservation items /
 * customer design materials to the new variant, then deactivates the old
 * variant and (once all its variants are migrated) the old material.
 *
 * Historical tables (inventory_movements, order snapshots) keep pointing at
 * the old variant ids — they remain valid audit history.
 *
 * Idempotent: skips materials/variants that already exist.
 *
 * Usage:  DIRECT_URL=... node scripts/split-finish-materials.cjs [--dry-run]
 */
const { Client } = require("pg");

const DRY_RUN = process.argv.includes("--dry-run");

const MAP = [
  { oldSku: "MAT-JUMP-RING-01-SILVER-4MM",        newMatCode: "MAT-JUMP-RING-SILVER-01",   newMatName: "Jump Ring Silver",       finish: "silver", newSku: "MAT-JUMP-RING-SILVER-01-4MM" },
  { oldSku: "MAT-JUMP-RING-01-GOLD-4MM",          newMatCode: "MAT-JUMP-RING-GOLD-01",     newMatName: "Jump Ring Gold",         finish: "gold",   newSku: "MAT-JUMP-RING-GOLD-01-4MM" },
  { oldSku: "MAT-EXTENSION-CHAIN-01-SILVER-30MM", newMatCode: "MAT-EXTENSION-CHAIN-SILVER-01", newMatName: "Extension Chain Silver", finish: "silver", newSku: "MAT-EXTENSION-CHAIN-SILVER-01-30MM" },
  { oldSku: "MAT-EXTENSION-CHAIN-01-GOLD-30MM",   newMatCode: "MAT-EXTENSION-CHAIN-GOLD-01",   newMatName: "Extension Chain Gold",   finish: "gold",   newSku: "MAT-EXTENSION-CHAIN-GOLD-01-30MM" },
  { oldSku: "MAT-LOBSTER-CLASP-01-SILVER-12MM",   newMatCode: "MAT-LOBSTER-CLASP-SILVER-01",   newMatName: "Lobster Clasp Silver",   finish: "silver", newSku: "MAT-LOBSTER-CLASP-SILVER-01-12MM" },
  { oldSku: "MAT-LOBSTER-CLASP-01-GOLD-12MM",     newMatCode: "MAT-LOBSTER-CLASP-GOLD-01",     newMatName: "Lobster Clasp Gold",     finish: "gold",   newSku: "MAT-LOBSTER-CLASP-GOLD-01-12MM" },
  { oldSku: "MAT-MEMORY-WIRE-01-SILVER",          newMatCode: "MAT-MEMORY-WIRE-SILVER-01",     newMatName: "Memory Wire Silver",    finish: "silver", newSku: "MAT-MEMORY-WIRE-SILVER-01-SILVER" },
  { oldSku: "MAT-MEMORY-WIRE-01-GOLD",            newMatCode: "MAT-MEMORY-WIRE-GOLD-01",       newMatName: "Memory Wire Gold",      finish: "gold",   newSku: "MAT-MEMORY-WIRE-GOLD-01-GOLD" },
];

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL or DATABASE_URL required");
  const c = new Client({ connectionString: url });
  await c.connect();
  const log = (...a) => console.log(DRY_RUN ? "[dry]" : "", ...a);

  try {
    // Pre-flight: old variants + materials must exist.
    const oldSkus = MAP.map((m) => m.oldSku);
    const olds = await c.query(
      `SELECT v.id AS variant_id, v.variant_sku, v.variant_name, v.selling_rate_modifier,
              v.low_stock_threshold, v.min_count, v.max_count, v.link_to_customization, v.is_active,
              m.id AS material_id, m.material_type_id, m.material_code, m.material_name,
              m.description, m.base_selling_rate, m.purchase_cost, m.purchase_cost_modifier,
              m.internal_labour_cost, m.base_unit_id, m.is_active AS material_active
       FROM studio_material_variants v
       JOIN studio_materials m ON m.id = v.material_id
       WHERE v.variant_sku = ANY($1::text[])`,
      [oldSkus]
    );
    if (olds.rows.length !== MAP.length) {
      console.log(`Found ${olds.rows.length}/${MAP.length} old variants — missing:`,
        MAP.map((m) => m.oldSku).filter((s) => !olds.rows.some((r) => r.variant_sku === s)));
    }
    const oldBySku = new Map(olds.rows.map((r) => [r.variant_sku, r]));

    for (const map of MAP) {
      const old = oldBySku.get(map.oldSku);
      if (!old) { log(`SKIP ${map.oldSku}: old variant not found`); continue; }

      // 1. New material (idempotent by material_code)
      let mat = await c.query(
        `SELECT id FROM studio_materials WHERE material_code = $1`, [map.newMatCode]);
      let materialId = mat.rows[0]?.id;
      if (!materialId) {
        if (DRY_RUN) { log(`would create material ${map.newMatCode} (${map.newMatName}, finish=${map.finish})`); }
        else {
          const ins = await c.query(
            `INSERT INTO studio_materials
               (material_type_id, material_code, material_name, description, base_selling_rate,
                purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,NOW(),NOW()) RETURNING id`,
            [old.material_type_id, map.newMatCode, map.newMatName, old.description,
             old.base_selling_rate, old.purchase_cost, old.purchase_cost_modifier,
             old.internal_labour_cost, map.finish, old.base_unit_id]);
          materialId = ins.rows[0].id;
          log(`created material ${map.newMatCode} -> ${materialId}`);
        }
      } else {
        log(`material ${map.newMatCode} exists (${materialId})`);
        if (!DRY_RUN) await c.query(`UPDATE studio_materials SET finish=$2, is_active=true WHERE id=$1`, [materialId, map.finish]);
      }

      // 2. New variant (idempotent by variant_sku)
      let varRow = await c.query(`SELECT id FROM studio_material_variants WHERE variant_sku = $1`, [map.newSku]);
      let newVariantId = varRow.rows[0]?.id;
      if (!newVariantId) {
        if (DRY_RUN) { log(`  would create variant ${map.newSku}`); }
        else {
          const ins = await c.query(
            `INSERT INTO studio_material_variants
               (material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold,
                is_active, min_count, max_count, link_to_customization, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,true,$6,$7,$8,NOW(),NOW()) RETURNING id`,
            [materialId, map.newSku, old.variant_name, old.selling_rate_modifier,
             old.low_stock_threshold, old.min_count, old.max_count, old.link_to_customization]);
          newVariantId = ins.rows[0].id;
          log(`  created variant ${map.newSku} -> ${newVariantId}`);
        }
      } else {
        log(`  variant ${map.newSku} exists (${newVariantId})`);
      }

      if (DRY_RUN || !newVariantId || !materialId) continue;

      // 3. Copy variant attributes (skip if already present)
      const attrs = await c.query(
        `SELECT attr_key, attr_value, attr_value_num, sort_order FROM studio_variant_attributes WHERE variant_id=$1 ORDER BY sort_order`,
        [old.variant_id]);
      for (const a of attrs.rows) {
        await c.query(
          `INSERT INTO studio_variant_attributes (variant_id, attr_key, attr_value, attr_value_num, sort_order)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (variant_id, attr_key) DO NOTHING`,
          [newVariantId, a.attr_key, a.attr_value, a.attr_value_num, a.sort_order]);
      }
      if (attrs.rows.length) log(`  copied ${attrs.rows.length} attributes`);

      // 4. Inventory: copy balances to new variant+unit row
      const inv = await c.query(
        `SELECT unit_id, on_hand_quantity, reserved_quantity FROM studio_variant_inventory WHERE variant_id=$1`,
        [old.variant_id]);
      for (const i of inv.rows) {
        const ex = await c.query(
          `SELECT id FROM studio_variant_inventory WHERE variant_id=$1 AND unit_id=$2`, [newVariantId, i.unit_id]);
        if (!ex.rows[0]) {
          await c.query(
            `INSERT INTO studio_variant_inventory (variant_id, unit_id, on_hand_quantity, reserved_quantity, last_restocked_at, created_at, updated_at)
             VALUES ($1,$2,$3,$4,NOW(),NOW(),NOW())`,
            [newVariantId, i.unit_id, i.on_hand_quantity, i.reserved_quantity]);
          log(`  inventory copied: on_hand=${i.on_hand_quantity} reserved=${i.reserved_quantity}`);
        }
      }

      // 5. Remap references to the new variant
      const remap = async (table, col) => {
        const r = await c.query(`UPDATE ${table} SET ${col}=$2, updated_at=NOW() WHERE ${col}=$1`, [old.variant_id, newVariantId]).catch(async () => {
          return c.query(`UPDATE ${table} SET ${col}=$2 WHERE ${col}=$1`, [old.variant_id, newVariantId]);
        });
        if (r.rowCount) log(`  remapped ${r.rowCount} rows in ${table}`);
      };
      await remap("studio_base_design_components", "variant_id");
      await remap("studio_customer_design_materials", "variant_id");
      // Media links carry both material_id and variant_id — move both.
      const mm = await c.query(
        `UPDATE studio_material_media SET variant_id=$2, material_id=$3, updated_at=NOW()
         WHERE variant_id=$1`, [old.variant_id, newVariantId, materialId]).catch(() => ({ rowCount: 0 }));
      if (mm.rowCount) log(`  remapped ${mm.rowCount} media links`);
      // Only in-flight reservations move; consumed/released keep history.
      for (const t of ["studio_reservation_items", "product_customization_reservation_items"]) {
        const r = await c.query(
          `UPDATE ${t} SET variant_id=$2, variant_sku=$3, updated_at=NOW()
           WHERE variant_id=$1 AND status IN ('reserved','allocated')`,
          [old.variant_id, newVariantId, map.newSku]).catch(() => ({ rowCount: 0 }));
        if (r.rowCount) log(`  remapped ${r.rowCount} in-flight ${t}`);
      }
      // customization options keyed by sku (none expected for findings)
      const co = await c.query(
        `UPDATE customization_field_options SET variant_id=$2, variant_sku=$3 WHERE variant_sku=$1`,
        [map.oldSku, newVariantId, map.newSku]);
      if (co.rowCount) log(`  remapped ${co.rowCount} customization options`);

      // Material-level media links (variant_id NULL) follow the material —
      // copy once per new material (first variant processed wins; idempotent).
      await c.query(
        `INSERT INTO studio_material_media (material_id, variant_id, media_id, display_order, created_at, updated_at)
         SELECT $2, NULL, smm.media_id, smm.display_order, NOW(), NOW()
         FROM studio_material_media smm
         WHERE smm.material_id=$1 AND smm.variant_id IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM studio_material_media x
             WHERE x.material_id=$2 AND x.variant_id IS NULL AND x.media_id=smm.media_id
           )`,
        [old.material_id, materialId]).catch(() => {});

      // 6. Deactivate old variant; deactivate old material once empty of active variants
      await c.query(`UPDATE studio_material_variants SET is_active=false, updated_at=NOW() WHERE id=$1`, [old.variant_id]);
      const remaining = await c.query(
        `SELECT count(*)::int n FROM studio_material_variants WHERE material_id=$1 AND is_active`, [old.material_id]);
      if (remaining.rows[0].n === 0) {
        await c.query(`UPDATE studio_materials SET is_active=false, updated_at=NOW() WHERE id=$1`, [old.material_id]);
        log(`  deactivated old material ${old.material_code}`);
      }
      log(`DONE ${map.oldSku} -> ${map.newSku}`);
    }
    console.log("split-finish-materials complete");
  } finally {
    await c.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
