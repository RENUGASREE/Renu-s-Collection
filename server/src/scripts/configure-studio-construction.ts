/**
 * Configure Studio V2 construction: re-point base-design BOMs to the new
 * MAT-* catalogue variants (finish-matched) and register customer-permitted
 * decoration materials (beads + charms) on both bracelet methods.
 *
 * Staging only. Runs in a single transaction; prints a full report.
 */
import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

const envPath = path.resolve(__dirname, "..", "..", process.env.ENV_FILE || ".env.staging");
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const METHODS: Record<string, string> = {
  ELASTIC: "14b1b1ea-a662-4ed2-a320-120b1e0b06f0",
  MW: "3632e5e9-3668-4d05-82c5-7e15aa05e22d",
};

// old material_code -> new material_code
const MAT_MAP: Record<string, string> = {
  "WIRE-MEMORY": "MAT-MEMORY-WIRE-01",
  "CORD-ELASTIC": "MAT-ELASTIC-THREAD-01",
  "FINDING-CONNECTOR": "MAT-JUMP-RING-01",
  "FINDING-JR": "MAT-JUMP-RING-01",
  "FINDING-CLASP": "MAT-LOBSTER-CLASP-01",
  "FINDING-CHAIN": "MAT-EXTENSION-CHAIN-01",
};
// materials whose BOM unit changes centimetre -> piece (one bracelet use)
const UNIT_QTY_OVERRIDE: Record<string, { qty: number }> = {
  "WIRE-MEMORY": { qty: 1 },
  "CORD-ELASTIC": { qty: 1 },
};

const DECOR_MATERIALS = [
  "MAT-JELLY-01", "MAT-CRACKLE-01",
  "MAT-CHARM-SHELL-01", "MAT-CHARM-ALPHABET-01", "MAT-CHARM-PANDA-SILVER-01",
  "MAT-CHARM-CLOUD-01", "MAT-CHARM-SWAN-01", "MAT-CHARM-MAPLE-01",
  "MAT-CHARM-STONE-01", "MAT-CHARM-UNICORN-01", "MAT-CHARM-PANDA-GOLD-01",
  "MAT-CHARM-BOW-D1-01", "MAT-CHARM-BOW-D2-01", "MAT-CHARM-BOW-D3-01",
  "MAT-CHARM-BOW-D4-01", "MAT-CHARM-BUTTERFLY-D1-01", "MAT-CHARM-BUTTERFLY-D2-01",
  "MAT-CHARM-SMALL-01", "MAT-CHARM-SILVER-DECOR-01",
];
const SELLER_RANDOM = new Set(["MAT-CHARM-PANDA-SILVER-01", "MAT-CHARM-PANDA-GOLD-01"]);

function newSkuFor(newMat: string, finish: string): string {
  const f = finish.toUpperCase();
  switch (newMat) {
    case "MAT-MEMORY-WIRE-01": return `MAT-MEMORY-WIRE-01-${f}`;
    case "MAT-JUMP-RING-01": return `MAT-JUMP-RING-01-${f}-4MM`;
    case "MAT-LOBSTER-CLASP-01": return `MAT-LOBSTER-CLASP-01-${f}-12MM`;
    case "MAT-EXTENSION-CHAIN-01": return `MAT-EXTENSION-CHAIN-01-${f}-30MM`;
    case "MAT-ELASTIC-THREAD-01": return "MAT-ELASTIC-THREAD-01-TRANSPARENT";
    default: throw new Error(`no sku rule for ${newMat}`);
  }
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const piece = await client.query(`SELECT id FROM studio_measurement_units WHERE unit_code='piece' LIMIT 1`);
    if (!piece.rows[0]) throw new Error("piece unit not found");
    const pieceUnitId = piece.rows[0].id as string;

    const vars = await client.query(`
      SELECT v.id, v.variant_sku, v.material_id, m.material_code
      FROM studio_material_variants v JOIN studio_materials m ON m.id=v.material_id
      WHERE m.material_code LIKE 'MAT-%' AND v.is_active`);
    const bySku = new Map<string, any>(vars.rows.map((r: any) => [r.variant_sku, r]));

    const designs = await client.query(`
      SELECT id, design_code, assembly_config FROM studio_base_designs
      WHERE design_code IN ('MW-NOHANG-GOLD','MW-NOHANG-SILVER','MW-SINGLE-GOLD','MW-SINGLE-SILVER','MW-DOUBLE-GOLD','MW-DOUBLE-SILVER',
        'EL-NOHANG-GOLD','EL-NOHANG-SILVER','EL-SINGLE-GOLD','EL-SINGLE-SILVER','MEMORY-WIRE-BRACELET-01','ELASTIC-BRACELET-01')
      ORDER BY design_code`);
    if (designs.rows.length !== 12) throw new Error(`expected 12 designs, got ${designs.rows.length}`);

    const report: string[] = [];
    // bomComponentId (= component row id) -> new variant info
    const compVariantMap = new Map<string, { variantId: string; variantSku: string; materialId: string }>();
    const oldToNewVariant = new Map<string, { variantId: string; variantSku: string; materialId: string }>();

    for (const d of designs.rows) {
      const code: string = d.design_code;
      const finish = code.endsWith("-GOLD") ? "gold" : "silver"; // generics -> silver
      const comps = await client.query(`
        SELECT c.id, c.variant_id, c.unit_id, c.required_quantity, c.position_order,
               v.variant_sku, m.material_code
        FROM studio_base_design_components c
        JOIN studio_material_variants v ON v.id = c.variant_id
        JOIN studio_materials m ON m.id = v.material_id
        WHERE c.base_design_id = $1 ORDER BY c.position_order`, [d.id]);

      for (const c of comps.rows) {
        const newMat = MAT_MAP[c.material_code];
        if (!newMat) throw new Error(`${code}: unmapped material ${c.material_code} (${c.variant_sku})`);
        const sku = newSkuFor(newMat, finish);
        const nv = bySku.get(sku);
        if (!nv) throw new Error(`${code}: new variant ${sku} not found`);
        const ov = UNIT_QTY_OVERRIDE[c.material_code];
        const newQty = ov ? ov.qty : Number(c.required_quantity);
        const newUnit = ov ? pieceUnitId : c.unit_id;
        await client.query(
          `UPDATE studio_base_design_components SET variant_id=$1, unit_id=$2, required_quantity=$3 WHERE id=$4`,
          [nv.id, newUnit, newQty, c.id]);
        const info = { variantId: nv.id as string, variantSku: sku, materialId: nv.material_id as string };
        compVariantMap.set(c.id, info);
        oldToNewVariant.set(c.variant_id, info);
        report.push(`${code} pos${c.position_order}: ${c.variant_sku} (${c.material_code} x${c.required_quantity}) -> ${sku} x${newQty}`);
      }

      const cfg = d.assembly_config;
      const asm = cfg?.assemblyStructure;
      if (asm?.nodes) {
        let touched = 0;
        for (const n of asm.nodes) {
          let info = n.bomComponentId ? compVariantMap.get(n.bomComponentId) : undefined;
          if (!info && n.variantId) info = oldToNewVariant.get(n.variantId);
          if (info) {
            n.variantId = info.variantId;
            n.variantSku = info.variantSku;
            n.materialId = info.materialId;
            touched++;
          }
        }
        await client.query(`UPDATE studio_base_designs SET assembly_config=$1 WHERE id=$2`, [JSON.stringify(cfg), d.id]);
        report.push(`${code}: assembly nodes updated=${touched}/${asm.nodes.length}`);
      }
    }

    // ---- construction_materials requirements ----------------------------
    const matRows = await client.query(`SELECT id, material_code FROM studio_materials WHERE material_code = ANY($1)`, [DECOR_MATERIALS]);
    const matId = new Map<string, string>(matRows.rows.map((r: any) => [r.material_code, r.id]));
    for (const code of DECOR_MATERIALS) if (!matId.has(code)) throw new Error(`material ${code} missing`);

    for (const [label, methodId] of Object.entries(METHODS)) {
      for (let i = 0; i < DECOR_MATERIALS.length; i++) {
        const code = DECOR_MATERIALS[i];
        const policy = SELLER_RANDOM.has(code) ? "seller_random" : "customer_selects";
        await client.query(
          `INSERT INTO studio_construction_materials
             (construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy)
           VALUES ($1,$2,1,$3,true,$4,$5)
           ON CONFLICT (construction_method_id, material_id) DO UPDATE SET
             required_quantity=1, unit_id=$3, is_optional=true, position_order=$4, selection_policy=$5`,
          [methodId, matId.get(code), pieceUnitId, 10 + i, policy]);
      }
      report.push(`${label}: +${DECOR_MATERIALS.length} decor requirements (3 seller_random)`);
    }

    // assortment weight sanity for permitted MAT-* materials
    const w = await client.query(`
      SELECT m.material_code, SUM((v.variant_attributes->>'assortmentWeight')::numeric) AS w, count(*) AS n
      FROM studio_construction_materials cm
      JOIN studio_materials m ON m.id = cm.material_id
      JOIN studio_material_variants v ON v.material_id = m.id AND v.is_active
      WHERE cm.construction_method_id = ANY($1) AND m.material_code LIKE 'MAT-%'
      GROUP BY m.material_code ORDER BY m.material_code`, [[METHODS.ELASTIC, METHODS.MW]]);
    for (const r of w.rows) report.push(`weights ${r.material_code}: sum=${r.w} variants=${r.n}`);

    await client.query("COMMIT");
    console.log(report.join("\n"));
    console.log("\nCOMMITTED");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error("ROLLED BACK:", e);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
