/**
 * ============================================================================
 * PostgreSQL Studio Inventory Repository (Phase 2C)
 * ============================================================================
 *
 * Data-access for `studio_variant_inventory` balance mutations.
 *
 * This repository is the ONLY place allowed to mutate
 * on_hand_quantity / reserved_quantity. Every mutation:
 * 1. Locks the inventory row with SELECT ... FOR UPDATE.
 * 2. Returns before/after balances so the caller can write matching
 *    studio_inventory_movements rows inside the same transaction.
 *
 * Live schema notes:
 * - UNIQUE(variant_id, unit_id).
 * - CHECK: on_hand_quantity >= 0, reserved_quantity >= 0,
 *          reserved_quantity <= on_hand_quantity.
 *
 * Guarantees:
 * 1. Parameterized SQL only.
 * 2. Row-level locking for concurrency safety.
 * 3. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2VariantInventoryDbRow,
  IStudioV2VariantInventoryRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const INVENTORY_COLUMNS =
  "id, variant_id, unit_id, on_hand_quantity, reserved_quantity, last_restocked_at, created_at, updated_at";

export function mapRowToVariantInventoryRow(row: IStudioV2VariantInventoryDbRow): IStudioV2VariantInventoryRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    variantId: String(row.variant_id),
    unitId: String(row.unit_id),
    onHandQuantity: Number(row.on_hand_quantity ?? 0),
    reservedQuantity: Number(row.reserved_quantity ?? 0),
    lastRestockedAt: row.last_restocked_at ? new Date(row.last_restocked_at) : null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export interface IInventoryBalanceSnapshot {
  onHandBefore: number;
  onHandAfter: number;
  reservedBefore: number;
  reservedAfter: number;
}

export class PostgresStudioInventoryRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  /**
   * Reads the inventory row without locking. Returns null when no row exists.
   */
  public async findInventory(
    variantId: string,
    unitId: string,
    client?: IDbClient
  ): Promise<IStudioV2VariantInventoryRecord | null> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2VariantInventoryDbRow>(
      `SELECT ${INVENTORY_COLUMNS}
       FROM studio_variant_inventory
       WHERE variant_id = $1 AND unit_id = $2
       LIMIT 1;`,
      [variantId, unitId]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToVariantInventoryRow(result.rows[0]);
  }

  /**
   * Reads the inventory row with a row-level lock. MUST be called inside a
   * transaction (client required). Returns null when no row exists.
   */
  public async findInventoryForUpdate(
    variantId: string,
    unitId: string,
    client: IDbClient
  ): Promise<IStudioV2VariantInventoryRecord | null> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return null;

    const result = await client.query<IStudioV2VariantInventoryDbRow>(
      `SELECT ${INVENTORY_COLUMNS}
       FROM studio_variant_inventory
       WHERE variant_id = $1 AND unit_id = $2
       FOR UPDATE;`,
      [variantId, unitId]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToVariantInventoryRow(result.rows[0]);
  }

  /**
   * Ensures an inventory row exists for (variant, unit), then locks it.
   * MUST be called inside a transaction.
   */
  public async ensureInventoryRowForUpdate(
    variantId: string,
    unitId: string,
    client: IDbClient
  ): Promise<IStudioV2VariantInventoryRecord> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) {
      throw new Error("Invalid variant_id or unit_id for studio inventory");
    }

    await client.query(
      `INSERT INTO studio_variant_inventory (variant_id, unit_id, on_hand_quantity, reserved_quantity, created_at, updated_at)
       VALUES ($1, $2, 0, 0, NOW(), NOW())
       ON CONFLICT (variant_id, unit_id) DO NOTHING;`,
      [variantId, unitId]
    );

    const locked = await this.findInventoryForUpdate(variantId, unitId, client);
    if (!locked) {
      throw new Error(`Failed to lock studio_variant_inventory row for variant ${variantId} unit ${unitId}`);
    }
    return locked;
  }

  /**
   * Applies deltas to on_hand and/or reserved quantities atomically.
   * MUST be called inside a transaction after locking the row.
   * Returns before/after balances for movement recording.
   *
   * The database CHECK constraints (non-negative, reserved <= on_hand)
   * will reject invalid transitions — callers should pre-validate.
   */
  public async applyDeltas(
    variantId: string,
    unitId: string,
    deltas: { onHandDelta?: number; reservedDelta?: number; restock?: boolean },
    client: IDbClient
  ): Promise<IInventoryBalanceSnapshot> {
    const locked = await this.findInventoryForUpdate(variantId, unitId, client);
    if (!locked) {
      throw new Error(`No studio_variant_inventory row for variant ${variantId} unit ${unitId}`);
    }

    const onHandDelta = deltas.onHandDelta ?? 0;
    const reservedDelta = deltas.reservedDelta ?? 0;

    if (onHandDelta === 0 && reservedDelta === 0) {
      return {
        onHandBefore: locked.onHandQuantity,
        onHandAfter: locked.onHandQuantity,
        reservedBefore: locked.reservedQuantity,
        reservedAfter: locked.reservedQuantity,
      };
    }

    const setClauses = ["updated_at = NOW()"];
    const params: any[] = [];
    let paramIndex = 1;

    if (onHandDelta !== 0) {
      setClauses.push(`on_hand_quantity = on_hand_quantity + $${paramIndex++}`);
      params.push(onHandDelta);
    }
    if (reservedDelta !== 0) {
      setClauses.push(`reserved_quantity = reserved_quantity + $${paramIndex++}`);
      params.push(reservedDelta);
    }
    if (deltas.restock) {
      setClauses.push(`last_restocked_at = NOW()`);
    }

    params.push(variantId, unitId);

    const result = await client.query<IStudioV2VariantInventoryDbRow>(
      `UPDATE studio_variant_inventory
       SET ${setClauses.join(", ")}
       WHERE variant_id = $${paramIndex} AND unit_id = $${paramIndex + 1}
       RETURNING ${INVENTORY_COLUMNS};`,
      params
    );

    const updated = mapRowToVariantInventoryRow(result.rows[0]);

    return {
      onHandBefore: locked.onHandQuantity,
      onHandAfter: updated.onHandQuantity,
      reservedBefore: locked.reservedQuantity,
      reservedAfter: updated.reservedQuantity,
    };
  }
}
