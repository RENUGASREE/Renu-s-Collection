/**
 * Studio V2 API module — typed wrappers over the existing apiRequest()
 * utility. All endpoints return the standard { success, data } envelope.
 *
 * Customer base: /api/v1/studio
 * Admin base:    /api/v1/admin/studio
 */

import { apiRequest, API_BASE_URL, refreshAccessToken } from "./queryClient";

const CUSTOMER = "/api/v1/studio";
const ADMIN = "/api/v1/admin/studio";

async function get<T>(url: string): Promise<T> {
  const res = await apiRequest("GET", url);
  const json = await res.json();
  return json.data as T;
}

// Short-lived cache for slow-changing catalog GETs (base designs, material
// options, config). Stock quantities may be up to 60s stale in the picker —
// the server still enforces real availability at cart/checkout reservation.
// Any admin or catalog mutation clears getCache immediately so changes show
// up without waiting for TTL expiry.
const GET_CACHE_TTL_MS = 60_000;
const QUOTE_CACHE_TTL_MS = 15_000;
const getCache = new Map<string, { at: number; value: Promise<unknown> }>();
const quoteCache = new Map<string, { at: number; value: Promise<StudioPriceQuote> }>();

export function clearStudioCache() {
  getCache.clear();
  quoteCache.clear();
}

function getCached<T>(url: string): Promise<T> {
  const hit = getCache.get(url);
  if (hit && Date.now() - hit.at < GET_CACHE_TTL_MS) {
    return hit.value as Promise<T>;
  }
  const value = get<T>(url);
  getCache.set(url, { at: Date.now(), value });
  value.catch(() => getCache.delete(url));
  return value;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await apiRequest("POST", url, body);
  const json = await res.json();
  if (!url.endsWith("/price-quote") && !url.endsWith("/validate-design")) {
    clearStudioCache();
  }
  return json.data as T;
}

async function patch<T>(url: string, body?: unknown): Promise<T> {
  const res = await apiRequest("PATCH", url, body);
  const json = await res.json();
  clearStudioCache();
  return json.data as T;
}

async function put<T>(url: string, body?: unknown): Promise<T> {
  const res = await apiRequest("PUT", url, body);
  const json = await res.json();
  clearStudioCache();
  return json.data as T;
}

async function del<T = unknown>(url: string): Promise<T> {
  const res = await apiRequest("DELETE", url);
  const json = await res.json().catch(() => ({}));
  clearStudioCache();
  return json.data as T;
}

// ---------------------------------------------------------------------------
// Shared types (mirror backend records — customer-safe fields only)
// ---------------------------------------------------------------------------

export interface StudioMedia {
  id: string;
  mediaTypeId: string;
  storagePath: string;
  storageUrl: string | null;
  altText: string | null;
  isPrimary: boolean;
  displayOrder?: number;
}

export type StudioCategoryStatus = "draft" | "coming_soon" | "published";

export interface StudioCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string | null;
  coverImageUrl: string | null;
  displayOrder: number;
  isActive: boolean;
  isPublished: boolean;
  status: StudioCategoryStatus;
  /** Construction profile (was: construction method) — root categories only. */
  componentRoleId?: string | null;
  assemblyConfig?: Record<string, any> | null;
  baseMaterialType?: string | null;
  subcategories?: StudioCategory[];
  designCount?: number;
}

/** Permitted material requirement attached to a category's profile. */
export interface StudioCategoryMaterial {
  id: string;
  categoryId: string;
  materialId: string;
  requiredQuantity: number;
  unitId: string;
  isOptional: boolean;
  positionOrder: number;
  selectionPolicy: "customer_selects" | "seller_random";
}

export interface StudioBaseDesign {
  id: string;
  designCode: string;
  designName: string;
  description: string | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  additionalBaseCharge: number;
  basePriceOverride: number | null;
  baseCharge?: number | null;
  isActive: boolean;
  assemblyConfig?: Record<string, any> | null;
  previewMedia?: StudioMedia | null;
}

export interface StudioBaseDesignComponent {
  id: string;
  baseDesignId: string;
  /** Studio category supplying the construction profile (migration 037). */
  categoryId?: string;
  /** @deprecated Use categoryId. */
  constructionMethodId?: string;
  variantId: string;
  /** Parent material of variantId (joined server-side; may be absent on stale cache). */
  materialId?: string | null;
  requiredQuantity: number;
  unitId: string;
  isPrimaryMethod: boolean;
  positionOrder: number;
}

export interface StudioBaseDesignDetail {
  design: StudioBaseDesign;
  components: StudioBaseDesignComponent[];
  primaryMethodComponent: StudioBaseDesignComponent | null;
  media: StudioMedia[];
}

export interface StudioVariantOption {
  id: string;
  variantSku: string | null;
  variantName: string | null;
  variantAttributes: Record<string, any>;
  sellingRateModifier: number;
  /** Optional min/max units of this variant allowed in one design (NULL = unlimited). */
  minCount?: number | null;
  maxCount?: number | null;
  /** Units currently available in stock (on_hand - reserved). 0/absent = none. */
  availableQuantity?: number | null;
  /** Optional admin-uploaded image for this variant (falls back to material image / colour swatch). */
  imageUrl?: string | null;
}

export interface StudioCustomizationMaterial {
  materialId: string;
  materialCode: string;
  materialName: string;
  description: string | null;
  materialTypeId: string;
  baseSellingRate: number;
  baseUnitId: string;
  /** Material-level finish tag (e.g. "silver", "gold") — free text. */
  finish?: string | null;
  isOptional: boolean;
  requiredQuantity: number;
  unitId: string;
  positionOrder: number;
  /** Optional admin-uploaded image for this material. */
  imageUrl?: string | null;
  /** 'customer_selects' (default) or 'seller_random' — seller_random materials
   *  return an empty variants array; the seller allocates the SKU at fulfillment. */
  selectionPolicy?: "customer_selects" | "seller_random";
  variants: StudioVariantOption[];
}

export interface StudioCustomizationSlot {
  /** Studio category id (authoritative). */
  categoryId?: string;
  /** @deprecated Alias of categoryId kept for older payloads. */
  constructionMethodId?: string;
  methodCode: string;
  methodName: string;
  description: string | null;
  componentRoleId: string;
  componentRoleCode: string | null;
  componentRoleName: string | null;
  isPrimaryMethod: boolean;
  /** Admin-defined assembly/visual config for this construction method */
  assemblyConfig?: Record<string, any> | null;
  materials: StudioCustomizationMaterial[];
}

/** Resolved design-level limits (bead/charm caps) for a base design. */
export interface StudioDesignLimits {
  minBeads: number;
  maxBeads: number;
  maxCharms: number;
  charmCountMode: "total_units" | "distinct_types";
  /** Which scope supplied the values: 'design' | 'style' | 'family' | 'default'. */
  source: string;
}

export interface StudioDesignLimitRecord {
  id: string;
  scopeType: "family" | "style" | "design";
  scopeKey: string;
  minBeads: number | null;
  maxBeads: number | null;
  maxCharms: number | null;
  charmCountMode: "total_units" | "distinct_types" | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudioCustomizationOptions {
  baseDesignId: string;
  designCode: string;
  designName: string;
  /** Design-level admin assembly config (saved assemblyStructure lives here) */
  assemblyConfig?: Record<string, any> | null;
  /** Resolved bead/charm caps configured in Admin -> Studio -> Design Limits. */
  limits?: StudioDesignLimits | null;
  slots: StudioCustomizationSlot[];
}

export interface StudioComponentSelection {
  categoryId?: string;
  /** @deprecated Use categoryId. */
  constructionMethodId?: string;
  componentRoleId?: string | null;
  materialId: string;
  variantId?: string | null;
  materialName?: string | null;
  variantName?: string | null;
  variantSku?: string | null;
  eligibleVariantIds?: string[];
  assortment?: boolean;
  quantity: number;
  unitId: string;
  unitRate: number;
  lineTotal: number;
  isIncluded?: boolean;
  source: "base_recipe" | "customization";
  positionOrder?: number;
}

export interface StudioPriceBreakdown {
  recipeSubtotal: number;
  customizationSubtotal: number;
  makingCharges: number;
  additionalBaseCharge: number;
  pricingRuleCharges: number;
  basePriceOverride: number | null;
  baseCharge?: number | null;
  unitPrice: number;
  lines: Array<{ label: string; amount: number; kind: string; detail?: string }>;
}

export interface StudioPriceQuote {
  baseDesignId: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  priceBreakdown: StudioPriceBreakdown;
  components: StudioComponentSelection[];
}

export interface StudioDesignPayload {
  version: 2;
  baseDesignId: string;
  designCode?: string;
  designName: string;
  components: StudioComponentSelection[];
  unitPrice: number;
  priceBreakdown: StudioPriceBreakdown;
  previewImageUrl?: string | null;
  /** Ordered per-unit bead sequence — individual placements with stable IDs */
  beadSequence?: Array<{
    id?: string;
    kind?: "recipe" | "placement";
    materialId: string;
    variantId?: string | null;
    assortment?: boolean;
  }>;
}

export interface StudioMaterial {
  id: string;
  materialTypeId: string;
  materialCode: string;
  materialName: string;
  description: string | null;
  baseSellingRate: number;
  baseUnitId: string;
  purchaseCost?: number | null;
  purchaseCostModifier?: number | null;
  internalLabourCost?: number | null;
  /** Material-level finish tag (e.g. "silver", "gold") — free text. */
  finish?: string | null;
  /** Primary material image URL (admin list). */
  imageUrl?: string | null;
  isActive: boolean;
  variants?: StudioVariantRecord[];
}

export interface StudioVariantRecord {
  id: string;
  materialId: string;
  variantSku: string | null;
  variantName: string | null;
  variantAttributes: Record<string, any>;
  sellingRateModifier: number;
  lowStockThreshold: number | null;
  isActive: boolean;
  minCount?: number | null;
  maxCount?: number | null;
  /** When true (default), this variant appears in the customization-option
   *  admin form's variant picker for linking options to studio variants. */
  linkToCustomization?: boolean;
  /** Admin-uploaded image for this variant (customer variants endpoint). */
  imageUrl?: string | null;
}

/** @deprecated Construction methods were replaced by category profiles
 *  (migration 037). Kept as a type alias for legacy references. */
export type StudioConstructionMethod = StudioCategory;
/** @deprecated Use StudioCategoryMaterial. */
export type StudioConstructionMaterial = StudioCategoryMaterial;

export interface StudioLookups {
  materialTypes: Array<{ id: string; typeCode?: string; typeName?: string; [k: string]: any }>;
  units: Array<{ id: string; unitCode?: string; unitName?: string; unitType?: string; [k: string]: any }>;
  componentRoles: Array<{ id: string; roleCode: string; roleName: string; [k: string]: any }>;
  chargeBehaviors: Array<{ id: string; behaviorCode: string; [k: string]: any }>;
  ruleBehaviors: Array<{ id: string; behaviorCode: string; [k: string]: any }>;
  scopeTypes: Array<{ id: string; scopeType: string; [k: string]: any }>;
  compatBehaviors: Array<{ id: string; behaviorCode?: string; behaviorName?: string; [k: string]: any }>;
  uiBehaviors: Array<{ id: string; behaviorCode?: string; behaviorName?: string; [k: string]: any }>;
  mediaTypes: Array<{ id: string; typeCode?: string; typeName?: string; [k: string]: any }>;
}

// ---------------------------------------------------------------------------
// Customer endpoints
// ---------------------------------------------------------------------------

export const studioApi = {
  // ---- Gallery / detail ----
  listBaseDesigns: () => getCached<StudioBaseDesign[]>(`${CUSTOMER}/base-designs`),
  getBaseDesign: (id: string) => getCached<StudioBaseDesignDetail>(`${CUSTOMER}/base-designs/${id}`),
  getCustomizationOptions: (id: string) =>
    getCached<StudioCustomizationOptions>(`${CUSTOMER}/base-designs/${id}/customization-options`),
  listCategories: () => getCached<StudioCategory[]>(`${CUSTOMER}/categories`),
  listMaterialTypes: () =>
    getCached<Array<{ id: string; typeCode?: string; typeName?: string; [k: string]: any }>>(
      `${CUSTOMER}/config/material-types`
    ),

  // ---- Pricing / validation ----
  priceQuote: (body: {
    baseDesignId: string;
    quantity?: number;
    choices?: Array<{
      categoryId?: string;
      constructionMethodId?: string;
      materialId: string;
      variantId?: string;
      quantity?: number;
      unitId?: string;
      included?: boolean;
    }>;
  }) => {
    const key = JSON.stringify(body);
    const hit = quoteCache.get(key);
    if (hit && Date.now() - hit.at < QUOTE_CACHE_TTL_MS) {
      return hit.value;
    }
    const value = post<StudioPriceQuote>(`${CUSTOMER}/price-quote`, body);
    quoteCache.set(key, { at: Date.now(), value });
    value.catch(() => quoteCache.delete(key));
    return value;
  },

  validateDesign: (payload: StudioDesignPayload) =>
    post<{ valid: boolean; serverUnitPrice: number; suppliedUnitPrice: number }>(
      `${CUSTOMER}/validate-design`,
      payload
    ),

  listMaterials: (filters?: { materialTypeId?: string; baseUnitId?: string }) => {
    const q = new URLSearchParams();
    if (filters?.materialTypeId) q.set("materialTypeId", filters.materialTypeId);
    if (filters?.baseUnitId) q.set("baseUnitId", filters.baseUnitId);
    const qs = q.toString();
    return getCached<any[]>(`${CUSTOMER}/materials${qs ? `?${qs}` : ""}`);
  },

  getMaterialVariants: (materialId: string) =>
    get<StudioVariantRecord[]>(`${CUSTOMER}/materials/${materialId}/variants`),

  addDesignToCart: (studioDesign: StudioDesignPayload, quantity = 1) =>
    post<unknown>(`/api/v1/cart/studio-design`, { studioDesign, quantity }),
};

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

export const adminStudioApi = {
  getLookups: () => get<StudioLookups>(`${ADMIN}/config/lookups`),

  // Configurable lookup values (material types, units, component roles).
  // Edit/activate/deactivate always available; hard delete only succeeds
  // when nothing references the record (otherwise the API returns 409).
  createMaterialType: (body: {
    typeCode: string; typeName: string; description?: string | null;
    isActive?: boolean; displayOrder?: number;
  }) => post<Record<string, any>>(`${ADMIN}/config/material-types`, body),
  updateMaterialType: (id: string, body: Partial<{
    typeCode: string; typeName: string; description: string | null;
    isActive: boolean; displayOrder: number;
  }>) => patch<Record<string, any>>(`${ADMIN}/config/material-types/${id}`, body),
  deleteMaterialType: (id: string) => del(`${ADMIN}/config/material-types/${id}`),

  createMeasurementUnit: (body: {
    unitCode: string; unitName: string; unitType: string;
    baseUnitId?: string | null; conversionFactor?: number;
    decimalPrecision?: number; isActive?: boolean;
  }) => post<Record<string, any>>(`${ADMIN}/config/units`, body),
  updateMeasurementUnit: (id: string, body: Partial<{
    unitCode: string; unitName: string; unitType: string;
    baseUnitId: string | null; conversionFactor: number;
    decimalPrecision: number; isActive: boolean;
  }>) => patch<Record<string, any>>(`${ADMIN}/config/units/${id}`, body),
  deleteMeasurementUnit: (id: string) => del(`${ADMIN}/config/units/${id}`),

  createComponentRole: (body: {
    roleCode: string; roleName: string; description?: string | null;
    defaultUnitId?: string | null; isActive?: boolean;
  }) => post<Record<string, any>>(`${ADMIN}/config/component-roles`, body),
  updateComponentRole: (id: string, body: Partial<{
    roleCode: string; roleName: string; description: string | null;
    defaultUnitId: string | null; isActive: boolean;
  }>) => patch<Record<string, any>>(`${ADMIN}/config/component-roles/${id}`, body),
  deleteComponentRole: (id: string) => del(`${ADMIN}/config/component-roles/${id}`),

  // Materials & variants
  listMaterials: (filters?: { materialTypeId?: string; baseUnitId?: string; activeOnly?: boolean; includeVariants?: boolean; allVariants?: boolean }) => {
    const q = new URLSearchParams();
    if (filters?.materialTypeId) q.set("materialTypeId", filters.materialTypeId);
    if (filters?.baseUnitId) q.set("baseUnitId", filters.baseUnitId);
    if (filters?.activeOnly !== undefined) q.set("activeOnly", String(filters.activeOnly));
    if (filters?.includeVariants) q.set("includeVariants", "true");
    if (filters?.allVariants) q.set("allVariants", "true");
    const qs = q.toString();
    return get<StudioMaterial[]>(`${ADMIN}/materials${qs ? `?${qs}` : ""}`);
  },
  /** materialId -> distinct variant sizes (mm) from variant attributes */
  getMaterialVariantSizes: () =>
    get<Record<string, number[]>>(`${ADMIN}/materials/variant-sizes`),
  getMaterial: (id: string) => get<StudioMaterial>(`${ADMIN}/materials/${id}`),
  createMaterial: (body: Record<string, unknown>) => post<StudioMaterial>(`${ADMIN}/materials`, body),
  updateMaterial: (id: string, body: Record<string, unknown>) => patch<StudioMaterial>(`${ADMIN}/materials/${id}`, body),
  deleteMaterial: (id: string) => del(`${ADMIN}/materials/${id}`),
  createVariant: (body: Record<string, unknown>) => post<StudioVariantRecord>(`${ADMIN}/variants`, body),
  updateVariant: (id: string, body: Record<string, unknown>) => patch<StudioVariantRecord>(`${ADMIN}/variants/${id}`, body),
  deleteVariant: (id: string) => del(`${ADMIN}/variants/${id}`),

  // Inventory
  getInventory: (variantId: string, unitId: string) =>
    get<{ inventory: any; available: number }>(`${ADMIN}/inventory/${variantId}/${unitId}`),
  restock: (body: { variantId: string; unitId: string; quantity: number; notes?: string }) =>
    post<unknown>(`${ADMIN}/inventory/restock`, body),
  adjustInventory: (body: { variantId: string; unitId: string; quantityDelta: number; notes?: string }) =>
    post<unknown>(`${ADMIN}/inventory/adjust`, body),

  // Category construction profiles: permitted materials per category
  listCategoryMaterials: (categoryId: string) =>
    get<StudioCategoryMaterial[]>(`${ADMIN}/categories/${categoryId}/materials`),
  createCategoryMaterial: (categoryId: string, body: Omit<Record<string, unknown>, "categoryId">) =>
    post<StudioCategoryMaterial>(`${ADMIN}/categories/${categoryId}/materials`, body),
  replaceCategoryMaterials: (categoryId: string, materials: Array<Omit<Record<string, unknown>, "categoryId">>) =>
    put<StudioCategoryMaterial[]>(`${ADMIN}/categories/${categoryId}/materials`, { materials }),
  updateCategoryMaterial: (id: string, body: Record<string, unknown>) =>
    patch<StudioCategoryMaterial>(`${ADMIN}/category-materials/${id}`, body),
  deleteCategoryMaterial: (id: string) => del(`${ADMIN}/category-materials/${id}`),

  // Base designs
  listBaseDesigns: (filters?: { activeOnly?: boolean }) => {
    const q = filters?.activeOnly !== undefined ? `?activeOnly=${filters.activeOnly}` : "";
    return get<StudioBaseDesign[]>(`${ADMIN}/base-designs${q}`);
  },
  getBaseDesign: (id: string) =>
    get<{ design: StudioBaseDesign; components: StudioBaseDesignComponent[]; primaryMethodComponent: any; media: StudioMedia[] }>(
      `${ADMIN}/base-designs/${id}`
    ),
  createBaseDesign: (body: Record<string, unknown>) => post<StudioBaseDesign>(`${ADMIN}/base-designs`, body),
  updateBaseDesign: (id: string, body: Record<string, unknown>) => patch<StudioBaseDesign>(`${ADMIN}/base-designs/${id}`, body),
  validateBaseDesign: (id: string) => post<{ valid: boolean; errors: string[] }>(`${ADMIN}/base-designs/${id}/validate`),
  createBaseDesignComponent: (body: Record<string, unknown>) => post<any>(`${ADMIN}/base-design-components`, body),
  updateBaseDesignComponent: (id: string, body: Record<string, unknown>) =>
    patch<any>(`${ADMIN}/base-design-components/${id}`, body),
  deleteBaseDesignComponent: (id: string) => del(`${ADMIN}/base-design-components/${id}`),
  deleteBaseDesign: (id: string) => del(`${ADMIN}/base-designs/${id}`),

  // Studio categories (hierarchy: roots -> subcategories; designs link to them)
  listCategories: (filters?: { parentId?: string | null; activeOnly?: boolean; tree?: boolean }) => {
    const q = new URLSearchParams();
    if (filters?.tree) q.set("tree", "true");
    else {
      if (filters?.parentId !== undefined) q.set("parentId", filters.parentId ?? "null");
      if (filters?.activeOnly !== undefined) q.set("activeOnly", String(filters.activeOnly));
    }
    const qs = q.toString();
    return get<StudioCategory[]>(`${ADMIN}/categories${qs ? `?${qs}` : ""}`);
  },
  createCategory: (body: Record<string, unknown>) => post<StudioCategory>(`${ADMIN}/categories`, body),
  updateCategory: (id: string, body: Record<string, unknown>) => patch<StudioCategory>(`${ADMIN}/categories/${id}`, body),
  deleteCategory: (id: string) => del(`${ADMIN}/categories/${id}`),
  /** Resolved construction profile (role + permitted materials) for a
   *  category node — inherits from ancestors when unset. */
  getCategoryProfile: (id: string) =>
    get<{ category: StudioCategory; componentRoleId: string | null; assemblyConfig: Record<string, any> | null; baseMaterialType: string | null; materials: StudioCategoryMaterial[] } | null>(
      `${ADMIN}/categories/${id}/profile`
    ),
  getCategoryProfiles: (ids?: string[]) => {
    const q = ids && ids.length > 0 ? `?ids=${encodeURIComponent(ids.join(","))}` : "";
    return get<Record<string, { category: StudioCategory; componentRoleId: string | null; assemblyConfig: Record<string, any> | null; baseMaterialType: string | null; materials: StudioCategoryMaterial[] } | null>>(
      `${ADMIN}/categories/profiles${q}`
    );
  },

  // Design limits (bead/charm caps per family/style/design scope)
  listDesignLimits: () => get<StudioDesignLimitRecord[]>(`${ADMIN}/design-limits`),
  createDesignLimit: (body: Record<string, unknown>) => post<StudioDesignLimitRecord>(`${ADMIN}/design-limits`, body),
  updateDesignLimit: (id: string, body: Record<string, unknown>) => patch<StudioDesignLimitRecord>(`${ADMIN}/design-limits/${id}`, body),
  deleteDesignLimit: (id: string) => del(`${ADMIN}/design-limits/${id}`),

  // Pricing
  listPricingRules: (activeOnly?: boolean, includeDetails?: boolean) => {
    const q = new URLSearchParams();
    if (activeOnly) q.set("activeOnly", "true");
    if (includeDetails) q.set("includeDetails", "true");
    const qs = q.toString();
    return get<any[]>(`${ADMIN}/pricing/rules${qs ? `?${qs}` : ""}`);
  },
  createPricingRule: (body: Record<string, unknown>) => post<any>(`${ADMIN}/pricing/rules`, body),
  updatePricingRule: (id: string, body: Record<string, unknown>) => patch<any>(`${ADMIN}/pricing/rules/${id}`, body),
  listPricingCharges: (activeOnly?: boolean) =>
    get<any[]>(`${ADMIN}/pricing/charges${activeOnly ? "?activeOnly=true" : ""}`),
  createPricingCharge: (body: Record<string, unknown>) => post<any>(`${ADMIN}/pricing/charges`, body),
  updatePricingCharge: (id: string, body: Record<string, unknown>) => patch<any>(`${ADMIN}/pricing/charges/${id}`, body),
  deletePricingRule: (id: string) => del(`${ADMIN}/pricing/rules/${id}`),
  deletePricingCharge: (id: string) => del(`${ADMIN}/pricing/charges/${id}`),
  deletePricingRuleCondition: (id: string) => del(`${ADMIN}/pricing/rule-conditions/${id}`),
  unlinkRuleCharge: (ruleId: string, chargeId: string) => del(`${ADMIN}/pricing/rule-charges/${ruleId}/${chargeId}`),
  linkRuleCharge: (body: { pricingRuleId: string; chargeId: string }) =>
    post<any>(`${ADMIN}/pricing/rule-charges`, body),
  addRuleCondition: (body: { pricingRuleId: string; materialId?: string | null; conditionType: string; conditionValue?: any }) =>
    post<any>(`${ADMIN}/pricing/rule-conditions`, body),
  getPricingRuleConditions: (ruleId: string) => get<any[]>(`${ADMIN}/pricing/rules/${ruleId}/conditions`),
  getPricingRuleCharges: (ruleId: string) => get<any[]>(`${ADMIN}/pricing/rules/${ruleId}/charges`),

  // Compatibility
  listCompatibilityRules: (activeOnly?: boolean) =>
    get<any[]>(`${ADMIN}/compatibility/rules${activeOnly ? "?activeOnly=true" : ""}`),
  createCompatibilityRule: (body: Record<string, unknown>) => post<any>(`${ADMIN}/compatibility/rules`, body),
  updateCompatibilityRule: (id: string, body: Record<string, unknown>) => patch<any>(`${ADMIN}/compatibility/rules/${id}`, body),
  addCompatibilityRuleMaterial: (body: { compatibilityRuleId: string; materialId: string; materialGroup?: string | null }) =>
    post<any>(`${ADMIN}/compatibility/rule-materials`, body),
  deleteCompatibilityRuleMaterial: (id: string) => del(`${ADMIN}/compatibility/rule-materials/${id}`),
  deleteCompatibilityRule: (id: string) => del(`${ADMIN}/compatibility/rules/${id}`),

  // Media
  listMedia: (filters?: { mediaTypeId?: string; isPrimary?: boolean }) => {
    const q = new URLSearchParams();
    if (filters?.mediaTypeId) q.set("mediaTypeId", filters.mediaTypeId);
    if (filters?.isPrimary !== undefined) q.set("isPrimary", String(filters.isPrimary));
    const qs = q.toString();
    return get<StudioMedia[]>(`${ADMIN}/media${qs ? `?${qs}` : ""}`);
  },
  updateMedia: (id: string, body: Record<string, unknown>) => patch<StudioMedia>(`${ADMIN}/media/${id}`, body),
  deleteMedia: (id: string) => del(`${ADMIN}/media/${id}`),
  /** Removes media rows whose storage object no longer exists in the bucket. */
  cleanupMissingMedia: () =>
    post<{ checked: number; removed: number }>(`${ADMIN}/media/cleanup-missing`, {}),
  linkMediaToMaterial: (mediaId: string, materialId: string, displayOrder = 0, variantId?: string | null) =>
    post<any>(`${ADMIN}/media/${mediaId}/link-material`, { materialId, displayOrder, variantId: variantId ?? undefined }),
  unlinkMediaFromMaterial: (mediaId: string, materialId: string, variantId?: string | null) =>
    del(`${ADMIN}/media/${mediaId}/link-material/${materialId}${variantId ? `?variantId=${variantId}` : ""}`),
  linkMediaToDesign: (mediaId: string, baseDesignId: string, displayOrder = 0) =>
    post<any>(`${ADMIN}/media/${mediaId}/link-design`, { baseDesignId, displayOrder }),
  unlinkMediaFromDesign: (mediaId: string, baseDesignId: string) =>
    del(`${ADMIN}/media/${mediaId}/link-design/${baseDesignId}`),

  // Reservations / orders
  getReservation: (id: string) => get<{ reservation: any; items: any[] }>(`${ADMIN}/reservations/${id}`),
  getOrderSnapshots: (orderId: string) => get<any[]>(`${ADMIN}/orders/${orderId}/snapshots`),
  fulfillOrder: (body: {
    orderId: string;
    studioItems: Array<{
      payload: StudioDesignPayload;
      quantity: number;
      reservationId?: string | null;
      customerDesignId?: string | null;
      assortmentChoices?: Record<string, string>;
    }>;
  }) => post<{ consumed: number; skipped: number; releasedAlternatives: number; results: any[] }>(
    `${ADMIN}/orders/${body.orderId}/fulfill`,
    { studioItems: body.studioItems }
  ),
};

/**
 * Uploads a Studio media file (multipart, field name "file") to
 * POST /api/v1/admin/studio/media. Mirrors uploadImageFiles auth/refresh
 * handling but targets the Studio endpoint.
 */
export async function uploadStudioMedia(
  file: File,
  fields: {
    mediaTypeId?: string;
    altText?: string;
    isPrimary?: boolean;
    materialId?: string;
    variantId?: string;
    baseDesignId?: string;
    displayOrder?: number;
  } = {}
): Promise<StudioMedia> {
  const doUpload = (token: string | null) =>
    new Promise<any>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE_URL}${ADMIN}/media`);
      xhr.withCredentials = true;
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

      xhr.onload = () => {
        let json: any = null;
        try { json = JSON.parse(xhr.responseText); } catch { /* ignore */ }
        if (xhr.status >= 200 && xhr.status < 300 && json?.success) {
          resolve(json.data);
        } else {
          const err: any = new Error(json?.message || json?.error || `Upload failed (${xhr.status})`);
          err.status = xhr.status;
          reject(err);
        }
      };
      xhr.onerror = () => reject(new Error("Network error during upload"));

      const fd = new FormData();
      fd.append("file", file);
      if (fields.mediaTypeId) fd.append("mediaTypeId", fields.mediaTypeId);
      if (fields.altText) fd.append("altText", fields.altText);
      if (fields.isPrimary !== undefined) fd.append("isPrimary", String(fields.isPrimary));
      if (fields.materialId) fd.append("materialId", fields.materialId);
      if (fields.variantId) fd.append("variantId", fields.variantId);
      if (fields.baseDesignId) fd.append("baseDesignId", fields.baseDesignId);
      if (fields.displayOrder !== undefined) fd.append("displayOrder", String(fields.displayOrder));
      xhr.send(fd);
    });

  let token = localStorage.getItem("authToken");
  try {
    return await doUpload(token);
  } catch (err: any) {
    const isUnauthorized =
      err?.status === 401 ||
      String(err?.message || "").toLowerCase().includes("token") ||
      String(err?.message || "").toLowerCase().includes("unauthorized");
    if (isUnauthorized) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        token = localStorage.getItem("authToken");
        return await doUpload(token);
      }
      throw new Error("Your session has expired. Please log in again.");
    }
    throw err;
  }
}
