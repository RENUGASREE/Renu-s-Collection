/**
 * ============================================================================
 * Studio Inventory Service (Phase 2C)
 * ============================================================================
 *
 * Atomic inventory balance + audit-trail operations for the Studio system.
 *
 * Movement/balance rules (enforced by DB CHECK constraints):
 * - reserve / release  -> balance_type 'reserved'
 * - restock / consume / adjustment / return -> balance_type 'on_hand'
 * - balance_after = balance_before + quantity_change
 *
 * Lifecycle guarantees:
 * 1. reserveStockForDesign: increases reserved_quantity ONLY (never on_hand),
 *    creates reservation header/items and 'reserve' movements atomically.
 * 2. release/expire: decreases reserved_quantity ONLY, never touches on_hand,
 *    never releases allocated/consumed reservations.
 * 3. consume: decreases BOTH on_hand and reserved at fulfillment.
 * 4. All balance updates and movement inserts share one transaction.
 * 5. Stable operation_id + movement_key + sequence_number for idempotency.
 */

import crypto from "crypto";
import { withTransaction, PostgresDatabase } from "../db/postgres.js";
import type { IDbClient, IDbPool } from "../types/database.types.js";
import { PostgresStudioInventoryRepository } from "../repositories/postgres-studio-inventory.repository.js";
import { PostgresStudioInventoryMovementsRepository } from "../repositories/postgres-studio-inventory-movements.repository.js";
import { PostgresStudioReservationsRepository } from "../repositories/postgres-studio-reservations.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import type {
  IStudioV2ReservationRecord,
  IStudioV2ReservationItemRecord,
  IStudioV2InventoryMovementRecord,
  StudioV2MovementType,
  StudioV2MovementBalanceType,
} from "../types/database.types.js";
import type { IStudioV2StockLine } from "../types/studio-v2.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";

// ---------------------------------------------------------------------------
// Dependency Injection
// ---------------------------------------------------------------------------

let activePool: IDbPool | null = null;
let activeInventoryRepo: PostgresStudioInventoryRepository | null = null;
let activeMovementsRepo: PostgresStudioInventoryMovementsRepository | null = null;
let activeReservationsRepo: PostgresStudioReservationsRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getInventoryRepo(): PostgresStudioInventoryRepository {
  if (!activeInventoryRepo) activeInventoryRepo = new PostgresStudioInventoryRepository(getPool());
  return activeInventoryRepo;
}

function getMovementsRepo(): PostgresStudioInventoryMovementsRepository {
  if (!activeMovementsRepo) activeMovementsRepo = new PostgresStudioInventoryMovementsRepository(getPool());
  return activeMovementsRepo;
}

function getReservationsRepo(): PostgresStudioReservationsRepository {
  if (!activeReservationsRepo) activeReservationsRepo = new PostgresStudioReservationsRepository(getPool());
  return activeReservationsRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

export function setStudioInventoryDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeInventoryRepo = new PostgresStudioInventoryRepository(pool);
  activeMovementsRepo = new PostgresStudioInventoryMovementsRepository(pool);
  activeReservationsRepo = new PostgresStudioReservationsRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
}

export function setStudioInventoryRepository(repo: PostgresStudioInventoryRepository): void {
  activeInventoryRepo = repo;
}

export function setStudioInventoryMovementsRepository(repo: PostgresStudioInventoryMovementsRepository): void {
  activeMovementsRepo = repo;
}

export function setStudioReservationsRepository(repo: PostgresStudioReservationsRepository): void {
  activeReservationsRepo = repo;
}

export function setStudioInventoryMaterialsRepository(repo: PostgresStudioMaterialsRepository): void {
  activeMaterialsRepo = repo;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface IMovementWrite {
  variantId: string;
  unitId: string;
  reservationItemId: string | null;
  movementType: StudioV2MovementType;
  balanceType: StudioV2MovementBalanceType;
  quantityChange: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
}

export async function writeMovement(
  operationId: string,
  sequenceNumber: number,
  write: IMovementWrite,
  client: IDbClient
): Promise<IStudioV2InventoryMovementRecord> {
  const movementKey = `${operationId}:${sequenceNumber}:${write.variantId}:${write.unitId}:${write.balanceType}`.slice(0, 200);
  return getMovementsRepo().createMovementIdempotent(
    {
      operationId,
      sequenceNumber,
      movementKey,
      variantId: write.variantId,
      unitId: write.unitId,
      reservationItemId: write.reservationItemId,
      movementType: write.movementType,
      balanceType: write.balanceType,
      quantityChange: write.quantityChange,
      balanceBefore: write.balanceBefore,
      balanceAfter: write.balanceAfter,
      referenceType: write.referenceType,
      referenceId: write.referenceId,
      notes: write.notes,
    },
    client
  );
}

function mergeStockLines(lines: IStudioV2StockLine[]): Map<string, { variantId: string; unitId: string; quantity: number }> {
  const merged = new Map<string, { variantId: string; unitId: string; quantity: number }>();
  for (const line of lines) {
    if (!line.variantId || !line.unitId || !(line.quantity > 0)) continue;
    const key = `${line.variantId}:${line.unitId}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      merged.set(key, { variantId: line.variantId, unitId: line.unitId, quantity: line.quantity });
    }
  }
  // Canonical ascending order by (variantId:unitId) guarantees every concurrent
  // checkout locks inventory rows in the exact same sequence, preventing deadlocks.
  return new Map([...merged.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

// ---------------------------------------------------------------------------
// Availability checks
// ---------------------------------------------------------------------------

export interface IStudioAvailabilityLine {
  variantId: string;
  unitId: string;
  quantity: number;
  available: number;
  onHand: number;
  reserved: number;
}

export async function checkAvailability(
  lines: IStudioV2StockLine[],
  client?: IDbClient
): Promise<{ available: boolean; lines: IStudioAvailabilityLine[] }> {
  const merged = mergeStockLines(lines);
  const results: IStudioAvailabilityLine[] = [];
  let allAvailable = true;

  for (const line of merged.values()) {
    const inventory = await getInventoryRepo().findInventory(line.variantId, line.unitId, client);
    const onHand = inventory?.onHandQuantity ?? 0;
    const reserved = inventory?.reservedQuantity ?? 0;
    const available = Math.max(0, onHand - reserved);
    const ok = available >= line.quantity;
    if (!ok) allAvailable = false;
    results.push({
      variantId: line.variantId,
      unitId: line.unitId,
      quantity: line.quantity,
      available,
      onHand,
      reserved,
    });
  }

  return { available: allAvailable, lines: results };
}

// ---------------------------------------------------------------------------
// Reservation creation (reserve stock)
// ---------------------------------------------------------------------------

export interface IReserveDesignStockInput {
  userId: string;
  customerDesignId: string;
  reservationType?: "checkout" | "order";
  expiresAt?: Date | null;
  lines: IStudioV2StockLine[];
  referenceType?: string;
  referenceId?: string;
}

export interface IReserveDesignStockResult {
  reservation: IStudioV2ReservationRecord;
  items: IStudioV2ReservationItemRecord[];
}

/**
 * Atomically: creates reservation header + items, increases reserved_quantity
 * and writes 'reserve' movements. Never decreases on_hand_quantity.
 */
export async function reserveStockForDesign(
  input: IReserveDesignStockInput,
  client?: IDbClient
): Promise<IReserveDesignStockResult> {
  const reservationsRepo = getReservationsRepo();

  const body = async (client: IDbClient): Promise<IReserveDesignStockResult> => {
    const merged = mergeStockLines(input.lines);
    if (merged.size === 0) {
      throw new AppError("No reservable stock lines provided", 400);
    }

    // Pre-validate availability while holding no locks yet; the authoritative
    // check happens again under row locks below.
    for (const line of merged.values()) {
      const inv = await getInventoryRepo().findInventoryForUpdate(line.variantId, line.unitId, client);
      if (!inv) {
        // No inventory row -> ensure zero row exists then lock it.
        await getInventoryRepo().ensureInventoryRowForUpdate(line.variantId, line.unitId, client);
      }
      const locked = await getInventoryRepo().findInventoryForUpdate(line.variantId, line.unitId, client);
      const available = Math.max(0, (locked?.onHandQuantity ?? 0) - (locked?.reservedQuantity ?? 0));
      if (available < line.quantity) {
        throw new AppError(
          `Insufficient studio inventory for variant ${line.variantId} (available ${available}, requested ${line.quantity})`,
          409
        );
      }
    }

    const reservation = await reservationsRepo.createReservation(
      {
        userId: input.userId,
        customerDesignId: input.customerDesignId,
        reservationType: input.reservationType ?? "checkout",
        expiresAt: input.expiresAt ?? null,
      },
      client
    );

    const items: IStudioV2ReservationItemRecord[] = [];
    const operationId = crypto.randomUUID();
    let sequence = 0;

    // One reservation item per merged (variantId, unitId) pair, matching
    // UNIQUE(reservation_id, variant_id, unit_id) on studio_reservation_items.
    for (const line of merged.values()) {
      if (!line.variantId || !line.unitId || !(line.quantity > 0)) continue;
      const item = await reservationsRepo.createReservationItem(
        {
          reservationId: reservation.id,
          variantId: line.variantId,
          unitId: line.unitId,
          quantity: line.quantity,
        },
        client
      );
      items.push(item);
    }

    // Aggregate per (variant, unit) for balance + movement writes, but keep
    // reservation_item_id linkage per item.
    const perItem = new Map<string, { item: IStudioV2ReservationItemRecord; quantity: number }>();
    const sortedItems = [...items].sort((a, b) => {
      const ka = `${a.variantId}:${a.unitId}`;
      const kb = `${b.variantId}:${b.unitId}`;
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });

    for (const item of sortedItems) {
      const key = `${item.variantId}:${item.unitId}`;
      const existing = perItem.get(key);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        perItem.set(key, { item, quantity: item.quantity });
      }
    }

    for (const { item, quantity } of [...perItem.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, v]) => v)) {
      const balances = await getInventoryRepo().applyDeltas(
        item.variantId,
        item.unitId,
        { reservedDelta: quantity },
        client
      );

      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: item.id,
          movementType: "reserve",
          balanceType: "reserved",
          quantityChange: quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: input.referenceType ?? "reservation",
          referenceId: input.referenceId ?? reservation.id,
          notes: `Reserve for studio design ${input.customerDesignId}`,
        },
        client
      );
    }

    return { reservation, items };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

// ---------------------------------------------------------------------------
// Release / expire (decrease reserved only)
// ---------------------------------------------------------------------------

async function releaseReservedQuantities(
  reservation: IStudioV2ReservationRecord,
  items: IStudioV2ReservationItemRecord[],
  movementType: "release",
  notes: string,
  client: IDbClient
): Promise<IStudioV2InventoryMovementRecord[]> {
  const movements: IStudioV2InventoryMovementRecord[] = [];
  const operationId = crypto.randomUUID();
  let sequence = 0;

  const sortedItems = [...items].sort((a, b) => {
    const ka = `${a.variantId}:${a.unitId}`;
    const kb = `${b.variantId}:${b.unitId}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  // Aggregate quantities per (variant, unit, item) — items are already unique
  // per (reservation, variant, unit) so each item maps 1:1.
  for (const item of sortedItems) {
    if (item.itemStatus !== "reserved" && item.itemStatus !== "allocated") continue;
    const balances = await getInventoryRepo().applyDeltas(
      item.variantId,
      item.unitId,
      { reservedDelta: -item.quantity },
      client
    );

    sequence += 1;
    movements.push(
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: item.id,
          movementType,
          balanceType: "reserved",
          quantityChange: -item.quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: "reservation",
          referenceId: reservation.id,
          notes,
        },
        client
      )
    );
  }

  return movements;
}

/**
 * Releases an unpaid 'reserved' reservation: decreases reserved_quantity only.
 * Idempotent — returns false when the reservation is not in 'reserved' state
 * (e.g. already allocated/consumed/released/expired).
 */
export async function releaseReservationStock(
  reservationId: string,
  reason = "payment_failed",
  client?: IDbClient
): Promise<{ released: boolean; reservation?: IStudioV2ReservationRecord }> {
  if (!isValidEntityId(reservationId)) return { released: false };

  const body = async (client: IDbClient): Promise<{ released: boolean; reservation?: IStudioV2ReservationRecord }> => {
    const reservationsRepo = getReservationsRepo();
    const reservation = await reservationsRepo.findReservationByIdForUpdate(reservationId, client);
    if (!reservation || reservation.reservationStatus !== "reserved") {
      return { released: false, reservation: reservation ?? undefined };
    }

    const items = await reservationsRepo.findReservationItemsForUpdate(reservationId, client);
    const releasable = items.filter((i) => i.itemStatus === "reserved");

    await releaseReservedQuantities(
      reservation,
      releasable,
      "release",
      `Reservation released: ${reason}`,
      client
    );

    await reservationsRepo.releaseReservation(reservationId, client);
    await reservationsRepo.updateAllReservationItemsStatus(reservationId, "released", "reserved", client);

    const updated = await reservationsRepo.findReservationById(reservationId, client);
    return { released: true, reservation: updated ?? undefined };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

/**
 * Expires a reservation (timeout path). Only reservations with order_id NULL
 * and status 'reserved' are eligible; payment-processing protection is the
 * caller's responsibility (expiry query already filters it).
 */
export async function expireReservationStock(
  reservationId: string,
  client?: IDbClient
): Promise<{ expired: boolean; reservation?: IStudioV2ReservationRecord }> {
  if (!isValidEntityId(reservationId)) return { expired: false };

  const body = async (client: IDbClient): Promise<{ expired: boolean; reservation?: IStudioV2ReservationRecord }> => {
    const reservationsRepo = getReservationsRepo();
    const reservation = await reservationsRepo.findReservationByIdForUpdate(reservationId, client);
    if (
      !reservation ||
      reservation.reservationStatus !== "reserved" ||
      reservation.orderId !== null
    ) {
      return { expired: false, reservation: reservation ?? undefined };
    }

    const items = await reservationsRepo.findReservationItemsForUpdate(reservationId, client);
    const releasable = items.filter((i) => i.itemStatus === "reserved");

    await releaseReservedQuantities(
      reservation,
      releasable,
      "release",
      "Reservation expired (checkout timeout)",
      client
    );

    await reservationsRepo.expireReservation(reservationId, client);
    await reservationsRepo.updateAllReservationItemsStatus(reservationId, "released", "reserved", client);

    const updated = await reservationsRepo.findReservationById(reservationId, client);
    return { expired: true, reservation: updated ?? undefined };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

/**
 * Releases an ALLOCATED reservation (order cancelled/refunded before
 * fulfillment). Decreases reserved_quantity only — on_hand is untouched
 * because consumption never happened. Never releases 'consumed' stock.
 */
export async function releaseAllocatedReservationStock(
  reservationId: string,
  reason = "order_cancelled",
  client?: IDbClient
): Promise<{ released: boolean; reservation?: IStudioV2ReservationRecord }> {
  if (!isValidEntityId(reservationId)) return { released: false };

  const body = async (client: IDbClient): Promise<{ released: boolean; reservation?: IStudioV2ReservationRecord }> => {
    const reservationsRepo = getReservationsRepo();
    const reservation = await reservationsRepo.findReservationByIdForUpdate(reservationId, client);
    if (!reservation || reservation.reservationStatus !== "allocated") {
      return { released: false, reservation: reservation ?? undefined };
    }

    const items = await reservationsRepo.findReservationItemsForUpdate(reservationId, client);
    const releasable = items.filter((i) => i.itemStatus === "allocated");

    await releaseReservedQuantities(
      reservation,
      releasable,
      "release",
      `Allocated reservation released: ${reason}`,
      client
    );

    await reservationsRepo.updateAllReservationItemsStatus(reservationId, "released", "allocated", client);
    await reservationsRepo.releaseAllocatedReservation(reservationId, client);

    const updated = await reservationsRepo.findReservationById(reservationId, client);
    return { released: true, reservation: updated ?? undefined };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

// ---------------------------------------------------------------------------
// Allocation (payment success) — status change only, NO quantity changes
// ---------------------------------------------------------------------------

/**
 * Associates a 'reserved' reservation with its order and marks it allocated.
 * Never allocates expired/released/consumed reservations — a late payment
 * success for a released reservation returns allocated=false so the caller
 * can route to refund/reconciliation.
 */
export async function allocateReservationToOrder(
  reservationId: string,
  orderId: string,
  client?: IDbClient
): Promise<{ allocated: boolean; reservation?: IStudioV2ReservationRecord }> {
  if (!isValidEntityId(reservationId)) return { allocated: false };

  const body = async (client: IDbClient): Promise<{ allocated: boolean; reservation?: IStudioV2ReservationRecord }> => {
    const reservationsRepo = getReservationsRepo();
    const reservation = await reservationsRepo.findReservationByIdForUpdate(reservationId, client);
    if (!reservation || reservation.reservationStatus !== "reserved") {
      return { allocated: false, reservation: reservation ?? undefined };
    }

    const ok = await reservationsRepo.allocateReservation(reservationId, String(orderId), client);
    if (!ok) return { allocated: false, reservation };

    await reservationsRepo.updateAllReservationItemsStatus(reservationId, "allocated", "reserved", client);

    const updated = await reservationsRepo.findReservationById(reservationId, client);
    return { allocated: true, reservation: updated ?? undefined };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

// ---------------------------------------------------------------------------
// Consumption (fulfillment)
// ---------------------------------------------------------------------------

export interface IConsumeReservationOptions {
  /**
   * For seller-assortment groups: maps assortmentGroupId -> chosen variantId.
   * Items not chosen are released (reserved decreases) instead of consumed.
   */
  assortmentSelections?: Record<string, string>;
  referenceType?: string;
  referenceId?: string;
  notes?: string;
}

/**
 * Consumes an 'allocated' reservation at fulfillment:
 * - on_hand_quantity -= qty AND reserved_quantity -= qty for consumed lines.
 * - Unused assortment alternatives are released (reserved -= qty only).
 * - Writes 'consume' (on_hand) and 'release' (reserved) movements.
 */
export async function consumeReservationStock(
  reservationId: string,
  options: IConsumeReservationOptions = {},
  client?: IDbClient
): Promise<{ consumed: boolean; releasedAlternatives: number; reservation?: IStudioV2ReservationRecord }> {
  if (!isValidEntityId(reservationId)) return { consumed: false, releasedAlternatives: 0 };

  const body = async (client: IDbClient): Promise<{ consumed: boolean; releasedAlternatives: number; reservation?: IStudioV2ReservationRecord }> => {
    const reservationsRepo = getReservationsRepo();
    const reservation = await reservationsRepo.findReservationByIdForUpdate(reservationId, client);
    if (!reservation || reservation.reservationStatus !== "allocated") {
      return { consumed: false, releasedAlternatives: 0, reservation: reservation ?? undefined };
    }

    const items = await reservationsRepo.findReservationItemsForUpdate(reservationId, client);
    const operationId = crypto.randomUUID();
    let sequence = 0;
    let releasedAlternatives = 0;

    // Determine assortment grouping: items sharing the same variant are
    // distinct lines; assortment alternatives share a group only when the
    // caller supplies selections keyed by group. Without group metadata we
    // treat every allocated item as a line to consume.
    const assortmentSelections = options.assortmentSelections ?? {};

    const sortedItems = [...items].sort((a, b) => {
      const ka = `${a.variantId}:${a.unitId}`;
      const kb = `${b.variantId}:${b.unitId}`;
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });

    for (const item of sortedItems) {
      if (item.itemStatus !== "allocated") continue;

      // If this item is an unchosen assortment alternative, release it.
      // The caller marks alternatives by providing a mapping; an item whose
      // variantId is NOT in the chosen set for its group is released.
      // Group resolution is handled by the fulfillment service which passes
      // explicit per-item decisions via `assortmentSelections` keyed by
      // reservation item id when needed — see fulfillOrderReservations.
      const chosenVariantForItem = assortmentSelections[item.id];
      const isReleasedAlternative = chosenVariantForItem === "__release__";

      if (isReleasedAlternative) {
        const balances = await getInventoryRepo().applyDeltas(
          item.variantId,
          item.unitId,
          { reservedDelta: -item.quantity },
          client
        );
        sequence += 1;
        await writeMovement(
          operationId,
          sequence,
          {
            variantId: item.variantId,
            unitId: item.unitId,
            reservationItemId: item.id,
            movementType: "release",
            balanceType: "reserved",
            quantityChange: -item.quantity,
            balanceBefore: balances.reservedBefore,
            balanceAfter: balances.reservedAfter,
            referenceType: options.referenceType ?? "reservation",
            referenceId: options.referenceId ?? reservation.id,
            notes: options.notes ?? "Assortment alternative released at fulfillment",
          },
          client
        );
        await reservationsRepo.updateReservationItemStatus(item.id, "released", client);
        releasedAlternatives += 1;
        continue;
      }

      // Consume: decrease on_hand AND reserved.
      const balances = await getInventoryRepo().applyDeltas(
        item.variantId,
        item.unitId,
        { onHandDelta: -item.quantity, reservedDelta: -item.quantity },
        client
      );

      // on_hand movement
      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: item.id,
          movementType: "consume",
          balanceType: "on_hand",
          quantityChange: -item.quantity,
          balanceBefore: balances.onHandBefore,
          balanceAfter: balances.onHandAfter,
          referenceType: options.referenceType ?? "reservation",
          referenceId: options.referenceId ?? reservation.id,
          notes: options.notes ?? "Consumed at fulfillment",
        },
        client
      );

      // reserved movement (reserved balance also decreases)
      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: item.id,
          movementType: "release",
          balanceType: "reserved",
          quantityChange: -item.quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: options.referenceType ?? "reservation",
          referenceId: options.referenceId ?? reservation.id,
          notes: "Reserved balance released by consumption",
        },
        client
      );

      await reservationsRepo.updateReservationItemStatus(item.id, "consumed", client);
    }

    await reservationsRepo.consumeReservation(reservationId, client);

    const updated = await reservationsRepo.findReservationById(reservationId, client);
    return { consumed: true, releasedAlternatives, reservation: updated ?? undefined };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

// ---------------------------------------------------------------------------
// Admin stock operations
// ---------------------------------------------------------------------------

/** Restock: increases on_hand_quantity and writes a 'restock' movement. */
export async function restockVariant(input: {
  variantId: string;
  unitId: string;
  quantity: number;
  notes?: string;
  referenceType?: string;
  referenceId?: string;
}): Promise<IStudioV2InventoryMovementRecord> {
  if (!isValidEntityId(input.variantId) || !isValidEntityId(input.unitId)) {
    throw new AppError("Invalid variant or unit id", 400);
  }
  if (!(input.quantity > 0)) throw new AppError("Restock quantity must be positive", 400);

  return withTransaction(getPool(), async (client: IDbClient) => {
    await getInventoryRepo().ensureInventoryRowForUpdate(input.variantId, input.unitId, client);
    const balances = await getInventoryRepo().applyDeltas(
      input.variantId,
      input.unitId,
      { onHandDelta: input.quantity, restock: true },
      client
    );

    const operationId = crypto.randomUUID();
    return writeMovement(
      operationId,
      1,
      {
        variantId: input.variantId,
        unitId: input.unitId,
        reservationItemId: null,
        movementType: "restock",
        balanceType: "on_hand",
        quantityChange: input.quantity,
        balanceBefore: balances.onHandBefore,
        balanceAfter: balances.onHandAfter,
        referenceType: input.referenceType ?? "admin",
        referenceId: input.referenceId ?? null,
        notes: input.notes ?? "Admin restock",
      },
      client
    );
  });
}

/**
 * Manual on-hand adjustment (positive or negative). Reserved quantity is
 * never touched by manual adjustments.
 */
export async function adjustOnHandQuantity(input: {
  variantId: string;
  unitId: string;
  quantityDelta: number;
  notes?: string;
  referenceType?: string;
  referenceId?: string;
}): Promise<IStudioV2InventoryMovementRecord> {
  if (!isValidEntityId(input.variantId) || !isValidEntityId(input.unitId)) {
    throw new AppError("Invalid variant or unit id", 400);
  }
  if (input.quantityDelta === 0) throw new AppError("Adjustment delta cannot be zero", 400);

  return withTransaction(getPool(), async (client: IDbClient) => {
    await getInventoryRepo().ensureInventoryRowForUpdate(input.variantId, input.unitId, client);

    // Pre-check: resulting on_hand must stay >= reserved and >= 0.
    const locked = await getInventoryRepo().findInventoryForUpdate(input.variantId, input.unitId, client);
    if (!locked) throw new AppError("Inventory row not found", 404);
    const newOnHand = locked.onHandQuantity + input.quantityDelta;
    if (newOnHand < 0 || newOnHand < locked.reservedQuantity) {
      throw new AppError(
        `Adjustment rejected: on_hand would become ${newOnHand} (reserved ${locked.reservedQuantity})`,
        409
      );
    }

    const balances = await getInventoryRepo().applyDeltas(
      input.variantId,
      input.unitId,
      { onHandDelta: input.quantityDelta },
      client
    );

    const operationId = crypto.randomUUID();
    return writeMovement(
      operationId,
      1,
      {
        variantId: input.variantId,
        unitId: input.unitId,
        reservationItemId: null,
        movementType: "adjustment",
        balanceType: "on_hand",
        quantityChange: input.quantityDelta,
        balanceBefore: balances.onHandBefore,
        balanceAfter: balances.onHandAfter,
        referenceType: input.referenceType ?? "admin",
        referenceId: input.referenceId ?? null,
        notes: input.notes ?? "Admin inventory adjustment",
      },
      client
    );
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getVariantInventory(
  variantId: string,
  unitId?: string,
  client?: IDbClient
) {
  if (!isValidEntityId(variantId)) throw new AppError("Invalid variant id", 400);
  const repo = getMaterialsRepo();
  if (unitId) {
    if (!isValidEntityId(unitId)) throw new AppError("Invalid unit id", 400);
    const inv = await repo.findInventoryByVariantId(variantId, unitId, client);
    return inv ? [inv] : [];
  }
  return repo.findInventoryByVariantIdAllUnits(variantId, client);
}

export async function getAvailableQuantity(
  variantId: string,
  unitId: string,
  client?: IDbClient
): Promise<number> {
  const inv = await getInventoryRepo().findInventory(variantId, unitId, client);
  if (!inv) return 0;
  return Math.max(0, inv.onHandQuantity - inv.reservedQuantity);
}

/**
 * Admin listing of immutable inventory movements with optional filters.
 */
export async function listInventoryMovements(
  filters: {
    variantId?: string;
    unitId?: string;
    movementType?: StudioV2MovementType;
    balanceType?: StudioV2MovementBalanceType;
    reservationItemId?: string;
    referenceType?: string;
    referenceId?: string;
    limit?: number;
  } = {},
  client?: IDbClient
) {
  return getMovementsRepo().findAllMovements(filters, client);
}
