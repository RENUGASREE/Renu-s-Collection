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
  /** The category node that actually defines the profile (may be an ancestor). */
  category: IStudioV2CategoryRecord;
  componentRoleId: string | null;
  assemblyConfig: Record<string, any> | null;
  baseMaterialType: string | null;
  /** Permitted materials attached to the profile-defining node. */
  materials: IStudioV2CategoryMaterialRecord[];
}

/**
 * Resolves the effective construction profile for a category node by walking
 * up its ancestor chain: the nearest node (self first) that defines a
 * component_role_id supplies the profile; its permitted materials apply.
 * Returns null when no ancestor defines a profile.
 */
export async function resolveConstructionProfile(
  categoryId: string,
  client?: IDbClient
): Promise<ICategoryConstructionProfile | null> {
  if (!isValidEntityId(categoryId)) return null;
  const chain = await getRepo().findAncestryChain(categoryId, client);
  if (chain.length === 0) return null;
  const profileNode = chain.find((n) => n.componentRoleId) ?? null;
  if (!profileNode) return null;
  const materials = await getRepo().findMaterialsByCategoryId(profileNode.id, client);
  return {
    category: profileNode,
    componentRoleId: profileNode.componentRoleId ?? null,
    assemblyConfig: profileNode.assemblyConfig ?? null,
    baseMaterialType: profileNode.baseMaterialType ?? null,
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
  // Fetch each node's ancestry (chains are short — depth <= ~3 in practice).
  const chains = await Promise.all(unique.map((id) => repo.findAncestryChain(id, client)));
  const profileNodeIds = new Set<string>();
  const nodeByRequested = new Map<string, IStudioV2CategoryRecord[]>();
  unique.forEach((id, i) => {
    const chain = chains[i];
    nodeByRequested.set(id, chain);
    const profileNode = chain.find((n) => n.componentRoleId);
    if (profileNode) profileNodeIds.add(profileNode.id);
  });
  const materialsByCategory = await repo.findMaterialsByCategoryIds([...profileNodeIds], client);

  unique.forEach((id) => {
    const chain = nodeByRequested.get(id) ?? [];
    const profileNode = chain.find((n) => n.componentRoleId) ?? null;
    if (!profileNode) {
      result.set(id, null);
      return;
    }
    result.set(id, {
      category: profileNode,
      componentRoleId: profileNode.componentRoleId ?? null,
      assemblyConfig: profileNode.assemblyConfig ?? null,
      baseMaterialType: profileNode.baseMaterialType ?? null,
      materials: materialsByCategory.get(profileNode.id) ?? [],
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
