#!/usr/bin/env node
/**
 * Splits charm materials that mix multiple designs + colours into one
 * material per design, with colours as that material's variants.
 *
 * Currently handles:
 *   MAT-CHARM-BOW-01        -> Bow Charm – Design 1..4  (rate unchanged)
 *   MAT-CHARM-BUTTERFLY-01  -> Butterfly Charm – Design 1 (₹8) / Design 2 (₹9)
 *
 * For every new material it:
 *   - creates the material row (same type/unit; Butterfly D2 gets the ₹1
 *     price uplift that used to live on the variant modifier)
 *   - creates one variant per colour with a fresh SKU
 *   - mirrors every studio_construction_materials link
 *   - mirrors studio_compatibility_rule_materials memberships
 *   - MOVES current stock (studio_variant_inventory) to the new variants —
 *     quantities are preserved exactly, nothing is duplicated
 *   - deactivates the old parent material (variants kept for FK history in
 *     order snapshots / reservation / movement rows)
 *
 * Idempotent: skips design groups whose target material_code already exists.
 *
 * Usage:  DATABASE_URL=... node scripts/split-charm-design-variants.mjs
 *         (or run with server/.env loaded — defaults to that file)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const envPath = join(here, "..", ".env");
let connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  try {
    const env = readFileSync(envPath, "utf8");
    connectionString = (env.match(/^DATABASE_URL=(.*)$/m) ?? [])[1]?.trim();
  } catch {}
}
if (!connectionString) {
  console.error("DATABASE_URL not set and server/.env not readable");
  process.exit(1);
}

const PARENTS = ["MAT-CHARM-BOW-01", "MAT-CHARM-BUTTERFLY-01"];

const slug = (s) =>
  String(s).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");

const client = new pg.Client({ connectionString });
await client.connect();

try {
  await client.query("BEGIN");

  for (const parentCode of PARENTS) {
    const parent = (
      await client.query(
        `SELECT * FROM studio_materials WHERE material_code = $1`,
        [parentCode]
      )
    ).rows[0];
    if (!parent) {
      console.log(`SKIP ${parentCode} — not found`);
      continue;
    }
    if (!parent.is_active) {
      console.log(`SKIP ${parentCode} — already deactivated`);
      continue;
    }

    const variants = (
      await client.query(
        `SELECT * FROM studio_material_variants WHERE material_id = $1 ORDER BY variant_name`,
        [parent.id]
      )
    ).rows;

    // Group variants by their design attribute ("Bow D1", "Butterfly D2", ...).
    const groups = new Map(); // designKey -> { designNo, variants[] }
    for (const v of variants) {
      const design = v.variant_attributes?.design ?? "";
      const m = String(design).match(/D(\d+)\s*$/i);
      const key = m ? `D${m[1]}` : "BASE";
      if (!groups.has(key)) groups.set(key, { designNo: m ? Number(m[1]) : 0, variants: [] });
      groups.get(key).variants.push(v);
    }

    const prefix = parentCode.replace(/^MAT-CHARM-/, "").replace(/-01$/, ""); // BOW / BUTTERFLY
    const links = (
      await client.query(
        `SELECT * FROM studio_construction_materials WHERE material_id = $1`,
        [parent.id]
      )
    ).rows;
    const compatRows = (
      await client.query(
        `SELECT compatibility_rule_id FROM studio_compatibility_rule_materials WHERE material_id = $1`,
        [parent.id]
      )
    ).rows;

    for (const [designKey, g] of [...groups.entries()].sort()) {
      const newCode = `MAT-CHARM-${prefix}-${designKey}-01`;
      const exists = (
        await client.query(`SELECT id FROM studio_materials WHERE material_code = $1`, [newCode])
      ).rows[0];
      if (exists) {
        console.log(`SKIP ${newCode} — already exists`);
        continue;
      }

      // Butterfly D2 carries a ₹1 uplift that lived on the variant modifier —
      // move it to the material rate so colour variants stay modifier-free.
      const rateBoost =
        parentCode === "MAT-CHARM-BUTTERFLY-01" && designKey === "D2" ? 1 : 0;
      const baseRate = Number(parent.base_selling_rate) + rateBoost;
      const designLabel = designKey === "BASE" ? "" : ` – Design ${g.designNo}`;
      const familyName = parent.material_name.replace(/\s*Charms\s*$/i, " Charm");
      const newName = `${familyName}${designLabel}`;
      const newDesc =
        designKey === "BASE"
          ? parent.description
          : `${familyName.replace(" Charm", " charms")}, design ${g.designNo}.`;

      const mat = (
        await client.query(
          `INSERT INTO studio_materials
             (material_type_id, material_code, material_name, description,
              base_selling_rate, purchase_cost, purchase_cost_modifier,
              internal_labour_cost, base_unit_id, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
           RETURNING id`,
          [
            parent.material_type_id,
            newCode,
            newName,
            newDesc,
            baseRate,
            parent.purchase_cost,
            parent.purchase_cost_modifier,
            parent.internal_labour_cost,
            parent.base_unit_id,
          ]
        )
      ).rows[0];

      for (const v of g.variants) {
        const attrs = { ...(v.variant_attributes ?? {}) };
        const colour = attrs.color ?? attrs.colour ?? "";
        const colourSlug = slug(colour || v.variant_name);
        const sku = `${newCode}-${colourSlug || slug(v.variant_name)}`;
        const variantName = colour || v.variant_name;

        const nv = (
          await client.query(
            `INSERT INTO studio_material_variants
               (material_id, variant_sku, variant_name, variant_attributes,
                selling_rate_modifier, is_active, low_stock_threshold)
             VALUES ($1,$2,$3,$4,0,true,$5)
             RETURNING id`,
            [
              mat.id,
              sku,
              variantName,
              JSON.stringify(attrs),
              attrs.lowStockThreshold ?? v.low_stock_threshold ?? null,
            ]
          )
        ).rows[0];

        // Move current stock row(s) to the new variant — same quantities.
        await client.query(
          `UPDATE studio_variant_inventory SET variant_id = $1 WHERE variant_id = $2`,
          [nv.id, v.id]
        );
      }

      for (const l of links) {
        await client.query(
          `INSERT INTO studio_construction_materials
             (construction_method_id, material_id, required_quantity, unit_id,
              is_optional, position_order, selection_policy)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            l.construction_method_id,
            mat.id,
            l.required_quantity,
            l.unit_id,
            l.is_optional,
            l.position_order,
            l.selection_policy,
          ]
        );
      }
      for (const cr of compatRows) {
        await client.query(
          `INSERT INTO studio_compatibility_rule_materials
             (compatibility_rule_id, material_id, material_group)
           VALUES ($1,$2,NULL)
           ON CONFLICT DO NOTHING`,
          [cr.compatibility_rule_id, mat.id]
        );
      }
      console.log(
        `OK ${newCode} "${newName}" ₹${baseRate} — ${g.variants.length} variants`
      );
    }

    await client.query(`UPDATE studio_materials SET is_active = false WHERE id = $1`, [
      parent.id,
    ]);
    console.log(`DEACTIVATED ${parentCode}`);
  }

  await client.query("COMMIT");
  console.log("DONE");
} catch (err) {
  await client.query("ROLLBACK");
  console.error("FAILED — rolled back:", err);
  process.exit(1);
} finally {
  await client.end();
}
