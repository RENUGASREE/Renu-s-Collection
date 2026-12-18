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
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";
import { AppError } from "../middleware/errorHandler.js";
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
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;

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

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

export function setStudioFulfillmentDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeReservationsRepo = new PostgresStudioReservationsRepository(pool);
  activeSnapshotsRepo = new PostgresStudioOrderSnapshotsRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
}

// ---------------------------------------------------------------------------
// Assortment resolution
// ---------------------------------------------------------------------------

export interface IAssortmentAllocation {
  componentIndex: number;
  materialId: string;
  categoryId: string | null;
  /** @deprecated alias of categoryId. */
  constructionMethodId: string | null;
  unitId: string | null;
  variantId: string;
  variantName: string | null;
  variantSku: string | null;
  variantAttributes: any;
  sellingRateModifier: number | null;
}

interface IAssortmentResolution {
  releaseMap: Record<string, string>;
  allocations: IAssortmentAllocation[];
}

/**
 * Resolves seller-assortment selections for a reservation.
 *
 * `assortmentChoices` maps componentIndex (position in payload.components) ->
 * chosen variantId. For each assortment component, reservation items whose
 * variantId is an eligible alternative but NOT the chosen one are marked
 * "__release__".
 *
 * The effective variant MUST be active and have available stock
 * (on_hand - reserved > 0) in the component's unit at fulfillment time —
 * an admin choice that fails this is rejected so a different variant can be
 * selected; when no choice is supplied the first eligible variant with
 * stock is used deterministically. Fulfillment fails if no eligible variant
 * is available rather than silently substituting.
 */
async function resolveAssortmentSelections(
  reservation: IStudioV2ReservationRecord,
  items: IStudioV2ReservationItemRecord[],
  payload: IStudioV2DesignPayload,
  assortmentChoices: Record<string, string> | undefined
): Promise<IAssortmentResolution> {
  const releaseMap: Record<string, string> = {};
  const allocations: IAssortmentAllocation[] = [];
  const materialsRepo = getMaterialsRepo();
  const components = payload.components ?? [];

  const variantAvailable = async (variantId: string, unitId: string | null | undefined) => {
    const variant = await materialsRepo.findVariantById(variantId);
    if (!variant || !variant.isActive) return null;
    if (unitId && isValidEntityId(unitId)) {
      const available = await materialsRepo.getAvailableQuantity(variantId, unitId);
      if (available <= 0) return null;
    }
    return variant;
  };

  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    if (!comp.assortment || !comp.eligibleVariantIds?.length) continue;

    const eligible = new Set(comp.eligibleVariantIds);
    const sellerRandom = comp.selectionPolicy === "seller_random";
    const chosenVariantId = assortmentChoices?.[String(i)] ?? assortmentChoices?.[comp.materialId];

    let effectiveVariant = null as Awaited<ReturnType<typeof variantAvailable>>;
    if (chosenVariantId) {
      if (!eligible.has(chosenVariantId)) {
        throw new AppError(
          `Assortment component ${i}: selected variant is not an eligible variant for this component`,
          400
        );
      }
      effectiveVariant = await variantAvailable(chosenVariantId, comp.unitId);
      if (!effectiveVariant) {
        throw new AppError(
          `Assortment component ${i}: selected variant is inactive or out of stock — choose another variant`,
          400
        );
      }
    } else if (sellerRandom) {
      // seller_random materials (e.g. Unicorn Charms) NEVER fall back to a
      // default — the admin must explicitly choose the actual variant/SKU.
      throw new AppError(
        `Assortment component ${i}: seller-random material requires an explicit admin variant selection`,
        400
      );
    } else {
      // Customer assortment with no admin choice — pick the first eligible
      // variant that is active and currently has stock.
      for (const vid of comp.eligibleVariantIds) {
        effectiveVariant = await variantAvailable(vid, comp.unitId);
        if (effectiveVariant) break;
      }
      if (!effectiveVariant) {
        throw new AppError(
          `Assortment component ${i}: no eligible variant has available stock`,
          400
        );
      }
    }

    // Reservation-aware check: the effective variant must actually have
    // allocated reservation items — otherwise consumption would have nothing
    // to deduct and the order would ship unreserved stock.
    const hasReservedLine = items.some(
      (it) =>
        it.reservationId === reservation.id &&
        it.itemStatus === "allocated" &&
        it.variantId === effectiveVariant!.id
    );
    if (!hasReservedLine) {
      throw new AppError(
        `Assortment component ${i}: selected variant has no reserved stock for this order — cannot fulfill`,
        400
      );
    }
    const effective = effectiveVariant!;

    for (const item of items) {
      if (item.reservationId !== reservation.id) continue;
      if (item.itemStatus !== "allocated") continue;
      if (!eligible.has(item.variantId)) continue;
      if (item.variantId !== effective.id) {
        releaseMap[item.id] = "__release__";
      }
    }

    const categoryId = comp.categoryId ?? comp.constructionMethodId ?? null;
    allocations.push({
      componentIndex: i,
      materialId: comp.materialId,
      categoryId,
      constructionMethodId: categoryId,
      unitId: comp.unitId ?? null,
      variantId: effective.id,
      variantName: effective.variantName ?? null,
      variantSku: effective.variantSku ?? null,
      variantAttributes: effective.variantAttributes ?? null,
      sellingRateModifier: effective.sellingRateModifier ?? null,
    });
  }

  return { releaseMap, allocations };
}

/**
 * Writes the resolved assortment allocations back onto the order's studio
 * snapshots so the final record shows the actual variant/SKU that was
 * allocated (purchase-time fields are preserved inside variant_snapshot).
 */
async function recordAssortmentAllocationsOnSnapshots(
  orderId: string,
  allocations: IAssortmentAllocation[]
): Promise<void> {
  if (allocations.length === 0) return;
  const snapshots = await getSnapshotsRepo().findSnapshotsByOrderId(String(orderId));
  if (snapshots.length === 0) return;

  for (const snapshot of snapshots) {
    const materials = await getSnapshotsRepo().findSnapshotMaterials(snapshot.id);
    for (const alloc of allocations) {
      for (const mat of materials) {
        const vs = (mat.variantSnapshot ?? {}) as any;
        if (vs.assortment !== true) continue;
        if (vs.materialId !== alloc.materialId) continue;
        const matCategoryId = mat.categoryId ?? mat.constructionMethodId;
        if (alloc.categoryId && matCategoryId && matCategoryId !== alloc.categoryId) continue;
        // Skip lines that already recorded an allocation (idempotent re-runs).
        if (vs.allocatedVariantId) continue;
        await getSnapshotsRepo().recordSnapshotMaterialAllocation(mat.id, alloc.variantId, {
          variantName: alloc.variantName,
          variantSku: alloc.variantSku,
          variantAttributes: alloc.variantAttributes,
          sellingRateModifier: alloc.sellingRateModifier,
        });
      }
    }
  }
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
    const { releaseMap, allocations } = await resolveAssortmentSelections(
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
      // Record the actual allocated variant/SKU on the order snapshot(s).
      await recordAssortmentAllocationsOnSnapshots(String(input.orderId), allocations);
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
