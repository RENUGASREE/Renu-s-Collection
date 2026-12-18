/**
 * ============================================================================
 * Studio Category Service (Migration 036)
 * ============================================================================
 *
 * Business logic for the admin-managed studio category hierarchy.
 * Categories are organizational only — they never change design pricing,
 * recipes, or customer-facing studio behaviour.
 */

import { PostgresStudioCategoryRepository } from "../repositories/postgres-studio-category.repository.js";
import type {
  IStudioV2CategoryRecord,
  IStudioV2CategoryMaterialRecord,
  StudioCategoryStatus,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { PostgresDatabase } from "../db/postgres.js";
import type { IDbPool } from "../types/database.types.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioCategoryRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioCategoryRepository {
  if (!activeRepo) activeRepo = new PostgresStudioCategoryRepository(getPool());
  return activeRepo;
}

export function setStudioCategoryDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioCategoryRepository(pool);
}

export function setStudioCategoryRepository(repo: PostgresStudioCategoryRepository): void {
  activeRepo = repo;
}

function assertValidId(id: string, label = "category id"): void {
  // Category ids are VARCHAR(36) UUID strings — isValidEntityId covers both
  // UUID and legacy 24-char hex formats.
  if (!isValidEntityId(id)) throw new AppError(`Invalid ${label}`, 400);
}

function normalizeStatus(status?: string | null): StudioCategoryStatus | undefined {
  if (status === undefined || status === null) return undefined;
  if (status !== "draft" && status !== "coming_soon" && status !== "published") {
    throw new AppError("status must be 'draft', 'coming_soon' or 'published'", 400);
  }
  return status;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listCategories(
  filters: { parentId?: string | null; activeOnly?: boolean } = {},
  client?: IDbClient
): Promise<IStudioV2CategoryRecord[]> {
  return getRepo().findAll(filters, client);
}

export async function getCategoryTree(client?: IDbClient): Promise<IStudioV2CategoryRecord[]> {
  return getRepo().findTree(client);
}

export async function getCategoryById(id: string, client?: IDbClient): Promise<IStudioV2CategoryRecord> {
  assertValidId(id);
  const category = await getRepo().findById(id, client);
  if (!category) throw new AppError("Studio category not found", 404);
  return category;
}

// ---------------------------------------------------------------------------
// Admin writes
// ---------------------------------------------------------------------------

export async function createCategory(
  data: {
    name: string;
    slug: string;
    parentId?: string | null;
    description?: string | null;
    coverImageUrl?: string | null;
    displayOrder?: number;
    isActive?: boolean;
    isPublished?: boolean;
    status?: string | null;
    componentRoleId?: string | null;
    assemblyConfig?: Record<string, any> | null;
    baseMaterialType?: string | null;
  },
  client?: IDbClient
): Promise<IStudioV2CategoryRecord> {
  if (!data.name?.trim()) throw new AppError("Category name is required", 400);
  if (!data.slug?.trim()) throw new AppError("Category slug is required", 400);
  if (data.parentId) {
    assertValidId(data.parentId);
    const parent = await getRepo().findById(data.parentId, client);
    if (!parent) throw new AppError("Parent category not found", 404);
    if (parent.parentId) {
      throw new AppError("Subcategories cannot have their own subcategories — pick a root category", 400);
    }
  }
  try {
    return await getRepo().create({ ...data, status: normalizeStatus(data.status) }, client);
  } catch (err: any) {
    if (err?.code === "23505") throw new AppError(`Category slug '${data.slug}' already exists`, 409);
    throw err instanceof AppError ? err : new AppError(err?.message || "Failed to create category", 400);
  }
}

export async function updateCategory(
  id: string,
  data: Partial<{
    name: string;
    slug: string;
    parentId: string | null;
    description: string | null;
    coverImageUrl: string | null;
    displayOrder: number;
    isActive: boolean;
    isPublished: boolean;
    status: string | null;
    componentRoleId?: string | null;
    assemblyConfig?: Record<string, any> | null;
    baseMaterialType?: string | null;
  }>,
  client?: IDbClient
): Promise<IStudioV2CategoryRecord> {
  assertValidId(id);
  if (data.parentId) {
    assertValidId(data.parentId);
    const parent = await getRepo().findById(data.parentId, client);
    if (!parent) throw new AppError("Parent category not found", 404);
    if (parent.parentId) {
      throw new AppError("Subcategories cannot have their own subcategories — pick a root category", 400);
    }
  }
  try {
    const updated = await getRepo().update(
      id,
      { ...data, status: normalizeStatus(data.status) },
      client
    );
    if (!updated) throw new AppError("Studio category not found", 404);
    return updated;
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    if (err?.code === "23505") throw new AppError("Category slug already exists", 409);
    throw new AppError(err?.message || "Failed to update category", 400);
  }
}

export async function deleteCategory(id: string, client?: IDbClient): Promise<{ deleted: boolean }> {
  assertValidId(id);
  try {
    const deleted = await getRepo().delete(id, client);
    if (!deleted) throw new AppError("Studio category not found", 404);
    return { deleted: true };
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    throw new AppError(err?.message || "Failed to delete category", 400);
  }
}

// ---------------------------------------------------------------------------
// Design linking helpers (used by base-design service validation)
// ---------------------------------------------------------------------------

/**
 * Resolves a (categoryId, subcategoryId) pair into canonical values:
 * - subcategoryId must be a descendant of categoryId.
 * - If only subcategoryId is given, categoryId becomes its root ancestor.
 * - If only categoryId is given, subcategoryId becomes null.
 * Returns nulls when neither is provided.
 */
export async function resolveDesignCategoryLink(
  categoryId: string | null | undefined,
  subcategoryId: string | null | undefined,
  client?: IDbClient
): Promise<{ categoryId: string | null; subcategoryId: string | null }> {
  const cat = categoryId || null;
  let sub = subcategoryId || null;
  if (!cat && !sub) return { categoryId: null, subcategoryId: null };

  const repo = getRepo();

  // A root node can never be a subcategory — normalize it into categoryId.
  if (sub) {
    assertValidId(sub, "subcategory id");
    const subNode = await repo.findById(sub, client);
    if (!subNode) throw new AppError("Subcategory not found", 404);
    if (!subNode.parentId) {
      if (!cat) return { categoryId: sub, subcategoryId: null };
      sub = null;
    }
  }

  if (sub) {
    assertValidId(sub, "subcategory id");
    // Walk ancestors of `sub`; collect chain up to root.
    const chain: string[] = [];
    let cursor: string | null = sub;
    while (cursor) {
      chain.push(cursor);
      const node = await repo.findById(cursor, client);
      if (!node) throw new AppError("Subcategory not found", 404);
      cursor = node.parentId;
    }
    // chain[0] = sub, last element = root ancestor.
    const rootAncestor = chain[chain.length - 1];

    if (cat) {
      assertValidId(cat, "category id");
      if (!chain.includes(cat)) {
        throw new AppError("Subcategory does not belong to the selected category", 400);
      }
      return { categoryId: cat, subcategoryId: sub };
    }
    return { categoryId: rootAncestor, subcategoryId: sub };
  }

  assertValidId(cat!, "category id");
  const category = await repo.findById(cat!, client);
  if (!category) throw new AppError("Category not found", 404);
  return { categoryId: cat, subcategoryId: null };
}

// ---------------------------------------------------------------------------
// Construction profile (was: construction methods — migration 037)
// ---------------------------------------------------------------------------

export interface ICategoryConstructionProfile {
  /** The requested category node (identity/display — may be a subcategory). */
  category: IStudioV2CategoryRecord;
  componentRoleId: string | null;
  assemblyConfig: Record<string, any> | null;
  baseMaterialType: string | null;
  /**
   * Permitted materials from the nearest ancestor (self first) that defines
   * any — subcategories inherit their root's list unless they define their
   * own. An empty list means "unrestricted" at pricing time.
   */
  materials: IStudioV2CategoryMaterialRecord[];
}

/**
 * Merges assembly_config JSONB up the ancestry chain, nearest node first:
 * for every key, the closest ancestor that defines a non-null value wins.
 * Blank fields on a subcategory therefore inherit the root's value.
 */
function mergeAssemblyConfig(chain: IStudioV2CategoryRecord[]): Record<string, any> | null {
  const merged: Record<string, any> = {};
  for (const node of chain) {
    const cfg = node.assemblyConfig;
    if (!cfg || typeof cfg !== "object") continue;
    for (const [key, value] of Object.entries(cfg)) {
      if (value === null || value === undefined) continue;
      if (!(key in merged)) merged[key] = value;
    }
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

/** Nearest non-null scalar up the chain (self first). */
function nearestDefined<T>(chain: IStudioV2CategoryRecord[], pick: (n: IStudioV2CategoryRecord) => T | null | undefined): T | null {
  for (const node of chain) {
    const v = pick(node);
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

/**
 * Resolves the effective construction profile for a category node.
 *
 * Inheritance model (nearest ancestor wins, per field):
 *  - componentRoleId / baseMaterialType: first node up the chain that sets them.
 *  - assemblyConfig: per-key merge — a subcategory overrides only the keys it
 *    defines (e.g. closureConfig for "Double Hanging") and inherits the rest.
 *  - materials: the nearest node's permitted-material rows (roots and
 *    subcategories may each define their own list).
 *
 * Returns null only when the category does not exist. `category` is always
 * the REQUESTED node so slot/choice ids match recipe component category_ids.
 */
export async function resolveConstructionProfile(
  categoryId: string,
  client?: IDbClient
): Promise<ICategoryConstructionProfile | null> {
  if (!isValidEntityId(categoryId)) return null;
  const repo = getRepo();
  const chain = await repo.findAncestryChain(categoryId, client);
  if (chain.length === 0) return null;

  const chainIds = chain.map((n) => n.id);
  const materialsByCategory = await repo.findMaterialsByCategoryIds(chainIds, client);
  let materials: IStudioV2CategoryMaterialRecord[] = [];
  for (const node of chain) {
    const rows = materialsByCategory.get(node.id) ?? [];
    if (rows.length > 0) {
      materials = rows;
      break;
    }
  }

  return {
    category: chain[0],
    componentRoleId: nearestDefined(chain, (n) => n.componentRoleId),
    assemblyConfig: mergeAssemblyConfig(chain),
    baseMaterialType: nearestDefined(chain, (n) => n.baseMaterialType),
    materials,
  };
}

/** Batch variant of resolveConstructionProfile for list endpoints. */
export async function resolveConstructionProfiles(
  categoryIds: string[],
  client?: IDbClient
): Promise<Map<string, ICategoryConstructionProfile | null>> {
  const result = new Map<string, ICategoryConstructionProfile | null>();
  const unique = [...new Set(categoryIds.filter(Boolean))];
  if (unique.length === 0) return result;

  const repo = getRepo();
  let chains: IStudioV2CategoryRecord[][] = [];

  if (unique.length > 1 && typeof repo.findAll === "function") {
    const allCats = await repo.findAll({}, client);
    if (allCats.length > 0) {
      const byId = new Map(allCats.map((c) => [c.id, c]));
      chains = unique.map((id) => {
        const chain: IStudioV2CategoryRecord[] = [];
        const visited = new Set<string>();
        let cur = byId.get(id);
        while (cur && !visited.has(cur.id) && chain.length < 10) {
          visited.add(cur.id);
          chain.push(cur);
          cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
        return chain;
      });
    }
  }

  if (chains.length === 0) {
    chains = await Promise.all(unique.map((id) => repo.findAncestryChain(id, client)));
  }

  // One materials query covering every node appearing in any chain.
  const allNodeIds = [...new Set(chains.flat().map((n) => n.id))];
  const materialsByCategory = await repo.findMaterialsByCategoryIds(allNodeIds, client);

  unique.forEach((id, i) => {
    const chain = chains[i];
    if (chain.length === 0) {
      result.set(id, null);
      return;
    }
    let materials: IStudioV2CategoryMaterialRecord[] = [];
    for (const node of chain) {
      const rows = materialsByCategory.get(node.id) ?? [];
      if (rows.length > 0) {
        materials = rows;
        break;
      }
    }
    result.set(id, {
      category: chain[0],
      componentRoleId: nearestDefined(chain, (n) => n.componentRoleId),
      assemblyConfig: mergeAssemblyConfig(chain),
      baseMaterialType: nearestDefined(chain, (n) => n.baseMaterialType),
      materials,
    });
  });
  return result;
}

// ---------------------------------------------------------------------------
// Category materials CRUD (admin)
// ---------------------------------------------------------------------------

export async function listCategoryMaterials(
  categoryId: string,
  client?: IDbClient
): Promise<IStudioV2CategoryMaterialRecord[]> {
  assertValidId(categoryId);
  return getRepo().findMaterialsByCategoryId(categoryId, client);
}

export async function createCategoryMaterial(
  data: Omit<IStudioV2CategoryMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2CategoryMaterialRecord> {
  assertValidId(data.categoryId);
  return getRepo().createCategoryMaterial(data, client);
}

export async function updateCategoryMaterial(
  id: string,
  data: Partial<Omit<IStudioV2CategoryMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2CategoryMaterialRecord | null> {
  return getRepo().updateCategoryMaterial(id, data, client);
}

export async function deleteCategoryMaterial(id: string, client?: IDbClient): Promise<boolean> {
  return getRepo().deleteCategoryMaterial(id, client);
}

/** Replace-all semantics for the admin materials editor. */
export async function replaceCategoryMaterials(
  categoryId: string,
  materials: Array<Omit<IStudioV2CategoryMaterialRecord, "id" | "_id" | "createdAt" | "updatedAt" | "categoryId">>,
  client?: IDbClient
): Promise<IStudioV2CategoryMaterialRecord[]> {
  assertValidId(categoryId);
  const repo = getRepo();
  if (client) {
    await repo.deleteMaterialsByCategoryId(categoryId, client);
    const out: IStudioV2CategoryMaterialRecord[] = [];
    for (const m of materials) {
      out.push(await repo.createCategoryMaterial({ ...m, categoryId }, client));
    }
    return out;
  }
  // No ambient transaction — sequential delete+inserts.
  await repo.deleteMaterialsByCategoryId(categoryId);
  const out: IStudioV2CategoryMaterialRecord[] = [];
  for (const m of materials) {
    out.push(await repo.createCategoryMaterial({ ...m, categoryId }));
  }
  return out;
}
