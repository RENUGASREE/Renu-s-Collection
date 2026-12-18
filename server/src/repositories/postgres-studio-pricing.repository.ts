/**
 * ============================================================================
 * PostgreSQL Studio Pricing Repository (Phase 2B - Task 2.5)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 014 tables:
 * - studio_pricing_rules
 * - studio_pricing_rule_conditions
 * - studio_pricing_charges
 * - studio_pricing_rule_charges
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
  IStudioV2PricingRuleDbRow,
  IStudioV2PricingRuleRecord,
  IStudioV2PricingRuleConditionDbRow,
  IStudioV2PricingRuleConditionRecord,
  IStudioV2PricingChargeDbRow,
  IStudioV2PricingChargeRecord,
  IStudioV2PricingRuleChargeDbRow,
  IStudioV2PricingRuleChargeRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToPricingRule(row: IStudioV2PricingRuleDbRow): IStudioV2PricingRuleRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    ruleCode: String(row.rule_code),
    ruleName: String(row.rule_name),
    description: row.description ?? null,
    behaviorId: String(row.behavior_id),
    scopeTypeId: String(row.scope_type_id),
    priority: Number(row.priority),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Condition value normalization (migration 028)
// ---------------------------------------------------------------------------
// `condition_value` JSONB was migrated into typed columns
// (condition_min / condition_key / condition_operand) on
// `studio_pricing_rule_conditions` (migration 028), which are now the single
// source of truth for pricing rule conditions.

const PRICING_CONDITION_EXTRA_COLUMNS = `condition_min, condition_key, condition_operand`;

function conditionValueToColumns(cv: any): {
  condition_min: number | null;
  condition_key: string | null;
  condition_operand: string | null;
} {
  const empty = { condition_min: null, condition_key: null, condition_operand: null };
  if (cv === null || cv === undefined) return empty;
  if (typeof cv === "number") {
    return { ...empty, condition_min: Number.isFinite(cv) ? cv : null };
  }
  if (typeof cv === "string") {
    return { ...empty, condition_operand: cv };
  }
  if (typeof cv === "object") {
    const min = typeof cv.min === "number" ? cv.min : null;
    const key = typeof cv.key === "string" && cv.key ? cv.key
      : typeof cv.attribute === "string" && cv.attribute ? cv.attribute : null;
    let operand: string | null = null;
    if (cv.value !== undefined && cv.value !== null) operand = String(cv.value);
    else if (cv.prefix !== undefined && cv.prefix !== null) operand = String(cv.prefix);
    else if (!min && !key) operand = JSON.stringify(cv);
    return { condition_min: min, condition_key: key, condition_operand: operand };
  }
  return empty;
}

function buildConditionValue(row: IStudioV2PricingRuleConditionDbRow): any {
  const hasAny =
    row.condition_min !== undefined && row.condition_min !== null ||
    (row.condition_key !== undefined && row.condition_key !== null && row.condition_key !== "") ||
    (row.condition_operand !== undefined && row.condition_operand !== null && row.condition_operand !== "");
  if (!hasAny) return {};

  const out: any = {};
  if (row.condition_min !== null && row.condition_min !== undefined) {
    out.min = Number(row.condition_min);
  }
  if (row.condition_key) {
    out.key = row.condition_key;
    out.attribute = row.condition_key;
  }
  if (row.condition_operand !== null && row.condition_operand !== undefined && row.condition_operand !== "") {
    out.value = row.condition_operand;
  }
  return out;
}

export function mapRowToPricingRuleCondition(row: IStudioV2PricingRuleConditionDbRow): IStudioV2PricingRuleConditionRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    pricingRuleId: String(row.pricing_rule_id),
    materialId: row.material_id ?? null,
    conditionType: String(row.condition_type),
    conditionValue: buildConditionValue(row),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToPricingCharge(row: IStudioV2PricingChargeDbRow): IStudioV2PricingChargeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    chargeCode: String(row.charge_code),
    chargeName: String(row.charge_name),
    description: row.description ?? null,
    behaviorId: String(row.behavior_id),
    chargeValue: Number(row.charge_value),
    isTaxable: Boolean(row.is_taxable),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToPricingRuleCharge(row: IStudioV2PricingRuleChargeDbRow): IStudioV2PricingRuleChargeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    pricingRuleId: String(row.pricing_rule_id),
    chargeId: String(row.charge_id),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioPricingRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Pricing Rules
  // ============================================================================

  public async findPricingRuleById(id: string, client?: IDbClient): Promise<IStudioV2PricingRuleRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at
       FROM studio_pricing_rules
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingRule(result.rows[0]);
  }

  public async findPricingRuleByCode(code: string, client?: IDbClient): Promise<IStudioV2PricingRuleRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at
       FROM studio_pricing_rules
       WHERE rule_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingRule(result.rows[0]);
  }

  public async findAllPricingRules(
    filters: { behaviorId?: string; scopeTypeId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleRecord[]> {
    const executor = this.getExecutor(client);
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.behaviorId) {
      conditions.push(`behavior_id = $${paramIndex++}`);
      params.push(filters.behaviorId);
    }

    if (filters.scopeTypeId) {
      conditions.push(`scope_type_id = $${paramIndex++}`);
      params.push(filters.scopeTypeId);
    }

    if (filters.activeOnly !== undefined) {
      conditions.push(`is_active = $${paramIndex++}`);
      params.push(filters.activeOnly);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await executor.query<IStudioV2PricingRuleDbRow>(
      `SELECT id, rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at
       FROM studio_pricing_rules
       ${whereClause}
       ORDER BY priority DESC, rule_name ASC;`,
      params
    );

    return result.rows.map(mapRowToPricingRule);
  }

  public async createPricingRule(
    data: Omit<IStudioV2PricingRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2PricingRuleDbRow>(
      `INSERT INTO studio_pricing_rules (
         rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, NOW(), NOW()
       )
       RETURNING id, rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at;`,
      [
        data.ruleCode,
        data.ruleName,
        data.description,
        data.behaviorId,
        data.scopeTypeId,
        data.priority,
        data.isActive,
      ]
    );

    return mapRowToPricingRule(result.rows[0]);
  }

  public async updatePricingRule(
    id: string,
    data: Partial<Omit<IStudioV2PricingRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleRecord | null> {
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
      scopeTypeId: "scope_type_id",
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
      return this.findPricingRuleById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2PricingRuleDbRow>(
      `UPDATE studio_pricing_rules
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, rule_code, rule_name, description, behavior_id, scope_type_id, priority, is_active, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingRule(result.rows[0]);
  }

  // ============================================================================
  // Pricing Rule Conditions
  // ============================================================================

  public async findConditionsByRuleId(
    pricingRuleId: string,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleConditionRecord[]> {
    if (!isValidEntityId(pricingRuleId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleConditionDbRow>(
      `SELECT id, pricing_rule_id, material_id, condition_type, ${PRICING_CONDITION_EXTRA_COLUMNS}, created_at, updated_at
       FROM studio_pricing_rule_conditions
       WHERE pricing_rule_id = $1
       ORDER BY created_at ASC;`,
      [pricingRuleId]
    );

    return result.rows.map(mapRowToPricingRuleCondition);
  }

  /** Batch fetch conditions for multiple pricing rule IDs in a single query. */
  public async findConditionsByRuleIds(
    pricingRuleIds: string[],
    client?: IDbClient
  ): Promise<Map<string, IStudioV2PricingRuleConditionRecord[]>> {
    const map = new Map<string, IStudioV2PricingRuleConditionRecord[]>();
    const validIds = pricingRuleIds.filter((id) => isValidEntityId(id));
    if (validIds.length === 0) return map;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleConditionDbRow>(
      `SELECT id, pricing_rule_id, material_id, condition_type, ${PRICING_CONDITION_EXTRA_COLUMNS}, created_at, updated_at
       FROM studio_pricing_rule_conditions
       WHERE pricing_rule_id = ANY($1)
       ORDER BY created_at ASC;`,
      [validIds]
    );
    for (const row of result.rows) {
      const rec = mapRowToPricingRuleCondition(row);
      const list = map.get(rec.pricingRuleId) ?? [];
      list.push(rec);
      map.set(rec.pricingRuleId, list);
    }
    return map;
  }

  public async createPricingRuleCondition(
    data: Omit<IStudioV2PricingRuleConditionRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleConditionRecord> {
    const executor = this.getExecutor(client);
    const condCols = conditionValueToColumns(data.conditionValue);

    const result = await executor.query<IStudioV2PricingRuleConditionDbRow>(
      `INSERT INTO studio_pricing_rule_conditions (
         pricing_rule_id, material_id, condition_type, condition_min, condition_key, condition_operand, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, NOW(), NOW()
       )
       RETURNING id, pricing_rule_id, material_id, condition_type, ${PRICING_CONDITION_EXTRA_COLUMNS}, created_at, updated_at;`,
      [
        data.pricingRuleId,
        data.materialId,
        data.conditionType,
        condCols.condition_min,
        condCols.condition_key,
        condCols.condition_operand,
      ]
    );

    return mapRowToPricingRuleCondition(result.rows[0]);
  }

  public async deletePricingRuleCondition(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_pricing_rule_conditions WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  // ============================================================================
  // Pricing Charges
  // ============================================================================

  public async findPricingChargeById(id: string, client?: IDbClient): Promise<IStudioV2PricingChargeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingChargeDbRow>(
      `SELECT id, charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at
       FROM studio_pricing_charges
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingCharge(result.rows[0]);
  }

  public async findPricingChargeByCode(code: string, client?: IDbClient): Promise<IStudioV2PricingChargeRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingChargeDbRow>(
      `SELECT id, charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at
       FROM studio_pricing_charges
       WHERE charge_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingCharge(result.rows[0]);
  }

  public async findAllPricingCharges(
    filters: { behaviorId?: string; activeOnly?: boolean } = {},
    client?: IDbClient
  ): Promise<IStudioV2PricingChargeRecord[]> {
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

    const result = await executor.query<IStudioV2PricingChargeDbRow>(
      `SELECT id, charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at
       FROM studio_pricing_charges
       ${whereClause}
       ORDER BY charge_name ASC;`,
      params
    );

    return result.rows.map(mapRowToPricingCharge);
  }

  public async createPricingCharge(
    data: Omit<IStudioV2PricingChargeRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2PricingChargeRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2PricingChargeDbRow>(
      `INSERT INTO studio_pricing_charges (
         charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, NOW(), NOW()
       )
       RETURNING id, charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at;`,
      [
        data.chargeCode,
        data.chargeName,
        data.description,
        data.behaviorId,
        data.chargeValue,
        data.isTaxable,
        data.isActive,
      ]
    );

    return mapRowToPricingCharge(result.rows[0]);
  }

  public async updatePricingCharge(
    id: string,
    data: Partial<Omit<IStudioV2PricingChargeRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
    client?: IDbClient
  ): Promise<IStudioV2PricingChargeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    const fieldMap: Record<string, string> = {
      chargeCode: "charge_code",
      chargeName: "charge_name",
      description: "description",
      behaviorId: "behavior_id",
      chargeValue: "charge_value",
      isTaxable: "is_taxable",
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
      return this.findPricingChargeById(id, client);
    }

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await executor.query<IStudioV2PricingChargeDbRow>(
      `UPDATE studio_pricing_charges
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, charge_code, charge_name, description, behavior_id, charge_value, is_taxable, is_active, created_at, updated_at;`,
      params
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingCharge(result.rows[0]);
  }

  // ============================================================================
  // Pricing Rule Charges (Link Table)
  // ============================================================================

  public async findChargesByRuleId(
    pricingRuleId: string,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleChargeRecord[]> {
    if (!isValidEntityId(pricingRuleId)) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleChargeDbRow>(
      `SELECT id, pricing_rule_id, charge_id, created_at, updated_at
       FROM studio_pricing_rule_charges
       WHERE pricing_rule_id = $1
       ORDER BY created_at ASC;`,
      [pricingRuleId]
    );

    return result.rows.map(mapRowToPricingRuleCharge);
  }

  /** Batch fetch charge links for multiple pricing rule IDs in a single query. */
  public async findChargesByRuleIds(
    pricingRuleIds: string[],
    client?: IDbClient
  ): Promise<Map<string, IStudioV2PricingRuleChargeRecord[]>> {
    const map = new Map<string, IStudioV2PricingRuleChargeRecord[]>();
    const validIds = pricingRuleIds.filter((id) => isValidEntityId(id));
    if (validIds.length === 0) return map;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleChargeDbRow>(
      `SELECT id, pricing_rule_id, charge_id, created_at, updated_at
       FROM studio_pricing_rule_charges
       WHERE pricing_rule_id = ANY($1)
       ORDER BY created_at ASC;`,
      [validIds]
    );
    for (const row of result.rows) {
      const rec = mapRowToPricingRuleCharge(row);
      const list = map.get(rec.pricingRuleId) ?? [];
      list.push(rec);
      map.set(rec.pricingRuleId, list);
    }
    return map;
  }

  public async createPricingRuleCharge(
    data: Omit<IStudioV2PricingRuleChargeRecord, "id" | "_id" | "createdAt" | "updatedAt">,
    client?: IDbClient
  ): Promise<IStudioV2PricingRuleChargeRecord> {
    const executor = this.getExecutor(client);

    const result = await executor.query<IStudioV2PricingRuleChargeDbRow>(
      `INSERT INTO studio_pricing_rule_charges (pricing_rule_id, charge_id, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW())
       RETURNING id, pricing_rule_id, charge_id, created_at, updated_at;`,
      [
        data.pricingRuleId,
        data.chargeId,
      ]
    );

    return mapRowToPricingRuleCharge(result.rows[0]);
  }

  public async deletePricingRuleCharge(pricingRuleId: string, chargeId: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(pricingRuleId) || !isValidEntityId(chargeId)) return false;

    const executor = this.getExecutor(client);
    const result = await executor.query(
      `DELETE FROM studio_pricing_rule_charges WHERE pricing_rule_id = $1 AND charge_id = $2;`,
      [pricingRuleId, chargeId]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deletePricingRule(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    // Production FKs are ON DELETE RESTRICT — remove dependents explicitly.
    await executor.query(
      `DELETE FROM studio_pricing_rule_conditions WHERE pricing_rule_id = $1;`,
      [id]
    );
    await executor.query(
      `DELETE FROM studio_pricing_rule_charges WHERE pricing_rule_id = $1;`,
      [id]
    );
    const result = await executor.query(
      `DELETE FROM studio_pricing_rules WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }

  public async deletePricingCharge(id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;

    const executor = this.getExecutor(client);
    // studio_pricing_rule_charges.charge_id is ON DELETE RESTRICT — remove
    // the links first so the charge itself can be deleted.
    await executor.query(
      `DELETE FROM studio_pricing_rule_charges WHERE charge_id = $1;`,
      [id]
    );
    const result = await executor.query(
      `DELETE FROM studio_pricing_charges WHERE id = $1;`,
      [id]
    );

    return (result.rowCount ?? 0) > 0;
  }
}
