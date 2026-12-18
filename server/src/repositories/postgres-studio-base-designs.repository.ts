/**
 * ============================================================================
 * PostgreSQL Studio Base Designs Repository (Phase 2B)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for the live schema tables:
 * - studio_base_designs
 * - studio_base_design_components
 *
 * Live schema notes (verified against Supabase):
 * - studio_base_designs uses `additional_base_charge` and nullable
 *   `base_price_override` (no `default_construction_method_id`/`base_price`).
 * - studio_base_design_components reference explicit `variant_id`,
 *   `required_quantity`, `unit_id` and `is_primary_method`.
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation accepting both 24-char hex MongoDB ObjectIds and 36-char UUIDs.
 * 3. Dual identifier compatibility (`id` and `_id`) on all mapped entities.
 * 4. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2BaseDesignDbRow,
  IStudioV2BaseDesignRecord,
  IStudioV2BaseDesignComponentDbRow,
  IStudioV2BaseDesignComponentRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

const BASE_DESIGN_COLUMNS =
  "id, design_code, design_name, description, category_id, subcategory_id, additional_base_charge, base_price_override, base_charge, layout_type, metal_finish, closure_config, assembly_structure, is_active, created_at, updated_at";

// ---------------------------------------------------------------------------
// Assembly config normalization (migration 028)
// ---------------------------------------------------------------------------
// Scalar fields live in typed columns; the node/edge graph stays in the
// `assembly_structure` JSONB column (migration 028), which is now the single
// source of truth for base design assembly settings.

function assemblyConfigToColumns(cfg: any): {
  layout_type: any;
  metal_finish: any;
  closure_config: any;
  assembly_structure: any;
} {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  return {
    layout_type: c.layoutType ?? null,
    metal_finish: c.metalFinish ?? null,
    closure_config: c.closureConfig ?? null,
    assembly_structure: c.assemblyStructure ?? null,
  };
}

function buildBaseDesignAssemblyConfig(row: IStudioV2BaseDesignDbRow): Record<string, any> | null {
  const hasAny =
    row.layout_type != null || row.metal_finish != null || row.closure_config != null ||
    row.assembly_structure != null;
  if (!hasAny) return null;

  return {
    layoutType: row.layout_type ?? null,
    metalFinish: row.metal_finish ?? null,
    closureConfig: row.closure_config ?? null,
    assemblyStructure: row.assembly_structure ?? null,
  };
}

const BASE_COMPONENT_COLUMNS =
  "id, base_design_id, category_id, construction_method_id, variant_id, required_quantity, unit_id, is_primary_method, position_order, created_at, updated_at";

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToBaseDesign(row: IStudioV2BaseDesignDbRow): IStudioV2BaseDesignRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    designCode: String(row.design_code),
    designName: String(row.design_name),
    description: row.description ?? null,
    categoryId: row.category_id ?? null,
    subcategoryId: row.subcategory_id ?? null,
    additionalBaseCharge: Number(row.additional_base_charge ?? 0),
    assemblyConfig: buildBaseDesignAssemblyConfig(row),
    basePriceOverride: row.base_price_override === null || row.base_price_override === undefined
      ? null
      : Number(row.base_price_override),
    baseCharge: row.base_charge === null || row.base_charge === undefined
      ? null
      : Number(row.base_charge),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToBaseDesignComponent(row: IStudioV2BaseDesignComponentDbRow): IStudioV2BaseDesignComponentRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    baseDesignId: String(row.base_design_id),
    // category_id is authoritative (migration 037); construction_method_id is
    // the deprecated pre-037 column kept as a fallback for unmigrated rows.
    categoryId: String(row.category_id ?? row.construction_method_id ?? ""),
    constructionMethodId: String(row.category_id ?? row.construction_method_id ?? ""),
    variantId: String(row.variant_id),
    materialId: row.material_id ?? null,
    requiredQuantity: Number(row.required_quantity ?? 1),
    unitId: String(row.unit_id),
    isPrimaryMethod: Boolean(row.is_primary_method),
    positionOrder: Number(row.position_order ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioBaseDesignsRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Base Designs
  // ============================================================================

  public async findBaseDesignById(id: string, client?: IDbClient): Promise<IStudioV2BaseDesignRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2BaseDesignDbRow>(
      `SELECT ${BASE_DESIGN_COLUMNS}
       FROM studio_base_designs
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesign(result.rows[0]);
  }

  public async findBaseDesignByCode(code: string, client?: IDbClient): Promise<IStudioV2BaseDesignRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2BaseDesignDbRow>(
      `SELECT ${BASE_DESIGN_COLUMNS}
       FROM studio_base_designs
       WHERE design_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesign(result.rows[0]);
  }

  /**
   * Lists base designs. `categoryId` filters designs that have at least one
   * recipe component linked to the given studio category.
   */
  public async findAllBaseDesigns(
    filters: { categoryId?: string; constructionMethodId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const categoryFilter = filters.categoryId ?? filters.constructionMethodId;
    if (categoryFilter) {
      conditions.push(
        `id IN (SELECT DISTINCT base_design_id FROM studio_base_design_components WHERE COALESCE(category_id, construction_method_id) = $${paramIndex++})`
      );
      params.push(categoryFilter);
    }

    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2BaseDesignDbRow>(
      `SELECT ${BASE_DESIGN_COLUMNS}
       FROM studio_base_designs
       ${whereClause}
       ORDER BY design_name ASC;`,
      params
    );

    return result.rows.map(mapRowToBaseDesign);
  }

  public async createBaseDesign(
    data: Omit<IStudioV2BaseDesignRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignRecord> {
    const executor = this.getExecutor(client);
    const cfgCols = assemblyConfigToColumns(data.assemblyConfig);

    const result = await executor.query<IStudioV2BaseDesignDbRow>(
      `INSERT INTO studio_base_designs (
         design_code, design_name, description, category_id, subcategory_id, additional_base_charge, base_price_override, base_charge, layout_type, metal_finish, closure_config, assembly_structure, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW()
       )
       RETURNING ${BASE_DESIGN_COLUMNS};`,
      [
        data.designCode,
        data.designName,
        data.description,
        data.categoryId ?? null,
        data.subcategoryId ?? null,
        data.additionalBaseCharge,
        data.basePriceOverride,
        data.baseCharge ?? null,
        cfgCols.layout_type,
        cfgCols.metal_finish,
        cfgCols.closure_config,
        cfgCols.assembly_structure,
        data.isActive,
      ]
    );

    return mapRowToBaseDesign(result.rows[0]);
  }

  public async updateBaseDesign(
    id: string,
    data: Partial<Omit<IStudioV2BaseDesignRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      designCode: "design_code",
      designName: "design_name",
      description: "description",
      categoryId: "category_id",
      subcategoryId: "subcategory_id",
      additionalBaseCharge: "additional_base_charge",
      basePriceOverride: "base_price_override",
      baseCharge: "base_charge",
      isActive: "is_active",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    // Decompose assemblyConfig into typed columns + structure (migration 028).
    if ("assemblyConfig" in data) {
      const cfgCols = assemblyConfigToColumns(data.assemblyConfig);
      for (const [col, val] of Object.entries(cfgCols)) {
        setClauses.push(`${col} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findBaseDesignById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2BaseDesignDbRow>(
      `UPDATE studio_base_designs
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING ${BASE_DESIGN_COLUMNS};`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesign(result.rows[0]);
  }

  // ============================================================================
  // Base Design Components (fixed construction recipe)
  // ============================================================================

  public async findBaseDesignComponentById(id: string, client?: IDbClient): Promise<IStudioV2BaseDesignComponentRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2BaseDesignComponentDbRow>(
      `SELECT ${BASE_COMPONENT_COLUMNS}
       FROM studio_base_design_components
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesignComponent(result.rows[0]);
  }

  public async findComponentsByBaseDesignId(
    baseDesignId: string,
    categoryId?: string,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignComponentRecord[]> {
    if (!isValidEntityId(baseDesignId)) return [];

    const executor = this.getExecutor(client);
    const conditions: string[] = ["c.base_design_id = $1"];
    const params: any[] = [baseDesignId];
    let paramIndex = 2;

    if (categoryId) {
      conditions.push(`COALESCE(c.category_id, c.construction_method_id) = $${paramIndex++}`);
      params.push(categoryId);
    }

    const result = await executor.query<IStudioV2BaseDesignComponentDbRow>(
      `SELECT c.id, c.base_design_id, c.category_id, c.construction_method_id, c.variant_id, c.required_quantity, c.unit_id, c.is_primary_method, c.position_order, c.created_at, c.updated_at, v.material_id
       FROM studio_base_design_components c
       LEFT JOIN studio_material_variants v ON v.id = c.variant_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY c.position_order ASC;`,
      params
    );

    return result.rows.map(mapRowToBaseDesignComponent);
  }

  /** Returns the single primary construction method component, if any. */
  public async findPrimaryMethodComponent(
    baseDesignId: string,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignComponentRecord | null> {
    if (!isValidEntityId(baseDesignId)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2BaseDesignComponentDbRow>(
      `SELECT ${BASE_COMPONENT_COLUMNS}
       FROM studio_base_design_components
       WHERE base_design_id = $1 AND is_primary_method = true
       ORDER BY position_order ASC
       LIMIT 1;`,
      [baseDesignId]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesignComponent(result.rows[0]);
  }

  public async createBaseDesignComponent(
    data: Omit<IStudioV2BaseDesignComponentRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignComponentRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2BaseDesignComponentDbRow>(
      `INSERT INTO studio_base_design_components (
         base_design_id, category_id, variant_id, required_quantity, unit_id, is_primary_method, position_order, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, NOW(), NOW()
       )
       RETURNING ${BASE_COMPONENT_COLUMNS};`,
      [
        data.baseDesignId,
        data.categoryId ?? data.constructionMethodId ?? null,
        data.variantId,
        data.requiredQuantity,
        data.unitId,
        data.isPrimaryMethod,
        data.positionOrder,
      ]
    );

    return mapRowToBaseDesignComponent(result.rows[0]);
  }

  public async updateBaseDesignComponent(
    id: string,
    data: Partial<Omit<IStudioV2BaseDesignComponentRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2BaseDesignComponentRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      baseDesignId: "base_design_id",
      categoryId: "category_id",
      variantId: "variant_id",
      requiredQuantity: "required_quantity",
      unitId: "unit_id",
      isPrimaryMethod: "is_primary_method",
      positionOrder: "position_order",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findBaseDesignComponentById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2BaseDesignComponentDbRow>(
      `UPDATE studio_base_design_components
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING ${BASE_COMPONENT_COLUMNS};`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToBaseDesignComponent(result.rows[0]);
  }

  public async deleteBaseDesignComponent(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_base_design_components WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deleteBaseDesign(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    // Production FKs are ON DELETE RESTRICT — remove dependents explicitly.
    // customer_designs keeps history: unlink rather than delete.
    await executor.query(
      `DELETE FROM studio_base_design_components WHERE base_design_id = $1;`,
      [id]
    );
    await executor.query(
      `DELETE FROM studio_design_media WHERE base_design_id = $1;`,
      [id]
    );
    await executor.query(
      `UPDATE studio_customer_designs SET base_design_id = NULL WHERE base_design_id = $1;`,
      [id]
    );
    const result = await executor.query(
      `DELETE FROM studio_base_designs WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }
}
