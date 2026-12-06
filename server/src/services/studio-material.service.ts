/**
 * ============================================================================
 * Studio Material Service (Phase 2C)
 * ============================================================================
 *
 * Business logic for the Studio material library:
 * - Customer-safe reads via v_studio_materials_customer (no cost/inventory).
 * - Internal/admin reads including purchase cost and labour cost.
 * - Material, variant and inventory-management passthrough to repositories.
 *
 * Guarantees:
 * 1. Customer-facing methods NEVER expose purchase_cost,
 *    purchase_cost_modifier, internal_labour_cost or inventory balances.
 * 2. Dependency injection pattern for testability.
 */

import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import type { IStudioMaterialCustomerSafeRecord } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresStudioMediaRepository } from "../repositories/postgres-studio-media.repository.js";
import type {
  IStudioV2MaterialRecord,
  IStudioV2MaterialVariantRecord,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { validateSingleAssortmentWeight } from "../utils/studio-assortment.js";

let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;
let activeMediaRepo: PostgresStudioMediaRepository | null = null;

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) {
    activeMaterialsRepo = new PostgresStudioMaterialsRepository();
  }
  return activeMaterialsRepo;
}

function getMediaRepo(): PostgresStudioMediaRepository {
  if (!activeMediaRepo) {
    activeMediaRepo = new PostgresStudioMediaRepository();
  }
  return activeMediaRepo;
}

export function setStudioMaterialsRepository(repo: PostgresStudioMaterialsRepository): void {
  activeMaterialsRepo = repo;
}

export function setStudioMaterialMediaRepository(repo: PostgresStudioMediaRepository): void {
  activeMediaRepo = repo;
}

// ---------------------------------------------------------------------------
// Customer-safe reads
// ---------------------------------------------------------------------------

export async function listCustomerMaterials(
  filters: { materialTypeId?: string; baseUnitId?: string } = {},
  client?: IDbClient
): Promise<IStudioMaterialCustomerSafeRecord[]> {
  return getMaterialsRepo().findAllMaterialsCustomerSafe(filters, client);
}

export async function getCustomerMaterialById(
  id: string,
  client?: IDbClient
): Promise<IStudioMaterialCustomerSafeRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid material id", 400);
  const material = await getMaterialsRepo().findMaterialCustomerSafeById(id, client);
  if (!material) throw new AppError("Material not found", 404);
  return material;
}

/**
 * Lists variants for a material with their customer-safe selling rate.
 * Variants carry no cost fields, so they are safe to expose — but we still
 * strip nothing and simply never select cost columns.
 */
export async function listCustomerVariantsByMaterial(
  materialId: string,
  activeOnly = true,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord[]> {
  if (!isValidEntityId(materialId)) throw new AppError("Invalid material id", 400);
  return getMaterialsRepo().findVariantsByMaterialId(materialId, activeOnly, client);
}

export async function getCustomerVariantById(
  id: string,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid variant id", 400);
  const variant = await getMaterialsRepo().findVariantById(id, client);
  if (!variant) throw new AppError("Variant not found", 404);
  return variant;
}

// ---------------------------------------------------------------------------
// Internal / admin reads
// ---------------------------------------------------------------------------

export async function listAdminMaterials(
  filters: { materialTypeId?: string; baseUnitId?: string; activeOnly?: boolean } = {},
  client?: IDbClient
): Promise<IStudioV2MaterialRecord[]> {
  return getMaterialsRepo().findAllMaterials(filters, client);
}

export async function getAdminMaterialById(
  id: string,
  client?: IDbClient
): Promise<IStudioV2MaterialRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid material id", 400);
  const material = await getMaterialsRepo().findMaterialById(id, client);
  if (!material) throw new AppError("Material not found", 404);
  return material;
}

export async function getMaterialByCode(
  code: string,
  client?: IDbClient
): Promise<IStudioV2MaterialRecord> {
  if (!code?.trim()) throw new AppError("Material code is required", 400);
  const material = await getMaterialsRepo().findMaterialByCode(code, client);
  if (!material) throw new AppError("Material not found", 404);
  return material;
}

export async function getVariantByIdInternal(
  id: string,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord> {
  return getCustomerVariantById(id, client);
}

export async function getVariantBySku(
  sku: string,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord> {
  if (!sku?.trim()) throw new AppError("Variant SKU is required", 400);
  const variant = await getMaterialsRepo().findVariantBySku(sku, client);
  if (!variant) throw new AppError("Variant not found", 404);
  return variant;
}

// ---------------------------------------------------------------------------
// Admin writes
// ---------------------------------------------------------------------------

export async function createMaterial(
  data: Omit<IStudioV2MaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2MaterialRecord> {
  return getMaterialsRepo().createMaterial(
    {
      ...data,
      description: data.description ?? null,
      purchaseCost: data.purchaseCost ?? null,
      purchaseCostModifier: data.purchaseCostModifier ?? null,
      internalLabourCost: data.internalLabourCost ?? null,
      isActive: data.isActive ?? true,
    },
    client
  );
}

export async function updateMaterial(
  id: string,
  data: Partial<Omit<IStudioV2MaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2MaterialRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid material id", 400);
  const updated = await getMaterialsRepo().updateMaterial(id, data, client);
  if (!updated) throw new AppError("Material not found", 404);
  return updated;
}

export async function createVariant(
  data: Omit<IStudioV2MaterialVariantRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord> {
  validateSingleAssortmentWeight(data.variantAttributes, data.variantSku ?? "variant");
  return getMaterialsRepo().createVariant(
    {
      ...data,
      variantSku: data.variantSku ?? null,
      variantName: data.variantName ?? null,
      variantAttributes: data.variantAttributes ?? {},
      sellingRateModifier: data.sellingRateModifier ?? 0,
      lowStockThreshold: data.lowStockThreshold ?? null,
      isActive: data.isActive ?? true,
    },
    client
  );
}

export async function updateVariant(
  id: string,
  data: Partial<Omit<IStudioV2MaterialVariantRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2MaterialVariantRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid variant id", 400);
  if (data.variantAttributes !== undefined) {
    validateSingleAssortmentWeight(data.variantAttributes, data.variantSku ?? id);
  }
  const updated = await getMaterialsRepo().updateVariant(id, data, client);
  if (!updated) throw new AppError("Variant not found", 404);
  return updated;
}

// ---------------------------------------------------------------------------
// Media links (material-level)
// ---------------------------------------------------------------------------

export async function getMaterialMedia(materialId: string, client?: IDbClient) {
  if (!isValidEntityId(materialId)) throw new AppError("Invalid material id", 400);
  return getMediaRepo().findMaterialMediaByMaterialId(materialId, client);
}

// ---------------------------------------------------------------------------
// Hard deletes — FK RESTRICT violations surface as 409 "in use; deactivate"
// ---------------------------------------------------------------------------

const isFkViolation = (err: any) => err?.code === "23503";

export async function deleteMaterial(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid material id", 400);
  try {
    const deleted = await getMaterialsRepo().deleteMaterial(id, client);
    if (!deleted) throw new AppError("Material not found", 404);
    return { deleted: true };
  } catch (err: any) {
    if (isFkViolation(err)) {
      throw new AppError("Material is in use (variants, recipes, rules or media) — deactivate it instead", 409);
    }
    throw err;
  }
}

export async function deleteVariant(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid variant id", 400);
  try {
    const deleted = await getMaterialsRepo().deleteVariant(id, client);
    if (!deleted) throw new AppError("Variant not found", 404);
    return { deleted: true };
  } catch (err: any) {
    if (isFkViolation(err)) {
      throw new AppError("Variant is in use (inventory, orders or designs) — deactivate it instead", 409);
    }
    throw err;
  }
}
