/**
 * ============================================================================
 * Studio Fulfillment Service (Phase 2D)
 * ============================================================================
 *
 * Consumes studio inventory when an order is fulfilled.
 *
 * For each studio order item:
 *  - finds its allocated reservation(s) via the order's studio_design payload
 *    (reservationId stored on the payload at checkout),
 *  - resolves seller-assortment selections (admin chooses the actual variant;
 *    unchosen alternatives are released, chosen variant consumed),
 *  - calls consumeReservationStock which decreases BOTH on_hand and reserved
 *    quantities and writes consume/release movements atomically.
 */

import { PostgresStudioReservationsRepository } from "../repositories/postgres-studio-reservations.repository.js";
import { PostgresStudioOrderSnapshotsRepository } from "../repositories/postgres-studio-order-snapshots.repository.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";
import type {
  IStudioV2ReservationRecord,
  IStudioV2ReservationItemRecord,
  IDbPool,
} from "../types/database.types.js";
import type { IStudioV2DesignPayload } from "../types/studio-v2.types.js";
import { consumeReservationStock } from "./studio-inventory.service.js";

let activePool: IDbPool | null = null;
let activeReservationsRepo: PostgresStudioReservationsRepository | null = null;
let activeSnapshotsRepo: PostgresStudioOrderSnapshotsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getReservationsRepo(): PostgresStudioReservationsRepository {
  if (!activeReservationsRepo) activeReservationsRepo = new PostgresStudioReservationsRepository(getPool());
  return activeReservationsRepo;
}

function getSnapshotsRepo(): PostgresStudioOrderSnapshotsRepository {
  if (!activeSnapshotsRepo) activeSnapshotsRepo = new PostgresStudioOrderSnapshotsRepository(getPool());
  return activeSnapshotsRepo;
}

export function setStudioFulfillmentDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeReservationsRepo = new PostgresStudioReservationsRepository(pool);
  activeSnapshotsRepo = new PostgresStudioOrderSnapshotsRepository(pool);
}

// ---------------------------------------------------------------------------
// Assortment resolution
// ---------------------------------------------------------------------------

/**
 * Builds the per-reservation-item release map for seller-assortment lines.
 *
 * `assortmentChoices` maps componentIndex (position in payload.components) ->
 * chosen variantId. For each assortment component, reservation items whose
 * variantId is an eligible alternative but NOT the chosen one are marked
 * "__release__".
 */
async function buildAssortmentReleaseMap(
  reservation: IStudioV2ReservationRecord,
  items: IStudioV2ReservationItemRecord[],
  payload: IStudioV2DesignPayload,
  assortmentChoices: Record<string, string> | undefined
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  const components = payload.components ?? [];

  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    if (!comp.assortment || !comp.eligibleVariantIds?.length) continue;

    const chosenVariantId = assortmentChoices?.[String(i)] ?? assortmentChoices?.[comp.materialId];
    const eligible = new Set(comp.eligibleVariantIds);

    // If the admin did not choose, default to the first eligible variant so
    // fulfillment is deterministic; remaining alternatives are released.
    const effectiveChoice =
      chosenVariantId && eligible.has(chosenVariantId)
        ? chosenVariantId
        : comp.eligibleVariantIds[0];

    for (const item of items) {
      if (item.reservationId !== reservation.id) continue;
      if (item.itemStatus !== "allocated") continue;
      if (!eligible.has(item.variantId)) continue;
      if (item.variantId !== effectiveChoice) {
        map[item.id] = "__release__";
      }
    }
  }

  return map;
}

// ---------------------------------------------------------------------------
// Fulfillment
// ---------------------------------------------------------------------------

export interface IFulfillOrderStudioInput {
  orderId: string;
  /**
   * orderId -> array of { payload, quantity, reservationId?, assortmentChoices? }
   * Typically derived from order_items.studio_design payloads.
   */
  studioItems: Array<{
    payload: IStudioV2DesignPayload;
    quantity: number;
    /** Reservation id captured at checkout (preferred lookup key). */
    reservationId?: string | null;
    customerDesignId?: string | null;
    /** componentIndex -> chosen variantId for seller assortment. */
    assortmentChoices?: Record<string, string>;
  }>;
}

export interface IFulfillOrderStudioResult {
  orderId: string;
  consumed: number;
  skipped: number;
  releasedAlternatives: number;
  results: Array<{ reservationId: string; consumed: boolean; releasedAlternatives: number }>;
}

/**
 * Consumes inventory for every allocated studio reservation belonging to an
 * order. Idempotent: reservations already 'consumed' are skipped.
 */
export async function fulfillOrderStudioReservations(
  input: IFulfillOrderStudioInput
): Promise<IFulfillOrderStudioResult> {
  const result: IFulfillOrderStudioResult = {
    orderId: input.orderId,
    consumed: 0,
    skipped: 0,
    releasedAlternatives: 0,
    results: [],
  };

  for (const item of input.studioItems) {
    // Resolve the reservation: explicit id first, then by customer design /
    // order lookup.
    let reservation: IStudioV2ReservationRecord | null = null;
    if (item.reservationId && isValidEntityId(item.reservationId)) {
      reservation = await getReservationsRepo().findReservationById(item.reservationId);
    }
    if (!reservation && item.customerDesignId && isValidEntityId(item.customerDesignId)) {
      const byDesign = await getReservationsRepo().findReservationsByCustomerDesignId(item.customerDesignId);
      reservation = byDesign.find((r) => r.orderId === String(input.orderId)) ?? byDesign[0] ?? null;
    }
    if (!reservation) {
      // Fall back: any allocated reservation for this order.
      const byOrder = await getReservationsRepo().findReservationsByOrderId(String(input.orderId));
      reservation = byOrder.find((r) => r.reservationStatus === "allocated") ?? null;
    }

    if (!reservation) {
      result.skipped += 1;
      result.results.push({ reservationId: "", consumed: false, releasedAlternatives: 0 });
      console.warn(`[studio] no reservation found for order ${input.orderId} studio item`);
      continue;
    }

    if (reservation.reservationStatus === "consumed") {
      result.skipped += 1;
      result.results.push({ reservationId: reservation.id, consumed: false, releasedAlternatives: 0 });
      continue;
    }
    if (reservation.reservationStatus !== "allocated") {
      result.skipped += 1;
      result.results.push({ reservationId: reservation.id, consumed: false, releasedAlternatives: 0 });
      console.warn(
        `[studio] reservation ${reservation.id} for order ${input.orderId} is '${reservation.reservationStatus}', skipping consumption`
      );
      continue;
    }

    const items = await getReservationsRepo().findReservationItems(reservation.id);
    const releaseMap = await buildAssortmentReleaseMap(
      reservation,
      items,
      item.payload,
      item.assortmentChoices
    );

    const consume = await consumeReservationStock(reservation.id, {
      assortmentSelections: releaseMap,
      referenceType: "order",
      referenceId: String(input.orderId),
      notes: `Studio fulfillment for order ${input.orderId}`,
    });

    if (consume.consumed) {
      result.consumed += 1;
    } else {
      result.skipped += 1;
    }
    result.releasedAlternatives += consume.releasedAlternatives;
    result.results.push({
      reservationId: reservation.id,
      consumed: consume.consumed,
      releasedAlternatives: consume.releasedAlternatives,
    });
  }

  return result;
}

/**
 * Convenience wrapper: fulfills all studio reservations for an order using
 * the order's stored studio_design payloads.
 */
export async function fulfillStudioForOrder(
  orderId: string,
  studioItems: Array<{
    payload: IStudioV2DesignPayload;
    quantity: number;
    reservationId?: string | null;
    customerDesignId?: string | null;
    assortmentChoices?: Record<string, string>;
  }>
): Promise<IFulfillOrderStudioResult> {
  return fulfillOrderStudioReservations({ orderId, studioItems });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getOrderStudioSnapshots(orderId: string) {
  return getSnapshotsRepo().findSnapshotsByOrderId(String(orderId));
}

export async function validateAssortmentChoice(
  componentIndex: number,
  variantId: string,
  payload: IStudioV2DesignPayload
): Promise<boolean> {
  const comp = payload.components?.[componentIndex];
  if (!comp || !comp.assortment) return false;
  return Boolean(comp.eligibleVariantIds?.includes(variantId));
}
