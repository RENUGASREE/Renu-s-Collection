/**
 * ============================================================================
 * Studio Pricing Service (Phase 2C)
 * ============================================================================
 *
 * Authoritative server-side price calculation for Studio V2 designs.
 *
 * Pricing rules (approved architecture):
 * 1. Base price =
 *      recipe variant selling rates × quantities
 *      + customer making charges
 *      + additional_base_charge
 *    When `base_price_override` is set it replaces the whole base computation.
 * 2. Included customization options add no additional customer charge.
 * 3. Other customization options follow configured pricing rules.
 * 4. Seller-assortment options use weighted-average pricing based on
 *    explicit `variant_attributes.assortmentWeight` percentages that must
 *    total exactly 100.00% across all eligible variants (invalid or
 *    incomplete configuration is rejected — no default weight).
 * 5. purchase_cost / purchase_cost_modifier / internal_labour_cost are
 *    internal-only and NEVER appear in customer-facing results.
 *
 * Pricing-rule engine (data-driven; config tables may be empty):
 * - studio_pricing_rules (active, ordered by priority ASC)
 *   - scope_type.scope_type: 'global' | 'material' | 'variant' |
 *     'category' | 'base_design' (category = studio category, was
 *     'construction_method' before migration 037)
 *   - conditions: condition_type 'always' | 'material' | 'min_quantity' |
 *     'variant_attribute'
 *   - linked charges via studio_pricing_rule_charges → studio_pricing_charges
 * - charge behavior_code: 'fixed' | 'per_unit' | 'percentage' | 'included' | 'waived'
 * - rule behavior_code: 'add_charge' | 'discount' | 'include'
 */

import { PostgresStudioBaseDesignsRepository } from "../repositories/postgres-studio-base-designs.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresStudioPricingRepository } from "../repositories/postgres-studio-pricing.repository.js";
import { PostgresStudioConfigRepository } from "../repositories/postgres-studio-config.repository.js";
import * as categoryService from "./studio-category.service.js";
import type {
  IStudioV2BaseDesignRecord,
  IStudioV2BaseDesignComponentRecord,
  IStudioV2MaterialRecord,
  IStudioV2MaterialVariantRecord,
  IStudioV2PricingRuleRecord,
  IStudioV2PricingChargeRecord,
  IStudioV2PricingRuleConditionRecord,
  IStudioV2PricingRuleChargeRecord,
  IDbClient,
} from "../types/database.types.js";
import type {
  IStudioV2ComponentSelection,
  IStudioV2CustomerChoice,
  IStudioV2PriceBreakdown,
  IStudioV2PriceLine,
} from "../types/studio-v2.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { resolveAssortmentPercentages } from "../utils/studio-assortment.js";
import { PostgresDatabase } from "../db/postgres.js";
import type { IDbPool } from "../types/database.types.js";

// ---------------------------------------------------------------------------
// Dependency Injection
// ---------------------------------------------------------------------------

let activePool: IDbPool | null = null;
let activeBaseDesignsRepo: PostgresStudioBaseDesignsRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;
let activePricingRepo: PostgresStudioPricingRepository | null = null;
let activeConfigRepo: PostgresStudioConfigRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getBaseDesignsRepo(): PostgresStudioBaseDesignsRepository {
  if (!activeBaseDesignsRepo) activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(getPool());
  return activeBaseDesignsRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

function getPricingRepo(): PostgresStudioPricingRepository {
  if (!activePricingRepo) activePricingRepo = new PostgresStudioPricingRepository(getPool());
  return activePricingRepo;
}

function getConfigRepo(): PostgresStudioConfigRepository {
  if (!activeConfigRepo) activeConfigRepo = new PostgresStudioConfigRepository(getPool());
  return activeConfigRepo;
}

export function setStudioPricingDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
  activePricingRepo = new PostgresStudioPricingRepository(pool);
  activeConfigRepo = new PostgresStudioConfigRepository(pool);
  invalidateStudioPricingCache();
}

// ---------------------------------------------------------------------------
// Short-lived non-transactional cache (bypassed whenever `client` is passed)
// ---------------------------------------------------------------------------

const QUOTE_CACHE_TTL_MS = 30_000;
const quoteMetadataCache = new Map<string, { at: number; promise: Promise<any> }>();

export function invalidateStudioPricingCache(): void {
  quoteMetadataCache.clear();
}

function cachedRead<T>(
  key: string,
  client: IDbClient | undefined,
  loader: () => Promise<T>
): Promise<T> {
  // Never serve cached data inside a DB transaction (e.g. SERIALIZABLE checkout).
  if (client) return loader();
  const hit = quoteMetadataCache.get(key);
  if (hit && Date.now() - hit.at < QUOTE_CACHE_TTL_MS) {
    return hit.promise as Promise<T>;
  }
  const promise = loader().catch((err) => {
    quoteMetadataCache.delete(key);
    throw err;
  });
  quoteMetadataCache.set(key, { at: Date.now(), promise });
  return promise;
}

// ---------------------------------------------------------------------------
// Rate helpers
// ---------------------------------------------------------------------------

/** Customer selling rate for a material+variant pair (never includes costs). */
export function computeSellingRate(
  material: Pick<IStudioV2MaterialRecord, "baseSellingRate">,
  variant?: Pick<IStudioV2MaterialVariantRecord, "sellingRateModifier"> | null
): number {
  return Number(material.baseSellingRate ?? 0) + Number(variant?.sellingRateModifier ?? 0);
}

/**
 * Weighted-average selling rate across a set of variants for seller
 * assortment. Every eligible variant must carry an explicit
 * `variant_attributes.assortmentWeight` percentage (0.01–100.00, ≤2
 * decimals) and the percentages must total exactly 100.00% — invalid or
 * incomplete configuration is rejected, never silently equal-weighted.
 */
export function computeAssortmentRate(
  variants: Array<Pick<IStudioV2MaterialVariantRecord, "sellingRateModifier"> & { variantAttributes?: any; id?: string; variantSku?: string | null }>,
  baseSellingRate: number
): number {
  if (variants.length === 0) return Number(baseSellingRate ?? 0);
  const percentages = resolveAssortmentPercentages(variants);
  let weightedSum = 0;
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const rate = Number(baseSellingRate) + Number(v.sellingRateModifier ?? 0);
    weightedSum += rate * (percentages[i] / 100);
  }
  return weightedSum;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Rule engine
// ---------------------------------------------------------------------------

interface IRuleContext {
  baseDesign: IStudioV2BaseDesignRecord;
  selections: IStudioV2ComponentSelection[];
  subtotal: number;
  quantity: number;
}

async function loadRulesCatalog(client?: IDbClient) {
  const pricingRepo = getPricingRepo();
  const configRepo = getConfigRepo();

  const [rules, scopeTypes, behaviors, chargeBehaviors, allCharges] = await Promise.all([
    pricingRepo.findAllPricingRules({ activeOnly: true }, client),
    configRepo.findAllPricingScopeTypes(true, client),
    configRepo.findAllPricingRuleBehaviors(true, client),
    configRepo.findAllPricingChargeBehaviors(true, client),
    typeof pricingRepo.findAllPricingCharges === "function"
      ? pricingRepo.findAllPricingCharges({ activeOnly: true }, client)
      : Promise.resolve([] as IStudioV2PricingChargeRecord[]),
  ]);

  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  const ruleIds = sorted.map((r) => r.id);
  let allConditionsByRule: Map<string, IStudioV2PricingRuleConditionRecord[]>;
  let allRuleChargesByRule: Map<string, IStudioV2PricingRuleChargeRecord[]>;

  if (
    ruleIds.length > 0 &&
    typeof pricingRepo.findConditionsByRuleIds === "function" &&
    typeof pricingRepo.findChargesByRuleIds === "function"
  ) {
    [allConditionsByRule, allRuleChargesByRule] = await Promise.all([
      pricingRepo.findConditionsByRuleIds(ruleIds, client),
      pricingRepo.findChargesByRuleIds(ruleIds, client),
    ]);
  } else {
    allConditionsByRule = new Map();
    allRuleChargesByRule = new Map();
    await Promise.all(
      sorted.map(async (rule) => {
        const [conds, links] = await Promise.all([
          pricingRepo.findConditionsByRuleId(rule.id, client),
          pricingRepo.findChargesByRuleId(rule.id, client),
        ]);
        allConditionsByRule.set(rule.id, conds);
        allRuleChargesByRule.set(rule.id, links);
      })
    );
  }

  return {
    sorted,
    scopeById: new Map(scopeTypes.map((s) => [s.id, s.scopeType])),
    behaviorById: new Map(behaviors.map((b) => [b.id, b.behaviorCode])),
    chargeBehaviorById: new Map(chargeBehaviors.map((b) => [b.id, b.behaviorCode])),
    chargeById: new Map(allCharges.map((c) => [c.id, c])),
    allChargesCount: allCharges.length,
    allConditionsByRule,
    allRuleChargesByRule,
  };
}

async function loadApplicableRules(ctx: IRuleContext, client?: IDbClient) {
  const pricingRepo = getPricingRepo();
  const catalog = await cachedRead("rules_catalog", client, () => loadRulesCatalog(client));
  const {
    sorted,
    scopeById,
    behaviorById,
    chargeBehaviorById,
    chargeById,
    allChargesCount,
    allConditionsByRule,
    allRuleChargesByRule,
  } = catalog;

  const candidateRules = sorted.filter((rule) => {
    const scopeType = scopeById.get(rule.scopeTypeId) ?? "global";
    return scopeMatches(scopeType, rule, ctx);
  });

  const applicable: Array<{
    rule: IStudioV2PricingRuleRecord;
    scopeType: string;
    behaviorCode: string;
    charges: Array<{ charge: IStudioV2PricingChargeRecord; behaviorCode: string }>;
    includeMaterialIds: string[];
    includeAll: boolean;
  }> = [];

  for (const rule of candidateRules) {
    const scopeType = scopeById.get(rule.scopeTypeId) ?? "global";
    const conditions = allConditionsByRule.get(rule.id) ?? [];
    if (!conditions.every((c) => conditionMatches(c.conditionType, c.conditionValue, c.materialId, ctx))) {
      continue;
    }

    const ruleCharges = allRuleChargesByRule.get(rule.id) ?? [];
    const charges: Array<{ charge: IStudioV2PricingChargeRecord; behaviorCode: string }> = [];
    for (const rc of ruleCharges) {
      let charge: IStudioV2PricingChargeRecord | null | undefined = chargeById.get(rc.chargeId);
      if (charge === undefined && allChargesCount === 0) {
        charge = await pricingRepo.findPricingChargeById(rc.chargeId, client);
      }
      if (!charge || !charge.isActive) continue;
      charges.push({ charge, behaviorCode: chargeBehaviorById.get(charge.behaviorId) ?? "fixed" });
    }

    const behaviorCode = behaviorById.get(rule.behaviorId) ?? "add_charge";
    applicable.push({
      rule,
      scopeType,
      behaviorCode,
      charges,
      includeMaterialIds:
        behaviorCode === "include"
          ? conditions.map((c) => c.materialId).filter((id): id is string => Boolean(id))
          : [],
      includeAll:
        behaviorCode === "include" &&
        conditions.some(
          (c) =>
            !c.materialId || (c.conditionType || "always").toLowerCase() === "always"
        ),
    });
  }

  return { applicable, chargeBehaviorById };
}

function scopeMatches(
  scopeType: string,
  rule: IStudioV2PricingRuleRecord,
  ctx: IRuleContext
): boolean {
  switch (scopeType) {
    case "global":
      return true;
    case "base_design":
      return rule.ruleCode.toLowerCase().includes(ctx.baseDesign.designCode.toLowerCase()) ||
        ctx.selections.some((s) => s.materialId === ctx.baseDesign.id);
    case "category":
    case "construction_method": // legacy scope_type value (pre-037)
      return ctx.selections.some(
        (s) => (s.categoryId ?? s.constructionMethodId) === rule.ruleCode
      );
    case "material":
    case "variant":
      // Material/variant-scoped rules are gated by their conditions.
      return true;
    default:
      return true;
  }
}

function conditionMatches(
  conditionType: string,
  conditionValue: any,
  materialId: string | null,
  ctx: IRuleContext
): boolean {
  switch ((conditionType || "always").toLowerCase()) {
    case "always":
    case "":
      return true;
    case "material":
      if (!materialId) return true;
      return ctx.selections.some((s) => s.materialId === materialId);
    case "min_quantity": {
      const min = Number(conditionValue?.min ?? conditionValue ?? 0);
      const totalQty = ctx.selections.reduce((acc, s) => acc + s.quantity, 0);
      return totalQty >= min;
    }
    case "variant_attribute": {
      const key = String(conditionValue?.key ?? conditionValue?.attribute ?? "");
      const expected = conditionValue?.value;
      if (!key) return true;
      return ctx.selections.some((s) => {
        const attrs = (s as any).variantAttributes;
        return attrs && String(attrs[key]) === String(expected);
      });
    }
    case "design_category":
    case "design_subcategory": {
      const raw =
        typeof conditionValue === "string"
          ? conditionValue
          : String(conditionValue?.value ?? conditionValue?.prefix ?? conditionValue?.key ?? "");
      const trimmed = raw.trim();
      if (!trimmed) return true;
      if (isValidEntityId(trimmed)) {
        return conditionType.toLowerCase() === "design_category"
          ? ctx.baseDesign.categoryId === trimmed
          : ctx.baseDesign.subcategoryId === trimmed;
      }
      // Design codes look like MW-NOHANG-SILVER / EL-SINGLE-GOLD:
      // segment 0 = category (bracelet family), segment 1 = subcategory (style).
      const token = trimmed.toUpperCase();
      const parts = String(ctx.baseDesign.designCode ?? "").split("-");
      const idx = conditionType.toLowerCase() === "design_category" ? 0 : 1;
      return (parts[idx] ?? "").toUpperCase() === token;
    }
    default:
      return true;
  }
}

function applyChargeValue(
  behaviorCode: string,
  chargeValue: number,
  ctx: IRuleContext,
  base: number
): number {
  switch (behaviorCode) {
    case "per_unit":
      return chargeValue * ctx.quantity;
    case "percentage":
      return round2((base * chargeValue) / 100);
    case "fixed":
    default:
      return chargeValue;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ICalculateDesignPriceInput {
  baseDesignId: string;
  /** Customer customization choices (may be empty). */
  choices?: IStudioV2CustomerChoice[];
  /** Cart quantity — prices are per design unit unless noted. */
  quantity?: number;
  client?: IDbClient;
}

export interface ICalculatedDesign {
  baseDesign: IStudioV2BaseDesignRecord;
  components: IStudioV2ComponentSelection[];
  priceBreakdown: IStudioV2PriceBreakdown;
  unitPrice: number;
}

interface QuoteResolveCache {
  profiles: Map<string, Promise<categoryService.ICategoryConstructionProfile | null>>;
  roles: Map<string, Promise<any>>;
  materials: Map<string, Promise<IStudioV2MaterialRecord | null>>;
  variants: Map<string, Promise<IStudioV2MaterialVariantRecord | null>>;
  variantsByMaterial: Map<string, Promise<IStudioV2MaterialVariantRecord[]>>;
}

function createQuoteResolveCache(): QuoteResolveCache {
  return {
    profiles: new Map(),
    roles: new Map(),
    materials: new Map(),
    variants: new Map(),
    variantsByMaterial: new Map(),
  };
}

function cachedLookup<T>(map: Map<string, Promise<T>>, key: string, loader: () => Promise<T>): Promise<T> {
  const existing = map.get(key);
  if (existing) return existing;
  const created = loader();
  map.set(key, created);
  return created;
}

/**
 * Resolves and prices a complete Studio V2 design.
 * Throws AppError on invalid/incompatible input.
 */
export async function calculateDesignPrice(
  input: ICalculateDesignPriceInput
): Promise<ICalculatedDesign> {
  const client = input.client;
  const quantity = input.quantity && input.quantity > 0 ? Math.floor(input.quantity) : 1;

  if (!isValidEntityId(input.baseDesignId)) {
    throw new AppError("Invalid base design id", 400);
  }

  const [baseDesign, recipeComponents] = await Promise.all([
    cachedRead(`bd:${input.baseDesignId}`, client, () =>
      getBaseDesignsRepo().findBaseDesignById(input.baseDesignId, client)
    ),
    cachedRead(`bd_comp:${input.baseDesignId}`, client, () =>
      getBaseDesignsRepo().findComponentsByBaseDesignId(input.baseDesignId, undefined, client)
    ),
  ]);
  if (!baseDesign || !baseDesign.isActive) {
    throw new AppError("Base design not found or inactive", 404);
  }

  // ---- 1. Resolve fixed recipe components -------------------------------
  if (recipeComponents.length === 0) {
    throw new AppError("Base design has no construction recipe", 400);
  }

  const resolveCache = createQuoteResolveCache();
  const components: IStudioV2ComponentSelection[] = [];
  const lines: IStudioV2PriceLine[] = [];
  let recipeSubtotal = 0;

  // Resolve all recipe components in parallel with per-quote deduplicated lookups.
  const resolvedRecipes = await Promise.all(
    recipeComponents.map((comp) => resolveRecipeComponent(comp, client, resolveCache))
  );
  for (const resolved of resolvedRecipes) {
    components.push(resolved.selection);
    recipeSubtotal += resolved.selection.lineTotal;
    lines.push({
      label: resolved.selection.materialName ?? "Recipe component",
      amount: resolved.selection.lineTotal,
      kind: "base_recipe",
      detail: `${resolved.selection.variantSku ?? "variant"} × ${resolved.selection.quantity}`,
    });
  }

  // Per-design flat "Base charge": when the admin sets it, the itemized
  // recipe material lines collapse into a single line (typically the sum of
  // the base materials' selling cost, admin-adjustable per design). The BOM
  // components above are still resolved — they drive inventory and snapshots.
  const baseCharge =
    baseDesign.baseCharge === null || baseDesign.baseCharge === undefined
      ? null
      : Number(baseDesign.baseCharge);
  if (baseCharge !== null) {
    lines.length = 0;
    lines.push({
      label: "Base charge",
      amount: round2(baseCharge),
      kind: "base_recipe",
      detail: `${recipeComponents.length} base component${recipeComponents.length === 1 ? "" : "s"}`,
    });
    recipeSubtotal = round2(baseCharge);
  }

  // ---- 2. Resolve customer customization choices -------------------------
  // Choices are restricted to studio categories used by the base design's
  // recipe, the design's own category/subcategory, or sibling subcategories
  // sharing the same parent category (e.g. switching bracelet styles from an
  // existing draft) — a client cannot attach unrelated categories/materials.
  const allowedCategoryIds = new Set(
    [
      ...recipeComponents.map((c) => c.categoryId ?? c.constructionMethodId ?? ""),
      baseDesign.categoryId ?? "",
      baseDesign.subcategoryId ?? "",
    ].filter(Boolean)
  );
  const choices = input.choices ?? [];
  const hasUnknownChoiceCat = choices.some((ch) => {
    const cid = ch.categoryId ?? ch.constructionMethodId ?? "";
    return isValidEntityId(cid) && !allowedCategoryIds.has(cid);
  });
  if (hasUnknownChoiceCat && baseDesign.categoryId) {
    const siblingCats = await categoryService.listCategories(
      { parentId: baseDesign.categoryId, activeOnly: true },
      client
    );
    for (const cat of siblingCats) {
      allowedCategoryIds.add(cat.id);
    }
  }

  const choiceResults = await Promise.all(
    choices.map((choice, i) => resolveCustomerChoice(choice, i, client, allowedCategoryIds, resolveCache))
  );
  for (const resolved of choiceResults) {
    components.push(resolved.selection);
  }

  // ---- 2b. Jump-ring auto-add for charm selections ------------------------
  // Each charm-type customization unit consumes one jump ring matching the
  // charm MATERIAL's finish tag (material-level `finish`; unset -> silver).
  // Ring selections are appended as components so checkout reserves their
  // stock, and priced as customization lines. They are marked
  // source "base_recipe" so payload repricing never treats them as customer
  // choices — they are regenerated here on every price calculation.
  const customizationMaterialIds = [
    ...new Set(choiceResults.map((r) => r.selection.materialId).filter(Boolean)),
  ];
  const ringLines: IStudioV2PriceLine[] = [];
  let ringSubtotal = 0;
  if (customizationMaterialIds.length > 0) {
    const executor = client ?? getPool();
    const infoRes = await executor.query<{ id: string; finish: string | null; type_code: string | null }>(
      `SELECT m.id, m.finish, mt.type_code
       FROM studio_materials m
       JOIN studio_material_types mt ON mt.id = m.material_type_id
       WHERE m.id::text = ANY($1::text[]);`,
      [customizationMaterialIds]
    );
    const charmFinishByMaterial = new Map<string, "gold" | "silver">();
    for (const row of infoRes.rows) {
      if (row.type_code === "charm") {
        const f = String(row.finish ?? "").toLowerCase();
        charmFinishByMaterial.set(String(row.id), f.includes("gold") ? "gold" : "silver");
      }
    }
    if (charmFinishByMaterial.size > 0) {
      const { resolveJumpRingVariant } = await import("./product-customization-inventory.service.js");
      const neededFinishes = [...new Set(
        choiceResults
          .map((r) => charmFinishByMaterial.get(r.selection.materialId))
          .filter((f): f is "gold" | "silver" => Boolean(f))
      )];
      const rings = await Promise.all(
        neededFinishes.map((finish) => resolveJumpRingVariant(finish, client))
      );
      for (let fi = 0; fi < neededFinishes.length; fi++) {
        const finish = neededFinishes[fi];
        const ring = rings[fi];
        if (!ring) continue; // surfaced as unmapped demand at reservation time
        const matching = choiceResults.filter(
          (r) => charmFinishByMaterial.get(r.selection.materialId) === finish
        );
        const qty = matching.reduce((a, r) => a + r.selection.quantity, 0);
        if (qty <= 0) continue;
        const lineTotal = round2(ring.rate * qty);
        ringSubtotal += lineTotal;
        components.push({
          categoryId: matching[0].selection.categoryId ?? matching[0].selection.constructionMethodId ?? "",
          constructionMethodId: matching[0].selection.categoryId ?? matching[0].selection.constructionMethodId,
          componentRoleId: null,
          materialId: ring.materialId,
          variantId: ring.variantId,
          materialName: ring.materialName,
          variantName: ring.variantName,
          variantSku: ring.variantSku,
          quantity: qty,
          unitId: ring.unitId,
          unitRate: round2(ring.rate),
          lineTotal,
          source: "base_recipe",
          positionOrder: 2000,
        });
        ringLines.push({
          label: `${ring.materialName}${ring.variantName ? ` (${ring.variantName})` : ""} jump ring`,
          amount: lineTotal,
          kind: "customization",
          detail: `${finish === "gold" ? "Gold" : "Silver"} × ${qty}`,
        });
      }
    }
  }

  // ---- 3. Making charges + additional base charge + pricing rules --------
  const ctx: IRuleContext = {
    baseDesign,
    selections: components,
    subtotal: recipeSubtotal,
    quantity,
  };

  const { applicable } = await loadApplicableRules(ctx, client);

  // Authoritative "included" marking: only admin-configured pricing rules
  // (behavior 'include') may zero out a customization charge. Client-supplied
  // `included` flags are never trusted at this layer.
  const includeAll = applicable.some((e) => e.behaviorCode === "include" && e.includeAll);
  const includeMaterialIds = new Set<string>();
  for (const e of applicable) {
    if (e.behaviorCode === "include") {
      for (const id of e.includeMaterialIds) includeMaterialIds.add(id);
    }
  }
  if (includeAll || includeMaterialIds.size > 0) {
    for (const c of components) {
      if (c.source !== "customization" || c.isIncluded) continue;
      if (includeAll || includeMaterialIds.has(c.materialId)) {
        c.isIncluded = true;
        c.lineTotal = 0;
      }
    }
  }

  let customizationSubtotal = 0;
  const lines2: IStudioV2PriceLine[] = [];
  for (const resolved of choiceResults) {
    const s = resolved.selection;
    if (!s.isIncluded) {
      customizationSubtotal += s.lineTotal;
      lines2.push({
        label: s.materialName ?? "Customization",
        amount: s.lineTotal,
        kind: "customization",
        detail: s.assortment
          ? "seller assortment (weighted average)"
          : `${s.variantSku ?? "variant"} × ${s.quantity}`,
      });
    } else {
      lines2.push({
        label: `${s.materialName ?? "Customization"} (included)`,
        amount: 0,
        kind: "customization",
        detail: "included in base price",
      });
    }
  }
  lines.push(...lines2);
  lines.push(...ringLines);
  customizationSubtotal = round2(customizationSubtotal + ringSubtotal);
  ctx.subtotal = recipeSubtotal + customizationSubtotal;

  let makingCharges = 0;
  let pricingRuleCharges = 0;
  const runningSubtotal = recipeSubtotal + customizationSubtotal;

  for (const entry of applicable) {
    if (entry.behaviorCode === "include") continue;
    for (const { charge, behaviorCode } of entry.charges) {
      if (behaviorCode === "included" || behaviorCode === "waived") continue;
      const amount = applyChargeValue(behaviorCode, charge.chargeValue, ctx, runningSubtotal);
      const rounded = round2(amount);
      if (rounded === 0) continue;
      // Charges scoped 'global' are treated as making/service charges;
      // everything else counts as pricing-rule charges.
      if (entry.scopeType === "global") {
        makingCharges += rounded;
      } else {
        pricingRuleCharges += rounded;
      }
      lines.push({
        label: charge.chargeName,
        amount: rounded,
        kind: entry.scopeType === "global" ? "making_charge" : "pricing_rule",
        detail: charge.chargeCode,
      });
    }
  }

  const additionalBaseCharge = Number(baseDesign.additionalBaseCharge ?? 0);
  if (additionalBaseCharge > 0) {
    lines.push({
      label: "Additional base charge",
      amount: additionalBaseCharge,
      kind: "additional_base_charge",
    });
  }

  // ---- 4. Compose base price --------------------------------------------
  const basePriceOverride = baseDesign.basePriceOverride;
  let unitPrice: number;
  let effectiveRecipeSubtotal = recipeSubtotal;
  let effectiveMakingCharges = makingCharges;
  let effectiveAdditional = additionalBaseCharge;
  let effectiveRuleCharges = pricingRuleCharges;

  if (basePriceOverride !== null && basePriceOverride !== undefined) {
    // Override replaces recipe + making + additional base computation.
    unitPrice = round2(Number(basePriceOverride)) + customizationSubtotal + pricingRuleCharges;
    effectiveRecipeSubtotal = 0;
    effectiveMakingCharges = 0;
    effectiveAdditional = 0;
    // Re-label lines for transparency
    lines.length = 0;
    lines.push({ label: "Base design price (override)", amount: Number(basePriceOverride), kind: "base_recipe" });
    for (const c of components.filter((c) => c.source === "customization" && !c.isIncluded)) {
      lines.push({ label: c.materialName ?? "Customization", amount: c.lineTotal, kind: "customization" });
    }
    lines.push(...ringLines);
  } else {
    unitPrice = round2(
      recipeSubtotal + customizationSubtotal + makingCharges + additionalBaseCharge + pricingRuleCharges
    );
  }

  const priceBreakdown: IStudioV2PriceBreakdown = {
    recipeSubtotal: round2(effectiveRecipeSubtotal),
    customizationSubtotal: round2(customizationSubtotal),
    makingCharges: round2(effectiveMakingCharges),
    additionalBaseCharge: round2(effectiveAdditional),
    pricingRuleCharges: round2(effectiveRuleCharges),
    basePriceOverride: basePriceOverride === null || basePriceOverride === undefined ? null : Number(basePriceOverride),
    baseCharge,
    unitPrice,
    lines,
  };

  return { baseDesign, components, priceBreakdown, unitPrice };
}

// ---------------------------------------------------------------------------
// Component resolvers
// ---------------------------------------------------------------------------

function createQuoteAccessors(client: IDbClient | undefined, cache?: QuoteResolveCache) {
  const wrap = <T>(map: Map<string, Promise<T>> | undefined, prefix: string, id: string, loader: () => Promise<T>) =>
    map
      ? cachedLookup(map, id, () => cachedRead(`${prefix}:${id}`, client, loader))
      : cachedRead(`${prefix}:${id}`, client, loader);

  return {
    getMaterial: (id: string) =>
      wrap(cache?.materials, "mat", id, () => getMaterialsRepo().findMaterialById(id, client)),
    getProfile: (id: string) =>
      wrap(cache?.profiles, "prof", id, () => categoryService.resolveConstructionProfile(id, client)),
    getRole: (id: string) =>
      wrap(cache?.roles, "role", id, () => getConfigRepo().findComponentRoleById(id, client)),
    getVariant: (id: string) =>
      wrap(cache?.variants, "var", id, () => getMaterialsRepo().findVariantById(id, client)),
    getVariantsByMaterial: (id: string) =>
      wrap(cache?.variantsByMaterial, "vbm", id, () => getMaterialsRepo().findVariantsByMaterialId(id, true, client)),
  };
}

async function resolveRecipeComponent(
  comp: IStudioV2BaseDesignComponentRecord,
  client?: IDbClient,
  cache?: QuoteResolveCache
): Promise<{ selection: IStudioV2ComponentSelection }> {
  const categoryId = comp.categoryId ?? comp.constructionMethodId ?? "";
  const { getVariant, getProfile, getRole, getMaterial } = createQuoteAccessors(client, cache);

  const [variant, profile] = await Promise.all([
    getVariant(comp.variantId),
    categoryId ? getProfile(categoryId) : Promise.resolve(null),
  ]);
  if (!variant || !variant.isActive) {
    throw new AppError(`Recipe variant ${comp.variantId} is missing or inactive`, 400);
  }
  const [role, material] = await Promise.all([
    profile?.componentRoleId ? getRole(profile.componentRoleId) : Promise.resolve(null),
    getMaterial(variant.materialId),
  ]);
  if (!material || !material.isActive) {
    throw new AppError(`Recipe material for variant ${comp.variantId} is missing or inactive`, 400);
  }

  const unitRate = computeSellingRate(material, variant);
  const lineTotal = round2(unitRate * comp.requiredQuantity);

  return {
    selection: {
      categoryId,
      constructionMethodId: categoryId,
      componentRoleId: role?.id ?? null,
      materialId: material.id,
      variantId: variant.id,
      materialName: material.materialName,
      variantName: variant.variantName,
      variantSku: variant.variantSku,
      quantity: comp.requiredQuantity,
      unitId: comp.unitId,
      unitRate: round2(unitRate),
      lineTotal,
      source: "base_recipe",
      positionOrder: comp.positionOrder,
    },
  };
}

async function resolveCustomerChoice(
  choice: IStudioV2CustomerChoice,
  index: number,
  client?: IDbClient,
  allowedCategoryIds?: Set<string>,
  cache?: QuoteResolveCache
): Promise<{ selection: IStudioV2ComponentSelection }> {
  // Accept the new categoryId field; legacy constructionMethodId payloads are
  // treated as category ids (same identifier space after migration 037).
  const categoryId = choice.categoryId ?? choice.constructionMethodId ?? "";
  if (!isValidEntityId(categoryId)) {
    throw new AppError(`Choice ${index}: invalid category id`, 400);
  }
  if (!isValidEntityId(choice.materialId)) {
    throw new AppError(`Choice ${index}: invalid material id`, 400);
  }
  if (allowedCategoryIds && !allowedCategoryIds.has(categoryId)) {
    throw new AppError(
      `Choice ${index}: category is not part of this base design`,
      400
    );
  }

  const { getMaterial, getProfile, getRole, getVariant, getVariantsByMaterial } = createQuoteAccessors(client, cache);

  const [material, profile] = await Promise.all([
    getMaterial(choice.materialId),
    getProfile(categoryId),
  ]);
  if (!material || !material.isActive) {
    throw new AppError(`Choice ${index}: material not found or inactive`, 400);
  }
  if (!profile || !profile.category.isActive) {
    throw new AppError(`Choice ${index}: category not found or inactive`, 400);
  }
  const role = profile.componentRoleId ? await getRole(profile.componentRoleId) : null;
  const methodMaterials = profile.materials;

  // If the category declares permitted materials, the selected material must
  // be among them — prevents unauthorized material pairing.
  if (methodMaterials.length > 0) {
    const permitted = new Set(methodMaterials.map((m) => m.materialId));
    if (!permitted.has(material.id)) {
      throw new AppError(
        `Choice ${index}: material is not permitted for this category`,
        400
      );
    }
  }

  const quantity = choice.quantity && choice.quantity > 0 ? choice.quantity : 1;
  const unitId = choice.unitId || material.baseUnitId;
  if (!isValidEntityId(unitId)) {
    throw new AppError(`Choice ${index}: invalid unit id`, 400);
  }

  const isIncluded = Boolean(choice.included);

  // Selection policy: 'seller_random' requirements never honour a customer-
  // supplied variantId — the choice is always resolved as seller assortment
  // below, so an explicit variant can never bypass the policy.
  const permittedEntry = methodMaterials.find((m) => m.materialId === material.id);
  const sellerRandom = permittedEntry?.selectionPolicy === "seller_random";

  if (choice.variantId && !sellerRandom) {
    if (!isValidEntityId(choice.variantId)) {
      throw new AppError(`Choice ${index}: invalid variant id`, 400);
    }
    const variant = await getVariant(choice.variantId);
    if (!variant || !variant.isActive || variant.materialId !== material.id) {
      throw new AppError(`Choice ${index}: variant not found, inactive, or does not belong to material`, 400);
    }
    const unitRate = computeSellingRate(material, variant);
    return {
      selection: {
        categoryId,
        constructionMethodId: categoryId,
        componentRoleId: role?.id ?? null,
        materialId: material.id,
        variantId: variant.id,
        materialName: material.materialName,
        variantName: variant.variantName,
        variantSku: variant.variantSku,
        quantity,
        unitId,
        unitRate: round2(unitRate),
        lineTotal: isIncluded ? 0 : round2(unitRate * quantity),
        isIncluded,
        source: "customization",
        positionOrder: 1000 + index,
      },
    };
  }

  // Seller assortment: no explicit variant — weighted-average pricing and all
  // eligible variants reserved until fulfillment.
  let variants = await getVariantsByMaterial(material.id);
  if (sellerRandom) {
    // Seller-random policies only ever allocate variants with stock on hand.
    // Filter the eligible pool to variants whose available quantity
    // (on_hand - reserved) in the choice unit is greater than zero.
    const stockedFlags = await Promise.all(
      variants.map(async (v) => {
        const inv = await getMaterialsRepo().findInventoryByVariantId(v.id, unitId, client);
        const available = inv ? Math.max(0, Number(inv.onHandQuantity) - Number(inv.reservedQuantity)) : 0;
        return available > 0;
      })
    );
    variants = variants.filter((_, i) => stockedFlags[i]);
  }
  if (variants.length === 0) {
    throw new AppError(`Choice ${index}: material has no active variants for assortment`, 400);
  }
  const avgRate = computeAssortmentRate(variants, material.baseSellingRate);
  return {
    selection: {
      categoryId,
      constructionMethodId: categoryId,
      componentRoleId: role?.id ?? null,
      materialId: material.id,
      variantId: null,
      materialName: material.materialName,
      variantName: null,
      variantSku: null,
      eligibleVariantIds: variants.map((v) => v.id),
      assortment: true,
      selectionPolicy: sellerRandom ? "seller_random" : "customer_selects",
      quantity,
      unitId,
      unitRate: round2(avgRate),
      lineTotal: isIncluded ? 0 : round2(avgRate * quantity),
      isIncluded,
      source: "customization",
      positionOrder: 1000 + index,
    },
  };
}

// ---------------------------------------------------------------------------
// Payload repricing (checkout integrity)
// ---------------------------------------------------------------------------

/**
 * Re-prices a persisted Studio V2 design payload server-side. Reconstructs
 * the original customer choices from `components` (source === "customization")
 * and recomputes the authoritative price — used at checkout so a tampered
 * client-side `unitPrice` can never reach the order.
 */
export async function repriceDesignPayload(
  payload: {
    baseDesignId: string;
    components?: Array<{
      categoryId?: string;
      constructionMethodId?: string;
      materialId: string;
      variantId?: string | null;
      quantity: number;
      unitId: string;
      isIncluded?: boolean;
      source?: string;
    }>;
  },
  client?: IDbClient
): Promise<ICalculatedDesign> {
  if (!payload?.baseDesignId) {
    throw new AppError("Design payload is missing baseDesignId", 400);
  }

  // Only customization selections are customer-controlled. Base-recipe
  // components embedded in the payload are ignored — the recipe is always
  // reloaded from the published base design. `isIncluded` is deliberately
  // NOT trusted: inclusion is decided by admin pricing rules inside
  // calculateDesignPrice.
  const choices: IStudioV2CustomerChoice[] = (payload.components ?? [])
    .filter((c) => (c.source ?? "customization") === "customization")
    .map((c) => ({
      categoryId: c.categoryId ?? c.constructionMethodId,
      materialId: c.materialId,
      variantId: c.variantId ?? undefined,
      quantity: c.quantity,
      unitId: c.unitId,
    }));

  return calculateDesignPrice({
    baseDesignId: payload.baseDesignId,
    choices,
    client,
  });
}

// ---------------------------------------------------------------------------
// Admin CRUD passthrough
// ---------------------------------------------------------------------------

export async function listPricingRules(activeOnly?: boolean, client?: IDbClient) {
  return getPricingRepo().findAllPricingRules({ activeOnly }, client);
}

/** Batch-loads pricing rules with their conditions and resolved linked charges. */
export async function listPricingRulesWithDetails(activeOnly?: boolean, client?: IDbClient) {
  const pricingRepo = getPricingRepo();
  const rules = await pricingRepo.findAllPricingRules({ activeOnly }, client);
  if (rules.length === 0) return [];

  const ruleIds = rules.map((r) => r.id);
  const [conditionsByRule, linksByRule, allCharges] = await Promise.all([
    pricingRepo.findConditionsByRuleIds(ruleIds, client),
    pricingRepo.findChargesByRuleIds(ruleIds, client),
    pricingRepo.findAllPricingCharges({}, client),
  ]);
  const chargeById = new Map(allCharges.map((c) => [c.id, c]));

  return rules.map((rule) => ({
    ...rule,
    conditions: conditionsByRule.get(rule.id) ?? [],
    charges: (linksByRule.get(rule.id) ?? []).map((link) => ({
      ...link,
      charge: chargeById.get(link.chargeId) ?? null,
    })),
  }));
}

export async function getPricingRuleById(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid pricing rule id", 400);
  const rule = await getPricingRepo().findPricingRuleById(id, client);
  if (!rule) throw new AppError("Pricing rule not found", 404);
  return rule;
}

export async function createPricingRule(
  data: Omit<IStudioV2PricingRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
) {
  return getPricingRepo().createPricingRule(
    {
      ...data,
      priority: data.priority ?? 0,
      isActive: data.isActive ?? true,
      description: data.description ?? null,
    },
    client
  );
}

export async function updatePricingRule(
  id: string,
  data: Partial<Omit<IStudioV2PricingRuleRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
) {
  if (!isValidEntityId(id)) throw new AppError("Invalid pricing rule id", 400);
  const updated = await getPricingRepo().updatePricingRule(id, data, client);
  if (!updated) throw new AppError("Pricing rule not found", 404);
  return updated;
}

export async function listPricingCharges(activeOnly?: boolean, client?: IDbClient) {
  return getPricingRepo().findAllPricingCharges({ activeOnly }, client);
}

export async function createPricingCharge(
  data: Omit<IStudioV2PricingChargeRecord, "id" | "_id" | "createdAt" | "updatedAt">,
  client?: IDbClient
) {
  return getPricingRepo().createPricingCharge(
    {
      ...data,
      chargeValue: data.chargeValue ?? 0,
      isTaxable: data.isTaxable ?? false,
      isActive: data.isActive ?? true,
      description: data.description ?? null,
    },
    client
  );
}

export async function updatePricingCharge(
  id: string,
  data: Partial<Omit<IStudioV2PricingChargeRecord, "id" | "_id" | "createdAt" | "updatedAt">>,
  client?: IDbClient
) {
  if (!isValidEntityId(id)) throw new AppError("Invalid pricing charge id", 400);
  const updated = await getPricingRepo().updatePricingCharge(id, data, client);
  if (!updated) throw new AppError("Pricing charge not found", 404);
  return updated;
}

export async function deletePricingRule(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid pricing rule id", 400);
  const run = (tx?: IDbClient) => getPricingRepo().deletePricingRule(id, tx);
  const deleted = client ? await run(client) : await PostgresDatabase.transaction(run);
  if (!deleted) throw new AppError("Pricing rule not found", 404);
  return { deleted: true };
}

export async function deletePricingCharge(id: string, client?: IDbClient) {
  if (!isValidEntityId(id)) throw new AppError("Invalid pricing charge id", 400);
  const run = (tx?: IDbClient) => getPricingRepo().deletePricingCharge(id, tx);
  const deleted = client ? await run(client) : await PostgresDatabase.transaction(run);
  if (!deleted) throw new AppError("Pricing charge not found", 404);
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Admin reads: rule conditions & linked charges
// ---------------------------------------------------------------------------

export async function listPricingRuleConditions(pricingRuleId: string, client?: IDbClient) {
  if (!isValidEntityId(pricingRuleId)) throw new AppError("Invalid pricing rule id", 400);
  return getPricingRepo().findConditionsByRuleId(pricingRuleId, client);
}

/**
 * Returns rule→charge links resolved with their charge records so admins can
 * see charge names/values without a second lookup.
 */
export async function listPricingRuleCharges(pricingRuleId: string, client?: IDbClient) {
  if (!isValidEntityId(pricingRuleId)) throw new AppError("Invalid pricing rule id", 400);
  const links = await getPricingRepo().findChargesByRuleId(pricingRuleId, client);
  const charges = await Promise.all(
    links.map(async (link) => ({
      ...link,
      charge: await getPricingRepo().findPricingChargeById(link.chargeId, client),
    }))
  );
  return charges;
}
