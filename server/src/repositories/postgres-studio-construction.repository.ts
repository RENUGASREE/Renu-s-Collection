/**
 * ============================================================================
 * PostgreSQL Studio Construction Repository (Phase 2B - Task 2.3)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 012 tables:
 * - studio_construction_methods
 * - studio_construction_materials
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
  IStudioV2ConstructionMethodDbRow,
  IStudioV2ConstructionMethodRecord,
  IStudioV2ConstructionMaterialDbRow,
  IStudioV2ConstructionMaterialRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Row Mapping Functions
// ============================================================================

// ---------------------------------------------------------------------------
// Assembly config normalization (migration 028)
// ---------------------------------------------------------------------------
// `assembly_config` JSONB is mirrored into typed columns. Reads merge the
// columns with the legacy JSONB (columns win per-key); writes update both.

const CONSTRUCTION_METHOD_EXTRA_COLUMNS = `
  layout_type, closure_config, default_metal_finish, end_loops_inside_coil,
  allowed_metal_finishes, left_extension_enabled, left_extension_length_mm,
  right_extension_enabled, right_extension_length_mm
`;

const CONSTRUCTION_METHOD_ALL_COLUMNS = `id, method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at`;

function toNumberOrNull(v: any): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Extracts typed column values from an assemblyConfig object. */
function assemblyConfigToColumns(cfg: any): Record<string, any> {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  const left = c.leftExtension && typeof c.leftExtension === "object" ? c.leftExtension : {};
  const right = c.rightExtension && typeof c.rightExtension === "object" ? c.rightExtension : {};
  return {
    layout_type: c.layoutType ?? null,
    closure_config: c.closureConfig ?? null,
    default_metal_finish: c.defaultMetalFinish ?? null,
    end_loops_inside_coil: c.endLoopsInsideCoil ?? null,
    allowed_metal_finishes: Array.isArray(c.allowedMetalFinishes) ? c.allowedMetalFinishes : null,
    left_extension_enabled: left.enabled ?? null,
    left_extension_length_mm: toNumberOrNull(left.lengthMm),
    right_extension_enabled: right.enabled ?? null,
    right_extension_length_mm: toNumberOrNull(right.lengthMm),
  };
}

/** Rebuilds the assemblyConfig API object from columns + legacy JSONB fallback. */
function buildAssemblyConfig(row: IStudioV2ConstructionMethodDbRow): Record<string, any> | null {
  const legacy = (row.assembly_config as Record<string, any> | null) ?? null;
  const hasAny =
    row.layout_type != null || row.closure_config != null || row.default_metal_finish != null ||
    row.end_loops_inside_coil != null || row.allowed_metal_finishes != null ||
    row.left_extension_enabled != null || row.left_extension_length_mm != null ||
    row.right_extension_enabled != null || row.right_extension_length_mm != null;
  if (!hasAny) return legacy;

  const leg = legacy ?? {};
  const legLeft = (leg.leftExtension ?? {}) as any;
  const legRight = (leg.rightExtension ?? {}) as any;
  return {
    layoutType: row.layout_type ?? leg.layoutType ?? null,
    closureConfig: row.closure_config ?? leg.closureConfig ?? null,
    defaultMetalFinish: row.default_metal_finish ?? leg.defaultMetalFinish ?? null,
    endLoopsInsideCoil: row.end_loops_inside_coil ?? leg.endLoopsInsideCoil ?? false,
    allowedMetalFinishes: row.allowed_metal_finishes ?? leg.allowedMetalFinishes ?? [],
    leftExtension: {
      enabled: row.left_extension_enabled ?? legLeft.enabled ?? false,
      lengthMm: toNumberOrNull(row.left_extension_length_mm) ?? legLeft.lengthMm ?? 30,
    },
    rightExtension: {
      enabled: row.right_extension_enabled ?? legRight.enabled ?? false,
      lengthMm: toNumberOrNull(row.right_extension_length_mm) ?? legRight.lengthMm ?? 30,
    },
  };
}

export function mapRowToConstructionMethod(row: IStudioV2ConstructionMethodDbRow): IStudioV2ConstructionMethodRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    methodCode: String(row.method_code),
    methodName: String(row.method_name),
    description: row.description ?? null,
    componentRoleId: String(row.component_role_id),
    internalLabourCost: Number(row.internal_labour_cost),
    assemblyConfig: buildAssemblyConfig(row),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToConstructionMaterial(row: IStudioV2ConstructionMaterialDbRow): IStudioV2ConstructionMaterialRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    constructionMethodId: String(row.construction_method_id),
    materialId: String(row.material_id),
    requiredQuantity: Number(row.required_quantity),
    unitId: String(row.unit_id),
    isOptional: Boolean(row.is_optional),
    positionOrder: Number(row.position_order ?? 0),
    selectionPolicy: (row.selection_policy === "seller_random" ? "seller_random" : "customer_selects"),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioConstructionRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Construction Methods
  // ============================================================================

  public async findMethodById(id: string, client?: IDbClient): Promise<IStudioV2ConstructionMethodRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ConstructionMethodDbRow>(
      `SELECT id, method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at
       FROM studio_construction_methods
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToConstructionMethod(result.rows[0]);
  }

  public async findMethodByCode(code: string, client?: IDbClient): Promise<IStudioV2ConstructionMethodRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ConstructionMethodDbRow>(
      `SELECT id, method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at
       FROM studio_construction_methods
       WHERE method_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToConstructionMethod(result.rows[0]);
  }

  public async findAllMethods(
    filters: { componentRoleId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMethodRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.componentRoleId) {
      conditions.push(`component_role_id = $${paramIndex++}`);
      params.push(filters.componentRoleId);
    }

    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2ConstructionMethodDbRow>(
      `SELECT id, method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at
       FROM studio_construction_methods
       ${whereClause}
       ORDER BY method_name ASC;`,
      params
    );

    return result.rows.map(mapRowToConstructionMethod);
  }

  public async createMethod(
    data: Omit<IStudioV2ConstructionMethodRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMethodRecord> {
    const executor = this.getExecutor(client);
    const cfgCols = assemblyConfigToColumns(data.assemblyConfig);

    const result = await executor.query<IStudioV2ConstructionMethodDbRow>(
      `INSERT INTO studio_construction_methods (
         method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW()
       )
       RETURNING ${CONSTRUCTION_METHOD_ALL_COLUMNS};`,
      [
        data.methodCode,
        data.methodName,
        data.description,
        data.componentRoleId,
        data.internalLabourCost,
        data.assemblyConfig ?? null,
        cfgCols.layout_type,
        cfgCols.closure_config,
        cfgCols.default_metal_finish,
        cfgCols.end_loops_inside_coil,
        cfgCols.allowed_metal_finishes,
        cfgCols.left_extension_enabled,
        cfgCols.left_extension_length_mm,
        cfgCols.right_extension_enabled,
        cfgCols.right_extension_length_mm,
        data.isActive,
      ]
    );

    return mapRowToConstructionMethod(result.rows[0]);
  }

  public async updateMethod(
    id: string,
    data: Partial<Omit<IStudioV2ConstructionMethodRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMethodRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      methodCode: "method_code",
      methodName: "method_name",
      description: "description",
      componentRoleId: "component_role_id",
      internalLabourCost: "internal_labour_cost",
      assemblyConfig: "assembly_config",
      isActive: "is_active",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    // Mirror assemblyConfig JSONB into typed columns (migration 028).
    if ("assemblyConfig" in data) {
      const cfgCols = assemblyConfigToColumns(data.assemblyConfig);
      for (const [col, val] of Object.entries(cfgCols)) {
        setClauses.push(`${col} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findMethodById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2ConstructionMethodDbRow>(
      `UPDATE studio_construction_methods
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, method_code, method_name, description, component_role_id, internal_labour_cost, assembly_config, ${CONSTRUCTION_METHOD_EXTRA_COLUMNS}, is_active, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToConstructionMethod(result.rows[0]);
  }

  // ============================================================================
  // Construction Materials
  // ============================================================================

  public async findConstructionMaterialById(id: string, client?: IDbClient): Promise<IStudioV2ConstructionMaterialRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ConstructionMaterialDbRow>(
      `SELECT id, construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at
       FROM studio_construction_materials
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToConstructionMaterial(result.rows[0]);
  }

  public async findMaterialsByMethodId(
    constructionMethodId: string,
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMaterialRecord[]> {
    if (!isValidEntityId(constructionMethodId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ConstructionMaterialDbRow>(
      `SELECT id, construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at
       FROM studio_construction_materials
       WHERE construction_method_id = $1
       ORDER BY position_order ASC;`,
      [constructionMethodId]
    );

    return result.rows.map(mapRowToConstructionMaterial);
  }

  public async createConstructionMaterial(
    data: Omit<IStudioV2ConstructionMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMaterialRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2ConstructionMaterialDbRow>(
      `INSERT INTO studio_construction_materials (
         construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, NOW(), NOW()
       )
       RETURNING id, construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at;`,
      [
        data.constructionMethodId,
        data.materialId,
        data.requiredQuantity,
        data.unitId,
        data.isOptional,
        data.positionOrder,
        data.selectionPolicy ?? "customer_selects",
      ]
    );

    return mapRowToConstructionMaterial(result.rows[0]);
  }

  public async updateConstructionMaterial(
    id: string,
    data: Partial<Omit<IStudioV2ConstructionMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2ConstructionMaterialRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      constructionMethodId: "construction_method_id",
      materialId: "material_id",
      requiredQuantity: "required_quantity",
      unitId: "unit_id",
      isOptional: "is_optional",
      positionOrder: "position_order",
      selectionPolicy: "selection_policy",
    };

    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data) {
        const val = (data as any)[propKey];
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(val === undefined ? null : val);
      }
    }

    if (setClauses.length === 0) {
      return this.findConstructionMaterialById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2ConstructionMaterialDbRow>(
      `UPDATE studio_construction_materials
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, construction_method_id, material_id, required_quantity, unit_id, is_optional, position_order, selection_policy, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToConstructionMaterial(result.rows[0]);
  }

  public async deleteConstructionMaterial(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_construction_materials WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deleteConstructionMethod(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_construction_methods WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }
}
