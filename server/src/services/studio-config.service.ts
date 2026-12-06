/**
 * ============================================================================
 * Studio Configuration Service (Phase 2A - Task 1.3)
 * ============================================================================
 *
 * Implements read-only business logic for Studio configuration data.
 * Provides retrieval methods for all nine Migration 010 configuration tables
 * and an aggregate method for Studio UI configuration.
 *
 * Guarantees:
 * 1. Read-only operations - no configuration seeding or write operations.
 * 2. Supports active-only filtering for customer-facing data.
 * 3. Transaction-client support for integration with other services.
 * 4. Dependency injection pattern for testability.
 */

import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
import type {
  IStudioV2MaterialTypeRecord,
  IStudioV2MeasurementUnitRecord,
  IStudioV2ComponentRoleRecord,
  IStudioV2PricingChargeBehaviorRecord,
  IStudioV2PricingRuleBehaviorRecord,
  IStudioV2PricingScopeTypeRecord,
  IStudioV2CompatibilityRuleBehaviorRecord,
  IStudioV2UiBehaviorRecord,
  IStudioV2MediaTypeRecord,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";

// ---------------------------------------------------------------------------
// Singleton & Dependency Injection
// ---------------------------------------------------------------------------

let activeConfigRepo: PostgresStudioConfigRepository | null = null;

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) {
    activeConfigRepo = new PostgresStudioConfigRepository();
  }
  return activeConfigRepo;
}

export function setStudioConfigRepository(repo: PostgresStudioConfigRepository): void {
  activeConfigRepo = repo;
}

// ---------------------------------------------------------------------------
// Material Types
// ---------------------------------------------------------------------------

export async function getMaterialTypeById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MaterialTypeRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid material type id", 400);
  }

  const result = await repo.findMaterialTypeById(id, client);
  if (!result) {
    throw new AppError("Material type not found", 404);
  }
  return result;
}

export async function getAllMaterialTypes(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MaterialTypeRecord[]> {
  return repo.findAllMaterialTypes(activeOnly, client);
}

export async function getMaterialTypeByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MaterialTypeRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Material type code is required", 400);
  }

  const result = await repo.findMaterialTypeByCode(code, client);
  if (!result) {
    throw new AppError("Material type not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Measurement Units
// ---------------------------------------------------------------------------

export async function getMeasurementUnitById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MeasurementUnitRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid measurement unit id", 400);
  }

  const result = await repo.findMeasurementUnitById(id, client);
  if (!result) {
    throw new AppError("Measurement unit not found", 404);
  }
  return result;
}

export async function getAllMeasurementUnits(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MeasurementUnitRecord[]> {
  return repo.findAllMeasurementUnits(activeOnly, client);
}

export async function getMeasurementUnitByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MeasurementUnitRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Measurement unit code is required", 400);
  }

  const result = await repo.findMeasurementUnitByCode(code, client);
  if (!result) {
    throw new AppError("Measurement unit not found", 404);
  }
  return result;
}

export async function getMeasurementUnitsByType(
  unitType: string,
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MeasurementUnitRecord[]> {
  if (!unitType || !unitType.trim()) {
    throw new AppError("Unit type is required", 400);
  }

  return repo.findMeasurementUnitsByType(unitType, activeOnly, client);
}

// ---------------------------------------------------------------------------
// Component Roles
// ---------------------------------------------------------------------------

export async function getComponentRoleById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2ComponentRoleRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid component role id", 400);
  }

  const result = await repo.findComponentRoleById(id, client);
  if (!result) {
    throw new AppError("Component role not found", 404);
  }
  return result;
}

export async function getAllComponentRoles(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2ComponentRoleRecord[]> {
  return repo.findAllComponentRoles(activeOnly, client);
}

export async function getComponentRoleByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2ComponentRoleRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Component role code is required", 400);
  }

  const result = await repo.findComponentRoleByCode(code, client);
  if (!result) {
    throw new AppError("Component role not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Pricing Charge Behaviors
// ---------------------------------------------------------------------------

export async function getPricingChargeBehaviorById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingChargeBehaviorRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid pricing charge behavior id", 400);
  }

  const result = await repo.findPricingChargeBehaviorById(id, client);
  if (!result) {
    throw new AppError("Pricing charge behavior not found", 404);
  }
  return result;
}

export async function getAllPricingChargeBehaviors(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingChargeBehaviorRecord[]> {
  return repo.findAllPricingChargeBehaviors(activeOnly, client);
}

export async function getPricingChargeBehaviorByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingChargeBehaviorRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Pricing charge behavior code is required", 400);
  }

  const result = await repo.findPricingChargeBehaviorByCode(code, client);
  if (!result) {
    throw new AppError("Pricing charge behavior not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Pricing Rule Behaviors
// ---------------------------------------------------------------------------

export async function getPricingRuleBehaviorById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingRuleBehaviorRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid pricing rule behavior id", 400);
  }

  const result = await repo.findPricingRuleBehaviorById(id, client);
  if (!result) {
    throw new AppError("Pricing rule behavior not found", 404);
  }
  return result;
}

export async function getAllPricingRuleBehaviors(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingRuleBehaviorRecord[]> {
  return repo.findAllPricingRuleBehaviors(activeOnly, client);
}

export async function getPricingRuleBehaviorByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingRuleBehaviorRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Pricing rule behavior code is required", 400);
  }

  const result = await repo.findPricingRuleBehaviorByCode(code, client);
  if (!result) {
    throw new AppError("Pricing rule behavior not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Pricing Scope Types
// ---------------------------------------------------------------------------

export async function getPricingScopeTypeById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingScopeTypeRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid pricing scope type id", 400);
  }

  const result = await repo.findPricingScopeTypeById(id, client);
  if (!result) {
    throw new AppError("Pricing scope type not found", 404);
  }
  return result;
}

export async function getAllPricingScopeTypes(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingScopeTypeRecord[]> {
  return repo.findAllPricingScopeTypes(activeOnly, client);
}

export async function getPricingScopeTypeByType(
  scopeType: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2PricingScopeTypeRecord> {
  if (!scopeType || !scopeType.trim()) {
    throw new AppError("Pricing scope type is required", 400);
  }

  const result = await repo.findPricingScopeTypeByType(scopeType, client);
  if (!result) {
    throw new AppError("Pricing scope type not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Compatibility Rule Behaviors
// ---------------------------------------------------------------------------

export async function getCompatibilityRuleBehaviorById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2CompatibilityRuleBehaviorRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid compatibility rule behavior id", 400);
  }

  const result = await repo.findCompatibilityRuleBehaviorById(id, client);
  if (!result) {
    throw new AppError("Compatibility rule behavior not found", 404);
  }
  return result;
}

export async function getAllCompatibilityRuleBehaviors(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2CompatibilityRuleBehaviorRecord[]> {
  return repo.findAllCompatibilityRuleBehaviors(activeOnly, client);
}

export async function getCompatibilityRuleBehaviorByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2CompatibilityRuleBehaviorRecord> {
  if (!code || !code.trim()) {
    throw new AppError("Compatibility rule behavior code is required", 400);
  }

  const result = await repo.findCompatibilityRuleBehaviorByCode(code, client);
  if (!result) {
    throw new AppError("Compatibility rule behavior not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// UI Behaviors
// ---------------------------------------------------------------------------

export async function getUiBehaviorById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2UiBehaviorRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid UI behavior id", 400);
  }

  const result = await repo.findUiBehaviorById(id, client);
  if (!result) {
    throw new AppError("UI behavior not found", 404);
  }
  return result;
}

export async function getAllUiBehaviors(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2UiBehaviorRecord[]> {
  return repo.findAllUiBehaviors(activeOnly, client);
}

export async function getUiBehaviorByCode(
  code: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2UiBehaviorRecord> {
  if (!code || !code.trim()) {
    throw new AppError("UI behavior code is required", 400);
  }

  const result = await repo.findUiBehaviorByCode(code, client);
  if (!result) {
    throw new AppError("UI behavior not found", 404);
  }
  return result;
}

export async function getUiBehaviorsByComponent(
  componentName: string,
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2UiBehaviorRecord[]> {
  if (!componentName || !componentName.trim()) {
    throw new AppError("Component name is required", 400);
  }

  return repo.findUiBehaviorsByComponent(componentName, activeOnly, client);
}

// ---------------------------------------------------------------------------
// Media Types
// ---------------------------------------------------------------------------

export async function getMediaTypeById(
  id: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MediaTypeRecord> {
  if (!isValidEntityId(id)) {
    throw new AppError("Invalid media type	id", 400);
  }

  const result = await repo.findMediaTypeById(id, client);
  if (!result) {
    throw new AppError("Media type not found", 404);
  }
  return result;
}

export async function getAllMediaTypes(
  activeOnly: boolean = false,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MediaTypeRecord[]> {
  return repo.findAllMediaTypes(activeOnly, client);
}

export async function getMediaTypeByType(
  mediaType: string,
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<IStudioV2MediaTypeRecord> {
  if (!mediaType || !mediaType.trim()) {
    throw new AppError("Media type is required", 400);
  }

  const result = await repo.findMediaTypeByType(mediaType, client);
  if (!result) {
    throw new AppError("Media type not found", 404);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Aggregate Configuration for Studio UI
// ---------------------------------------------------------------------------

export interface StudioConfigurationData {
  materialTypes: IStudioV2MaterialTypeRecord[];
  measurementUnits: IStudioV2MeasurementUnitRecord[];
  componentRoles: IStudioV2ComponentRoleRecord[];
  pricingChargeBehaviors: IStudioV2PricingChargeBehaviorRecord[];
  pricingRuleBehaviors: IStudioV2PricingRuleBehaviorRecord[];
  pricingScopeTypes: IStudioV2PricingScopeTypeRecord[];
  compatibilityRuleBehaviors: IStudioV2CompatibilityRuleBehaviorRecord[];
  uiBehaviors: IStudioV2UiBehaviorRecord[];
  mediaTypes: IStudioV2MediaTypeRecord[];
}

/**
 * Retrieves all active Studio configuration data required by the Studio UI.
 * This is an aggregate method that fetches all configuration groups in a single call.
 */
export async function getStudioConfiguration(
  client?: IDbClient,
  repo = getConfigRepo()
): Promise<StudioConfigurationData> {
  const [
    materialTypes,
    measurementUnits,
    componentRoles,
    pricingChargeBehaviors,
    pricingRuleBehaviors,
    pricingScopeTypes,
    compatibilityRuleBehaviors,
    uiBehaviors,
    mediaTypes,
  ] = await Promise.all([
    repo.findAllMaterialTypes(true, client),
    repo.findAllMeasurementUnits(true, client),
    repo.findAllComponentRoles(true, client),
    repo.findAllPricingChargeBehaviors(true, client),
    repo.findAllPricingRuleBehaviors(true, client),
    repo.findAllPricingScopeTypes(true, client),
    repo.findAllCompatibilityRuleBehaviors(true, client),
    repo.findAllUiBehaviors(true, client),
    repo.findAllMediaTypes(true, client),
  ]);

  return {
    materialTypes,
    measurementUnits,
    componentRoles,
    pricingChargeBehaviors,
    pricingRuleBehaviors,
    pricingScopeTypes,
    compatibilityRuleBehaviors,
    uiBehaviors,
    mediaTypes,
  };
}

// ---------------------------------------------------------------------------
// Admin-managed lookup writes (create / update / activate-deactivate)
// No hard deletes: records referenced by materials, BOMs or orders must never
// be removed — isActive=false is the supported retirement path.
// ---------------------------------------------------------------------------

async function assertLookupCodeAndNameUnique(opts: {
  code: string;
  name: string;
  listAll: () => Promise<Array<{ id: string; [k: string]: any }>>;
  codeOf: (r: any) => string;
  nameOf: (r: any) => string;
  selfId?: string;
  label: string;
}): Promise<void> {
  const { code, name, selfId, label } = opts;
  const all = await opts.listAll();
  const codeHit = all.find((r) => opts.codeOf(r).toLowerCase() === code.trim().toLowerCase() && r.id !== selfId);
  if (codeHit) throw new AppError(`${label} code "${code}" is already in use`, 409);
  const nameHit = all.find((r) => String(opts.nameOf(r)).toLowerCase() === name.trim().toLowerCase() && r.id !== selfId);
  if (nameHit) throw new AppError(`${label} name "${name}" is already in use`, 409);
}

export async function createMaterialTypeAdmin(
  data: { typeCode: string; typeName: string; description?: string | null; isActive?: boolean; displayOrder?: number },
  client?: IDbClient,
  repo = getConfigRepo()
) {
  if (!data.typeCode?.trim() || !data.typeName?.trim()) throw new AppError("Type code and name are required", 400);
  await assertLookupCodeAndNameUnique({
    code: data.typeCode, name: data.typeName,
    listAll: () => repo.findAllMaterialTypes(false, client),
    codeOf: (r) => r.typeCode, nameOf: (r) => r.typeName, label: "Material type",
  });
  return repo.createMaterialType({ ...data, typeCode: data.typeCode.trim(), typeName: data.typeName.trim() }, client);
}

export async function updateMaterialTypeAdmin(
  id: string,
  data: Partial<{ typeCode: string; typeName: string; description: string | null; isActive: boolean; displayOrder: number }>,
  client?: IDbClient,
  repo = getConfigRepo()
) {
  const existing = await repo.findMaterialTypeById(id, client);
  if (!existing) throw new AppError("Material type not found", 404);
  if (data.typeCode !== undefined || data.typeName !== undefined) {
    await assertLookupCodeAndNameUnique({
      code: data.typeCode ?? existing.typeCode,
      name: data.typeName ?? existing.typeName,
      selfId: id,
      listAll: () => repo.findAllMaterialTypes(false, client),
      codeOf: (r) => r.typeCode, nameOf: (r) => r.typeName, label: "Material type",
    });
  }
  const updated = await repo.updateMaterialType(id, data, client);
  if (!updated) throw new AppError("Material type not found", 404);
  return updated;
}

export async function createMeasurementUnitAdmin(
  data: { unitCode: string; unitName: string; unitType: string; baseUnitId?: string | null; conversionFactor?: number; decimalPrecision?: number; isActive?: boolean },
  client?: IDbClient,
  repo = getConfigRepo()
) {
  if (!data.unitCode?.trim() || !data.unitName?.trim() || !data.unitType?.trim()) {
    throw new AppError("Unit code, name and type are required", 400);
  }
  if (data.baseUnitId) {
    const base = await repo.findMeasurementUnitById(data.baseUnitId, client);
    if (!base) throw new AppError("Base unit not found", 400);
    if (base.id === undefined) throw new AppError("Invalid base unit", 400);
  }
  await assertLookupCodeAndNameUnique({
    code: data.unitCode, name: data.unitName,
    listAll: () => repo.findAllMeasurementUnits(false, client),
    codeOf: (r) => r.unitCode, nameOf: (r) => r.unitName, label: "Measurement unit",
  });
  return repo.createMeasurementUnit({ ...data, unitCode: data.unitCode.trim(), unitName: data.unitName.trim(), unitType: data.unitType.trim() }, client);
}

export async function updateMeasurementUnitAdmin(
  id: string,
  data: Partial<{ unitCode: string; unitName: string; unitType: string; baseUnitId: string | null; conversionFactor: number; decimalPrecision: number; isActive: boolean }>,
  client?: IDbClient,
  repo = getConfigRepo()
) {
  const existing = await repo.findMeasurementUnitById(id, client);
  if (!existing) throw new AppError("Measurement unit not found", 404);
  if (data.baseUnitId) {
    const base = await repo.findMeasurementUnitById(data.baseUnitId, client);
    if (!base) throw new AppError("Base unit not found", 400);
  }
  if (data.unitCode !== undefined || data.unitName !== undefined) {
    await assertLookupCodeAndNameUnique({
      code: data.unitCode ?? existing.unitCode,
      name: data.unitName ?? existing.unitName,
      selfId: id,
      listAll: () => repo.findAllMeasurementUnits(false, client),
      codeOf: (r) => r.unitCode, nameOf: (r) => r.unitName, label: "Measurement unit",
    });
  }
  const updated = await repo.updateMeasurementUnit(id, data, client);
  if (!updated) throw new AppError("Measurement unit not found", 404);
  return updated;
}

export async function createComponentRoleAdmin(
  data: { roleCode: string; roleName: string; description?: string | null; defaultUnitId?: string | null; isActive?: boolean },
  client?: IDbClient,
  repo = getConfigRepo()
) {
  if (!data.roleCode?.trim() || !data.roleName?.trim()) throw new AppError("Role code and name are required", 400);
  if (data.defaultUnitId) {
    const unit = await repo.findMeasurementUnitById(data.defaultUnitId, client);
    if (!unit) throw new AppError("Default unit not found", 400);
  }
  await assertLookupCodeAndNameUnique({
    code: data.roleCode, name: data.roleName,
    listAll: () => repo.findAllComponentRoles(false, client),
    codeOf: (r) => r.roleCode, nameOf: (r) => r.roleName, label: "Component role",
  });
  return repo.createComponentRole({ ...data, roleCode: data.roleCode.trim(), roleName: data.roleName.trim() }, client);
}

export async function updateComponentRoleAdmin(
  id: string,
  data: Partial<{ roleCode: string; roleName: string; description: string | null; defaultUnitId: string | null; isActive: boolean }>,
  client?: IDbClient,
  repo = getConfigRepo()
) {
  const existing = await repo.findComponentRoleById(id, client);
  if (!existing) throw new AppError("Component role not found", 404);
  if (data.defaultUnitId) {
    const unit = await repo.findMeasurementUnitById(data.defaultUnitId, client);
    if (!unit) throw new AppError("Default unit not found", 400);
  }
  if (data.roleCode !== undefined || data.roleName !== undefined) {
    await assertLookupCodeAndNameUnique({
      code: data.roleCode ?? existing.roleCode,
      name: data.roleName ?? existing.roleName,
      selfId: id,
      listAll: () => repo.findAllComponentRoles(false, client),
      codeOf: (r) => r.roleCode, nameOf: (r) => r.roleName, label: "Component role",
    });
  }
  const updated = await repo.updateComponentRole(id, data, client);
  if (!updated) throw new AppError("Component role not found", 404);
  return updated;
}

// ---------------------------------------------------------------------------
// Hard deletes — FK RESTRICT violations surface as 409 "in use; deactivate"
// ---------------------------------------------------------------------------

const isFkViolation = (err: any) => err?.code === "23503";

async function deleteLookup(
  id: string,
  label: string,
  del: (id: string, client?: IDbClient) => Promise<boolean>,
  client?: IDbClient
) {
  if (!isValidEntityId(id)) throw new AppError(`Invalid ${label} id`, 400);
  try {
    const deleted = await del(id, client);
    if (!deleted) throw new AppError(`${label} not found`, 404);
    return { deleted: true };
  } catch (err: any) {
    if (isFkViolation(err)) {
      throw new AppError(`${label} is in use — deactivate it instead`, 409);
    }
    throw err;
  }
}

export async function deleteMaterialType(id: string, client?: IDbClient) {
  return deleteLookup(id, "Material type", (i, c) => getConfigRepo().deleteMaterialType(i, c), client);
}

export async function deleteMeasurementUnit(id: string, client?: IDbClient) {
  return deleteLookup(id, "Measurement unit", (i, c) => getConfigRepo().deleteMeasurementUnit(i, c), client);
}

export async function deleteComponentRole(id: string, client?: IDbClient) {
  return deleteLookup(id, "Component role", (i, c) => getConfigRepo().deleteComponentRole(i, c), client);
}
