/**
 * ============================================================================
 * PostgreSQL Studio Compatibility Repository (Phase 2B - Task 2.6)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 015 tables:
 * - studio_compatibility_rules
 * - studio_compatibility_rule_materials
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
  IStudioV2CompatibilityRuleDbRow,
  IStudioV2CompatibilityRuleRecord,
  IStudioV2CompatibilityRuleMaterialDbRow,
  IStudioV2CompatibilityRuleMaterialRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToCompatibilityRule(row: IStudioV2CompatibilityRuleDbRow): IStudioV2CompatibilityRuleRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    ruleCode: String(row.rule_code),
    ruleName: String(row.rule_name),
    description: row.description ?? null,
    behaviorId: String(row.behavior_id),
    priority: Number(row.priority),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToCompatibilityRuleMaterial(row: IStudioV2CompatibilityRuleMaterialDbRow): IStudioV2CompatibilityRuleMaterialRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    compatibilityRuleId: String(row.compatibility_rule_id),
    materialId: String(row.material_id),
    materialGroup: row.material_group ?? null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioCompatibilityRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Compatibility Rules
  // ============================================================================

  public async findCompatibilityRuleById(id: string, client?: IDbClient): Promise<IStudioV2CompatibilityRuleRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at
       FROM studio_compatibility_rules
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCompatibilityRule(result.rows[0]);
  }

  public async findCompatibilityRuleByCode(code: string, client?: IDbClient): Promise<IStudioV2CompatibilityRuleRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at
       FROM studio_compatibility_rules
       WHERE rule_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCompatibilityRule(result.rows[0]);
  }

  public async findAllCompatibilityRules(
    filters: { behaviorId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2CompatibilityRuleRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.behaviorId) {
      conditions.push(`behavior_id = $${paramIndex++}`);
      params.push(filters.behaviorId);
    }

    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2CompatibilityRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at
       FROM studio_compatibility_rules
       ${whereClause}
       ORDER BY priority DESC, rule_name ASC;`,
      params
    );

    return result.rows.map(mapRowToCompatibilityRule);
  }

  public async createCompatibilityRule(
    data: Omit<IStudioV2CompatibilityRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2CompatibilityRuleRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2CompatibilityRuleDbRow>(
      `INSERT INTO studio_compatibility_rules (
         rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, NOW(), NOW()
       )
       RETURNING id, rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at;`,
      [
        data.ruleCode,
        data.ruleName,
        data.description,
        data.behaviorId,
        data.priority,
        data.isActive,
      ]
    );

    return mapRowToCompatibilityRule(result.rows[0]);
  }

  public async updateCompatibilityRule(
    id: string,
    data: Partial<Omit<IStudioV2CompatibilityRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2CompatibilityRuleRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      ruleCode: "rule_code",
      ruleName: "rule_name",
      description: "description",
      behaviorId: "behavior_id",
      priority: "priority",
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
      return this.findCompatibilityRuleById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2CompatibilityRuleDbRow>(
      `UPDATE studio_compatibility_rules
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, rule_code, rule_name, description, behavior_id, priority, is_active, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCompatibilityRule(result.rows[0]);
  }

  // ============================================================================
  // Compatibility Rule Materials
  // ============================================================================

  public async findMaterialsByRuleId(
    compatibilityRuleId: string,
    client?: IDbClient
  ): Promise<IStudioV2CompatibilityRuleMaterialRecord[]> {
    if (!isValidEntityId(compatibilityRuleId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleMaterialDbRow>(
      `SELECT id, compatibility_rule_id, material_id, material_group, created_at, updated_at
       FROM studio_compatibility_rule_materials
       WHERE compatibility_rule_id = $1
       ORDER BY material_group ASC NULLS LAST;`,
      [compatibilityRuleId]
    );

    return result.rows.map(mapRowToCompatibilityRuleMaterial);
  }

  public async createCompatibilityRuleMaterial(
    data: Omit<IStudioV2CompatibilityRuleMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2CompatibilityRuleMaterialRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2CompatibilityRuleMaterialDbRow>(
      `INSERT INTO studio_compatibility_rule_materials (
         compatibility_rule_id, material_id, material_group, created_at, updated_at
       ) VALUES (
         $1, $2, $3, NOW(), NOW()
       )
       RETURNING id, compatibility_rule_id, material_id, material_group, created_at, updated_at;`,
      [
        data.compatibilityRuleId,
        data.materialId,
        data.materialGroup,
      ]
    );

    return mapRowToCompatibilityRuleMaterial(result.rows[0]);
  }

  public async deleteCompatibilityRuleMaterial(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_compatibility_rule_materials WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deleteCompatibilityRule(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    // Production FK is ON DELETE RESTRICT — remove material links first.
    await executor.query(
      `DELETE FROM studio_compatibility_rule_materials WHERE compatibility_rule_id = $1;`,
      [id]
    );
    const result = await executor.query(
      `DELETE FROM studio_compatibility_rules WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }
}
