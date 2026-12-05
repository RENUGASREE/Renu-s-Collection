/**
 * ============================================================================
 * PostgreSQL Studio Inventory Movements Repository (Phase 2B - Task 2.2)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for the live
 * `studio_inventory_movements` table.
 *
 * Live schema notes (verified against Supabase):
 * - `operation_id` UUID NOT NULL — groups all movements of one logical operation.
 * - `sequence_number` INTEGER NOT NULL — ordering inside the operation.
 * - `movement_key` VARCHAR(200) NOT NULL UNIQUE — idempotency key per movement.
 * - `balance_type` VARCHAR(20) NOT NULL — 'on_hand' | 'reserved'.
 * - `reference_id` VARCHAR(100) — polymorphic reference (order/user/reservation).
 * - UNIQUE(operation_id, sequence_number) and UNIQUE(movement_key).
 * - CHECK: reserve/release => balance_type 'reserved';
 *         restock/consume/adjustment/return => balance_type 'on_hand'.
 * - CHECK: balance_after = balance_before + quantity_change.
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation accepting both 24-char hex MongoDB ObjectIds and 36-char UUIDs.
 * 3. Dual identifier compatibility (`id` and `_id`) on all mapped entities.
 * 4. Immutable audit history — no update/delete methods.
 * 5. Reusable across standalone queries and transactional clients.
 * 6. Does not directly modify inventory balances (coordinated by inventory service).
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2InventoryMovementDbRow,
  IStudioV2InventoryMovementRecord,
  StudioV2MovementType,
  StudioV2MovementBalanceType,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const MOVEMENT_COLUMNS =
  "id, operation_id, sequence_number, movement_key, variant_id, unit_id, reservation_item_id, " +
  "movement_type, balance_type, quantity_change, balance_before, balance_after, " +
  "reference_type, reference_id, notes, created_at";

export type CreateStudioMovementData = Omit<
  IStudioV2InventoryMovementRecord,
  "id" | "_id" | "createdAt"
>;

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToInventoryMovement(row: IStudioV2InventoryMovementDbRow): IStudioV2InventoryMovementRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    operationId: String(row.operation_id),
    sequenceNumber: Number(row.sequence_number),
    movementKey: String(row.movement_key),
    variantId: String(row.variant_id),
    unitId: String(row.unit_id),
    reservationItemId: row.reservation_item_id ?? null,
    movementType: row.movement_type,
    balanceType: row.balance_type,
    quantityChange: Number(row.quantity_change),
    balanceBefore: Number(row.balance_before),
    balanceAfter: Number(row.balance_after),
    referenceType: row.reference_type ?? null,
    referenceId: row.reference_id ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioInventoryMovementsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Movement Creation
  // ============================================================================

  /**
   * Create a new inventory movement record.
   * This is an immutable audit record — once created, it cannot be modified.
   * Balance updates must be coordinated atomically with movement insertion by the inventory service.
   */
  public async createMovement(
    data: CreateStudioMovementData,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `INSERT INTO studio_inventory_movements (
         operation_id, sequence_number, movement_key, variant_id, unit_id, reservation_item_id,
         movement_type, balance_type, quantity_change, balance_before, balance_after,
         reference_type, reference_id, notes, created_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW()
       )
       RETURNING ${MOVEMENT_COLUMNS};`,
      [
        data.operationId,
        data.sequenceNumber,
        data.movementKey,
        data.variantId,
        data.unitId,
        data.reservationItemId,
        data.movementType,
        data.balanceType,
        data.quantityChange,
        data.balanceBefore,
        data.balanceAfter,
        data.referenceType,
        data.referenceId,
        data.notes,
      ]
    );

    return mapRowToInventoryMovement(result.rows[0]);
  }

  /**
   * Idempotent movement insert: returns the existing movement when `movement_key`
   * was already recorded, otherwise inserts and returns the new record.
   * Safe to retry inside replayed operations.
   */
  public async createMovementIdempotent(
    data: CreateStudioMovementData,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `INSERT INTO studio_inventory_movements (
         operation_id, sequence_number, movement_key, variant_id, unit_id, reservation_item_id,
         movement_type, balance_type, quantity_change, balance_before, balance_after,
         reference_type, reference_id, notes, created_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW()
       )
       ON CONFLICT (movement_key) DO NOTHING
       RETURNING ${MOVEMENT_COLUMNS};`,
      [
        data.operationId,
        data.sequenceNumber,
        data.movementKey,
        data.variantId,
        data.unitId,
        data.reservationItemId,
        data.movementType,
        data.balanceType,
        data.quantityChange,
        data.balanceBefore,
        data.balanceAfter,
        data.referenceType,
        data.referenceId,
        data.notes,
      ]
    );

    if (result.rowCount && result.rowCount > 0 && result.rows[0]) {
      return mapRowToInventoryMovement(result.rows[0]);
    }

    const existing = await this.findMovementByKey(data.movementKey, client);
    if (!existing) {
      throw new Error(`Inventory movement insert conflicted but no existing row found for key: ${data.movementKey}`);
    }
    return existing;
  }

  // ============================================================================
  // Movement Retrieval
  // ============================================================================

  /**
   * Admin listing: all movements matching optional filters, newest first.
   * `limit` is capped to keep admin queries bounded.
   */
  public async findAllMovements(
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
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.variantId && isValidEntityId(filters.variantId)) {
      conditions.push(`variant_id = $${paramIndex++}`);
      params.push(filters.variantId);
    }
    if (filters.unitId && isValidEntityId(filters.unitId)) {
      conditions.push(`unit_id = $${paramIndex++}`);
      params.push(filters.unitId);
    }
    if (filters.movementType) {
      conditions.push(`movement_type = $${paramIndex++}`);
      params.push(filters.movementType);
    }
    if (filters.balanceType) {
      conditions.push(`balance_type = $${paramIndex++}`);
      params.push(filters.balanceType);
    }
    if (filters.reservationItemId && isValidEntityId(filters.reservationItemId)) {
      conditions.push(`reservation_item_id = $${paramIndex++}`);
      params.push(filters.reservationItemId);
    }
    if (filters.referenceType) {
      conditions.push(`reference_type = $${paramIndex++}`);
      params.push(filters.referenceType);
    }
    if (filters.referenceId) {
      conditions.push(`reference_id = $${paramIndex++}`);
      params.push(String(filters.referenceId));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(Math.max(Number(filters.limit) || 200, 1), 500);
    params.push(limit);

    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIndex};`,
      params
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Find a movement by its primary key (id).
   */
  public async findMovementById(id: string, client?: IDbClient): Promise<IStudioV2InventoryMovementRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToInventoryMovement(result.rows[0]);
  }

  /**
   * Find a movement by its unique `movement_key` (idempotency lookup).
   */
  public async findMovementByKey(movementKey: string, client?: IDbClient): Promise<IStudioV2InventoryMovementRecord | null> {
    if (!movementKey || !movementKey.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE movement_key = $1
       LIMIT 1;`,
      [movementKey.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToInventoryMovement(result.rows[0]);
  }

  /**
   * Find all movements belonging to a single operation (operation_id).
   * Ordered by sequence_number ascending.
   */
  public async findMovementsByOperationId(
    operationId: string,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    if (!isValidEntityId(operationId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE operation_id = $1
       ORDER BY sequence_number ASC;`,
      [operationId]
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Find all movements for a specific variant and unit combination.
   * Ordered by creation timestamp descending (most recent first).
   */
  public async findMovementsByVariantUnit(
    variantId: string,
    unitId: string,
    filters: { movementType?: StudioV2MovementType; balanceType?: StudioV2MovementBalanceType } = {},
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return [];

    const executor = this.getExecutor(client);
    const conditions: string[] = ["variant_id = $1", "unit_id = $2"];
    const params: any[] = [variantId, unitId];
    let paramIndex = 3;

    if (filters.movementType) {
      conditions.push(`movement_type = $${paramIndex++}`);
      params.push(filters.movementType);
    }
    if (filters.balanceType) {
      conditions.push(`balance_type = $${paramIndex++}`);
      params.push(filters.balanceType);
    }

    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC;`,
      params
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Find all movements for a specific reservation item.
   * Used to track reservation lifecycle (reserve → release → consume).
   */
  public async findMovementsByReservationItemId(
    reservationItemId: string,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    if (!isValidEntityId(reservationItemId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE reservation_item_id = $1
       ORDER BY created_at ASC;`,
      [reservationItemId]
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Find all movements for a specific reference (reference_type + reference_id).
   * e.g. reference_type='order', reference_id=<order uuid|string>.
   */
  public async findMovementsByReference(
    referenceType: string,
    referenceId: string,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    if (!referenceType || !referenceType.trim() || !referenceId) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE reference_type = $1 AND reference_id = $2
       ORDER BY created_at ASC;`,
      [referenceType.trim(), String(referenceId)]
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Find movements for a specific variant/unit within a date range.
   * Useful for inventory reporting and reconciliation.
   */
  public async findMovementsByDateRange(
    variantId: string,
    unitId: string,
    startDate: Date,
    endDate: Date,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord[]> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE variant_id = $1 AND unit_id = $2 AND created_at >= $3 AND created_at <= $4
       ORDER BY created_at ASC;`,
      [variantId, unitId, startDate, endDate]
    );

    return result.rows.map(mapRowToInventoryMovement);
  }

  /**
   * Get the most recent movement for a variant/unit combination.
   * Useful for determining current balance state without querying the inventory table directly.
   */
  public async findLatestMovementByVariantUnit(
    variantId: string,
    unitId: string,
    client?: IDbClient
  ): Promise<IStudioV2InventoryMovementRecord | null> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2InventoryMovementDbRow>(
      `SELECT ${MOVEMENT_COLUMNS}
       FROM studio_inventory_movements
       WHERE variant_id = $1 AND unit_id = $2
       ORDER BY created_at DESC
       LIMIT 1;`,
      [variantId, unitId]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToInventoryMovement(result.rows[0]);
  }
}
