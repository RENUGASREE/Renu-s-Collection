/**
 * ============================================================================
 * PostgreSQL Product Customization Reservation Repository
 * ============================================================================
 *
 * Data-access for `product_customization_reservations` (+ `_items`) — the
 * reservation STATE for ordinary product customization variant selections.
 *
 * These tables hold no stock quantities; all balance math lives in
 * studio_variant_inventory via PostgresStudioInventoryRepository.applyDeltas
 * and is audited through studio_inventory_movements.
 */

import type { IDbClient, IDbPool } from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

export type ProductCustomizationReservationStatus =
  | "reserved"
  | "allocated"
  | "consumed"
  | "released"
  | "expired";

export interface IProductCustomizationReservationRecord {
  id: string;
  orderId: string;
  userId: string;
  status: ProductCustomizationReservationStatus;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IProductCustomizationReservationItemRecord {
  id: string;
  reservationId: string;
  orderItemId: string | null;
  variantId: string;
  variantSku: string | null;
  unitId: string;
  quantity: number;
  status: "reserved" | "allocated" | "consumed" | "released";
  createdAt: Date;
  updatedAt: Date;
}

interface ReservationRow {
  id: string;
  order_id: string;
  user_id: string;
  status: string;
  expires_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface ReservationItemRow {
  id: string;
  reservation_id: string;
  order_item_id: string | null;
  variant_id: string;
  variant_sku: string | null;
  unit_id: string;
  quantity: number | string;
  status: string;
  created_at: string | Date;
  updated_at: string | Date;
}

function mapReservation(row: ReservationRow): IProductCustomizationReservationRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    userId: String(row.user_id),
    status: row.status as ProductCustomizationReservationStatus,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

function mapItem(row: ReservationItemRow): IProductCustomizationReservationItemRecord {
  return {
    id: String(row.id),
    reservationId: String(row.reservation_id),
    orderItemId: row.order_item_id ? String(row.order_item_id) : null,
    variantId: String(row.variant_id),
    variantSku: row.variant_sku ? String(row.variant_sku) : null,
    unitId: String(row.unit_id),
    quantity: Number(row.quantity),
    status: row.status as IProductCustomizationReservationItemRecord["status"],
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

const RESERVATION_COLS =
  "id, order_id, user_id, status, expires_at, created_at, updated_at";
const ITEM_COLS =
  "id, reservation_id, order_item_id, variant_id, variant_sku, unit_id, quantity, status, created_at, updated_at";

export class PostgresProductCustomizationInventoryRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  public async createReservation(
    data: { orderId: string; userId: string; expiresAt?: Date | null },
    client: IDbClient
  ): Promise<IProductCustomizationReservationRecord> {
    const result = await client.query<ReservationRow>(
      `INSERT INTO product_customization_reservations (order_id, user_id, status, expires_at, created_at, updated_at)
       VALUES ($1, $2, 'reserved', $3, NOW(), NOW())
       RETURNING ${RESERVATION_COLS};`,
      [data.orderId, data.userId, data.expiresAt ?? null]
    );
    return mapReservation(result.rows[0]);
  }

  public async createReservationItem(
    data: {
      reservationId: string;
      orderItemId?: string | null;
      variantId: string;
      variantSku?: string | null;
      unitId: string;
      quantity: number;
    },
    client: IDbClient
  ): Promise<IProductCustomizationReservationItemRecord> {
    const result = await client.query<ReservationItemRow>(
      `INSERT INTO product_customization_reservation_items
         (reservation_id, order_item_id, variant_id, variant_sku, unit_id, quantity, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'reserved', NOW(), NOW())
       RETURNING ${ITEM_COLS};`,
      [
        data.reservationId,
        data.orderItemId ?? null,
        data.variantId,
        data.variantSku ?? null,
        data.unitId,
        data.quantity,
      ]
    );
    return mapItem(result.rows[0]);
  }

  /** Latest reservation for an order, row-locked. MUST run inside a transaction. */
  public async findLatestReservationForOrderForUpdate(
    orderId: string,
    client: IDbClient
  ): Promise<IProductCustomizationReservationRecord | null> {
    const result = await client.query<ReservationRow>(
      `SELECT ${RESERVATION_COLS}
       FROM product_customization_reservations
       WHERE order_id = $1
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE;`,
      [orderId]
    );
    return result.rows[0] ? mapReservation(result.rows[0]) : null;
  }

  public async findReservationsForOrder(
    orderId: string,
    client?: IDbClient
  ): Promise<IProductCustomizationReservationRecord[]> {
    const result = await this.getExecutor(client).query<ReservationRow>(
      `SELECT ${RESERVATION_COLS} FROM product_customization_reservations WHERE order_id = $1 ORDER BY created_at ASC;`,
      [orderId]
    );
    return result.rows.map(mapReservation);
  }

  public async findReservationItemsForUpdate(
    reservationId: string,
    client: IDbClient
  ): Promise<IProductCustomizationReservationItemRecord[]> {
    const result = await client.query<ReservationItemRow>(
      `SELECT ${ITEM_COLS}
       FROM product_customization_reservation_items
       WHERE reservation_id = $1
       FOR UPDATE;`,
      [reservationId]
    );
    return result.rows.map(mapItem);
  }

  public async updateReservationStatus(
    reservationId: string,
    status: ProductCustomizationReservationStatus,
    client: IDbClient
  ): Promise<void> {
    await client.query(
      `UPDATE product_customization_reservations SET status = $2, updated_at = NOW() WHERE id = $1;`,
      [reservationId, status]
    );
  }

  /** Bulk item status transition restricted to items currently in `fromStatus`. */
  public async updateItemStatuses(
    reservationId: string,
    fromStatus: string,
    toStatus: string,
    client: IDbClient
  ): Promise<void> {
    await client.query(
      `UPDATE product_customization_reservation_items
       SET status = $3, updated_at = NOW()
       WHERE reservation_id = $1 AND status = $2;`,
      [reservationId, fromStatus, toStatus]
    );
  }

  /** Stale unpaid reservations eligible for expiry sweep. */
  public async findExpiredReservedReservations(
    client?: IDbClient
  ): Promise<IProductCustomizationReservationRecord[]> {
    const result = await this.getExecutor(client).query<ReservationRow>(
      `SELECT ${RESERVATION_COLS}
       FROM product_customization_reservations
       WHERE status = 'reserved' AND expires_at IS NOT NULL AND expires_at < NOW()
       ORDER BY expires_at ASC
       LIMIT 100;`
    );
    return result.rows.map(mapReservation);
  }

  /** All reservation items (any status) for a variant — admin usage view. */
  public async findItemsByVariantId(
    variantId: string,
    client?: IDbClient
  ): Promise<Array<IProductCustomizationReservationItemRecord & { orderId: string; orderNumber: string | null; itemName: string | null }>> {
    if (!isValidEntityId(variantId)) return [];
    const result = await this.getExecutor(client).query<ReservationItemRow & {
      order_id: string;
      order_number: string | null;
      item_name: string | null;
    }>(
      `SELECT i.id, i.reservation_id, i.order_item_id, i.variant_id, i.variant_sku, i.unit_id,
              i.quantity, i.status, i.created_at, i.updated_at,
              r.order_id, o.order_number, oi.name AS item_name
       FROM product_customization_reservation_items i
       JOIN product_customization_reservations r ON r.id = i.reservation_id
       LEFT JOIN orders o ON o.id = r.order_id
       LEFT JOIN order_items oi ON oi.id = i.order_item_id
       WHERE i.variant_id = $1
       ORDER BY i.created_at DESC
       LIMIT 200;`,
      [variantId]
    );
    return result.rows.map((row) => ({
      ...mapItem(row),
      orderId: String(row.order_id),
      orderNumber: row.order_number ?? null,
      itemName: row.item_name ?? null,
    }));
  }
}
