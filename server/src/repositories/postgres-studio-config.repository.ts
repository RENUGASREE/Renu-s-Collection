/**
 * ============================================================================
 * PostgreSQL Studio Configuration Repository (Phase 2A - Task 1.2)
 * ============================================================================
 *
 * Implements typed, parameterized data-access for Migration 010 configuration tables:
 * - studio_material_types
 * - studio_measurement_units
 * - studio_component_roles
 * - pricing_charge_behaviors
 * - pricing_rule_behaviors
 * - pricing_scope_types
 * - compatibility_rule_behaviors
 * - ui_behaviors
 * - media_types
 *
 * Guarantees:
 * 1. Parameterized SQL only — prevents SQL injection.
 * 2. Strict ID validation accepting both 24-char hex MongoDB ObjectIds and 36-char UUIDs.
 * 3. Dual identifier compatibility (`id` and `_id`) on all mapped entities.
 * 4. Safe column allowlist for dynamic updates.
 * 5. Reusable across standalone queries and transactional clients.
 */

import {
  IDbClient,
  IDbPool,
  IStudioV2MaterialTypeDbRow,
  IStudioV2MaterialTypeRecord,
  IStudioV2MeasurementUnitDbRow,
  IStudioV2MeasurementUnitRecord,
  IStudioV2ComponentRoleDbRow,
  IStudioV2ComponentRoleRecord,
  IStudioV2PricingChargeBehaviorDbRow,
  IStudioV2PricingChargeBehaviorRecord,
  IStudioV2PricingRuleBehaviorDbRow,
  IStudioV2PricingRuleBehaviorRecord,
  IStudioV2PricingScopeTypeDbRow,
  IStudioV2PricingScopeTypeRecord,
  IStudioV2CompatibilityRuleBehaviorDbRow,
  IStudioV2CompatibilityRuleBehaviorRecord,
  IStudioV2UiBehaviorDbRow,
  IStudioV2UiBehaviorRecord,
  IStudioV2MediaTypeDbRow,
  IStudioV2MediaTypeRecord,
} from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";
import { isValidEntityId } from "../utils/helpers.js";

// ============================================================================
// Row Mapping Functions
// ============================================================================

export function mapRowToMaterialType(row: IStudioV2MaterialTypeDbRow): IStudioV2MaterialTypeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    typeCode: String(row.type_code),
    typeName: String(row.type_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    displayOrder: Number(row.display_order),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToMeasurementUnit(row: IStudioV2MeasurementUnitDbRow): IStudioV2MeasurementUnitRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    unitCode: String(row.unit_code),
    unitName: String(row.unit_name),
    unitType: String(row.unit_type),
    baseUnitId: row.base_unit_id ?? null,
    conversionFactor: Number(row.conversion_factor),
    decimalPrecision: Number(row.decimal_precision),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToComponentRole(row: IStudioV2ComponentRoleDbRow): IStudioV2ComponentRoleRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    roleCode: String(row.role_code),
    roleName: String(row.role_name),
    description: row.description ?? null,
    defaultUnitId: row.default_unit_id ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToPricingChargeBehavior(row: IStudioV2PricingChargeBehaviorDbRow): IStudioV2PricingChargeBehaviorRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    behaviorCode: String(row.behavior_code),
    behaviorName: String(row.behavior_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToPricingRuleBehavior(row: IStudioV2PricingRuleBehaviorDbRow): IStudioV2PricingRuleBehaviorRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    behaviorCode: String(row.behavior_code),
    behaviorName: String(row.behavior_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToPricingScopeType(row: IStudioV2PricingScopeTypeDbRow): IStudioV2PricingScopeTypeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    scopeType: String(row.scope_type),
    scopeName: String(row.scope_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToCompatibilityRuleBehavior(row: IStudioV2CompatibilityRuleBehaviorDbRow): IStudioV2CompatibilityRuleBehaviorRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    behaviorCode: String(row.behavior_code),
    behaviorName: String(row.behavior_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToUiBehavior(row: IStudioV2UiBehaviorDbRow): IStudioV2UiBehaviorRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    behaviorCode: String(row.behavior_code),
    behaviorName: String(row.behavior_name),
    componentName: String(row.component_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export function mapRowToMediaType(row: IStudioV2MediaTypeDbRow): IStudioV2MediaTypeRecord {
  const idStr = String(row.id);
  return {
    id: idStr,
    _id: idStr,
    mediaType: String(row.media_type),
    typeName: String(row.type_name),
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// ============================================================================
// Repository Class
// ============================================================================

export class PostgresStudioConfigRepository {
  private readonly pool?: IDbPool;

  constructor(pool?: IDbPool) {
    this.pool = pool;
  }

  private getExecutor(client?: IDbClient): IDbClient {
    return client ?? this.pool ?? PostgresDatabase.getPool();
  }

  // ============================================================================
  // Material Types
  // ============================================================================

  public async findMaterialTypeById(id: string, client?: IDbClient): Promise<IStudioV2MaterialTypeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialTypeDbRow>(
      `SELECT id, type_code, type_name, description, is_active, display_order, created_at, updated_at
       FROM studio_material_types
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterialType(result.rows[0]);
  }

  public async findAllMaterialTypes(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2MaterialTypeRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialTypeDbRow>(
      `SELECT id, type_code, type_name, description, is_active, display_order, created_at, updated_at
       FROM studio_material_types
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY display_order ASC, type_name ASC;`
    );

    return result.rows.map(mapRowToMaterialType);
  }

  public async findMaterialTypeByCode(code: string, client?: IDbClient): Promise<IStudioV2MaterialTypeRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MaterialTypeDbRow>(
      `SELECT id, type_code, type_name, description, is_active, display_order, created_at, updated_at
       FROM studio_material_types
       WHERE type_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMaterialType(result.rows[0]);
  }

  // ============================================================================
  // Measurement Units
  // ============================================================================

  public async findMeasurementUnitById(id: string, client?: IDbClient): Promise<IStudioV2MeasurementUnitRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MeasurementUnitDbRow>(
      `SELECT id, unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active, created_at, updated_at
       FROM studio_measurement_units
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMeasurementUnit(result.rows[0]);
  }

  public async findAllMeasurementUnits(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2MeasurementUnitRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MeasurementUnitDbRow>(
      `SELECT id, unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active, created_at, updated_at
       FROM studio_measurement_units
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY unit_type ASC, unit_name ASC;`
    );

    return result.rows.map(mapRowToMeasurementUnit);
  }

  public async findMeasurementUnitByCode(code: string, client?: IDbClient): Promise<IStudioV2MeasurementUnitRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MeasurementUnitDbRow>(
      `SELECT id, unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active, created_at, updated_at
       FROM studio_measurement_units
       WHERE unit_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMeasurementUnit(result.rows[0]);
  }

  public async findMeasurementUnitsByType(unitType: string, activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2MeasurementUnitRecord[]> {
    if (!unitType || !unitType.trim()) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MeasurementUnitDbRow>(
      `SELECT id, unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active, created_at, updated_at
       FROM studio_measurement_units
       WHERE unit_type = $1 ${activeOnly ? "AND is_active = true" : ""}
       ORDER BY unit_name ASC;`,
      [unitType.trim()]
    );

    return result.rows.map(mapRowToMeasurementUnit);
  }

  // ============================================================================
  // Component Roles
  // ============================================================================

  public async findComponentRoleById(id: string, client?: IDbClient): Promise<IStudioV2ComponentRoleRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ComponentRoleDbRow>(
      `SELECT id, role_code, role_name, description, default_unit_id, is_active, created_at, updated_at
       FROM studio_component_roles
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToComponentRole(result.rows[0]);
  }

  public async findAllComponentRoles(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2ComponentRoleRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ComponentRoleDbRow>(
      `SELECT id, role_code, role_name, description, default_unit_id, is_active, created_at, updated_at
       FROM studio_component_roles
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY role_name ASC;`
    );

    return result.rows.map(mapRowToComponentRole);
  }

  public async findComponentRoleByCode(code: string, client?: IDbClient): Promise<IStudioV2ComponentRoleRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2ComponentRoleDbRow>(
      `SELECT id, role_code, role_name, description, default_unit_id, is_active, created_at, updated_at
       FROM studio_component_roles
       WHERE role_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToComponentRole(result.rows[0]);
  }

  // ============================================================================
  // Pricing Charge Behaviors
  // ============================================================================

  public async findPricingChargeBehaviorById(id: string, client?: IDbClient): Promise<IStudioV2PricingChargeBehaviorRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingChargeBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_charge_behaviors
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingChargeBehavior(result.rows[0]);
  }

  public async findAllPricingChargeBehaviors(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2PricingChargeBehaviorRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingChargeBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_charge_behaviors
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY behavior_name ASC;`
    );

    return result.rows.map(mapRowToPricingChargeBehavior);
  }

  public async findPricingChargeBehaviorByCode(code: string, client?: IDbClient): Promise<IStudioV2PricingChargeBehaviorRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingChargeBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_charge_behaviors
       WHERE behavior_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingChargeBehavior(result.rows[0]);
  }

  // ============================================================================
  // Pricing Rule Behaviors
  // ============================================================================

  public async findPricingRuleBehaviorById(id: string, client?: IDbClient): Promise<IStudioV2PricingRuleBehaviorRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_rule_behaviors
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingRuleBehavior(result.rows[0]);
  }

  public async findAllPricingRuleBehaviors(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2PricingRuleBehaviorRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_rule_behaviors
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY behavior_name ASC;`
    );

    return result.rows.map(mapRowToPricingRuleBehavior);
  }

  public async findPricingRuleBehaviorByCode(code: string, client?: IDbClient): Promise<IStudioV2PricingRuleBehaviorRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM pricing_rule_behaviors
       WHERE behavior_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingRuleBehavior(result.rows[0]);
  }

  // ============================================================================
  // Pricing Scope Types
  // ============================================================================

  public async findPricingScopeTypeById(id: string, client?: IDbClient): Promise<IStudioV2PricingScopeTypeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingScopeTypeDbRow>(
      `SELECT id, scope_type, scope_name, description, is_active, created_at, updated_at
       FROM pricing_scope_types
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingScopeType(result.rows[0]);
  }

  public async findAllPricingScopeTypes(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2PricingScopeTypeRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingScopeTypeDbRow>(
      `SELECT id, scope_type, scope_name, description, is_active, created_at, updated_at
       FROM pricing_scope_types
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY scope_name ASC;`
    );

    return result.rows.map(mapRowToPricingScopeType);
  }

  public async findPricingScopeTypeByType(scopeType: string, client?: IDbClient): Promise<IStudioV2PricingScopeTypeRecord | null> {
    if (!scopeType || !scopeType.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2PricingScopeTypeDbRow>(
      `SELECT id, scope_type, scope_name, description, is_active, created_at, updated_at
       FROM pricing_scope_types
       WHERE scope_type = $1
       LIMIT 1;`,
      [scopeType.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToPricingScopeType(result.rows[0]);
  }

  // ============================================================================
  // Compatibility Rule Behaviors
  // ============================================================================

  public async findCompatibilityRuleBehaviorById(id: string, client?: IDbClient): Promise<IStudioV2CompatibilityRuleBehaviorRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM compatibility_rule_behaviors
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCompatibilityRuleBehavior(result.rows[0]);
  }

  public async findAllCompatibilityRuleBehaviors(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2CompatibilityRuleBehaviorRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM compatibility_rule_behaviors
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY behavior_name ASC;`
    );

    return result.rows.map(mapRowToCompatibilityRuleBehavior);
  }

  public async findCompatibilityRuleBehaviorByCode(code: string, client?: IDbClient): Promise<IStudioV2CompatibilityRuleBehaviorRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2CompatibilityRuleBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, description, is_active, created_at, updated_at
       FROM compatibility_rule_behaviors
       WHERE behavior_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToCompatibilityRuleBehavior(result.rows[0]);
  }

  // ============================================================================
  // UI Behaviors
  // ============================================================================

  public async findUiBehaviorById(id: string, client?: IDbClient): Promise<IStudioV2UiBehaviorRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2UiBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, component_name, description, is_active, created_at, updated_at
       FROM ui_behaviors
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToUiBehavior(result.rows[0]);
  }

  public async findAllUiBehaviors(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2UiBehaviorRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2UiBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, component_name, description, is_active, created_at, updated_at
       FROM ui_behaviors
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY component_name ASC, behavior_name ASC;`
    );

    return result.rows.map(mapRowToUiBehavior);
  }

  public async findUiBehaviorByCode(code: string, client?: IDbClient): Promise<IStudioV2UiBehaviorRecord | null> {
    if (!code || !code.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2UiBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, component_name, description, is_active, created_at, updated_at
       FROM ui_behaviors
       WHERE behavior_code = $1
       LIMIT 1;`,
      [code.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToUiBehavior(result.rows[0]);
  }

  public async findUiBehaviorsByComponent(componentName: string, activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2UiBehaviorRecord[]> {
    if (!componentName || !componentName.trim()) return [];

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2UiBehaviorDbRow>(
      `SELECT id, behavior_code, behavior_name, component_name, description, is_active, created_at, updated_at
       FROM ui_behaviors
       WHERE component_name = $1 ${activeOnly ? "AND is_active = true" : ""}
       ORDER BY behavior_name ASC;`,
      [componentName.trim()]
    );

    return result.rows.map(mapRowToUiBehavior);
  }

  // ============================================================================
  // Media Types
  // ============================================================================

  public async findMediaTypeById(id: string, client?: IDbClient): Promise<IStudioV2MediaTypeRecord | null> {
    if (!isValidEntityId(id)) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MediaTypeDbRow>(
      `SELECT id, media_type, type_name, description, is_active, created_at, updated_at
       FROM media_types
       WHERE id = $1
       LIMIT 1;`,
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMediaType(result.rows[0]);
  }

  public async findAllMediaTypes(activeOnly: boolean = false, client?: IDbClient): Promise<IStudioV2MediaTypeRecord[]> {
    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MediaTypeDbRow>(
      `SELECT id, media_type, type_name, description, is_active, created_at, updated_at
       FROM media_types
       ${activeOnly ? "WHERE is_active = true" : ""}
       ORDER BY type_name ASC;`
    );

    return result.rows.map(mapRowToMediaType);
  }

  public async findMediaTypeByType(mediaType: string, client?: IDbClient): Promise<IStudioV2MediaTypeRecord | null> {
    if (!mediaType || !mediaType.trim()) return null;

    const executor = this.getExecutor(client);
    const result = await executor.query<IStudioV2MediaTypeDbRow>(
      `SELECT id, media_type, type_name, description, is_active, created_at, updated_at
       FROM media_types
       WHERE media_type = $1
       LIMIT 1;`,
      [mediaType.trim()]
    );

    if (result.rowCount === 0 || !result.rows[0]) return null;
    return mapRowToMediaType(result.rows[0]);
  }

  // ============================================================================
  // Admin-managed lookup writes (material types, units, component roles)
  // Create/update only — no hard deletes; deactivation is the removal path.
  // ============================================================================

  private async insertLookup<T extends { id: string }>(
    table: string,
    columns: string[],
    values: unknown[],
    returning: string,
    mapper: (row: any) => T,
    client?: IDbClient
  ): Promise<T> {
    const executor = this.getExecutor(client);
    const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
    const result = await executor.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) RETURNING ${returning};`,
      values
    );
    return mapper(result.rows[0]);
  }

  private async updateLookup<T>(
    table: string,
    id: string,
    fieldMap: Record<string, string>,
    data: Record<string, unknown>,
    returning: string,
    mapper: (row: any) => T,
    client?: IDbClient
  ): Promise<T | null> {
    if (!isValidEntityId(id)) return null;
    const executor = this.getExecutor(client);
    const setClauses: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;
    for (const [propKey, colName] of Object.entries(fieldMap)) {
      if (propKey in data && data[propKey] !== undefined) {
        setClauses.push(`${colName} = $${paramIndex++}`);
        params.push(data[propKey]);
      }
    }
    if (setClauses.length === 0) return null;
    setClauses.push("updated_at = NOW()");
    params.push(id);
    const result = await executor.query(
      `UPDATE ${table} SET ${setClauses.join(", ")} WHERE id = $${paramIndex} RETURNING ${returning};`,
      params
    );
    return result.rowCount === 0 ? null : mapper(result.rows[0]);
  }

  private static readonly MT_COLS = "id, type_code, type_name, description, is_active, display_order, created_at, updated_at";
  private static readonly MU_COLS = "id, unit_code, unit_name, unit_type, base_unit_id, conversion_factor, decimal_precision, is_active, created_at, updated_at";
  private static readonly CR_COLS = "id, role_code, role_name, description, default_unit_id, is_active, created_at, updated_at";

  public async createMaterialType(
    data: { typeCode: string; typeName: string; description?: string | null; isActive?: boolean; displayOrder?: number },
    client?: IDbClient
  ): Promise<IStudioV2MaterialTypeRecord> {
    return this.insertLookup(
      "studio_material_types",
      ["type_code", "type_name", "description", "is_active", "display_order"],
      [data.typeCode, data.typeName, data.description ?? null, data.isActive ?? true, data.displayOrder ?? 0],
      PostgresStudioConfigRepository.MT_COLS,
      mapRowToMaterialType,
      client
    );
  }

  public async updateMaterialType(
    id: string,
    data: Partial<{ typeCode: string; typeName: string; description: string | null; isActive: boolean; displayOrder: number }>,
    client?: IDbClient
  ): Promise<IStudioV2MaterialTypeRecord | null> {
    return this.updateLookup(
      "studio_material_types", id,
      { typeCode: "type_code", typeName: "type_name", description: "description", isActive: "is_active", displayOrder: "display_order" },
      data as Record<string, unknown>,
      PostgresStudioConfigRepository.MT_COLS,
      mapRowToMaterialType,
      client
    );
  }

  public async createMeasurementUnit(
    data: { unitCode: string; unitName: string; unitType: string; baseUnitId?: string | null; conversionFactor?: number; decimalPrecision?: number; isActive?: boolean },
    client?: IDbClient
  ): Promise<IStudioV2MeasurementUnitRecord> {
    return this.insertLookup(
      "studio_measurement_units",
      ["unit_code", "unit_name", "unit_type", "base_unit_id", "conversion_factor", "decimal_precision", "is_active"],
      [data.unitCode, data.unitName, data.unitType, data.baseUnitId ?? null, data.conversionFactor ?? 1, data.decimalPrecision ?? 6, data.isActive ?? true],
      PostgresStudioConfigRepository.MU_COLS,
      mapRowToMeasurementUnit,
      client
    );
  }

  public async updateMeasurementUnit(
    id: string,
    data: Partial<{ unitCode: string; unitName: string; unitType: string; baseUnitId: string | null; conversionFactor: number; decimalPrecision: number; isActive: boolean }>,
    client?: IDbClient
  ): Promise<IStudioV2MeasurementUnitRecord | null> {
    return this.updateLookup(
      "studio_measurement_units", id,
      { unitCode: "unit_code", unitName: "unit_name", unitType: "unit_type", baseUnitId: "base_unit_id", conversionFactor: "conversion_factor", decimalPrecision: "decimal_precision", isActive: "is_active" },
      data as Record<string, unknown>,
      PostgresStudioConfigRepository.MU_COLS,
      mapRowToMeasurementUnit,
      client
    );
  }

  public async createComponentRole(
    data: { roleCode: string; roleName: string; description?: string | null; defaultUnitId?: string | null; isActive?: boolean },
    client?: IDbClient
  ): Promise<IStudioV2ComponentRoleRecord> {
    return this.insertLookup(
      "studio_component_roles",
      ["role_code", "role_name", "description", "default_unit_id", "is_active"],
      [data.roleCode, data.roleName, data.description ?? null, data.defaultUnitId ?? null, data.isActive ?? true],
      PostgresStudioConfigRepository.CR_COLS,
      mapRowToComponentRole,
      client
    );
  }

  public async updateComponentRole(
    id: string,
    data: Partial<{ roleCode: string; roleName: string; description: string | null; defaultUnitId: string | null; isActive: boolean }>,
    client?: IDbClient
  ): Promise<IStudioV2ComponentRoleRecord | null> {
    return this.updateLookup(
      "studio_component_roles", id,
      { roleCode: "role_code", roleName: "role_name", description: "description", defaultUnitId: "default_unit_id", isActive: "is_active" },
      data as Record<string, unknown>,
      PostgresStudioConfigRepository.CR_COLS,
      mapRowToComponentRole,
      client
    );
  }

  // ============================================================================
  // Deletes (hard delete — callers must handle FK RESTRICT violations)
  // ============================================================================

  private async deleteLookupRow(table: string, id: string, client?: IDbClient): Promise<boolean> {
    if (!isValidEntityId(id)) return false;
    const executor = this.getExecutor(client);
    const result = await executor.query(`DELETE FROM ${table} WHERE id = $1;`, [id]);
    return (result.rowCount ?? 0) > 0;
  }

  public async deleteMaterialType(id: string, client?: IDbClient): Promise<boolean> {
    return this.deleteLookupRow("studio_material_types", id, client);
  }

  public async deleteMeasurementUnit(id: string, client?: IDbClient): Promise<boolean> {
    return this.deleteLookupRow("studio_measurement_units", id, client);
  }

  public async deleteComponentRole(id: string, client?: IDbClient): Promise<boolean> {
    return this.deleteLookupRow("studio_component_roles", id, client);
  }
}
