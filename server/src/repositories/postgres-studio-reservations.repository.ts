/**
 * ============================================================================
 * PostgreSQL Studio Reservations Repository (Phase 2C)
 * ============================================================================
 *
 * Data-access for Migration 017 tables (live schema):
 * - studio_reservations
 * - studio_reservation_items
 *
 * Live schema notes (verified against Supabase):
 * - user_id VARCHAR(36), order_id VARCHAR(36) — references existing users/orders.
 * - reservation_type: 'checkout' | 'order'.
 * - reservation_status: reserved | allocated | released | consumed | expired.
 * - item_status: reserved | allocated | released | consumed.
 * - payment_processing_started_at protects in-flight Razorpay payments.
 *
 * Lifecycle (enforced by services, guarded here):
 *   reserved -> allocated (payment success) -> consumed (fulfillment)
 *   reserved -> released (payment failure / manual release)
 *   reserved -> expired  (timeout, only when order_id IS NULL)
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation (24-char hex ObjectId or 36-char UUID).
 * 3. Row locking (FOR UPDATE / SKIP LOCKED) for concurrency safety.
 * 4. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2ReservationDbRow,
  IStudioV2ReservationRecord,
  IStudioV2ReservationItemDbRow,
  IStudioV2ReservationItemRecord,
  StudioV2ReservationType,
  StudioV2ReservationStatusType,
  StudioV2ReservationItemStatusType,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const RESERVATION_COLUMNS =
  "id, user_id, customer_design_id, order_id, reservation_type, reservation_status, " +
  "expires_at, payment_processing_started_at, created_at, updated_at";

const RESERVATION_ITEM_COLUMNS =
  "id, reservation_id, variant_id, unit_id, quantity, item_status, created_at, updated_at";

export function mapRowToReservation(row: IStudioV2ReservationDbRow): IStudioV2ReservationRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    userId: String(row.user_id),
    customerDesignId: String(row.customer_design_id),
    orderId: row.order_id ?? null,
    reservationType: row.reservation_type,
    reservationStatus: row.reservation_status,
    expiresAt: row.expires_at ?? null,
    paymentProcessingStartedAt: row.payment_processing_started_at ?? null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToReservationItem(row: IStudioV2ReservationItemDbRow): IStudioV2ReservationItemRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    reservationId: String(row.reservation_id),
    variantId: String(row.variant_id),
    unitId: String(row.unit_id),
    quantity: Number(row.quantity ?? 1),
    itemStatus: row.item_status,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export interface ICreateReservationData {
  userId: string;
  customerDesignId: string;
  reservationType?: StudioV2ReservationType;
  expiresAt?: Date | null;
}

export interface ICreateReservationItemData {
  reservationId: string;
  variantId: string;
  unitId: string;
  quantity: number;
}

export class PostgresStudioReservationsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Reservation Headers
  // ============================================================================

  public async createReservation(
    data: ICreateReservationData,
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2ReservationDbRow>(
      `INSERT INTO studio_reservations (
         user_id, customer_design_id, reservation_type, expires_at, reservation_status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, 'reserved', NOW(), NOW())
       RETURNING ${RESERVATION_COLUMNS};`,
      [
        data.userId,
        data.customerDesignId,
        data.reservationType ?? "checkout",
        data.expiresAt ?? null,
      ]
    );

    return mapRowToReservation(result.rows[0]);
  }

  public async findReservationById(
    id: string,
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToReservation(result.rows[0]);
  }

  /** Locks the reservation row for update inside a transaction. */
  public async findReservationByIdForUpdate(
    id: string,
    client: IDbClient
  ): Promise<IStudioV2ReservationRecord | null> {
    if (!isValidEntityId(id)) return null;

    const result = await client.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE id = $1
       FOR UPDATE;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToReservation(result.rows[0]);
  }

  public async findReservationsByUserId(
    userId: string,
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE user_id = $1
       ORDER BY created_at DESC;`,
      [userId]
    );

    return result.rows.map(mapRowToReservation);
  }

  public async findReservationsByOrderId(
    orderId: string,
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE order_id = $1
       ORDER BY created_at ASC;`,
      [String(orderId)]
    );

    return result.rows.map(mapRowToReservation);
  }

  public async findReservationsByCustomerDesignId(
    customerDesignId: string,
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord[]> {
    if (!isValidEntityId(customerDesignId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE customer_design_id = $1
       ORDER BY created_at DESC;`,
      [customerDesignId]
    );

    return result.rows.map(mapRowToReservation);
  }

  /**
   * Admin listing: reservations matching optional filters, newest first.
   * `limit` is capped to keep admin queries bounded.
   */
  public async findAllReservations(
    filters: {
      reservationStatus?: StudioV2ReservationStatusType;
      reservationType?: StudioV2ReservationType;
      orderId?: string;
      userId?: string;
      limit?: number;
    } = {},
    client?: IDbClient
  ): Promise<IStudioV2ReservationRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.reservationStatus) {
      conditions.push(`reservation_status = $${paramIndex++}`);
      params.push(filters.reservationStatus);
    }
    if (filters.reservationType) {
      conditions.push(`reservation_type = $${paramIndex++}`);
      params.push(filters.reservationType);
    }
    if (filters.orderId) {
      conditions.push(`order_id = $${paramIndex++}`);
      params.push(String(filters.orderId));
    }
    if (filters.userId) {
      conditions.push(`user_id = $${paramIndex++}`);
      params.push(String(filters.userId));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(Math.max(Number(filters.limit) || 200, 1), 500);
    params.push(limit);

    const result = await executor.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIndex};`,
      params
    );

    return result.rows.map(mapRowToReservation);
  }

  /**
   * Finds reservations that are eligible for expiry:
   * - status = 'reserved'
   * - order_id IS NULL (never expire order-linked reservations)
   * - expires_at IS NOT NULL AND expires_at <= now
   * - NOT currently inside the payment-processing protection window
   *
   * MUST be called inside a transaction; rows are locked with SKIP LOCKED so
   * concurrent expiry workers cannot double-release the same reservation.
   */
  public async findExpirableReservationsForUpdate(
    client: IDbClient,
    paymentProcessingProtectionMinutes: number
  ): Promise<IStudioV2ReservationRecord[]> {
    const result = await client.query<IStudioV2ReservationDbRow>(
      `SELECT ${RESERVATION_COLUMNS}
       FROM studio_reservations
       WHERE reservation_status = 'reserved'
         AND order_id IS NULL
         AND expires_at IS NOT NULL
         AND expires_at <= NOW()
         AND (
           payment_processing_started_at IS NULL
           OR payment_processing_started_at <= NOW() - ($1 || ' minutes')::interval
         )
       ORDER BY expires_at ASC
       FOR UPDATE SKIP LOCKED;`,
      [String(paymentProcessingProtectionMinutes)]
    );

    return result.rows.map(mapRowToReservation);
  }

  /** Marks that a Razorpay payment attempt has started for this reservation. */
  public async markPaymentProcessingStarted(
    id: string,
    client?: IDbClient
  ): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET payment_processing_started_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'reserved'
       RETURNING id;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Associates the reservation with an order and marks it allocated.
   * Guarded: only transitions from 'reserved'. Returns false when the
   * reservation was already transitioned (idempotent-safe).
   */
  public async allocateReservation(
    id: string,
    orderId: string,
    client?: IDbClient
  ): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET order_id = $2, reservation_status = 'allocated', reservation_type = 'order', updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'reserved'
       RETURNING id;`,
      [id, String(orderId)]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /** Releases a reservation (payment failure path). Guarded to 'reserved' only. */
  public async releaseReservation(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET reservation_status = 'released', updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'reserved'
       RETURNING id;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /** Releases an allocated reservation (order cancelled before fulfillment). Guarded to 'allocated'. */
  public async releaseAllocatedReservation(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET reservation_status = 'released', updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'allocated'
       RETURNING id;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /** Expires a reservation (timeout path). Guarded to 'reserved' + order_id IS NULL. */
  public async expireReservation(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET reservation_status = 'expired', updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'reserved' AND order_id IS NULL
       RETURNING id;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  /** Marks a reservation consumed at fulfillment. Guarded to 'allocated'. */
  public async consumeReservation(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservations
       SET reservation_status = 'consumed', updated_at = NOW()
       WHERE id = $1 AND reservation_status = 'allocated'
       RETURNING id;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  // ============================================================================
  // Reservation Items
  // ============================================================================

  public async createReservationItem(
    data: ICreateReservationItemData,
    client?: IDbClient
  ): Promise<IStudioV2ReservationItemRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2ReservationItemDbRow>(
      `INSERT INTO studio_reservation_items (
         reservation_id, variant_id, unit_id, quantity, item_status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, 'reserved', NOW(), NOW())
       RETURNING ${RESERVATION_ITEM_COLUMNS};`,
      [data.reservationId, data.variantId, data.unitId, data.quantity]
    );

    return mapRowToReservationItem(result.rows[0]);
  }

  public async findReservationItems(
    reservationId: string,
    client?: IDbClient
  ): Promise<IStudioV2ReservationItemRecord[]> {
    if (!isValidEntityId(reservationId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ReservationItemDbRow>(
      `SELECT ${RESERVATION_ITEM_COLUMNS}
       FROM studio_reservation_items
       WHERE reservation_id = $1
       ORDER BY created_at ASC;`,
      [reservationId]
    );

    return result.rows.map(mapRowToReservationItem);
  }

  /** Locks all items of a reservation for update inside a transaction. */
  public async findReservationItemsForUpdate(
    reservationId: string,
    client: IDbClient
  ): Promise<IStudioV2ReservationItemRecord[]> {
    if (!isValidEntityId(reservationId)) return [];

    const result = await client.query<IStudioV2ReservationItemDbRow>(
      `SELECT ${RESERVATION_ITEM_COLUMNS}
       FROM studio_reservation_items
       WHERE reservation_id = $1
       ORDER BY created_at ASC
       FOR UPDATE;`,
      [reservationId]
    );

    return result.rows.map(mapRowToReservationItem);
  }

  public async updateReservationItemStatus(
    itemId: string,
    status: StudioV2ReservationItemStatusType,
    client?: IDbClient
  ): Promise<boolean> {
    if (!isValidEntityId(itemId)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `UPDATE studio_reservation_items
       SET item_status = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING id;`,
      [itemId, status]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async updateAllReservationItemsStatus(
    reservationId: string,
    status: StudioV2ReservationItemStatusType,
    fromStatus?: StudioV2ReservationItemStatusType,
    client?: IDbClient
  ): Promise<number> {
    if (!isValidEntityId(reservationId)) return 0;

    const executor = this.getExecutor(client);
    const params: any[] = [reservationId, status];
    let whereExtra = "";
    if (fromStatus) {
      whereExtra = " AND item_status = $3";
      params.push(fromStatus);
    }

    const result = await executor.query(
      `UPDATE studio_reservation_items
       SET item_status = $2, updated_at = NOW()
       WHERE reservation_id = $1${whereExtra}
       RETURNING id;`,
      params
    );

    return result.rowCount ?? 0;
  }
}
