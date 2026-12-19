/**
 * ============================================================================
 * Studio Reservation Service (Phase 2D)
 * ============================================================================
 *
 * Orchestrates the Studio reservation lifecycle on top of
 * studio-inventory.service primitives:
 *
 *   create  -> reserveStockForDesign (header + items + reserved + movements)
 *   pay     -> markPaymentProcessing / allocateReservationToOrder
 *   fail    -> releaseReservationStock (reserved only)
 *   expire  -> expireReservationStock (reserved only, order_id IS NULL)
 *   fulfill -> consumeReservationStock (on_hand + reserved decrease)
 *
 * Reservation expiry runs in-process: once at startup, before new
 * reservations, and on a 5-minute interval (see index.ts).
 */

import { PostgresStudioReservationsRepository } from "../repositories/postgres-studio-reservations.repository.js";
import { PostgresStudioBaseDesignsRepository } from "../repositories/postgres-studio-base-designs.repository.js";
import { PostgresDatabase } from "../db/postgres.js";
import { withTransaction } from "../db/postgres.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import type {
  IStudioV2ReservationRecord,
  IStudioV2ReservationItemRecord,
  StudioV2ReservationStatusType,
  StudioV2ReservationType,
  IDbClient,
  IDbPool,
} from "../types/database.types.js";
import type {
  IStudioV2DesignPayload,
  IStudioV2StockLine,
} from "../types/studio-v2.types.js";
import {
  checkAvailability,
  reserveStockForDesign,
  releaseReservationStock,
  releaseAllocatedReservationStock,
  expireReservationStock,
  allocateReservationToOrder,
  consumeReservationStock,
} from "./studio-inventory.service.js";
import { createCustomerDesignWithSelections } from "./studio-customer-design.service.js";

// ---------------------------------------------------------------------------
// DI
// ---------------------------------------------------------------------------

let activePool: IDbPool | null = null;
let activeReservationsRepo: PostgresStudioReservationsRepository | null = null;
let activeBaseDesignsRepo: PostgresStudioBaseDesignsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getReservationsRepo(): PostgresStudioReservationsRepository {
  if (!activeReservationsRepo) activeReservationsRepo = new PostgresStudioReservationsRepository(getPool());
  return activeReservationsRepo;
}

function getBaseDesignsRepo(): PostgresStudioBaseDesignsRepository {
  if (!activeBaseDesignsRepo) activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(getPool());
  return activeBaseDesignsRepo;
}

export function setStudioReservationDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeReservationsRepo = new PostgresStudioReservationsRepository(pool);
  activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(pool);
}

export function setStudioReservationsRepository(repo: PostgresStudioReservationsRepository): void {
  activeReservationsRepo = repo;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export function getReservationTimeoutMinutes(): number {
  const v = Number(process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES ?? env.STUDIO_RESERVATION_TIMEOUT_MINUTES);
  return Number.isFinite(v) && v > 0 ? v : 30;
}

export function getPaymentProcessingProtectionMinutes(): number {
  const v = Number(process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES ?? env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES);
  return Number.isFinite(v) && v >= 0 ? v : 10;
}

// ---------------------------------------------------------------------------
// Stock line computation
// ---------------------------------------------------------------------------

/**
 * Expands a priced design payload into stock lines.
 * - Recipe + explicit-variant customization components contribute
 *   quantity × cartQuantity lines.
 * - Seller-assortment components reserve EVERY eligible variant (each at
 *   full quantity) so fulfillment can release the unused alternatives.
 */
export function computeStockLinesFromPayload(
  payload: IStudioV2DesignPayload,
  cartQuantity: number
): IStudioV2StockLine[] {
  const qty = cartQuantity > 0 ? Math.floor(cartQuantity) : 1;
  const lines: IStudioV2StockLine[] = [];

  for (const comp of payload.components ?? []) {
    if (!comp.variantId && !(comp.eligibleVariantIds && comp.eligibleVariantIds.length > 0)) {
      continue;
    }
    const targets = comp.assortment && comp.eligibleVariantIds?.length
      ? comp.eligibleVariantIds
      : [comp.variantId as string];
    for (const variantId of targets) {
      if (!isValidEntityId(variantId)) continue;
      lines.push({
        variantId,
        unitId: comp.unitId,
        quantity: comp.quantity * qty,
      });
    }
  }

  return lines;
}

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

export function formatInsufficientStudioStockMessage(
  shortLines: Array<{ variantId: string; quantity: number; available: number }>,
  payload?: IStudioV2DesignPayload
): string {
  const labelByVariant = new Map<string, string>();
  for (const comp of payload?.components ?? []) {
    if (!comp.variantId) continue;
    const mat = comp.materialName?.trim() || "Material";
    const varName = comp.variantName?.trim();
    labelByVariant.set(
      comp.variantId,
      varName ? `${mat} (${varName})` : mat
    );
  }
  const details = shortLines.map((l) => {
    const name = labelByVariant.get(l.variantId) ?? `Item ${l.variantId.slice(0, 8)}`;
    return l.available <= 0
      ? `${name} is out of stock (need ${l.quantity})`
      : `${name}: need ${l.quantity}, only ${l.available} available`;
  });
  return `Insufficient studio stock: ${details.join("; ")}`;
}

/**
 * Validates studio component availability for cart add/quantity updates
 * without mutating inventory.
 */
export async function assertStudioCartAvailability(
  payload: IStudioV2DesignPayload,
  quantity: number,
  client?: IDbClient
): Promise<void> {
  const lines = computeStockLinesFromPayload(payload, quantity);
  if (lines.length === 0) return;
  const availability = await checkAvailability(lines, client);
  if (!availability.available) {
    const short = availability.lines.filter((l) => l.available < l.quantity);
    throw new AppError(formatInsufficientStudioStockMessage(short, payload), 409);
  }
}

export interface ICreateCheckoutReservationInput {
  userId: string;
  payload: IStudioV2DesignPayload;
  /** Cart quantity — multiplies per-design component quantities. */
  quantity?: number;
  /** Optional customer notes stored on the customer design row. */
  customerNotes?: string;
}

export interface ICreateCheckoutReservationResult {
  reservation: IStudioV2ReservationRecord;
  items: IStudioV2ReservationItemRecord[];
  customerDesignId: string;
}

/**
 * Creates a transient customer design + reservation and reserves stock.
 *
 * Atomicity: when `client` is supplied (e.g. inside the order-creation
 * transaction) every write participates in that transaction. When called
 * standalone, the whole operation runs in its own transaction.
 *
 * The expiry sweep is only run on the standalone path — it manages its own
 * transactions and must never execute inside a caller's transaction.
 */
export async function createCheckoutReservation(
  input: ICreateCheckoutReservationInput,
  client?: IDbClient
): Promise<ICreateCheckoutReservationResult> {
  if (!input.userId) throw new AppError("userId is required", 400);
  if (!input.payload?.baseDesignId) throw new AppError("Design payload is required", 400);
  const quantity = input.quantity && input.quantity > 0 ? Math.floor(input.quantity) : 1;

  if (!client) {
    // Expire due reservations before availability checks (per spec).
    await expireDueReservations().catch((err) =>
      console.warn("Pre-reservation expiry sweep failed:", err)
    );
  }

  const body = async (c: IDbClient): Promise<ICreateCheckoutReservationResult> => {
    const baseDesign = await getBaseDesignsRepo().findBaseDesignById(input.payload.baseDesignId, c);
    if (!baseDesign || !baseDesign.isActive) {
      throw new AppError("Base design not found or inactive", 404);
    }

    const lines = computeStockLinesFromPayload(input.payload, quantity);
    if (lines.length === 0) {
      throw new AppError("Design has no reservable components", 400);
    }

    const availability = await checkAvailability(lines, c);
    if (!availability.available) {
      const short = availability.lines.filter((l) => l.available < l.quantity);
      throw new AppError(
        formatInsufficientStudioStockMessage(short, input.payload),
        409
      );
    }

    const expiresAt = new Date(Date.now() + getReservationTimeoutMinutes() * 60_000);

    // Customer design header + material selections (same transaction).
    const { design } = await createCustomerDesignWithSelections(
      {
        userId: input.userId,
        baseDesignId: input.payload.baseDesignId,
        designName: input.payload.designName || "Custom Studio Design",
        description: input.customerNotes ?? null,
        calculatedPrice: input.payload.unitPrice,
        selections: (input.payload.components ?? []).map((comp, i) => ({
          categoryId: comp.categoryId ?? comp.constructionMethodId,
          constructionMethodId: comp.constructionMethodId ?? comp.categoryId,
          variantId: comp.assortment && comp.eligibleVariantIds?.length
            ? comp.eligibleVariantIds
            : (comp.variantId as string),
          quantity: comp.quantity * quantity,
          positionOrder: comp.positionOrder ?? i,
        })),
      },
      c
    );

    // Reservation header + items + reserved balances + movements (same tx).
    const { reservation, items } = await reserveStockForDesign(
      {
        userId: input.userId,
        customerDesignId: design.id,
        reservationType: "checkout",
        expiresAt,
        lines,
        referenceType: "studio_checkout",
        referenceId: design.id,
      },
      c
    );

    return { reservation, items, customerDesignId: design.id };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

// ---------------------------------------------------------------------------
// Payment lifecycle hooks
// ---------------------------------------------------------------------------

/** Called when a Razorpay order is created for a checkout containing studio items. */
export async function markReservationPaymentProcessing(reservationId: string): Promise<boolean> {
  if (!isValidEntityId(reservationId)) return false;
  return getReservationsRepo().markPaymentProcessingStarted(reservationId);
}

/**
 * Payment success: associates reservation with order. Returns allocated=false
 * when the reservation can no longer be allocated (expired/released) so the
 * caller can trigger refund/reconciliation.
 */
export async function allocateReservationOnPaymentSuccess(
  reservationId: string,
  orderId: string,
  client?: IDbClient
): Promise<{ allocated: boolean; reason?: string; reservation?: IStudioV2ReservationRecord }> {
  const result = await allocateReservationToOrder(reservationId, orderId, client);
  if (result.allocated) return { allocated: true, reservation: result.reservation };
  const status = result.reservation?.reservationStatus;
  return {
    allocated: false,
    reason: status ? `reservation is ${status}` : "reservation not found",
    reservation: result.reservation,
  };
}

/** Payment failure: releases only unpaid 'reserved' reservations. */
export async function releaseReservationOnPaymentFailure(
  reservationId: string,
  reason = "payment_failed"
): Promise<{ released: boolean }> {
  const result = await releaseReservationStock(reservationId, reason);
  return { released: result.released };
}

/**
 * Releases studio reservations attached to an order (cancel/refund path).
 * Handles both 'reserved' (unpaid) and 'allocated' (paid, pre-fulfillment)
 * reservations; consumed reservations are never touched.
 */
export async function releaseStudioReservationsForOrder(
  order: { id: string; items?: Array<{ studioDesign?: any; studio_design?: any }> }
): Promise<{ released: number; skipped: number }> {
  const reservationIds = new Set<string>();
  for (const item of order.items ?? []) {
    const sd = item.studioDesign ?? item.studio_design;
    if (sd?.reservationId) reservationIds.add(String(sd.reservationId));
  }
  // Fallback: allocated reservations carry order_id directly.
  try {
    const byOrder = await getReservationsRepo().findReservationsByOrderId(String(order.id));
    for (const r of byOrder) reservationIds.add(r.id);
  } catch {
    // non-fatal
  }

  let released = 0;
  let skipped = 0;
  for (const reservationId of reservationIds) {
    try {
      const reservation = await getReservationsRepo().findReservationById(reservationId);
      if (!reservation) {
        skipped += 1;
        continue;
      }
      if (reservation.reservationStatus === "reserved") {
        const r = await releaseReservationStock(reservationId, "order_cancelled");
        if (r.released) released += 1; else skipped += 1;
      } else if (reservation.reservationStatus === "allocated") {
        const r = await releaseAllocatedReservationStock(reservationId, "order_cancelled");
        if (r.released) released += 1; else skipped += 1;
      } else {
        skipped += 1;
      }
    } catch (err) {
      console.warn(`[studio] failed to release reservation ${reservationId} for order ${order.id}:`, err);
      skipped += 1;
    }
  }
  return { released, skipped };
}

// ---------------------------------------------------------------------------
// Expiry sweep
// ---------------------------------------------------------------------------

let expiryRunning = false;

/**
 * Expires all due reservations. Safe for concurrent invocation — reservation
 * rows are locked FOR UPDATE SKIP LOCKED and each transition is guarded.
 */
export async function expireDueReservations(): Promise<{ expired: number }> {
  if (expiryRunning) return { expired: 0 };
  expiryRunning = true;
  try {
    const protectionMinutes = getPaymentProcessingProtectionMinutes();
    // Select candidates under FOR UPDATE SKIP LOCKED in a short transaction,
    // then expire each in its own transaction (expireReservationStock does
    // its own locking). Holding the outer locks while calling it would
    // deadlock on a separate pooled connection.
    const dueIds = await withTransaction(getPool(), async (client: IDbClient) => {
      const due = await getReservationsRepo().findExpirableReservationsForUpdate(
        client,
        protectionMinutes
      );
      return due.map((r) => r.id);
    });

    let count = 0;
    for (const id of dueIds) {
      const result = await expireReservationStock(id);
      if (result.expired) count += 1;
    }
    return { expired: count };
  } finally {
    expiryRunning = false;
  }
}

/** Starts the in-process 5-minute expiry interval. Returns the timer. */
export function startReservationExpiryScheduler(): NodeJS.Timeout {
  const run = async () => {
    try {
      const { expired } = await expireDueReservations();
      if (expired > 0) {
        console.info(`[studio] expired ${expired} reservation(s)`);
      }
    } catch (err) {
      console.error("[studio] reservation expiry sweep failed:", err);
    }
  };

  // Run once at startup, then every 5 minutes.
  void run();
  return setInterval(run, 5 * 60 * 1000);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getReservationById(id: string) {
  if (!isValidEntityId(id)) throw new AppError("Invalid reservation id", 400);
  const reservation = await getReservationsRepo().findReservationById(id);
  if (!reservation) throw new AppError("Reservation not found", 404);
  return reservation;
}

export async function getReservationItems(reservationId: string) {
  if (!isValidEntityId(reservationId)) throw new AppError("Invalid reservation id", 400);
  return getReservationsRepo().findReservationItems(reservationId);
}

export async function getReservationsByOrder(orderId: string) {
  return getReservationsRepo().findReservationsByOrderId(String(orderId));
}

/**
 * Admin listing of reservations with optional status/type/order/user filters.
 */
export async function listReservations(
  filters: {
    reservationStatus?: StudioV2ReservationStatusType;
    reservationType?: StudioV2ReservationType;
    orderId?: string;
    userId?: string;
    limit?: number;
  } = {}
) {
  return getReservationsRepo().findAllReservations(filters);
}

export { consumeReservationStock };
