import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";
const envPath = path.resolve(__dirname, "..", "..", process.env.ENV_FILE || ".env.staging");
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
async function main() {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await c.query(`
      DELETE FROM studio_construction_materials cm
      USING studio_materials m
      WHERE m.id = cm.material_id
        AND cm.construction_method_id IN ('14b1b1ea-a662-4ed2-a320-120b1e0b06f0','3632e5e9-3668-4d05-82c5-7e15aa05e22d')
        AND m.material_code IN ('CORD-ELASTIC','WIRE-MEMORY','FINDING-CLASP','FINDING-JR','FINDING-CONNECTOR','FINDING-CHAIN')
      RETURNING cm.id, m.material_code`);
    for (const x of r.rows) console.log("removed:", x.material_code);
    console.log("total removed:", r.rowCount);
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK"); console.error(e); process.exitCode = 1; }
  finally { c.release(); await pool.end(); }
}
main();
