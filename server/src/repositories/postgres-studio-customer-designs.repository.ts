/**
 * ============================================================================
 * PostgreSQL Studio Customer Designs Repository (Phase 2C)
 * ============================================================================
 *
 * Data-access for Migration 016 tables:
 * - studio_customer_designs
 * - studio_customer_design_materials
 *
 * These rows are transient checkout artifacts: they materialize a Studio V2
 * cart design at order-placement time so reservations and order snapshots can
 * reference a stable UUID. They are NOT customer-facing saved designs.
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
  IStudioV2CustomerDesignDbRow,
  IStudioV2CustomerDesignRecord,
  IStudioV2CustomerDesignMaterialDbRow,
  IStudioV2CustomerDesignMaterialRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const DESIGN_COLUMNS =
  "id, user_id, base_design_id, design_name, description, calculated_price, created_at, updated_at";

const DESIGN_MATERIAL_COLUMNS =
  "id, customer_design_id, category_id, construction_method_id, variant_id, quantity, position_order, created_at, updated_at";

export function mapRowToCustomerDesign(row: IStudioV2CustomerDesignDbRow): IStudioV2CustomerDesignRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    userId: String(row.user_id),
    baseDesignId: row.base_design_id ?? null,
    designName: String(row.design_name),
    description: row.description ?? null,
    calculatedPrice: Number(row.calculated_price ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToCustomerDesignMaterial(row: IStudioV2CustomerDesignMaterialDbRow): IStudioV2CustomerDesignMaterialRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    customerDesignId: String(row.customer_design_id),
    categoryId: String(row.category_id ?? row.construction_method_id ?? ""),
    constructionMethodId: String(row.category_id ?? row.construction_method_id ?? ""),
    variantId: String(row.variant_id),
    quantity: Number(row.quantity ?? 1),
    positionOrder: Number(row.position_order ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export class PostgresStudioCustomerDesignsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Customer Designs
  // ============================================================================

  public async createCustomerDesign(
    data: Omit<IStudioV2CustomerDesignRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2CustomerDesignRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2CustomerDesignDbRow>(
      `INSERT INTO studio_customer_designs (
         user_id, base_design_id, design_name, description, calculated_price, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING ${DESIGN_COLUMNS};`,
      [
        data.userId,
        data.baseDesignId,
        data.designName,
        data.description,
        data.calculatedPrice,
      ]
    );

    return mapRowToCustomerDesign(result.rows[0]);
  }

  public async findCustomerDesignById(
    id: string,
    client?: IDbClient
  ): Promise<IStudioV2CustomerDesignRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CustomerDesignDbRow>(
      `SELECT ${DESIGN_COLUMNS}
       FROM studio_customer_designs
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCustomerDesign(result.rows[0]);
  }

  public async findCustomerDesignsByUserId(
    userId: string,
    client?: IDbClient
  ): Promise<IStudioV2CustomerDesignRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CustomerDesignDbRow>(
      `SELECT ${DESIGN_COLUMNS}
       FROM studio_customer_designs
       WHERE user_id = $1
       ORDER BY created_at DESC;`,
      [userId]
    );

    return result.rows.map(mapRowToCustomerDesign);
  }

  // ============================================================================
  // Customer Design Materials
  // ============================================================================

  public async addCustomerDesignMaterial(
    data: Omit<IStudioV2CustomerDesignMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2CustomerDesignMaterialRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2CustomerDesignMaterialDbRow>(
      `INSERT INTO studio_customer_design_materials (
         customer_design_id, category_id, variant_id, quantity, position_order, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING ${DESIGN_MATERIAL_COLUMNS};`,
      [
        data.customerDesignId,
        data.categoryId ?? data.constructionMethodId ?? null,
        data.variantId,
        data.quantity,
        data.positionOrder,
      ]
    );

    return mapRowToCustomerDesignMaterial(result.rows[0]);
  }

  public async findMaterialsByCustomerDesignId(
    customerDesignId: string,
    client?: IDbClient
  ): Promise<IStudioV2CustomerDesignMaterialRecord[]> {
    if (!isValidEntityId(customerDesignId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CustomerDesignMaterialDbRow>(
      `SELECT ${DESIGN_MATERIAL_COLUMNS}
       FROM studio_customer_design_materials
       WHERE customer_design_id = $1
       ORDER BY position_order ASC;`,
      [customerDesignId]
    );

    return result.rows.map(mapRowToCustomerDesignMaterial);
  }
}
