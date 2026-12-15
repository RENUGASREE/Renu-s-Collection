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
import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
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
let activeConfigRepo: PostgresStudioConfigRepository | null = null;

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

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) {
    activeConfigRepo = new PostgresStudioConfigRepository();
  }
  return activeConfigRepo;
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
  const variants = await getMaterialsRepo().findVariantsByMaterialId(materialId, activeOnly, client);
  if (variants.length === 0) return variants;

  // Attach each variant's primary media image (same ranking as the
  // customization-options endpoint) so the studio canvas can render the
  // actual variant photo. Degrades to no images if media links are
  // unavailable — never fails the variants read over it.
  try {
    const mediaRepo = getMediaRepo();
    const links = await mediaRepo.findMaterialMediaByVariantIds(
      variants.map((v) => v.id),
      client
    );
    if (links.length > 0) {
      const mediaRows = await mediaRepo.findMediaByIds(
        [...new Set(links.map((l) => l.mediaId))],
        client
      );
      const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
      const byVariant = new Map<string, typeof links>();
      for (const l of links) {
        if (!l.variantId) continue;
        const arr = byVariant.get(l.variantId) ?? [];
        arr.push(l);
        byVariant.set(l.variantId, arr);
      }
      const rank = (l: (typeof links)[number]) =>
        (mediaById.get(l.mediaId)?.isPrimary ? 0 : 1) * 1000 + (l.displayOrder ?? 0);
      for (const v of variants) {
        const ls = byVariant.get(v.id);
        if (!ls?.length) continue;
        const best = [...ls].sort((a, b) => rank(a) - rank(b))[0];
        const url = best ? mediaById.get(best.mediaId)?.storageUrl : null;
        if (url) (v as any).imageUrl = url;
      }
    }
  } catch {
    // Media enrichment is optional.
  }
  return variants;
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

/**
 * Resolves each material's primary image (material-level media link,
 * variant_id NULL) onto `imageUrl` for admin list display.
 */
export async function attachMaterialImageUrls(
  materials: Array<IStudioV2MaterialRecord & { imageUrl?: string | null }>,
  client?: IDbClient
): Promise<void> {
  if (materials.length === 0) return;
  try {
    const mediaRepo = getMediaRepo();
    const links = await mediaRepo.findMaterialMediaByMaterialIds(
      materials.map((m) => m.id),
      client
    );
    const matLinks = links.filter((l) => !l.variantId);
    if (matLinks.length === 0) return;
    const mediaRows = await mediaRepo.findMediaByIds(
      [...new Set(matLinks.map((l) => l.mediaId))],
      client
    );
    const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
    const byMaterial = new Map<string, typeof matLinks>();
    for (const l of matLinks) {
      const arr = byMaterial.get(l.materialId) ?? [];
      arr.push(l);
      byMaterial.set(l.materialId, arr);
    }
    const rank = (l: (typeof matLinks)[number]) =>
      (mediaById.get(l.mediaId)?.isPrimary ? 0 : 1) * 1000 + (l.displayOrder ?? 0);
    for (const m of materials) {
      const mLinks = byMaterial.get(m.id);
      if (!mLinks?.length) {
        m.imageUrl = null;
        continue;
      }
      const best = [...mLinks].sort((a, b) => rank(a) - rank(b))[0];
      m.imageUrl = best ? (mediaById.get(best.mediaId)?.storageUrl ?? null) : null;
    }
  } catch {
    // Media tables may be unavailable on unmigrated environments — leave imageUrl unset.
  }
}

/**
 * Distinct variant sizes per material (from sizeMm/diameterMm/size variant
 * attributes), aggregated for the admin materials-page size filter.
 */
export async function listMaterialVariantSizes(
  client?: IDbClient
): Promise<Record<string, number[]>> {
  const rows = await getMaterialsRepo().findMaterialVariantSizes(client);
  const map: Record<string, number[]> = {};
  for (const row of rows) {
    (map[row.materialId] ??= []).push(row.size);
  }
  for (const id of Object.keys(map)) {
    map[id] = [...new Set(map[id])].sort((a, b) => a - b);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Variant picker for the legacy customization-option admin form
// ---------------------------------------------------------------------------

export interface IStudioVariantPickerMaterial {
  id: string;
  _id: string;
  name: string;
  materialName: string;
  materialCode: string;
  baseUnitId: string;
  imageUrl: string | null;
  baseSellingRate: number;
  variants: Array<{
    id: string;
    sku: string | null;
    variantSku: string | null;
    name: string | null;
    variantName: string | null;
    color: string | null;
    finish: string | null;
    stock: number;
    sellingRate: number;
    imageUrl: string | null;
    isActive: boolean;
    linkToCustomization: boolean;
    lowStockThreshold: number | null;
    variantAttributes: Record<string, any>;
  }>;
}

/**
 * Active materials (optionally filtered by material type code, e.g. "charm")
 * with their active variants, available stock and resolved image URLs — the
 * shape the customization-option admin form needs to link options to studio
 * variants without re-uploading photos.
 */
export async function listAdminMaterialVariantPicker(
  typeCode?: string,
  client?: IDbClient,
  opts?: { allVariants?: boolean }
): Promise<IStudioVariantPickerMaterial[]> {
  let materialTypeId: string | undefined;
  if (typeCode && typeCode.trim()) {
    const type = await getConfigRepo().findMaterialTypeByCode(typeCode.trim(), client);
    if (!type || !type.isActive) return [];
    materialTypeId = type.id;
  }

  const materials = await getMaterialsRepo().findAllMaterials(
    { materialTypeId, activeOnly: opts?.allVariants ? undefined : true },
    client
  );
  if (materials.length === 0) return [];

  const materialsRepo = getMaterialsRepo();
  const variantsMap = await materialsRepo.findVariantsByMaterialIds(
    materials.map((m) => m.id),
    opts?.allVariants ? false : true,
    client
  );
  const variantsByMaterial = materials.map((m) => variantsMap.get(m.id) ?? []);

  // Available stock per variant (on_hand - reserved) in each material's base unit.
  const availableByVariant = new Map<string, number>();
  await Promise.all(
    materials.map(async (m, i) => {
      const ids = variantsByMaterial[i].map((v) => v.id);
      if (ids.length === 0) return;
      const qtys = await materialsRepo.findAvailableQuantities(ids, m.baseUnitId, client);
      for (const [vid, qty] of qtys) availableByVariant.set(vid, qty);
    })
  );

  // Resolve material/variant images through studio_material_media links.
  const mediaRepo = getMediaRepo();
  const materialIds = materials.map((m) => m.id);
  const variantIds = variantsByMaterial.flat().map((v) => v.id);
  let matLinks: Awaited<ReturnType<typeof mediaRepo.findMaterialMediaByMaterialIds>> = [];
  let varLinks: Awaited<ReturnType<typeof mediaRepo.findMaterialMediaByVariantIds>> = [];
  try {
    [matLinks, varLinks] = await Promise.all([
      mediaRepo.findMaterialMediaByMaterialIds(materialIds, client),
      mediaRepo.findMaterialMediaByVariantIds(variantIds, client),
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
  const bestUrl = (links: typeof matLinks) => {
    const best = [...links].sort((a, b) => rank(a) - rank(b))[0];
    return best ? (mediaById.get(best.mediaId)?.storageUrl ?? null) : null;
  };
  const materialImages = new Map<string, string>();
  const variantImages = new Map<string, string>();
  for (const [id, links] of byMaterial) {
    const url = bestUrl(links);
    if (url) materialImages.set(id, url);
  }
  for (const [id, links] of byVariant) {
    const url = bestUrl(links);
    if (url) variantImages.set(id, url);
  }

  const pickAttr = (attrs: any, keys: string[]): string | null => {
    if (!attrs || typeof attrs !== "object") return null;
    const lower = new Map(Object.keys(attrs).map((k) => [k.toLowerCase(), k]));
    for (const k of keys) {
      const real = lower.get(k);
      if (real && attrs[real] != null && attrs[real] !== "") return String(attrs[real]);
    }
    return null;
  };

  return materials.map((m, i) => ({
    id: m.id,
    _id: m.id,
    name: m.materialName,
    materialName: m.materialName,
    materialCode: m.materialCode,
    baseUnitId: m.baseUnitId,
    imageUrl: materialImages.get(m.id) ?? null,
    baseSellingRate: m.baseSellingRate,
    variants: variantsByMaterial[i]
      .filter((v) => opts?.allVariants || (v.isActive && v.linkToCustomization !== false))
      .map((v) => ({
        id: v.id,
        sku: v.variantSku,
        variantSku: v.variantSku,
        name: v.variantName,
        variantName: v.variantName,
        color: pickAttr(v.variantAttributes, ["color", "colour", "gemstone", "stone"]),
        finish: pickAttr(v.variantAttributes, ["finish", "metalfinish"]),
        stock: availableByVariant.get(v.id) ?? 0,
        sellingRate: m.baseSellingRate + (v.sellingRateModifier ?? 0),
        imageUrl: variantImages.get(v.id) ?? materialImages.get(m.id) ?? null,
        isActive: v.isActive,
        linkToCustomization: v.linkToCustomization !== false,
        lowStockThreshold: v.lowStockThreshold ?? null,
        variantAttributes: v.variantAttributes ?? {},
      })),
  }));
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
      finish: data.finish ?? null,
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
      linkToCustomization: data.linkToCustomization ?? true,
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
