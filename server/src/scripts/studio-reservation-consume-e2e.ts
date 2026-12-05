/**
 * DB-backed test: reservation -> allocation -> assortment consume/release,
 * plus movement_key idempotency. Runs WITHOUT migration 022 (does not touch
 * variant repo columns added by it).
 *
 * Uses the five Jelly Beads variants (MAT-JELLY-01) as the assortment pool.
 * The releaseMap passed to consumeReservationStock is exactly what
 * resolveAssortmentSelections produces: chosen variant items stay 'allocated'
 * (consumed), every other eligible variant item is marked "__release__".
 *
 * Restores all stock afterwards. Run:
 *   ENV_FILE=.env.staging npx tsx src/scripts/studio-reservation-consume-e2e.ts
 */
import { config } from "dotenv";
import path from "path";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

const results: { name: string; ok: boolean; detail?: string }[] = [];
const record = (name: string, ok: boolean, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

async function main() {
  const { PostgresDatabase } = await import("../db/postgres.js");
  const pool = PostgresDatabase.getPool();

  const {
    reserveStockForDesign, allocateReservationToOrder, consumeReservationStock,
    restockVariant, getVariantInventory,
  } = await import("../services/studio-inventory.service.js");

  // ---- movement_key unique constraint exists on staging -------------------
  const idx = await pool.query(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE tablename = 'studio_inventory_movements' AND indexname = 'uq_inventory_movements_movement_key'`);
  record("movement_key UNIQUE index exists", idx.rowCount === 1 && /UNIQUE/i.test(idx.rows[0]?.indexdef ?? ""),
    idx.rows[0]?.indexname ?? "missing");

  // ---- resolve jelly variants ------------------------------------------------
  const matRes = await pool.query(
    `SELECT id, base_unit_id FROM studio_materials WHERE material_code = 'MAT-JELLY-01' LIMIT 1`);
  const material = matRes.rows[0];
  const varRes = await pool.query(
    `SELECT id, variant_sku FROM studio_material_variants
     WHERE material_id = $1 AND is_active ORDER BY variant_sku`, [material.id]);
  const variants = varRes.rows as Array<{ id: string; variant_sku: string }>;
  const invRes = await pool.query(
    `SELECT DISTINCT unit_id FROM studio_variant_inventory WHERE variant_id = ANY($1::uuid[])`,
    [variants.map((v) => v.id)]);
  const unitId = (invRes.rows[0]?.unit_id ?? material.base_unit_id) as string;

  const userRes = await pool.query(`SELECT id FROM users ORDER BY created_at LIMIT 1`);
  const userId = userRes.rows[0]?.id as string;
  const orderRes = await pool.query(`SELECT id FROM orders ORDER BY created_at DESC LIMIT 1`);
  const orderId = orderRes.rows[0]?.id as string;
  record("resolve fixtures", !!(material && variants.length >= 2 && userId && orderId && unitId),
    `variants=${variants.length} unit=${unitId}`);
  if (!(material && variants.length >= 2 && userId && orderId && unitId)) return finish();

  const chosen = variants[0];
  const unchosen = variants.slice(1);
  const lines = variants.map((v) => ({ variantId: v.id, unitId, quantity: 1 }));

  const balances = async () => {
    const out: Record<string, { onHand: number; reserved: number }> = {};
    for (const v of variants) {
      const rows = (await getVariantInventory(v.id, unitId)) as any[];
      const inv = rows[0];
      out[v.id] = {
        onHand: Number(inv?.onHandQuantity ?? 0),
        reserved: Number(inv?.reservedQuantity ?? 0),
      };
    }
    return out;
  };

  const before = await balances();

  // ---- reserve -> allocate ----------------------------------------------------
  const design = await pool.query(
    `INSERT INTO studio_customer_designs (user_id, design_name, calculated_price)
     VALUES ($1, $2, 0) RETURNING id`,
    [userId, `e2e-reserve-consume-${Date.now()}`]);
  const designId = design.rows[0].id as string;

  const res = await reserveStockForDesign({
    userId, customerDesignId: designId, reservationType: "checkout",
    expiresAt: new Date(Date.now() + 3600_000), lines,
    referenceType: "e2e", referenceId: designId,
  });
  record("reserve creates one item per eligible variant", res.items.length === variants.length,
    `${res.items.length} items`);

  const midReserved = await balances();
  record("reserve increases reserved only (on_hand untouched)",
    variants.every((v) => midReserved[v.id].reserved === before[v.id].reserved + 1 &&
      midReserved[v.id].onHand === before[v.id].onHand));

  const alloc = await allocateReservationToOrder(res.reservation.id, orderId);
  record("allocate reservation to order", alloc.allocated === true);

  // ---- consume with assortment release map (resolver output shape) -----------
  const itemByVariant = new Map(res.items.map((i: any) => [i.variantId, i.id]));
  const releaseMap: Record<string, string> = {};
  for (const v of unchosen) {
    const itemId = itemByVariant.get(v.id);
    if (itemId) releaseMap[itemId] = "__release__";
  }

  const consume = await consumeReservationStock(res.reservation.id, {
    assortmentSelections: releaseMap,
    referenceType: "order",
    referenceId: String(orderId),
    notes: "e2e reservation consume test",
  });
  record("consume reservation", consume.consumed === true, `released=${consume.releasedAlternatives}`);
  record("released unselected alternatives", consume.releasedAlternatives === unchosen.length,
    `${consume.releasedAlternatives}`);

  const after = await balances();
  record("chosen variant: on_hand -1, reserved restored",
    after[chosen.id].onHand === before[chosen.id].onHand - 1 &&
    after[chosen.id].reserved === before[chosen.id].reserved,
    `onHand ${before[chosen.id].onHand}->${after[chosen.id].onHand} reserved ${after[chosen.id].reserved}`);
  record("unchosen variants: stock untouched, reserved restored",
    unchosen.every((v) => after[v.id].onHand === before[v.id].onHand &&
      after[v.id].reserved === before[v.id].reserved));

  const resRow = await pool.query(
    `SELECT reservation_status FROM studio_reservations WHERE id = $1`, [res.reservation.id]);
  record("reservation status = consumed", resRow.rows[0]?.reservation_status === "consumed",
    resRow.rows[0]?.reservation_status);

  // ---- restore consumed unit --------------------------------------------------
  await restockVariant({
    variantId: chosen.id, unitId, quantity: 1,
    notes: "e2e reservation-consume test restore", referenceType: "e2e", referenceId: designId,
  });
  const restored = await balances();
  record("stock restored after test", restored[chosen.id].onHand === before[chosen.id].onHand,
    `${restored[chosen.id].onHand}`);

  // ---- movement_key idempotency (functional) ----------------------------------
  const { PostgresStudioInventoryMovementsRepository } =
    await import("../repositories/postgres-studio-inventory-movements.repository.js");
  const movRepo = new PostgresStudioInventoryMovementsRepository(pool as any);
  const key = `e2e-movement-key-${Date.now()}`;
  const mkData = () => ({
    operationId: crypto.randomUUID(),
    sequenceNumber: 1,
    movementKey: key,
    variantId: chosen.id,
    unitId,
    reservationItemId: null,
    movementType: "adjustment" as const,
    balanceType: "on_hand" as const,
    quantityChange: 0,
    balanceBefore: 0,
    balanceAfter: 0,
    referenceType: "e2e",
    referenceId: null,
    notes: "e2e movement_key idempotency probe",
  });
  const m1 = await movRepo.createMovementIdempotent(mkData());
  const m2 = await movRepo.createMovementIdempotent(mkData());
  const count = await pool.query(
    `SELECT count(*)::int AS c FROM studio_inventory_movements WHERE movement_key = $1`, [key]);
  record("duplicate movement_key inserts collapse to one row",
    m1.id === m2.id && count.rows[0].c === 1, `rows=${count.rows[0].c}`);

  finish();
}

function finish() {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? ` — ${failed} FAILED` : ""}.`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
