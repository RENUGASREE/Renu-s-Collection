/**
 * Logical backup of the staging database (all public tables -> JSON).
 * Used before applying migration 022 + material seed.
 * Run: ENV_FILE=.env.staging npx tsx src/scripts/backup-staging-db.ts
 */
import { config } from "dotenv";
import path from "path";
import fs from "fs";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

async function main() {
  const { PostgresDatabase } = await import("../db/postgres.js");
  const pool = PostgresDatabase.getPool();

  const tablesRes = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  const tables = tablesRes.rows.map((r: any) => r.table_name as string);
  console.log(`Backing up ${tables.length} tables…`);

  const outDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(outDir, `staging-backup-${stamp}.json`);

  const dump: Record<string, any[]> = {};
  for (const t of tables) {
    const res = await pool.query(`SELECT * FROM "${t}"`);
    dump[t] = res.rows;
    console.log(`  ${t}: ${res.rows.length} rows`);
  }

  fs.writeFileSync(file, JSON.stringify({ takenAt: new Date().toISOString(), tables: dump }, null, 0));
  const sizeMb = (fs.statSync(file).size / 1024 / 1024).toFixed(2);
  console.log(`Backup written: ${file} (${sizeMb} MB)`);
  process.exit(0);
}

main().catch((e) => { console.error("BACKUP FAILED:", e); process.exit(1); });
