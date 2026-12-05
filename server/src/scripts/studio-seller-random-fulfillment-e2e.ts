/**
 * DB-backed test: reservation-aware seller-random fulfillment.
 *
 * Uses the five Jelly Beads variants (MAT-JELLY-01, 80 stock each) as the
 * eligible assortment pool and drives the REAL service path:
 *   reserveStockForDesign -> allocateReservationToOrder ->
 *   fulfillOrderStudioReservations (with assortmentChoices)
 *
 * Asserts:
 *  1. Explicit admin variant choice consumes THAT variant's reservation and
 *     releases the four unselected alternatives (no double-reserve).
 *  2. seller_random component WITHOUT an explicit choice is rejected.
 *  3. A variant outside eligibleVariantIds is rejected.
 *  4. A variant with no reserved line cannot be fulfilled.
 *  5. Stock is restored afterwards (restock + release), leaving staging clean.
 *
 * Run: ENV_FILE=.env.staging npx tsx src/scripts/studio-seller-random-fulfillment-e2e.ts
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

  const { reserveStockForDesign, allocateReservationToOrder, releaseAllocatedReservationStock, restockVariant, getVariantInventory } =
    await import("../services/studio-inventory.service.js");
  const { fulfillOrderStudioReservations } = await import("../services/studio-fulfillment.service.js");
  const { createOrderSnapshotForDesign } = await import("../services/studio-order-snapshot.service.js");

  // ---- Resolve Jelly Beads material + variants + unit ----------------------
  const matRes = await pool.query(
    `SELECT id, base_unit_id FROM studio_materials WHERE material_code = 'MAT-JELLY-01' LIMIT 1`);
  const material = matRes.rows[0];
  record("resolve MAT-JELLY-01", !!material, material?.id);
  if (!material) return finish();

  const varRes = await pool.query(
    `SELECT id, variant_sku FROM studio_material_variants
     WHERE material_id = $1 AND is_active ORDER BY variant_sku`, [material.id]);
  const variants = varRes.rows as Array<{ id: string; variant_sku: string }>;
  record("resolve >=2 active variants", variants.length >= 2, `${variants.length} variants`);
  if (variants.length < 2) return finish();

  // Unit: use the unit that actually has inventory rows for these variants.
  const invRes = await pool.query(
    `SELECT DISTINCT unit_id FROM studio_variant_inventory
     WHERE variant_id = ANY($1::uuid[])`, [variants.map((v) => v.id)]);
  const unitId = (invRes.rows[0]?.unit_id ?? material.base_unit_id) as string;
  record("resolve stock unit", !!unitId, unitId);

  // user + a real order id (order_id FK on reservations)
  const userRes = await pool.query(`SELECT id FROM users ORDER BY created_at LIMIT 1`);
  const userId = userRes.rows[0]?.id as string;
  const orderRes = await pool.query(`SELECT id FROM orders ORDER BY created_at DESC LIMIT 1`);
  const orderId = orderRes.rows[0]?.id as string;
  record("resolve user + order", !!(userId && orderId), `user=${userId} order=${orderId}`);
  if (!(userId && orderId)) return finish();

  const mkDesign = async (label: string) => {
    const d = await pool.query(
      `INSERT INTO studio_customer_designs (user_id, design_name, calculated_price)
       VALUES ($1, $2, 0) RETURNING id`, [userId, `e2e-seller-random-${label}-${Date.now()}`]);
    return d.rows[0].id as string;
  };

  const lines = variants.map((v) => ({ variantId: v.id, unitId, quantity: 1 }));
  const chosen = variants[0];
  const unchosen = variants.slice(1);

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

  const methodRes = await pool.query(`SELECT id FROM studio_construction_methods LIMIT 1`);
  const methodId = methodRes.rows[0]?.id as string;
  record("resolve construction method", !!methodId, methodId);
  if (!methodId) return finish();

  const mkPayload = (eligible: string[], policy: "seller_random" | "customer_selects" = "seller_random") => ({
    baseDesignId: "00000000-0000-0000-0000-000000000000",
    designName: "e2e seller-random",
    unitPrice: 5,
    components: [{
      constructionMethodId: methodId,
      materialId: material.id,
      variantId: null,
      assortment: true,
      selectionPolicy: policy,
      eligibleVariantIds: eligible,
      quantity: 1,
      unitId,
      unitRate: 1,
      lineTotal: 1,
      isIncluded: false,
      source: "customization",
      positionOrder: 0,
    }],
  }) as any;

  // =========================================================================
  // Scenario A — explicit admin choice consumes chosen, releases rest
  // =========================================================================
  const before = await balances();
  const designA = await mkDesign("a");
  const resA = await reserveStockForDesign({
    userId, customerDesignId: designA, reservationType: "checkout",
    expiresAt: new Date(Date.now() + 3600_000), lines,
    referenceType: "e2e", referenceId: designA,
  });
  record("A: reserve all 5 eligible variants", resA.items.length === variants.length,
    `${resA.items.length} items`);

  const allocA = await allocateReservationToOrder(resA.reservation.id, orderId);
  record("A: reservation allocated to order", allocA.allocated === true);

  // Create a real order snapshot for this payload so the fulfillment
  // write-back of the allocated variant can be verified end-to-end.
  const snapshot = await createOrderSnapshotForDesign(
    {
      orderId: String(orderId),
      payload: mkPayload(variants.map((v) => v.id)),
      quantity: 1,
      customerDesignId: designA,
      lineUnitPrice: 5,
    },
    pool as any
  );
  record("A: order snapshot created", !!snapshot?.snapshot?.id, snapshot?.snapshot?.id);

  const fulfillA = await fulfillOrderStudioReservations({
    orderId: String(orderId),
    studioItems: [{
      payload: mkPayload(variants.map((v) => v.id)),
      quantity: 1,
      reservationId: resA.reservation.id,
      assortmentChoices: { "0": chosen.id },
    }],
  });
  record("A: fulfillment consumed reservation", fulfillA.consumed === 1,
    `consumed=${fulfillA.consumed} released=${fulfillA.releasedAlternatives}`);
  record("A: released unselected alternatives", fulfillA.releasedAlternatives === variants.length - 1,
    `${fulfillA.releasedAlternatives} released`);

  const afterA = await balances();
  const chosenOk =
    afterA[chosen.id].onHand === before[chosen.id].onHand - 1 &&
    afterA[chosen.id].reserved === before[chosen.id].reserved;
  const othersOk = unchosen.every((v) =>
    afterA[v.id].onHand === before[v.id].onHand &&
    afterA[v.id].reserved === before[v.id].reserved);
  record("A: chosen variant consumed (on_hand -1, reserved restored)", chosenOk,
    `onHand ${before[chosen.id].onHand}->${afterA[chosen.id].onHand}`);
  record("A: unchosen variants released, stock untouched", othersOk,
    unchosen.map((v) => `${v.variant_sku}:${afterA[v.id].reserved}`).join(" "));

  // Restore consumed unit so staging stock is unchanged.
  await restockVariant({
    variantId: chosen.id, unitId, quantity: 1,
    notes: "e2e seller-random test restore", referenceType: "e2e", referenceId: designA,
  });
  const restored = await balances();
  record("A: stock restored after test", restored[chosen.id].onHand === before[chosen.id].onHand,
    `${restored[chosen.id].onHand}`);

  // Snapshot write-back: the snapshot material line must record the actual
  // allocated variant SKU.
  const snapCheck = await pool.query(
    `SELECT m.variant_snapshot->>'allocatedVariantSku' AS allocated_sku,
            m.variant_snapshot->>'allocatedVariantId' AS allocated_id,
            m.variant_id
     FROM studio_order_snapshot_materials m
     WHERE m.order_snapshot_id = $1`, [snapshot.snapshot.id]);
  const snapRow = snapCheck.rows.find((r: any) => r.allocated_sku);
  record("A: snapshot records actual allocated SKU",
    snapRow?.allocated_sku === chosen.variant_sku && snapRow?.variant_id === chosen.id,
    `sku=${snapRow?.allocated_sku} expected=${chosen.variant_sku}`);

  // Idempotent re-fulfill: reservation already consumed -> skipped, no
  // double consume/release.
  const afterA2 = await balances();
  const fulfillA2 = await fulfillOrderStudioReservations({
    orderId: String(orderId),
    studioItems: [{
      payload: mkPayload(variants.map((v) => v.id)),
      quantity: 1,
      reservationId: resA.reservation.id,
      assortmentChoices: { "0": unchosen[0].id },
    }],
  });
  const afterA3 = await balances();
  record("A: re-fulfill is idempotent (no double consume/release)",
    fulfillA2.consumed === 0 &&
    variants.every((v) => afterA3[v.id].onHand === afterA2[v.id].onHand &&
      afterA3[v.id].reserved === afterA2[v.id].reserved),
    `consumed=${fulfillA2.consumed} skipped=${fulfillA2.skipped}`);

  // Cleanup the test snapshot rows (created by this test only).
  await pool.query(`DELETE FROM studio_order_snapshot_materials WHERE order_snapshot_id = $1`,
    [snapshot.snapshot.id]);
  await pool.query(`DELETE FROM studio_order_snapshots WHERE id = $1`, [snapshot.snapshot.id]);

  // =========================================================================
  // Scenario B — seller_random WITHOUT explicit choice must be rejected
  // =========================================================================
  const designB = await mkDesign("b");
  const resB = await reserveStockForDesign({
    userId, customerDesignId: designB, reservationType: "checkout",
    expiresAt: new Date(Date.now() + 3600_000), lines,
    referenceType: "e2e", referenceId: designB,
  });
  await allocateReservationToOrder(resB.reservation.id, orderId);

  let rejectedNoChoice = false;
  try {
    await fulfillOrderStudioReservations({
      orderId: String(orderId),
      studioItems: [{
        payload: mkPayload(variants.map((v) => v.id)),
        quantity: 1,
        reservationId: resB.reservation.id,
        assortmentChoices: {},
      }],
    });
  } catch (e: any) {
    rejectedNoChoice = /explicit admin variant selection/.test(e?.message ?? "");
  }
  record("B: seller_random without choice rejected", rejectedNoChoice);

  // =========================================================================
  // Scenario C — variant outside eligibleVariantIds rejected
  // =========================================================================
  let rejectedBadChoice = false;
  try {
    await fulfillOrderStudioReservations({
      orderId: String(orderId),
      studioItems: [{
        payload: mkPayload(variants.map((v) => v.id)),
        quantity: 1,
        reservationId: resB.reservation.id,
        assortmentChoices: { "0": "00000000-0000-0000-0000-000000000000" },
      }],
    });
  } catch (e: any) {
    rejectedBadChoice = /not an eligible variant/.test(e?.message ?? "");
  }
  record("C: ineligible variant choice rejected", rejectedBadChoice);

  // =========================================================================
  // Scenario D — eligible-listed variant with NO reserved line rejected
  // =========================================================================
  const foreignVar = await pool.query(
    `SELECT v.id FROM studio_material_variants v
     JOIN studio_variant_inventory i ON i.variant_id = v.id
     WHERE v.is_active AND v.material_id <> $1 AND i.unit_id = $2
       AND i.on_hand_quantity - i.reserved_quantity > 0
     LIMIT 1`, [material.id, unitId]);
  let rejectedUnreserved = false;
  if (foreignVar.rows[0]) {
    try {
      await fulfillOrderStudioReservations({
        orderId: String(orderId),
        studioItems: [{
          payload: mkPayload([...variants.map((v) => v.id), foreignVar.rows[0].id]),
          quantity: 1,
          reservationId: resB.reservation.id,
          assortmentChoices: { "0": foreignVar.rows[0].id },
        }],
      });
    } catch (e: any) {
      rejectedUnreserved = /no reserved stock/.test(e?.message ?? "");
    }
  }
  record("D: eligible variant without reserved stock rejected", rejectedUnreserved,
    foreignVar.rows[0] ? "" : "SKIPPED — no foreign stocked variant found");

  // Cleanup B: release the still-allocated reservation.
  await releaseAllocatedReservationStock(resB.reservation.id, "e2e seller-random cleanup");
  const afterB = await balances();
  const bClean = variants.every((v) => afterB[v.id].reserved === before[v.id].reserved &&
    afterB[v.id].onHand === before[v.id].onHand);
  record("B/C cleanup: reservation released, balances restored", bClean);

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
