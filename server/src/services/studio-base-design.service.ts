/**
 * ============================================================================
 * Studio Base Design Service (Phase 2C)
 * ============================================================================
 *
 * Business logic for administrator-managed base designs and their fixed
 * construction recipes.
 *
 * Publish/validation rules (approved architecture):
 * - Exactly one primary construction method component per base design.
 * - Every component references an explicit material variant (never
 *   auto-selects the first active variant).
 * - All referenced variants/materials/methods/units must exist and be active.
 * - required_quantity must be positive.
 */

import { PostgresStudioBaseDesignsRepository } from "../repositories/postgres-studio-base-designs.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
import { PostgresStudioMediaRepository } from "../repositories/postgres-studio-media.repository.js";
import * as categoryService from "./studio-category.service.js";
import type {
  IStudioV2BaseDesignRecord,
  IStudioV2BaseDesignComponentRecord,
  IStudioV2MediaRecord,
  IDbClient,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { resolveAssortmentPercentages } from "../utils/studio-assortment.js";
import { resolveDesignLimits } from "./studio-design-limits.service.js";
import { PostgresDatabase } from "../db/postgres.js";
import type { IDbPool } from "../types/database.types.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioBaseDesignsRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;
let activeConfigRepo: PostgresStudioConfigRepository | null = null;
let activeMediaRepo: PostgresStudioMediaRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioBaseDesignsRepository {
  if (!activeRepo) activeRepo = new PostgresStudioBaseDesignsRepository(getPool());
  return activeRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) activeConfigRepo = new PostgresStudioConfigRepository(getPool());
  return activeConfigRepo;
}

function getMediaRepo(): PostgresStudioMediaRepository {
  if (!activeMediaRepo) activeMediaRepo = new PostgresStudioMediaRepository(getPool());
  return activeMediaRepo;
}

export function setStudioBaseDesignDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioBaseDesignsRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
  activeConfigRepo = new PostgresStudioConfigRepository(pool);
  activeMediaRepo = new PostgresStudioMediaRepository(pool);
}

export function setStudioBaseDesignsRepository(repo: PostgresStudioBaseDesignsRepository): void {
  activeRepo = repo;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listBaseDesigns(
  filters: { categoryId?: string; constructionMethodId?: string; activeOnly?: boolean } = {},
  client?: IDbClient
): Promise<IStudioV2BaseDesignRecord[]> {
  return getRepo().findAllBaseDesigns(filters, client);
}

export async function getBaseDesignById(
  id: string,
  client?: IDbClient
): Promise<IStudioV2BaseDesignRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid base design id", 400);
  const design = await getRepo().findBaseDesignById(id, client);
  if (!design) throw new AppError("Base design not found", 404);
  return design;
}

export async function getBaseDesignWithRecipe(
  id: string,
  client?: IDbClient
): Promise<{
  design: IStudioV2BaseDesignRecord;
  components: IStudioV2BaseDesignComponentRecord[];
  primaryMethodComponent: IStudioV2BaseDesignComponentRecord | null;
}> {
  const [design, components] = await Promise.all([
    getBaseDesignById(id, client),
    getRepo().findComponentsByBaseDesignId(id, undefined, client),
  ]);
  const primary = components.find((c) => c.isPrimaryMethod) ?? null;
  return { design, components, primaryMethodComponent: primary };
}

export async function getBaseDesignMedia(baseDesignId: string, client?: IDbClient) {
  if (!isValidEntityId(baseDesignId)) throw new AppError("Invalid base design id", 400);
  const links = await getMediaRepo().findDesignMediaByBaseDesignId(baseDesignId, client);
  const media = await Promise.all(
    links.map(async (link) => {
      const m = await getMediaRepo().findMediaById(link.mediaId, client);
      return m ? { ...m, displayOrder: link.displayOrder } : null;
    })
  );
  return media.filter(Boolean);
}

// ---------------------------------------------------------------------------
// Customer-safe reads
// ---------------------------------------------------------------------------

/**
 * Customer-facing base design list: active designs only, no internal fields.
 * Base design records contain no purchase/labour costs, so the full record
 * is safe to expose; recipe components are included for the designer UI.
 */
export async function listCustomerBaseDesigns(client?: IDbClient) {
  const designs = await getRepo().findAllBaseDesigns({ activeOnly: true }, client);
  if (designs.length === 0) return designs;

  // Attach each design's primary preview image using two batch queries
  // (links + media rows) — no per-design N+1.
  const links = (await getMediaRepo().findDesignMediaByBaseDesignIds(
    designs.map((d) => d.id),
    client
  )).filter((l): l is typeof l & { baseDesignId: string; mediaId: string } =>
    Boolean(l.baseDesignId && l.mediaId)
  );
  const mediaById = new Map(
    (await getMediaRepo().findMediaByIds(links.map((l) => l.mediaId), client)).map((m) => [m.id, m])
  );

  const previewByDesign = new Map<string, IStudioV2MediaRecord>();
  const linksByDesign = new Map<string, typeof links>();
  for (const link of links) {
    const arr = linksByDesign.get(link.baseDesignId) ?? [];
    arr.push(link);
    linksByDesign.set(link.baseDesignId, arr);
  }
  for (const [designId, designLinks] of linksByDesign) {
    // Prefer the media flagged is_primary; otherwise lowest display_order.
    const sorted = [...designLinks].sort((a, b) => a.displayOrder - b.displayOrder);
    const resolved = sorted.map((l) => mediaById.get(l.mediaId)).filter((m): m is IStudioV2MediaRecord => Boolean(m));
    const chosen = resolved.find((m) => m.isPrimary) ?? resolved[0];
    if (chosen) previewByDesign.set(designId, chosen);
  }

  return designs.map((d) => ({
    ...d,
    previewMedia: previewByDesign.get(d.id) ?? null,
  }));
}

export async function getCustomerBaseDesign(id: string, client?: IDbClient) {
  const { design, components, primaryMethodComponent } = await getBaseDesignWithRecipe(id, client);
  if (!design.isActive) throw new AppError("Base design not found", 404);
  const media = await getBaseDesignMedia(design.id, client);
  return { design, components, primaryMethodComponent, media };
}

// ---------------------------------------------------------------------------
// Customer customization options
// ---------------------------------------------------------------------------

/**
 * Returns the customer-permitted customization surface for a published base
 * design: for every studio category used by the fixed recipe, the materials
 * that category's construction profile permits (studio_category_materials,
 * resolved up the category ancestry) and each material's active variants.
 *
 * This mirrors the authoritative enforcement in studio-pricing.service —
 * customers can only pair a recipe category with a material the category
 * explicitly permits. Only active records are returned and no cost,
 * labour or inventory fields are exposed.
 */
export async function getCustomerCustomizationOptions(id: string, client?: IDbClient) {
  const { design, components } = await getBaseDesignWithRecipe(id, client);
  if (!design.isActive) throw new AppError("Base design not found", 404);

  // Unique categories in recipe order (matches pricing enforcement).
  const categoryOrder: string[] = [];
  const primaryByCategory = new Map<string, boolean>();
  for (const comp of components) {
    const catId = comp.categoryId || comp.constructionMethodId;
    if (!catId) continue;
    if (!categoryOrder.includes(catId)) {
      categoryOrder.push(catId);
    }
    if (comp.isPrimaryMethod) primaryByCategory.set(catId, true);
  }

  const materialsRepo = getMaterialsRepo();

  // Phase 1 — resolve each category's construction profile (role + permitted
  // materials) via the category ancestry, then batch-fetch role records.
  const profiles = await categoryService.resolveConstructionProfiles(categoryOrder, client);
  const roleIds = [...new Set(
    [...profiles.values()]
      .map((p) => p?.componentRoleId)
      .filter((r): r is string => Boolean(r))
  )];
  const roles = new Map(
    (await Promise.all(roleIds.map((rid) => getConfigRepo().findComponentRoleById(rid, client))))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => [r.id, r])
  );

  const categorySlots: Array<{
    profile: NonNullable<ReturnType<typeof profiles.get>>;
    role: any;
    isPrimary: boolean;
  }> = [];
  for (const catId of categoryOrder) {
    const profile = profiles.get(catId);
    if (!profile || !profile.category.isActive) continue;
    categorySlots.push({
      profile,
      role: profile.componentRoleId ? roles.get(profile.componentRoleId) ?? null : null,
      isPrimary: primaryByCategory.get(catId) ?? false,
    });
  }

  // Flatten permitted materials across slots for the batch variant fetch.
  const permittedFlat = categorySlots.flatMap((s) => s.profile.materials);

  // Phase 2 — batch fetch every needed variant set in 2 queries total
  // instead of ~2 per material (~60 round-trips before).
  const variantFetchIds = [
    ...new Set(
      permittedFlat
        .filter((p) => (p.selectionPolicy ?? "customer_selects") !== "seller_random")
        .map((p) => String(p.materialId))
    ),
  ];
  const [allSafeMaterials, variantsByMaterial] = await Promise.all([
    materialsRepo.findAllMaterialsCustomerSafe({}, client),
    materialsRepo.findVariantsByMaterialIds(variantFetchIds, true, client),
  ]);
  const safeById = new Map(
    allSafeMaterials.filter((m) => m.isActive).map((m) => [String(m.id), m])
  );

  // Phase 3 — assemble slots using the prefetched maps.
  const slots = [];
  for (const { profile, role, isPrimary } of categorySlots) {
    const permitted = profile.materials;
    const valid = [];
    for (const pm of permitted) {
      const material = safeById.get(String(pm.materialId));
      if (!material) continue;
      const selectionPolicy = pm.selectionPolicy ?? "customer_selects";
      const activeVariants =
        selectionPolicy === "seller_random"
          ? // Seller-random materials never expose individual variants to the
            // customer — the seller allocates the actual SKU at fulfillment.
            []
          : variantsByMaterial.get(material.id) ?? [];
      valid.push({ pm, material, selectionPolicy, activeVariants });
    }

    // Pass 2 — batch stock check: one inventory query per distinct stock unit
    // instead of one query per variant (was ~90 sequential round-trips).
    const variantIdsByUnit = new Map<string, Set<string>>();
    for (const f of valid) {
      const unitId = f.pm.unitId || f.material.baseUnitId;
      const set = variantIdsByUnit.get(unitId) ?? new Set<string>();
      for (const v of f.activeVariants) set.add(v.id);
      variantIdsByUnit.set(unitId, set);
    }
    const availableByVariant = new Map<string, number>();
    await Promise.all(
      [...variantIdsByUnit.entries()].map(async ([unitId, ids]) => {
        const qtys = await materialsRepo.findAvailableQuantities([...ids], unitId, client);
        for (const [vid, qty] of qtys) availableByVariant.set(`${unitId}:${vid}`, qty);
      })
    );

    // Customer-facing pickers only offer variants with stock available in
    // the requirement's unit (on_hand - reserved > 0). Server-side pricing,
    // reservation and checkout validation remain authoritative.
    const materials = [];
    for (const f of valid) {
      const { pm, material, selectionPolicy, activeVariants } = f;
      const stockUnitId = pm.unitId || material.baseUnitId;
      const variants = activeVariants.filter(
        (v) => (availableByVariant.get(`${stockUnitId}:${v.id}`) ?? 0) > 0
      );
      materials.push({
        materialId: material.id,
        materialCode: material.materialCode,
        materialName: material.materialName,
        description: material.description,
        materialTypeId: material.materialTypeId,
        baseSellingRate: material.baseSellingRate,
        baseUnitId: material.baseUnitId,
        // Material-level finish tag (silver/gold/…) — drives per-charm
        // jump-ring finish matching in the designer and pricing.
        finish: material.finish ?? null,
        isOptional: pm.isOptional,
        requiredQuantity: pm.requiredQuantity,
        unitId: pm.unitId,
        positionOrder: pm.positionOrder,
        selectionPolicy,
        variants: variants.map((v) => ({
          id: v.id,
          variantSku: v.variantSku,
          variantName: v.variantName,
          variantAttributes: v.variantAttributes,
          sellingRateModifier: v.sellingRateModifier,
          minCount: v.minCount ?? null,
          maxCount: v.maxCount ?? null,
          availableQuantity:
            availableByVariant.get(`${stockUnitId}:${v.id}`) ?? 0,
        })),
      });
    }
    if (materials.length === 0) continue;

    slots.push({
      // categoryId is authoritative; constructionMethodId/methodCode/methodName
      // are deprecated aliases kept for older clients.
      categoryId: profile.category.id,
      constructionMethodId: profile.category.id,
      methodCode: profile.category.slug,
      methodName: profile.category.name,
      description: profile.category.description,
      componentRoleId: profile.componentRoleId,
      componentRoleCode: role?.roleCode ?? null,
      componentRoleName: role?.roleName ?? null,
      isPrimaryMethod: isPrimary,
      assemblyConfig: profile.assemblyConfig ?? null,
      materials,
    });
  }

  // First pass builds the slots; collect ids for a batched image lookup so
  // admins' optional material/variant images reach the customer picker
  // without adding per-material queries.
  const allMaterialIds: string[] = [];
  const allVariantIds: string[] = [];
  for (const slot of slots) {
    for (const m of slot.materials as any[]) {
      allMaterialIds.push(m.materialId);
      for (const v of m.variants ?? []) allVariantIds.push(v.id);
    }
  }
  const mediaRepo = getMediaRepo();
  // Media enrichment is optional — the variant_id column arrives with
  // migration 024. Until it is applied, degrade to no images rather than
  // failing the whole customization-options response.
  let matLinks: Awaited<ReturnType<typeof mediaRepo.findMaterialMediaByMaterialIds>> = [];
  let varLinks: Awaited<ReturnType<typeof mediaRepo.findMaterialMediaByVariantIds>> = [];
  try {
    [matLinks, varLinks] = await Promise.all([
      mediaRepo.findMaterialMediaByMaterialIds(allMaterialIds, client),
      mediaRepo.findMaterialMediaByVariantIds(allVariantIds, client),
    ]);
  } catch {
    matLinks = [];
    varLinks = [];
  }
  const mediaRows = matLinks.length + varLinks.length
    ? await mediaRepo.findMediaByIds(
        [...new Set([...matLinks, ...varLinks].map((l) => l.mediaId))],
        client
      )
    : [];
  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
  const materialImages = new Map<string, string>();
  const variantImages = new Map<string, string>();
  // Prefer is_primary media, then lowest display_order.
  const byMaterial = new Map<string, typeof matLinks>();
  const byVariant = new Map<string, typeof varLinks>();
  for (const l of matLinks) {
    if (l.variantId) continue;
    const arr = byMaterial.get(l.materialId) ?? [];
    arr.push(l);
    byMaterial.set(l.materialId, arr);
  }
  for (const l of varLinks) {
    if (!l.variantId) continue;
    const arr = byVariant.get(l.variantId) ?? [];
    arr.push(l);
    byVariant.set(l.variantId, arr);
  }
  const rank = (l: (typeof matLinks)[number]) =>
    (mediaById.get(l.mediaId)?.isPrimary ? 0 : 1) * 1000 + (l.displayOrder ?? 0);
  for (const [materialId, links] of byMaterial) {
    const best = [...links].sort((a, b) => rank(a) - rank(b))[0];
    const url = best ? mediaById.get(best.mediaId)?.storageUrl : null;
    if (url) materialImages.set(materialId, url);
  }
  for (const [variantId, links] of byVariant) {
    const best = [...links].sort((a, b) => rank(a) - rank(b))[0];
    const url = best ? mediaById.get(best.mediaId)?.storageUrl : null;
    if (url) variantImages.set(variantId, url);
  }
  for (const slot of slots) {
    for (const m of slot.materials as any[]) {
      m.imageUrl = materialImages.get(m.materialId) ?? null;
      for (const v of m.variants ?? []) {
        v.imageUrl = variantImages.get(v.id) ?? null;
      }
    }
  }

  const limits = await resolveDesignLimits(design.designCode, client);

  return {
    baseDesignId: design.id,
    designCode: design.designCode,
    designName: design.designName,
    // Design-level assembly config (ten-configuration model) takes precedence
    // over per-method config when present.
    assemblyConfig: design.assemblyConfig ?? null,
    // Resolved bead/charm caps for this design (family -> style -> design ->
    // defaults), configured in Admin -> Studio -> Design Limits.
    limits,
    slots,
  };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validates a complete base design recipe. Used before publishing and by
 * admin write endpoints.
 */
export async function validateBaseDesignRecipe(
  baseDesignId: string,
  client?: IDbClient
): Promise<{ valid: boolean; errors: string[] }> {
  const errors: string[] = [];

  const design = await getRepo().findBaseDesignById(baseDesignId, client);
  if (!design) {
    return { valid: false, errors: ["Base design not found"] };
  }

  const components = await getRepo().findComponentsByBaseDesignId(baseDesignId, undefined, client);
  if (components.length === 0) {
    errors.push("Base design must have at least one recipe component");
    return { valid: false, errors };
  }

  const primaryCount = components.filter((c) => c.isPrimaryMethod).length;
  if (primaryCount !== 1) {
    errors.push(`Base design must have exactly one primary construction method (found ${primaryCount})`);
  }

  const seenMethods = new Set<string>();
  for (const comp of components) {
    if (comp.requiredQuantity <= 0) {
      errors.push(`Component ${comp.id}: required_quantity must be positive`);
    }
    if (!isValidEntityId(comp.variantId)) {
      errors.push(`Component ${comp.id}: invalid variant_id`);
      continue;
    }
    const variant = await getMaterialsRepo().findVariantById(comp.variantId, client);
    if (!variant) {
      errors.push(`Component ${comp.id}: variant ${comp.variantId} not found`);
    } else if (!variant.isActive) {
      errors.push(`Component ${comp.id}: variant ${variant.variantSku ?? comp.variantId} is inactive`);
    }

    const categoryId = comp.categoryId || comp.constructionMethodId;
    const profile = categoryId
      ? (await categoryService.resolveConstructionProfiles([categoryId], client)).get(categoryId)
      : null;
    if (!profile) {
      errors.push(`Component ${comp.id}: category ${categoryId ?? "(none)"} has no construction profile`);
    } else if (!profile.category.isActive) {
      errors.push(`Component ${comp.id}: category ${profile.category.name} is inactive`);
    }

    const unit = await getConfigRepo().findMeasurementUnitById(comp.unitId, client);
    if (!unit) {
      errors.push(`Component ${comp.id}: measurement unit ${comp.unitId} not found`);
    }

    if (comp.isPrimaryMethod && categoryId) {
      seenMethods.add(categoryId);
    }
  }

  // Every linked category profile must be validated against the recipe:
  // each profile's required materials must be covered by recipe components
  // referencing explicit variants.
  const categoryIds = [...new Set(
    components.map((c) => c.categoryId || c.constructionMethodId || "").filter(Boolean)
  )];
  const profiles = await categoryService.resolveConstructionProfiles(categoryIds, client);
  for (const categoryId of categoryIds) {
    const profile = profiles.get(categoryId);
    const methodMaterials = profile?.materials ?? [];
    const required = methodMaterials.filter((m) => !m.isOptional);
    for (const req of required) {
      const covered = components.some(
        (c) => (c.categoryId || c.constructionMethodId) === categoryId && c.variantId
      );
      if (!covered) {
        errors.push(
          `Category ${categoryId} requires material ${req.materialId} but the base recipe has no component for it`
        );
      }
    }

    // Seller assortment: every active material permitted by this category can
    // be chosen with "any variant", so its eligible variants must carry
    // explicit assortmentWeight percentages totalling exactly 100.00%.
    for (const pm of methodMaterials) {
      const material = await getMaterialsRepo().findMaterialCustomerSafeById(pm.materialId, client);
      if (!material || !material.isActive) continue;
      const variants = await getMaterialsRepo().findVariantsByMaterialId(material.id, true, client);
      if (variants.length === 0) continue;
      try {
        resolveAssortmentPercentages(variants);
      } catch (err) {
        if (err instanceof AppError) {
          errors.push(`Material ${material.materialCode}: ${err.message}`);
        } else {
          throw err;
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Admin writes
// ---------------------------------------------------------------------------

export async function createBaseDesign(
  data: Omit<IStudioV2BaseDesignRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2BaseDesignRecord> {
  const link = await categoryService.resolveDesignCategoryLink(data.categoryId, data.subcategoryId, client);
  return getRepo().createBaseDesign(
    {
      ...data,
      categoryId: link.categoryId,
      subcategoryId: link.subcategoryId,
      description: data.description ?? null,
      additionalBaseCharge: data.additionalBaseCharge ?? 0,
      basePriceOverride: data.basePriceOverride ?? null,
      baseCharge: data.baseCharge ?? null,
      isActive: data.isActive ?? true,
    },
    client
  );
}

export async function updateBaseDesign(
  id: string,
  data: Partial<Omit<IStudioV2BaseDesignRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2BaseDesignRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid base design id", 400);

  // Resolve category/subcategory only when the caller touches either field —
  // the pair must stay consistent (subcategory must descend from category).
  let patch = data;
  if ("categoryId" in data || "subcategoryId" in data) {
    const existing = await getRepo().findBaseDesignById(id, client);
    if (!existing) throw new AppError("Base design not found", 404);
    const link = await categoryService.resolveDesignCategoryLink(
      "categoryId" in data ? data.categoryId : existing.categoryId,
      "subcategoryId" in data ? data.subcategoryId : existing.subcategoryId,
      client
    );
    patch = { ...data, categoryId: link.categoryId, subcategoryId: link.subcategoryId };
  }

  const updated = await getRepo().updateBaseDesign(id, patch, client);
  if (!updated) throw new AppError("Base design not found", 404);
  return updated;
}

export async function createBaseDesignComponent(
  data: Omit<IStudioV2BaseDesignComponentRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
): Promise<IStudioV2BaseDesignComponentRecord> {
  if (!isValidEntityId(data.baseDesignId)) throw new AppError("Invalid base design id", 400);
  if (!isValidEntityId(data.variantId)) throw new AppError("Invalid variant id", 400);
  if (!(data.requiredQuantity > 0)) throw new AppError("required_quantity must be positive", 400);

  const variant = await getMaterialsRepo().findVariantById(data.variantId, client);
  if (!variant) throw new AppError("Variant not found", 404);

  // The component's category defaults to the design's own category link —
  // callers may still pass an explicit categoryId (or legacy
  // constructionMethodId, treated as a category id).
  let categoryId = data.categoryId || data.constructionMethodId || null;
  if (!categoryId) {
    const design = await getRepo().findBaseDesignById(data.baseDesignId, client);
    categoryId = design?.subcategoryId ?? design?.categoryId ?? null;
  }
  if (!categoryId) {
    throw new AppError("Base design has no category — assign one before adding recipe components", 400);
  }
  const profile = (await categoryService.resolveConstructionProfiles([categoryId], client)).get(categoryId);
  if (!profile) throw new AppError("Category not found or has no construction profile", 404);

  const unit = await getConfigRepo().findMeasurementUnitById(data.unitId, client);
  if (!unit) throw new AppError("Measurement unit not found", 404);

  const created = await getRepo().createBaseDesignComponent(
    {
      ...data,
      categoryId,
      isPrimaryMethod: data.isPrimaryMethod ?? false,
      positionOrder: data.positionOrder ?? 0,
    },
    client
  );

  // Enforce single primary method: if this component is primary, demote others.
  if (data.isPrimaryMethod) {
    const siblings = await getRepo().findComponentsByBaseDesignId(data.baseDesignId, undefined, client);
    for (const sib of siblings) {
      if (sib.id !== created.id && sib.isPrimaryMethod) {
        await getRepo().updateBaseDesignComponent(sib.id, { isPrimaryMethod: false }, client);
      }
    }
  }

  return created;
}

export async function updateBaseDesignComponent(
  id: string,
  data: Partial<Omit<IStudioV2BaseDesignComponentRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
): Promise<IStudioV2BaseDesignComponentRecord> {
  if (!isValidEntityId(id)) throw new AppError("Invalid component id", 400);
  const updated = await getRepo().updateBaseDesignComponent(id, data, client);
  if (!updated) throw new AppError("Base design component not found", 404);
  return updated;
}

export async function deleteBaseDesignComponent(
  id: string,
  client?: IDbClient
): Promise<boolean> {
  if (!isValidEntityId(id)) throw new AppError("Invalid component id", 400);
  return getRepo().deleteBaseDesignComponent(id, client);
}

export async function deleteBaseDesign(
  id: string,
  client?: IDbClient
): Promise<boolean> {
  if (!isValidEntityId(id)) throw new AppError("Invalid design id", 400);
  if (client) return getRepo().deleteBaseDesign(id, client);
  return PostgresDatabase.transaction((tx) => getRepo().deleteBaseDesign(id, tx));
}
