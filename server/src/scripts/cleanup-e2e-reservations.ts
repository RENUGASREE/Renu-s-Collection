import { config } from "dotenv";
import path from "path";
config({ path: path.resolve(process.cwd(), ".env.staging") });

async function main() {
  const { PostgresDatabase } = await import("../db/postgres.js");
  const pool = PostgresDatabase.getPool();
  const r = await pool.query(
    `SELECT r.id, r.reservation_status, d.design_name
     FROM studio_reservations r JOIN studio_customer_designs d ON d.id = r.customer_design_id
     WHERE d.design_name LIKE 'e2e-seller-random%' ORDER BY r.created_at`);
  console.log(JSON.stringify(r.rows, null, 1));

  const { releaseAllocatedReservationStock, releaseReservationStock } =
    await import("../services/studio-inventory.service.js");
  for (const row of r.rows as any[]) {
    if (row.reservation_status === "allocated") {
      const rel = await releaseAllocatedReservationStock(row.id, "e2e cleanup after column-missing failure");
      console.log("released allocated", row.id, rel.released);
    } else if (row.reservation_status === "reserved") {
      const rel = await releaseReservationStock(row.id, "e2e cleanup");
      console.log("released reserved", row.id, rel.released);
    }
  }

  const inv = await pool.query(
    `SELECT v.variant_sku, i.on_hand_quantity, i.reserved_quantity
     FROM studio_variant_inventory i
     JOIN studio_material_variants v ON v.id = i.variant_id
     JOIN studio_materials m ON m.id = v.material_id
     WHERE m.material_code = 'MAT-JELLY-01' ORDER BY v.variant_sku`);
  console.table(inv.rows);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
