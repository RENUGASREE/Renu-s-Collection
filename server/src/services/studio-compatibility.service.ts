/**
 * ============================================================================
 * Studio Compatibility Service (Phase 2C)
 * ============================================================================
 *
 * Validates customer material selections against administrator-defined
 * compatibility rules.
 *
 * Rule semantics (data-driven via compatibility_rule_behaviors.behavior_code):
 * - 'deny'    : violation when ALL materials listed on the rule are present
 *              in the selection (or when material_group matches).
 * - 'require' : violation when NONE of the listed materials are present.
 * - 'allow'   : informational — never produces a violation.
 * - default   : treated as 'deny' when the rule lists materials.
 *
 * Rule materials may specify material_id OR material_group; a rule matches a
 * selection when any listed material is used.
 */

import { PostgresStudioCompatibilityRepository } from "../repositories/postgres-studio-compatibility.repository.js";
import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import type {
  IStudioV2CompatibilityRuleRecord,
  IStudioV2CompatibilityRuleMaterialRecord,
  IStudioV2MaterialRecord,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { PostgresDatabase } from "../db/postgres.js";
import type { IDbPool } from "../types/database.types.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioCompatibilityRepository | null = null;
let activeConfigRepo: PostgresStudioConfigRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioCompatibilityRepository {
  if (!activeRepo) activeRepo = new PostgresStudioCompatibilityRepository(getPool());
  return activeRepo;
}

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) activeConfigRepo = new PostgresStudioConfigRepository(getPool());
  return activeConfigRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

export function setStudioCompatibilityDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioCompatibilityRepository(pool);
  activeConfigRepo = new PostgresStudioConfigRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
}

export function setStudioCompatibilityRepository(repo: PostgresStudioCompatibilityRepository): void {
  activeRepo = repo;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface ICompatibilitySelection {
  materialId: string;
  categoryId?: string;
  /** @deprecated Use categoryId. */
  constructionMethodId?: string;
}

export interface ICompatibilityResult {
  valid: boolean;
  violations: Array<{ ruleCode: string; ruleName: string; message: string }>;
}

/**
 * Validates a set of material selections against all active compatibility
 * rules. Selections may come from a price quote or a persisted design.
 */
export async function validateSelections(
  selections: ICompatibilitySelection[],
  client?: IDbClient
): Promise<ICompatibilityResult> {
  const violations: ICompatibilityResult["violations"] = [];
  const selectedMaterialIds = new Set(selections.map((s) => s.materialId));

  // Resolve material -> material_type for group matching.
  const materialTypeById = new Map<string, string>();
  for (const materialId of selectedMaterialIds) {
    const material = await getMaterialsRepo().findMaterialById(materialId, client);
    if (material) materialTypeById.set(materialId, material.materialTypeId);
  }

  const rules = await getRepo().findAllCompatibilityRules({ activeOnly: true }, client);
  const behaviors = await getConfigRepo().findAllCompatibilityRuleBehaviors(true, client);
  const behaviorById = new Map(behaviors.map((b) => [b.id, b.behaviorCode]));

  const sorted = [...rules].sort((a, b) => b.priority - a.priority);

  for (const rule of sorted) {
    const materials = await getRepo().findMaterialsByRuleId(rule.id, client);
    if (materials.length === 0) continue;

    const behaviorCode = (behaviorById.get(rule.behaviorId) ?? "deny").toLowerCase();
    if (behaviorCode === "allow") continue;

    const matched = await ruleMaterialsMatch(materials, selectedMaterialIds, materialTypeById);

    if (behaviorCode === "require") {
      if (matched.length === 0) {
        violations.push({
          ruleCode: rule.ruleCode,
          ruleName: rule.ruleName,
          message: `Selection violates rule "${rule.ruleName}": required material combination missing`,
        });
      }
    } else {
      // 'deny' (default): violation when every listed material/group is present.
      const allPresent = materials.every((m) =>
        materialEntryMatches(m, selectedMaterialIds, materialTypeById)
      );
      if (allPresent && materials.length > 0) {
        violations.push({
          ruleCode: rule.ruleCode,
          ruleName: rule.ruleName,
          message: `Selection violates rule "${rule.ruleName}": incompatible material combination`,
        });
      }
    }
  }

  return { valid: violations.length === 0, violations };
}

async function materialEntryMatches(
  entry: IStudioV2CompatibilityRuleMaterialRecord,
  selectedMaterialIds: Set<string>,
  materialTypeById: Map<string, string>
): Promise<boolean> {
  if (entry.materialId && selectedMaterialIds.has(entry.materialId)) return true;
  if (entry.materialGroup) {
    // material_group may reference a material_type_id or type_code.
    for (const typeId of materialTypeById.values()) {
      if (typeId === entry.materialGroup) return true;
    }
    const typeByCode = await getConfigRepo().findMaterialTypeByCode(entry.materialGroup).catch(() => null);
    if (typeByCode) {
      for (const [, typeId] of materialTypeById) {
        if (typeId === typeByCode.id) return true;
      }
    }
  }
  return false;
}

async function ruleMaterialsMatch(
  materials: IStudioV2CompatibilityRuleMaterialRecord[],
  selectedMaterialIds: Set<string>,
  materialTypeById: Map<string, string>
): Promise<IStudioV2CompatibilityRuleMaterialRecord[]> {
  const matched: IStudioV2CompatibilityRuleMaterialRecord[] = [];
  for (const m of materials) {
    if (await materialEntryMatches(m, selectedMaterialIds, materialTypeById)) {
      matched.push(m);
    }
  }
  return matched;
}

// ---------------------------------------------------------------------------
// Admin CRUD
// ---------------------------------------------------------------------------

export async function listCompatibilityRules(
  activeOnly?: boolean,
  client?: IDbClient
): Promise<IStudioV2CompatibilityRuleRecord[]> {
  return getRepo().findAllCompatibilityRules({ activeOnly }, client);
}

export async function getCompatibilityRuleById(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid compatibility rule id", 400);
  const rule = await getRepo().findCompatibilityRuleById(id, client);
  if (!rule) throw new AppError("Compatibility rule not found", 404);
  return rule;
}

export async function createCompatibilityRule(
  data: Omit<IStudioV2CompatibilityRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
) {
  return getRepo().createCompatibilityRule(
    {
      ...data,
      priority: data.priority ?? 0,
      isActive: data.isActive ?? true,
      description: data.description ?? null,
    },
    client
  );
}

export async function updateCompatibilityRule(
  id: string,
  data: Partial<Omit<IStudioV2CompatibilityRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
) {
  if (!isValidEntityId(id)) throw new AppError("Invalid compatibility rule id", 400);
  const updated = await getRepo().updateCompatibilityRule(id, data, client);
  if (!updated) throw new AppError("Compatibility rule not found", 404);
  return updated;
}

export async function addCompatibilityRuleMaterial(
  data: { compatibilityRuleId: string; materialId: string; materialGroup?: string | null },
  client?: IDbClient
) {
  if (!isValidEntityId(data.compatibilityRuleId)) throw new AppError("Invalid rule id", 400);
  if (!isValidEntityId(data.materialId)) throw new AppError("Invalid material id", 400);
  const material = await getMaterialsRepo().findMaterialById(data.materialId, client);
  if (!material) throw new AppError("Material not found", 404);
  return getRepo().createCompatibilityRuleMaterial(
    {
      compatibilityRuleId: data.compatibilityRuleId,
      materialId: data.materialId,
      materialGroup: data.materialGroup ?? null,
    } as any,
    client
  );
}

/**
 * Admin read: materials linked to a compatibility rule, resolved with their
 * material records so the UI can show names without extra lookups.
 */
export async function listCompatibilityRuleMaterials(
  compatibilityRuleId: string,
  client?: IDbClient
): Promise<Array<IStudioV2CompatibilityRuleMaterialRecord & { material: IStudioV2MaterialRecord | null }>> {
  if (!isValidEntityId(compatibilityRuleId)) throw new AppError("Invalid compatibility rule id", 400);
  const links = await getRepo().findMaterialsByRuleId(compatibilityRuleId, client);
  return Promise.all(
    links.map(async (link) => ({
      ...link,
      material: await getMaterialsRepo().findMaterialById(link.materialId, client),
    }))
  );
}

export async function deleteCompatibilityRuleMaterial(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid rule material id", 400);
  return getRepo().deleteCompatibilityRuleMaterial(id, client);
}

export async function deleteCompatibilityRule(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid rule id", 400);
  if (client) return getRepo().deleteCompatibilityRule(id, client);
  return PostgresDatabase.transaction((tx) => getRepo().deleteCompatibilityRule(id, tx));
}
