/**
 * ============================================================================
 * PostgreSQL Studio Order Snapshots Repository (Phase 2C)
 * ============================================================================
 *
 * Data-access for Migration 020 tables (live schema):
 * - studio_order_snapshots
 * - studio_order_snapshot_materials
 *
 * Snapshots are immutable historical records created inside the order
 * transaction. They preserve the purchased design even if the catalogue
 * changes later. There are intentionally no update/delete methods.
 *
 * Live schema notes:
 * - order_id VARCHAR(36) references existing orders.id.
 * - snapshot material FK columns (construction_method_id, variant_id,
 *   unit_id) are nullable; variant_snapshot JSONB is NOT NULL.
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation (24-char hex ObjectId or 36-char UUID).
 * 3. Dual identifier compatibility (`id` and `_id`).
 * 4. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2OrderSnapshotDbRow,
  IStudioV2OrderSnapshotRecord,
  IStudioV2OrderSnapshotMaterialDbRow,
  IStudioV2OrderSnapshotMaterialRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const SNAPSHOT_COLUMNS =
  "id, order_id, customer_design_id, design_name, design_description, calculated_price, design_payload, created_at";

const SNAPSHOT_MATERIAL_COLUMNS =
  "id, order_snapshot_id, construction_method_id, variant_id, variant_snapshot, quantity, unit_id, unit_price, position_order, created_at";

export function mapRowToOrderSnapshot(row: IStudioV2OrderSnapshotDbRow): IStudioV2OrderSnapshotRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    orderId: String(row.order_id),
    customerDesignId: row.customer_design_id ?? null,
    designName: String(row.design_name),
    designDescription: row.design_description ?? null,
    calculatedPrice: Number(row.calculated_price ?? 0),
    designPayload: row.design_payload ?? null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
  };
}

export function mapRowToOrderSnapshotMaterial(row: IStudioV2OrderSnapshotMaterialDbRow): IStudioV2OrderSnapshotMaterialRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    orderSnapshotId: String(row.order_snapshot_id),
    constructionMethodId: row.construction_method_id ?? null,
    variantId: row.variant_id ?? null,
    variantSnapshot: row.variant_snapshot,
    quantity: Number(row.quantity ?? 1),
    unitId: row.unit_id ?? null,
    unitPrice: Number(row.unit_price ?? 0),
    positionOrder: Number(row.position_order ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
  };
}

export interface ICreateOrderSnapshotData {
  orderId: string;
  customerDesignId?: string | null;
  designName: string;
  designDescription?: string | null;
  calculatedPrice: number;
  /** Full immutable design payload (components, beadSequence, pricing). */
  designPayload?: any;
}

export interface ICreateOrderSnapshotMaterialData {
  orderSnapshotId: string;
  constructionMethodId?: string | null;
  variantId?: string | null;
  variantSnapshot: any;
  quantity: number;
  unitId?: string | null;
  unitPrice: number;
  positionOrder?: number;
}

export class PostgresStudioOrderSnapshotsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Order Snapshots
  // ============================================================================

  public async createOrderSnapshot(
    data: ICreateOrderSnapshotData,
    client?: IDbClient
  ): Promise<IStudioV2OrderSnapshotRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2OrderSnapshotDbRow>(
      `INSERT INTO studio_order_snapshots (
         order_id, customer_design_id, design_name, design_description, calculated_price, design_payload, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
       RETURNING ${SNAPSHOT_COLUMNS};`,
      [
        String(data.orderId),
        data.customerDesignId ?? null,
        data.designName,
        data.designDescription ?? null,
        data.calculatedPrice,
        data.designPayload != null ? JSON.stringify(data.designPayload) : null,
      ]
    );

    return mapRowToOrderSnapshot(result.rows[0]);
  }

  public async findOrderSnapshotById(
    id: string,
    client?: IDbClient
  ): Promise<IStudioV2OrderSnapshotRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2OrderSnapshotDbRow>(
      `SELECT ${SNAPSHOT_COLUMNS}
       FROM studio_order_snapshots
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToOrderSnapshot(result.rows[0]);
  }

  public async findSnapshotsByOrderId(
    orderId: string,
    client?: IDbClient
  ): Promise<IStudioV2OrderSnapshotRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2OrderSnapshotDbRow>(
      `SELECT ${SNAPSHOT_COLUMNS}
       FROM studio_order_snapshots
       WHERE order_id = $1
       ORDER BY created_at ASC;`,
      [String(orderId)]
    );

    return result.rows.map(mapRowToOrderSnapshot);
  }

  // ============================================================================
  // Order Snapshot Materials
  // ============================================================================

  public async addSnapshotMaterial(
    data: ICreateOrderSnapshotMaterialData,
    client?: IDbClient
  ): Promise<IStudioV2OrderSnapshotMaterialRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2OrderSnapshotMaterialDbRow>(
      `INSERT INTO studio_order_snapshot_materials (
         order_snapshot_id, construction_method_id, variant_id, variant_snapshot,
         quantity, unit_id, unit_price, position_order, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       RETURNING ${SNAPSHOT_MATERIAL_COLUMNS};`,
      [
        data.orderSnapshotId,
        data.constructionMethodId ?? null,
        data.variantId ?? null,
        JSON.stringify(data.variantSnapshot ?? {}),
        data.quantity,
        data.unitId ?? null,
        data.unitPrice,
        data.positionOrder ?? 0,
      ]
    );

    return mapRowToOrderSnapshotMaterial(result.rows[0]);
  }

  public async findSnapshotMaterials(
    orderSnapshotId: string,
    client?: IDbClient
  ): Promise<IStudioV2OrderSnapshotMaterialRecord[]> {
    if (!isValidEntityId(orderSnapshotId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2OrderSnapshotMaterialDbRow>(
      `SELECT ${SNAPSHOT_MATERIAL_COLUMNS}
       FROM studio_order_snapshot_materials
       WHERE order_snapshot_id = $1
       ORDER BY position_order ASC;`,
      [orderSnapshotId]
    );

    return result.rows.map(mapRowToOrderSnapshotMaterial);
  }
}
