/**
 * ============================================================================
 * PostgreSQL Studio Materials Repository (Phase 2B - Task 2.1)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 011 tables:
 * - studio_materials
 * - studio_material_variants
 * - studio_variant_inventory
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation accepting both 24-char hex MongoDB ObjectIds and 36-char UUIDs.
 * 3. Dual identifier compatibility (`id` and `_id`) on all mapped entities.
 * 4. Customer-safe retrieval methods exclude sensitive data (purchase costs, inventory).
 * 5. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2MaterialDbRow,
  IStudioV2MaterialRecord,
  IStudioV2MaterialVariantDbRow,
  IStudioV2MaterialVariantRecord,
  IStudioV2VariantInventoryDbRow,
  IStudioV2VariantInventoryRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Customer-Safe Types (exclude sensitive data)
// ============================================================================

export interface IStudioMaterialCustomerSafeDbRow {
  id: string;
  material_type_id: string;
  material_code: string;
  material_name: string;
  description: string | null;
  base_selling_rate: number | string;
  base_unit_id: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  finish?: string | null;
}

export interface IStudioMaterialCustomerSafeRecord {
  id: string;
  _id: string;
  materialTypeId: string;
  materialCode: string;
  materialName: string;
  description: string | null;
  baseSellingRate: number;
  baseUnitId: string;
  /** Material-level finish tag (e.g. "silver", "gold") — free text. */
  finish?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToMaterial(row: IStudioV2MaterialDbRow): IStudioV2MaterialRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    materialTypeId: String(row.material_type_id),
    materialCode: String(row.material_code),
    materialName: String(row.material_name),
    description: row.description ?? null,
    baseSellingRate: Number(row.base_selling_rate),
    purchaseCost: row.purchase_cost ? Number(row.purchase_cost) : null,
    purchaseCostModifier: row.purchase_cost_modifier ? Number(row.purchase_cost_modifier) : null,
    internalLabourCost: row.internal_labour_cost ? Number(row.internal_labour_cost) : null,
    finish: row.finish ?? null,
    baseUnitId: String(row.base_unit_id),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToMaterialCustomerSafe(row: IStudioMaterialCustomerSafeDbRow): IStudioMaterialCustomerSafeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    materialTypeId: String(row.material_type_id),
    materialCode: String(row.material_code),
    materialName: String(row.material_name),
    description: row.description ?? null,
    baseSellingRate: Number(row.base_selling_rate),
    baseUnitId: String(row.base_unit_id),
    finish: row.finish ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToMaterialVariant(row: IStudioV2MaterialVariantDbRow): IStudioV2MaterialVariantRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    materialId: String(row.material_id),
    variantSku: row.variant_sku ?? null,
    variantName: row.variant_name ?? null,
    variantAttributes: {},
    sellingRateModifier: Number(row.selling_rate_modifier),
    lowStockThreshold: row.low_stock_threshold == null ? null : Number(row.low_stock_threshold),
    isActive: Boolean(row.is_active),
    minCount: row.min_count == null ? null : Number(row.min_count),
    maxCount: row.max_count == null ? null : Number(row.max_count),
    linkToCustomization: row.link_to_customization !== false,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToVariantInventory(row: IStudioV2VariantInventoryDbRow): IStudioV2VariantInventoryRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    variantId: String(row.variant_id),
    unitId: String(row.unit_id),
    onHandQuantity: Number(row.on_hand_quantity),
    reservedQuantity: Number(row.reserved_quantity),
    lastRestockedAt: row.last_restocked_at ? (row.last_restocked_at instanceof Date ? row.last_restocked_at : new Date(row.last_restocked_at)) : null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Variant Attributes (migration 028 normalization)
// ============================================================================
// `studio_material_variants.variant_attributes` JSONB was migrated into the
// relational `studio_variant_attributes` EAV table, which is now the single
// source of truth for variant attributes.

interface VariantAttributeRow {
  variant_id: string;
  attr_key: string;
  attr_value: string | null;
  attr_value_num: number | string | null;
  sort_order: number;
}

async function loadVariantAttributesMap(
  db: IDbClient,
  variantIds: string[]
): Promise<Map<string, Record<string, any>>> {
  const map = new Map<string, Record<string, any>>();
  if (variantIds.length === 0) return map;

  const result = await db.query<VariantAttributeRow>(
    `SELECT variant_id, attr_key, attr_value, attr_value_num, sort_order
     FROM studio_variant_attributes
     WHERE variant_id = ANY($1::uuid[])
     ORDER BY sort_order ASC;`,
    [variantIds]
  );

  for (const row of result.rows) {
    const attrs = map.get(String(row.variant_id)) ?? {};
    attrs[row.attr_key] =
      row.attr_value_num !== null && row.attr_value_num !== undefined
        ? Number(row.attr_value_num)
        : row.attr_value;
    map.set(String(row.variant_id), attrs);
  }
  return map;
}

async function syncVariantAttributes(
  db: IDbClient,
  variantId: string,
  attributes: any
): Promise<void> {
  await db.query(`DELETE FROM studio_variant_attributes WHERE variant_id = $1;`, [variantId]);
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return;

  const entries = Object.entries(attributes);
  for (let i = 0; i < entries.length; i++) {
    const [key, rawValue] = entries[i];
    if (!key) continue;
    const isNumber = typeof rawValue === "number" && Number.isFinite(rawValue);
    await db.query(
      `INSERT INTO studio_variant_attributes (variant_id, attr_key, attr_value, attr_value_num, sort_order)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (variant_id, attr_key) DO NOTHING;`,
      [
        variantId,
        key,
        rawValue === null || rawValue === undefined ? null : String(rawValue),
        isNumber ? rawValue : null,
        i,
      ]
    );
  }
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioMaterialsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  /**
   * Overrides `variantAttributes` on the given records with data from the
   * relational `studio_variant_attributes` table.
   */
  private async attachVariantAttributes(
    records: IStudioV2MaterialVariantRecord[],
    executor: IDbClient
  ): Promise<void> {
    if (records.length === 0) return;
    try {
      const map = await loadVariantAttributesMap(
        executor,
        records.map((r) => r.id)
      );
      for (const record of records) {
        const attrs = map.get(record.id);
        if (attrs) {
          record.variantAttributes = attrs;
        }
      }
    } catch {
      // Table may not exist on unmigrated databases — keep JSONB fallback.
    }
  }

  // ============================================================================
  // Materials (Admin - Full Access)
  // ============================================================================

  public async findMaterialById(id: string, client?: IDbClient): Promise<IStudioV2MaterialRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialDbRow>(
      `SELECT id, material_type_id, material_code, material_name, description, base_selling_rate,
              purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at
       FROM studio_materials
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterial(result.rows[0]);
  }

  public async findMaterialByCode(code: string, client?: IDbClient): Promise<IStudioV2MaterialRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialDbRow>(
      `SELECT id, material_type_id, material_code, material_name, description, base_selling_rate,
              purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at
       FROM studio_materials
       WHERE material_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterial(result.rows[0]);
  }

  public async findAllMaterials(
    filters: { materialTypeId?: string; baseUnitId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2MaterialRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.materialTypeId) {
      conditions.push(`material_type_id = $${paramIndex++}`);
      params.push(filters.materialTypeId);
    }

    if (filters.baseUnitId) {
      conditions.push(`base_unit_id = $${paramIndex++}`);
      params.push(filters.baseUnitId);
    }

    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2MaterialDbRow>(
      `SELECT id, material_type_id, material_code, material_name, description, base_selling_rate,
              purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at
       FROM studio_materials
       ${whereClause}
       ORDER BY material_name ASC;`,
      params
    );

    return result.rows.map(mapRowToMaterial);
  }

  public async createMaterial(
    data: Omit<IStudioV2MaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2MaterialRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2MaterialDbRow>(
      `INSERT INTO studio_materials (
         material_type_id, material_code, material_name, description, base_selling_rate,
         purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW()
       )
       RETURNING id, material_type_id, material_code, material_name, description, base_selling_rate,
                 purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at;`,
      [
        data.materialTypeId,
        data.materialCode,
        data.materialName,
        data.description,
        data.baseSellingRate,
        data.purchaseCost,
        data.purchaseCostModifier,
        data.internalLabourCost,
        data.finish ?? null,
        data.baseUnitId,
        data.isActive,
      ]
    );

    return mapRowToMaterial(result.rows[0]);
  }

  public async updateMaterial(
    id: string,
    data: Partial<Omit<IStudioV2MaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2MaterialRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      materialTypeId: "material_type_id",
      materialCode: "material_code",
      materialName: "material_name",
      description: "description",
      baseSellingRate: "base_selling_rate",
      purchaseCost: "purchase_cost",
      purchaseCostModifier: "purchase_cost_modifier",
      internalLabourCost: "internal_labour_cost",
      finish: "finish",
      baseUnitId: "base_unit_id",
      isActive: "is_active",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findMaterialById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2MaterialDbRow>(
      `UPDATE studio_materials
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, material_type_id, material_code, material_name, description, base_selling_rate,
                 purchase_cost, purchase_cost_modifier, internal_labour_cost, finish, base_unit_id, is_active, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterial(result.rows[0]);
  }

  // ============================================================================
  // Materials (Customer-Safe - No Cost/Inventory Data)
  // ============================================================================

  public async findMaterialCustomerSafeById(id: string, client?: IDbClient): Promise<IStudioMaterialCustomerSafeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioMaterialCustomerSafeDbRow>(
      `SELECT id, material_type_id, material_code, material_name, description, base_selling_rate,
              base_unit_id, is_active, created_at, updated_at, finish
       FROM v_studio_materials_customer
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterialCustomerSafe(result.rows[0]);
  }

  public async findAllMaterialsCustomerSafe(
    filters: { materialTypeId?: string; baseUnitId?: string } = {},
    client?: IDbClient
  ): Promise<IStudioMaterialCustomerSafeRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.materialTypeId) {
      conditions.push(`material_type_id = $${paramIndex++}`);
      params.push(filters.materialTypeId);
    }

    if (filters.baseUnitId) {
      conditions.push(`base_unit_id = $${paramIndex++}`);
      params.push(filters.baseUnitId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioMaterialCustomerSafeDbRow>(
      `SELECT id, material_type_id, material_code, material_name, description, base_selling_rate,
              base_unit_id, is_active, created_at, updated_at, finish
       FROM v_studio_materials_customer
       ${whereClause}
       ORDER BY material_name ASC;`,
      params
    );

    return result.rows.map(mapRowToMaterialCustomerSafe);
  }

  // ============================================================================
  // Material Variants
  // ============================================================================

  public async findVariantById(id: string, client?: IDbClient): Promise<IStudioV2MaterialVariantRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `SELECT id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at
       FROM studio_material_variants
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    const record = mapRowToMaterialVariant(result.rows[0]);
    await this.attachVariantAttributes([record], executor);
    return record;
  }

  public async findVariantBySku(sku: string, client?: IDbClient): Promise<IStudioV2MaterialVariantRecord | null> {
    if (!sku || !sku.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `SELECT id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at
       FROM studio_material_variants
       WHERE variant_sku = $1
       LIMIT 1;`,
      [sku.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    const record = mapRowToMaterialVariant(result.rows[0]);
    await this.attachVariantAttributes([record], executor);
    return record;
  }

  public async findVariantsByMaterialId(
    materialId: string,
    activeOnly: boolean = false,
    client?: IDbClient
  ): Promise<IStudioV2MaterialVariantRecord[]> {
    if (!isValidEntityId(materialId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `SELECT id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at
       FROM studio_material_variants
       WHERE material_id = $1 ${activeOnly ? "AND is_active = true" : ""}
       ORDER BY variant_name ASC NULLS LAST;`,
      [materialId]
    );

    const records = result.rows.map(mapRowToMaterialVariant);
    await this.attachVariantAttributes(records, executor);
    return records;
  }

  /**
   * Batch variant fetch for many materials in two queries total
   * (one for variants, one for their EAV attributes) instead of two per
   * material. Returns a map keyed by material_id.
   */
  public async findVariantsByMaterialIds(
    materialIds: string[],
    activeOnly: boolean = false,
    client?: IDbClient
  ): Promise<Map<string, IStudioV2MaterialVariantRecord[]>> {
    const map = new Map<string, IStudioV2MaterialVariantRecord[]>();
    const ids = materialIds.filter((id) => isValidEntityId(id));
    if (ids.length === 0) return map;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `SELECT id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at
       FROM studio_material_variants
       WHERE material_id = ANY($1::uuid[]) ${activeOnly ? "AND is_active = true" : ""}
       ORDER BY variant_name ASC NULLS LAST;`,
      [ids]
    );

    const records = result.rows.map(mapRowToMaterialVariant);
    await this.attachVariantAttributes(records, executor);
    for (const record of records) {
      const list = map.get(record.materialId) ?? [];
      list.push(record);
      map.set(record.materialId, list);
    }
    return map;
  }

  /**
   * Distinct numeric variant sizes per material, sourced from the
   * `sizeMm`/`diameterMm`/`size` attributes in `studio_variant_attributes`.
   * Used by the admin materials page size filter.
   */
  public async findMaterialVariantSizes(
    client?: IDbClient
  ): Promise<Array<{ materialId: string; size: number }>> {
    const executor = this.getExecutor(client);
    const result = await executor.query<{ material_id: string; size: number | string }>(
      `SELECT DISTINCT v.material_id, a.attr_value_num AS size
       FROM studio_variant_attributes a
       JOIN studio_material_variants v ON v.id = a.variant_id
       WHERE a.attr_key IN ('sizeMm', 'diameterMm', 'size')
         AND a.attr_value_num IS NOT NULL;`,
      []
    );
    return result.rows.map((r) => ({ materialId: String(r.material_id), size: Number(r.size) }));
  }

  public async createVariant(
    data: Omit<IStudioV2MaterialVariantRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2MaterialVariantRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `INSERT INTO studio_material_variants (
         material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW()
       )
       RETURNING id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at;`,
      [
        data.materialId,
        data.variantSku,
        data.variantName,
        data.sellingRateModifier,
        data.lowStockThreshold ?? null,
        data.isActive,
        data.minCount ?? null,
        data.maxCount ?? null,
        data.linkToCustomization ?? true,
      ]
    );

    const record = mapRowToMaterialVariant(result.rows[0]);
    await syncVariantAttributes(executor, record.id, data.variantAttributes);
    await this.attachVariantAttributes([record], executor);
    return record;
  }

  public async updateVariant(
    id: string,
    data: Partial<Omit<IStudioV2MaterialVariantRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2MaterialVariantRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      materialId: "material_id",
      variantSku: "variant_sku",
      variantName: "variant_name",
      sellingRateModifier: "selling_rate_modifier",
      lowStockThreshold: "low_stock_threshold",
      isActive: "is_active",
      minCount: "min_count",
      maxCount: "max_count",
      linkToCustomization: "link_to_customization",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findVariantById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2MaterialVariantDbRow>(
      `UPDATE studio_material_variants
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, material_id, variant_sku, variant_name, selling_rate_modifier, low_stock_threshold, is_active, min_count, max_count, link_to_customization, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    const record = mapRowToMaterialVariant(result.rows[0]);
    if ("variantAttributes" in data) {
      await syncVariantAttributes(executor, id, data.variantAttributes);
    }
    await this.attachVariantAttributes([record], executor);
    return record;
  }

  // ============================================================================
  // Variant Inventory (Internal Use Only)
  // ============================================================================

  public async findInventoryByVariantId(
    variantId: string,
    unitId: string,
    client?: IDbClient
  ): Promise<IStudioV2VariantInventoryRecord | null> {
    if (!isValidEntityId(variantId) || !isValidEntityId(unitId)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2VariantInventoryDbRow>(
      `SELECT id, variant_id, unit_id, on_hand_quantity, reserved_quantity, last_restocked_at, created_at, updated_at
       FROM studio_variant_inventory
       WHERE variant_id = $1 AND unit_id = $2
       LIMIT 1;`,
      [variantId, unitId]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToVariantInventory(result.rows[0]);
  }

  public async findInventoryByVariantIdAllUnits(
    variantId: string,
    client?: IDbClient
  ): Promise<IStudioV2VariantInventoryRecord[]> {
    if (!isValidEntityId(variantId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2VariantInventoryDbRow>(
      `SELECT id, variant_id, unit_id, on_hand_quantity, reserved_quantity, last_restocked_at, created_at, updated_at
       FROM studio_variant_inventory
       WHERE variant_id = $1
       ORDER BY unit_id ASC;`,
      [variantId]
    );

    return result.rows.map(mapRowToVariantInventory);
  }

  /**
   * Retrieves available quantity (on_hand - reserved) for a variant in a specific unit.
   * Used for stock availability checks.
   */
  public async getAvailableQuantity(
    variantId: string,
    unitId: string,
    client?: IDbClient
  ): Promise<number> {
    const inventory = await this.findInventoryByVariantId(variantId, unitId, client);
    if (!inventory) return 0;
    return Math.max(0, inventory.onHandQuantity - inventory.reservedQuantity);
  }

  /**
   * Batch variant of getAvailableQuantity — one query for many variants in the
   * same stock unit. Returns a Map of variantId -> available qty (missing rows
   * are simply absent, i.e. zero stock).
   */
  public async findAvailableQuantities(
    variantIds: string[],
    unitId: string,
    client?: IDbClient
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    const ids = [...new Set(variantIds.filter(isValidEntityId))];
    if (ids.length === 0 || !isValidEntityId(unitId)) return result;

    const executor = this.getExecutor(client);
    const rows = await executor.query<{
      variant_id: string;
      on_hand_quantity: number | string;
      reserved_quantity: number | string;
    }>(
      `SELECT variant_id, on_hand_quantity, reserved_quantity
       FROM studio_variant_inventory
       WHERE variant_id = ANY($1) AND unit_id = $2;`,
      [ids, unitId]
    );
    for (const row of rows.rows) {
      result.set(
        String(row.variant_id),
        Math.max(0, Number(row.on_hand_quantity) - Number(row.reserved_quantity))
      );
    }
    return result;
  }

  public async deleteMaterial(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_materials WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deleteVariant(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_material_variants WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }
}
