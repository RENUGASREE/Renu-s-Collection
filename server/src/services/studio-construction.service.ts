/**
 * ============================================================================
 * Studio Construction Service (Phase 2C)
 * ============================================================================
 *
 * Business logic for construction methods and their required materials.
 * Customers never select construction methods directly — methods are bound
 * to base designs by administrators.
 */

import { PostgresStudioConstructionRepository } from "../repositories/postgres-studio-construction.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import type {
  IStudioV2ConstructionMethodRecord,
  IStudioV2ConstructionMaterialRecord,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { PostgresDatabase } from "../db/postgres.js";
import type { IDbPool } from "../types/database.types.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioConstructionRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioConstructionRepository {
  if (!activeRepo) activeRepo = new PostgresStudioConstructionRepository(getPool());
  return activeRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

export function setStudioConstructionDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioConstructionRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
}

export function setStudioConstructionRepository(repo: PostgresStudioConstructionRepository): void {
  activeRepo = repo;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listConstructionMethods(
  filters: { componentRoleId?: string; activeOnly?: boolean } = {},
  client?: IDbClient
): Promise<IStudioV2ConstructionMethodRecord[]> {
  return getRepo().findAllMethods(filters, client);
}

export async function getConstructionMethodById(
  id: string,
  client?: IDbClient
): Promise<IStudioV2ConstructionMethodRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid construction method id", 400);
  const method = await getRepo().findMethodById(id, client);
  if (!method) throw new AppError("Construction method not found", 404);
  return method;
}

export async function getConstructionMethodWithMaterials(
  id: string,
  client?: IDbClient
): Promise<{ method: IStudioV2ConstructionMethodRecord; materials: IStudioV2ConstructionMaterialRecord[] }> {
  const method = await getConstructionMethodById(id, client);
  const materials = await getRepo().findMaterialsByMethodId(method.id, client);
  return { method, materials };
}

// ---------------------------------------------------------------------------
// Admin writes
// ---------------------------------------------------------------------------

export async function createConstructionMethod(
  data: Omit<IStudioV2ConstructionMethodRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2ConstructionMethodRecord> {
  return getRepo().createMethod(
    {
      ...data,
      description: data.description ?? null,
      internalLabourCost: data.internalLabourCost ?? 0,
      isActive: data.isActive ?? true,
    },
    client
  );
}

export async function updateConstructionMethod(
  id: string,
  data: Partial<Omit<IStudioV2ConstructionMethodRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2ConstructionMethodRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid construction method id", 400);
  const updated = await getRepo().updateMethod(id, data, client);
  if (!updated) throw new AppError("Construction method not found", 404);
  return updated;
}

export async function createConstructionMaterial(
  data: Omit<IStudioV2ConstructionMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2ConstructionMaterialRecord> {
  // Validate referenced material exists
  if (!isValidEntityId(data.materialId)) throw new AppError("Invalid material id", 400);
  const material = await getMaterialsRepo().findMaterialById(data.materialId, client);
  if (!material) throw new AppError("Material not found", 404);
  const policy = data.selectionPolicy ?? "customer_selects";
  if (policy !== "customer_selects" && policy !== "seller_random") {
    throw new AppError("selectionPolicy must be 'customer_selects' or 'seller_random'", 400);
  }
  return getRepo().createConstructionMaterial(
    {
      ...data,
      selectionPolicy: policy,
      isOptional: data.isOptional ?? false,
      positionOrder: data.positionOrder ?? 0,
    },
    client
  );
}

export async function updateConstructionMaterial(
  id: string,
  data: Partial<Omit<IStudioV2ConstructionMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2ConstructionMaterialRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid construction material id", 400);
  if (data.selectionPolicy !== undefined && data.selectionPolicy !== "customer_selects" && data.selectionPolicy !== "seller_random") {
    throw new AppError("selectionPolicy must be 'customer_selects' or 'seller_random'", 400);
  }
  const updated = await getRepo().updateConstructionMaterial(id, data, client);
  if (!updated) throw new AppError("Construction material not found", 404);
  return updated;
}

export async function deleteConstructionMaterial(
  id: string,
  client?: IDbClient
): Promise<boolean> {
  if (!isValidEntityId(id)) throw new AppError("Invalid construction material id", 400);
  return getRepo().deleteConstructionMaterial(id, client);
}

export async function deleteConstructionMethod(
  id: string,
  client?: IDbClient
): Promise<{ deleted: boolean }> {
  if (!isValidEntityId(id)) throw new AppError("Invalid construction method id", 400);
  try {
    const deleted = await getRepo().deleteConstructionMethod(id, client);
    if (!deleted) throw new AppError("Construction method not found", 404);
    return { deleted: true };
  } catch (err: any) {
    if (err?.code === "23503") {
      throw new AppError("Construction method is in use (designs, orders or recipes) — deactivate it instead", 409);
    }
    throw err;
  }
}
