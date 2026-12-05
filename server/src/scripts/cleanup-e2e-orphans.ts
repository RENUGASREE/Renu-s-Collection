import { config } from "dotenv";
import path from "path";
config({ path: path.resolve(process.cwd(), ".env.staging") });

async function main() {
  const { PostgresDatabase } = await import("../db/postgres.js");
  const pool = PostgresDatabase.getPool();

  const methods = await pool.query(`SELECT id, method_code, method_name FROM studio_construction_methods`);
  console.log("methods:", JSON.stringify(methods.rows));

  // Orphan snapshot headers from the failed run (no materials were inserted).
  const snaps = await pool.query(
    `SELECT id, design_name, order_id FROM studio_order_snapshots
     WHERE design_name = 'e2e seller-random'`);
  console.log("orphan snapshots:", JSON.stringify(snaps.rows));
  for (const s of snaps.rows as any[]) {
    await pool.query(`DELETE FROM studio_order_snapshot_materials WHERE order_snapshot_id = $1`, [s.id]);
    await pool.query(`DELETE FROM studio_order_snapshots WHERE id = $1`, [s.id]);
    console.log("deleted snapshot", s.id);
  }

  // Release any leftover allocated e2e reservations.
  const r = await pool.query(
    `SELECT r.id, r.reservation_status FROM studio_reservations r
     JOIN studio_customer_designs d ON d.id = r.customer_design_id
     WHERE d.design_name LIKE 'e2e-%' AND r.reservation_status IN ('reserved','allocated')`);
  console.log("open e2e reservations:", JSON.stringify(r.rows));
  const { releaseAllocatedReservationStock, releaseReservationStock } =
    await import("../services/studio-inventory.service.js");
  for (const row of r.rows as any[]) {
    if (row.reservation_status === "allocated") {
      await releaseAllocatedReservationStock(row.id, "e2e cleanup");
      console.log("released allocated", row.id);
    } else {
      await releaseReservationStock(row.id, "e2e cleanup");
      console.log("released reserved", row.id);
    }
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
