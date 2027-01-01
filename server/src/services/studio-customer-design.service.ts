/**
 * ============================================================================
 * Studio Customer Design Service (Phase 2C)
 * ============================================================================
 *
 * Persists transient customer design selections so they can be referenced by
 * reservations and order snapshots. Saved designs / favourites are
 * intentionally NOT implemented — selections live in
 * cart_items.studio_design until checkout.
 *
 * Live schema (verified):
 * - studio_customer_designs: user_id, base_design_id, design_name,
 *   description, calculated_price, is_favourite.
 * - studio_customer_design_materials: customer_design_id,
 *   construction_method_id (NOT NULL), variant_id (NOT NULL), quantity,
 *   position_order. UNIQUE(design, method, variant).
 *
 * Because variant_id is NOT NULL, seller-assortment components are expanded
 * into one material row per eligible variant.
 */

import { PostgresStudioCustomerDesignsRepository } from "../repositories/postgres-studio-customer-designs.repository.js";
import type {
  IStudioV2CustomerDesignRecord,
  IStudioV2CustomerDesignMaterialRecord,
  IDbClient,
  IDbPool,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { PostgresDatabase } from "../db/postgres.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioCustomerDesignsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioCustomerDesignsRepository {
  if (!activeRepo) activeRepo = new PostgresStudioCustomerDesignsRepository(getPool());
  return activeRepo;
}

export function setStudioCustomerDesignDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioCustomerDesignsRepository(pool);
}

export function setStudioCustomerDesignsRepository(repo: PostgresStudioCustomerDesignsRepository): void {
  activeRepo = repo;
}

// ---------------------------------------------------------------------------
// Writes (internal — used by the reservation/checkout flow)
// ---------------------------------------------------------------------------

export interface ICreateCustomerDesignInput {
  userId: string;
  baseDesignId: string;
  designName: string;
  description?: string | null;
  calculatedPrice: number;
  selections: Array<{
    /** studio_categories.id (legacy constructionMethodId also accepted). */
    categoryId?: string;
    constructionMethodId?: string;
    /** Single variant, or multiple for seller assortment expansion. */
    variantId: string | string[];
    quantity: number;
    positionOrder?: number;
  }>;
}

/**
 * Creates a customer design header plus one material row per variant
 * selection. Intended to run inside a transaction together with reservation
 * creation.
 */
export async function createCustomerDesignWithSelections(
  input: ICreateCustomerDesignInput,
  client?: IDbClient
): Promise<{ design: IStudioV2CustomerDesignRecord; materials: IStudioV2CustomerDesignMaterialRecord[] }> {
  if (!input.userId) throw new AppError("userId is required", 400);
  if (!isValidEntityId(input.baseDesignId)) throw new AppError("Invalid base design id", 400);
  if (!input.designName?.trim()) throw new AppError("designName is required", 400);
  if (!Array.isArray(input.selections) || input.selections.length === 0) {
    throw new AppError("At least one material selection is required", 400);
  }

  const design = await getRepo().createCustomerDesign(
    {
      userId: input.userId,
      baseDesignId: input.baseDesignId,
      designName: input.designName.trim(),
      description: input.description ?? null,
      calculatedPrice: input.calculatedPrice,
    },
    client
  );

  // Merge duplicate (categoryId, variantId) selections so
  // UNIQUE(customer_design_id, category_id, variant_id) is never violated when
  // a customer places multiple beads/components of the same variant.
  const mergedSelections = new Map<
    string,
    { categoryId: string; variantId: string; quantity: number; positionOrder: number }
  >();
  for (let i = 0; i < input.selections.length; i++) {
    const sel = input.selections[i];
    const categoryId = sel.categoryId ?? sel.constructionMethodId ?? "";
    if (!isValidEntityId(categoryId)) {
      throw new AppError(`Selection ${i}: invalid category id`, 400);
    }
    const variantIds = Array.isArray(sel.variantId) ? sel.variantId : [sel.variantId];
    if (variantIds.length === 0) {
      throw new AppError(`Selection ${i}: at least one variant id is required`, 400);
    }
    for (const variantId of variantIds) {
      if (!isValidEntityId(variantId)) {
        throw new AppError(`Selection ${i}: invalid variant id`, 400);
      }
      const key = `${categoryId}:${variantId}`;
      const existing = mergedSelections.get(key);
      if (existing) {
        existing.quantity += sel.quantity;
      } else {
        mergedSelections.set(key, {
          categoryId,
          variantId,
          quantity: sel.quantity,
          positionOrder: sel.positionOrder ?? i,
        });
      }
    }
  }

  const materials: IStudioV2CustomerDesignMaterialRecord[] = [];
  for (const sel of mergedSelections.values()) {
    const record = await getRepo().addCustomerDesignMaterial(
      {
        customerDesignId: design.id,
        categoryId: sel.categoryId,
        variantId: sel.variantId,
        quantity: sel.quantity,
        positionOrder: sel.positionOrder,
      },
      client
    );
    materials.push(record);
  }

  return { design, materials };
}

// ---------------------------------------------------------------------------
// Reads (admin / internal)
// ---------------------------------------------------------------------------

export async function getCustomerDesignById(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid customer design id", 400);
  const design = await getRepo().findCustomerDesignById(id, client);
  if (!design) throw new AppError("Customer design not found", 404);
  return design;
}

export async function getCustomerDesignWithMaterials(id: string, client?: IDbClient) {
  const design = await getCustomerDesignById(id, client);
  const materials = await getRepo().findMaterialsByCustomerDesignId(design.id, client);
  return { design, materials };
}

export async function listCustomerDesignsByUser(userId: string, client?: IDbClient) {
  return getRepo().findCustomerDesignsByUserId(userId, client);
}
