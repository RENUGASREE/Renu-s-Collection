/**
 * Customer-facing cleanup:
 *  1. Remove legacy test-material requirements (CHARM-HEART, SPACER-BEAD,
 *     GLASS-BEAD-6MM, STG-TEST-BEAD-01) from the two bracelet methods.
 *     Material/variant/inventory records are preserved.
 *  2. Replace "STAGING TEST CONFIG" design names/descriptions with
 *     customer-friendly text.
 */
import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

const envPath = path.resolve(__dirname, "..", "..", process.env.ENV_FILE || ".env.staging");
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const METHODS = ["14b1b1ea-a662-4ed2-a320-120b1e0b06f0", "3632e5e9-3668-4d05-82c5-7e15aa05e22d"];
const LEGACY_DECOR = ["CHARM-HEART", "SPACER-BEAD", "GLASS-BEAD-6MM"];

const DESIGN_COPY: Record<string, { name: string; desc: string }> = {
  "MW-NOHANG-SILVER": { name: "Memory Wire Bracelet — No Hanging · Silver", desc: "A gently coiled memory wire bracelet finished with a lobster clasp — clean, comfortable and endlessly customizable with beads and charms." },
  "MW-NOHANG-GOLD": { name: "Memory Wire Bracelet — No Hanging · Gold", desc: "A gently coiled memory wire bracelet finished with a lobster clasp — clean, comfortable and endlessly customizable with beads and charms." },
  "MW-SINGLE-SILVER": { name: "Memory Wire Bracelet — Single Hanging · Silver", desc: "Memory wire bracelet with a single extension chain and hanging charm point, finished in silver." },
  "MW-SINGLE-GOLD": { name: "Memory Wire Bracelet — Single Hanging · Gold", desc: "Memory wire bracelet with a single extension chain and hanging charm point, finished in gold." },
  "MW-DOUBLE-SILVER": { name: "Memory Wire Bracelet — Double Hanging · Silver", desc: "Memory wire bracelet with twin extension chains and hanging charm points, finished in silver." },
  "MW-DOUBLE-GOLD": { name: "Memory Wire Bracelet — Double Hanging · Gold", desc: "Memory wire bracelet with twin extension chains and hanging charm points, finished in gold." },
  "EL-NOHANG-SILVER": { name: "Elastic Thread Bracelet — No Hanging · Silver", desc: "A soft continuous elastic thread bracelet with delicate silver finishing hardware — light, flexible and fully customizable." },
  "EL-NOHANG-GOLD": { name: "Elastic Thread Bracelet — No Hanging · Gold", desc: "A soft continuous elastic thread bracelet with delicate gold finishing hardware — light, flexible and fully customizable." },
  "EL-SINGLE-SILVER": { name: "Elastic Thread Bracelet — Single Hanging · Silver", desc: "Elastic thread bracelet with a single extension chain and hanging charm point, finished in silver." },
  "EL-SINGLE-GOLD": { name: "Elastic Thread Bracelet — Single Hanging · Gold", desc: "Elastic thread bracelet with a single extension chain and hanging charm point, finished in gold." },
  "MEMORY-WIRE-BRACELET-01": { name: "Memory Wire Bracelet", desc: "A gently coiled memory wire bracelet, finished with a lobster clasp." },
  "ELASTIC-BRACELET-01": { name: "Elastic Thread Bracelet", desc: "A soft continuous elastic thread bracelet with finishing hardware." },
};

async function main() {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const del = await c.query(`
      DELETE FROM studio_construction_materials cm
      USING studio_materials m
      WHERE m.id = cm.material_id
        AND cm.construction_method_id = ANY($1)
        AND m.material_code = ANY($2)
      RETURNING m.material_code`, [METHODS, LEGACY_DECOR]);
    console.log(`removed legacy requirements: ${del.rowCount}`, del.rows.map((r: any) => r.material_code).join(","));

    for (const [code, copy] of Object.entries(DESIGN_COPY)) {
      const r = await c.query(
        `UPDATE studio_base_designs SET design_name=$2, description=$3 WHERE design_code=$1 RETURNING design_code`,
        [code, copy.name, copy.desc]);
      console.log(`design ${r.rowCount ? "updated" : "NOT FOUND"}: ${code}`);
    }
    await c.query("COMMIT");
    console.log("COMMITTED");
  } catch (e) {
    await c.query("ROLLBACK");
    console.error("ROLLED BACK:", e);
    process.exitCode = 1;
  } finally {
    c.release();
    await pool.end();
  }
}
main();
