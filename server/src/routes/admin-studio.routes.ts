/**
 * ============================================================================
 * Studio Admin Routes (Phase 2D)
 * ============================================================================
 *
 * Administrator-only Studio V2 management:
 * - Material & variant management
 * - Inventory adjustments / restock / availability
 * - Construction methods & required materials
 * - Base designs & recipe components (+ publish validation)
 * - Pricing rules, charges, conditions
 * - Compatibility rules
 * - Media upload & linking
 * - Order fulfillment (inventory consumption)
 *
 * Internal costs (purchase_cost, internal_labour_cost, inventory balances)
 * are only exposed here, never on customer routes.
 */

import { Router, Request, Response, NextFunction } from "express";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { validateBody, validateParams } from "../middleware/validate.js";
import { uploadProductImages } from "../middleware/upload.js";
import { z } from "zod";
import {
  studioV2AdminMaterialSchema,
  studioV2AdminMaterialUpdateSchema,
  studioV2AdminVariantSchema,
  studioV2AdminVariantUpdateSchema,
  studioV2AdminInventoryAdjustSchema,
  studioV2AdminInventoryAdjustDeltaSchema,
  studioV2AdminCategoryMaterialSchema,
  studioV2AdminCategoryMaterialUpdateSchema,
  studioV2AdminCategoryMaterialsReplaceSchema,
  studioV2AdminBaseDesignSchema,
  studioV2AdminBaseDesignUpdateSchema,
  studioV2AdminBaseDesignComponentSchema,
  studioV2AdminBaseDesignComponentUpdateSchema,
  studioV2AdminPricingRuleSchema,
  studioV2AdminPricingRuleUpdateSchema,
  studioV2AdminPricingChargeSchema,
  studioV2AdminPricingChargeUpdateSchema,
  studioV2AdminPricingRuleChargeSchema,
  studioV2AdminPricingRuleConditionSchema,
  studioV2AdminMaterialTypeSchema,
  studioV2AdminMaterialTypeUpdateSchema,
  studioV2AdminMeasurementUnitSchema,
  studioV2AdminMeasurementUnitUpdateSchema,
  studioV2AdminComponentRoleSchema,
  studioV2AdminComponentRoleUpdateSchema,
  studioV2AdminCompatibilityRuleSchema,
  studioV2AdminCompatibilityRuleUpdateSchema,
  studioV2AdminCompatibilityRuleMaterialSchema,
  studioV2AdminMediaUpdateSchema,
  studioV2AdminMediaLinkSchema,
  studioV2AdminStudioCategorySchema,
  studioV2AdminStudioCategoryUpdateSchema,
} from "../validators/studio.validators.js";
import * as materialService from "../services/studio-material.service.js";
import * as inventoryService from "../services/studio-inventory.service.js";
import * as productCustomizationInventory from "../services/product-customization-inventory.service.js";
import * as baseDesignService from "../services/studio-base-design.service.js";
import * as designLimitsService from "../services/studio-design-limits.service.js";
import * as pricingService from "../services/studio-pricing.service.js";
import * as compatibilityService from "../services/studio-compatibility.service.js";
import * as mediaService from "../services/studio-media.service.js";
import * as categoryService from "../services/studio-category.service.js";
import * as fulfillmentService from "../services/studio-fulfillment.service.js";
import * as configService from "../services/studio-config.service.js";
import * as reservationService from "../services/studio-reservation.service.js";
import { PostgresStudioPricingRepository } from "../repositories/postgres-studio-pricing.repository.js";
import { PostgresDatabase } from "../db/postgres.js";
import { AppError } from "../middleware/errorHandler.js";

const router = Router();

router.use(requireAuth, requireAdmin);
router.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.on("finish", () => {
      if (res.statusCode < 400) {
        pricingService.invalidateStudioPricingCache();
      }
    });
  }
  next();
});

const uuidParam = z.object({ id: z.string().uuid() });

function getPricingRepo() {
  return new PostgresStudioPricingRepository(PostgresDatabase.getPool());
}
// ===========================================================================
// Configuration lookups (admin needs full lists incl. inactive)
// ===========================================================================

router.get("/config/lookups", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [materialTypes, units, componentRoles, chargeBehaviors, ruleBehaviors,
      scopeTypes, compatBehaviors, uiBehaviors, mediaTypes] = await Promise.all([
      configService.getAllMaterialTypes(false),
      configService.getAllMeasurementUnits(false),
      configService.getAllComponentRoles(false),
      configService.getAllPricingChargeBehaviors(false),
      configService.getAllPricingRuleBehaviors(false),
      configService.getAllPricingScopeTypes(false),
      configService.getAllCompatibilityRuleBehaviors(false),
      configService.getAllUiBehaviors(false),
      configService.getAllMediaTypes(false),
    ]);
    res.json({
      success: true,
      data: { materialTypes, units, componentRoles, chargeBehaviors, ruleBehaviors, scopeTypes, compatBehaviors, uiBehaviors, mediaTypes },
    });
  } catch (error) {
    next(error);
  }
});

// Admin-managed lookup values: material types, measurement units, component
// roles. Create/edit/activate/deactivate only — no hard deletes, so records
// referenced by materials, BOMs or orders are never removed.

router.post("/config/material-types", validateBody(studioV2AdminMaterialTypeSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.createMaterialTypeAdmin(req.body);
    res.status(201).json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.patch("/config/material-types/:id", validateParams(uuidParam), validateBody(studioV2AdminMaterialTypeUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.updateMaterialTypeAdmin(req.params.id, req.body);
    res.json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.delete("/config/material-types/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await configService.deleteMaterialType(req.params.id);
    res.json({ success: true });
  } catch (error) { next(error); }
});

router.post("/config/units", validateBody(studioV2AdminMeasurementUnitSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.createMeasurementUnitAdmin(req.body);
    res.status(201).json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.patch("/config/units/:id", validateParams(uuidParam), validateBody(studioV2AdminMeasurementUnitUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.updateMeasurementUnitAdmin(req.params.id, req.body);
    res.json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.delete("/config/units/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await configService.deleteMeasurementUnit(req.params.id);
    res.json({ success: true });
  } catch (error) { next(error); }
});

router.post("/config/component-roles", validateBody(studioV2AdminComponentRoleSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.createComponentRoleAdmin(req.body);
    res.status(201).json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.patch("/config/component-roles/:id", validateParams(uuidParam), validateBody(studioV2AdminComponentRoleUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const record = await configService.updateComponentRoleAdmin(req.params.id, req.body);
    res.json({ success: true, data: record });
  } catch (error) { next(error); }
});
router.delete("/config/component-roles/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await configService.deleteComponentRole(req.params.id);
    res.json({ success: true });
  } catch (error) { next(error); }
});

// ===========================================================================
// Materials & Variants
// ===========================================================================

router.get("/materials", async (req: Request, res: Response, next: NextFunction) => {
  try {
    // includeVariants=true returns materials with variants, stock and
    // images — used by the customization-option admin form to link options
    // to studio variants. typeCode filters by material type code (e.g. charm).
    // allVariants=true includes inactive/unlinked variants (for inventory).
    if (req.query.includeVariants === "true") {
      const picker = await materialService.listAdminMaterialVariantPicker(
        typeof req.query.typeCode === "string" ? req.query.typeCode : undefined,
        undefined,
        { allVariants: req.query.allVariants === "true" }
      );
      res.json({ success: true, data: picker });
      return;
    }
    const materials = await materialService.listAdminMaterials({
      materialTypeId: typeof req.query.materialTypeId === "string" ? req.query.materialTypeId : undefined,
      baseUnitId: typeof req.query.baseUnitId === "string" ? req.query.baseUnitId : undefined,
      activeOnly: req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined,
    });
    await materialService.attachMaterialImageUrls(materials as any);
    res.json({ success: true, data: materials });
  } catch (error) {
    next(error);
  }
});

// Distinct variant sizes per material — powers the admin size filter.
// Declared before /materials/:id so the literal segment wins.
router.get("/materials/variant-sizes", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const sizes = await materialService.listMaterialVariantSizes();
    res.json({ success: true, data: sizes });
  } catch (error) {
    next(error);
  }
});

router.get("/materials/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await materialService.getAdminMaterialById(req.params.id);
    const variants = await materialService.listCustomerVariantsByMaterial(material.id, false);
    // Media links depend on migration 024 (variant_id column) — degrade to an
    // empty list until it is applied so material detail keeps working.
    let media: any[] = [];
    try {
      media = await mediaService.getMaterialMediaLinks(material.id);
    } catch {
      media = [];
    }
    res.json({ success: true, data: { ...material, variants, media } });
  } catch (error) {
    next(error);
  }
});

router.post("/materials", validateBody(studioV2AdminMaterialSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await materialService.createMaterial(req.body);
    res.status(201).json({ success: true, data: material });
  } catch (error) {
    next(error);
  }
});

router.patch("/materials/:id", validateParams(uuidParam), validateBody(studioV2AdminMaterialUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await materialService.updateMaterial(req.params.id, req.body);
    res.json({ success: true, data: material });
  } catch (error) {
    next(error);
  }
});

router.delete("/materials/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await materialService.deleteMaterial(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/variants", validateBody(studioV2AdminVariantSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const variant = await materialService.createVariant(req.body);
    res.status(201).json({ success: true, data: variant });
  } catch (error) {
    next(error);
  }
});

router.patch("/variants/:id", validateParams(uuidParam), validateBody(studioV2AdminVariantUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const variant = await materialService.updateVariant(req.params.id, req.body);
    res.json({ success: true, data: variant });
  } catch (error) {
    next(error);
  }
});

router.delete("/variants/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await materialService.deleteVariant(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Inventory
// ===========================================================================

router.get("/inventory/movements", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const movementTypes = ["restock", "reserve", "release", "consume", "adjustment", "return"];
    const balanceTypes = ["on_hand", "reserved"];
    const movementType = typeof req.query.movementType === "string" ? req.query.movementType : undefined;
    const balanceType = typeof req.query.balanceType === "string" ? req.query.balanceType : undefined;
    if (movementType && !movementTypes.includes(movementType)) {
      throw new AppError("Invalid movementType filter", 400);
    }
    if (balanceType && !balanceTypes.includes(balanceType)) {
      throw new AppError("Invalid balanceType filter", 400);
    }
    const movements = await inventoryService.listInventoryMovements({
      variantId: typeof req.query.variantId === "string" ? req.query.variantId : undefined,
      unitId: typeof req.query.unitId === "string" ? req.query.unitId : undefined,
      movementType: movementType as any,
      balanceType: balanceType as any,
      reservationItemId: typeof req.query.reservationItemId === "string" ? req.query.reservationItemId : undefined,
      referenceType: typeof req.query.referenceType === "string" ? req.query.referenceType : undefined,
      referenceId: typeof req.query.referenceId === "string" ? req.query.referenceId : undefined,
      limit: typeof req.query.limit === "string" ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data: movements });
  } catch (error) {
    next(error);
  }
});

// Which customized product orders are holding/consuming a given variant.
// NOTE: must be registered BEFORE /inventory/:variantId/:unitId or the
// param route swallows "variant-usage" as a variantId.
router.get("/inventory/variant-usage/:variantId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const usage = await productCustomizationInventory.listVariantUsage(req.params.variantId);
    res.json({ success: true, data: usage });
  } catch (error) {
    next(error);
  }
});

// Options linked to studio variants that cannot be stock-tracked.
router.get("/inventory/mapping-report", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const report = await productCustomizationInventory.getStockMappingReport();
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/:variantId/:unitId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { variantId, unitId } = req.params;
    const inventory = await inventoryService.getVariantInventory(variantId, unitId);
    const available = await inventoryService.getAvailableQuantity(variantId, unitId);
    res.json({ success: true, data: { inventory, available } });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/restock", validateBody(studioV2AdminInventoryAdjustSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const movement = await inventoryService.restockVariant(req.body);
    res.status(201).json({ success: true, data: movement });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/adjust", validateBody(studioV2AdminInventoryAdjustDeltaSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const movement = await inventoryService.adjustOnHandQuantity(req.body);
    res.status(201).json({ success: true, data: movement });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Studio Categories (admin-managed hierarchy; designs link via category_id /
// subcategory_id on studio_base_designs). Categories also carry the
// construction profile formerly managed as "construction methods"
// (component role, assembly config, permitted materials) — migration 037.
// ===========================================================================

router.get("/categories", async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.query.tree === "true") {
      const tree = await categoryService.getCategoryTree();
      res.json({ success: true, data: tree });
      return;
    }
    const categories = await categoryService.listCategories({
      parentId: req.query.parentId === "null" ? null : typeof req.query.parentId === "string" ? req.query.parentId : undefined,
      activeOnly: req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined,
    });
    res.json({ success: true, data: categories });
  } catch (error) {
    next(error);
  }
});

router.post("/categories", validateBody(studioV2AdminStudioCategorySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const category = await categoryService.createCategory(req.body);
    res.status(201).json({ success: true, data: category });
  } catch (error) {
    next(error);
  }
});

router.patch("/categories/:id", validateParams(uuidParam), validateBody(studioV2AdminStudioCategoryUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const category = await categoryService.updateCategory(req.params.id, req.body);
    res.json({ success: true, data: category });
  } catch (error) {
    next(error);
  }
});

router.delete("/categories/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await categoryService.deleteCategory(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Batch resolved construction profiles for all or selected categories.
router.get("/categories/profiles", async (req: Request, res: Response, next: NextFunction) => {
  try {
    let ids: string[] = [];
    if (typeof req.query.ids === "string" && req.query.ids.trim()) {
      ids = req.query.ids.split(",").map((s) => s.trim()).filter(Boolean);
    } else {
      const all = await categoryService.listCategories({});
      ids = all.map((c) => c.id);
    }
    const profileMap = await categoryService.resolveConstructionProfiles(ids);
    const profilesObj: Record<string, any> = {};
    for (const [k, v] of profileMap.entries()) {
      profilesObj[k] = v;
    }
    res.json({ success: true, data: profilesObj });
  } catch (error) {
    next(error);
  }
});

// Resolved construction profile for a category node (walks ancestry — a
// subcategory inherits its root's role/materials/config).
router.get("/categories/:id/profile", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await categoryService.resolveConstructionProfile(req.params.id);
    res.json({ success: true, data: profile });
  } catch (error) {
    next(error);
  }
});

// ---- Category construction profile: permitted materials -------------------

router.get("/categories/:id/materials", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const materials = await categoryService.listCategoryMaterials(req.params.id);
    res.json({ success: true, data: materials });
  } catch (error) {
    next(error);
  }
});

router.post("/categories/:id/materials", validateParams(uuidParam), validateBody(studioV2AdminCategoryMaterialSchema.omit({ categoryId: true })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await categoryService.createCategoryMaterial({
      ...req.body,
      categoryId: req.params.id,
    });
    res.status(201).json({ success: true, data: material });
  } catch (error) {
    next(error);
  }
});

router.put("/categories/:id/materials", validateParams(uuidParam), validateBody(studioV2AdminCategoryMaterialsReplaceSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const materials = await categoryService.replaceCategoryMaterials(req.params.id, req.body.materials);
    res.json({ success: true, data: materials });
  } catch (error) {
    next(error);
  }
});

router.patch("/category-materials/:id", validateParams(uuidParam), validateBody(studioV2AdminCategoryMaterialUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await categoryService.updateCategoryMaterial(req.params.id, req.body);
    if (!material) throw new AppError("Category material not found", 404);
    res.json({ success: true, data: material });
  } catch (error) {
    next(error);
  }
});

router.delete("/category-materials/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const deleted = await categoryService.deleteCategoryMaterial(req.params.id);
    if (!deleted) throw new AppError("Category material not found", 404);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Base Designs
// ===========================================================================

router.get("/base-designs", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const designs = await baseDesignService.listBaseDesigns({
      categoryId: typeof req.query.categoryId === "string" ? req.query.categoryId : undefined,
      constructionMethodId: typeof req.query.constructionMethodId === "string" ? req.query.constructionMethodId : undefined,
      activeOnly: req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined,
    });
    res.json({ success: true, data: designs });
  } catch (error) {
    next(error);
  }
});

router.get("/base-designs/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const detail = await baseDesignService.getBaseDesignWithRecipe(req.params.id);
    const media = await mediaService.getBaseDesignMediaList(req.params.id);
    res.json({ success: true, data: { ...detail, media } });
  } catch (error) {
    next(error);
  }
});

router.post("/base-designs", validateBody(studioV2AdminBaseDesignSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const design = await baseDesignService.createBaseDesign(req.body);
    res.status(201).json({ success: true, data: design });
  } catch (error) {
    next(error);
  }
});

router.patch("/base-designs/:id", validateParams(uuidParam), validateBody(studioV2AdminBaseDesignUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const design = await baseDesignService.updateBaseDesign(req.params.id, req.body);
    res.json({ success: true, data: design });
  } catch (error) {
    next(error);
  }
});

router.delete("/base-designs/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await baseDesignService.deleteBaseDesign(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/base-designs/:id/validate", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await baseDesignService.validateBaseDesignRecipe(req.params.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post("/base-design-components", validateBody(studioV2AdminBaseDesignComponentSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const component = await baseDesignService.createBaseDesignComponent(req.body);
    res.status(201).json({ success: true, data: component });
  } catch (error) {
    next(error);
  }
});

router.patch("/base-design-components/:id", validateParams(uuidParam), validateBody(studioV2AdminBaseDesignComponentUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const component = await baseDesignService.updateBaseDesignComponent(req.params.id, req.body);
    res.json({ success: true, data: component });
  } catch (error) {
    next(error);
  }
});

router.delete("/base-design-components/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await baseDesignService.deleteBaseDesignComponent(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Design Limits (bead/charm caps per family / style / design scope)
// ===========================================================================

const designLimitSchema = z.object({
  scopeType: z.enum(["family", "style", "design"]),
  scopeKey: z.string().min(1).max(100),
  minBeads: z.number().int().positive().nullable().optional(),
  maxBeads: z.number().int().positive().nullable().optional(),
  maxCharms: z.number().int().positive().nullable().optional(),
  charmCountMode: z.enum(["total_units", "distinct_types"]).nullable().optional(),
  isActive: z.boolean().optional(),
});

router.get("/design-limits", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const limits = await designLimitsService.listDesignLimits();
    res.json({ success: true, data: limits });
  } catch (error) {
    next(error);
  }
});

router.post("/design-limits", validateBody(designLimitSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = await designLimitsService.upsertDesignLimit(req.body);
    res.status(201).json({ success: true, data: limit });
  } catch (error) {
    next(error);
  }
});

router.patch("/design-limits/:id", validateParams(uuidParam), validateBody(designLimitSchema.partial().omit({ scopeType: true, scopeKey: true })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const existing = (await designLimitsService.listDesignLimits()).find((l) => l.id === req.params.id);
    if (!existing) throw new AppError("Design limit not found", 404);
    const limit = await designLimitsService.upsertDesignLimit({ ...existing, ...req.body });
    res.json({ success: true, data: limit });
  } catch (error) {
    next(error);
  }
});

router.delete("/design-limits/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await designLimitsService.deleteDesignLimit(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Pricing Rules & Charges
// ===========================================================================

router.get("/pricing/rules", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const activeOnly =
      req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined;
    const includeDetails = req.query.includeDetails === "true";
    const rules = includeDetails
      ? await pricingService.listPricingRulesWithDetails(activeOnly)
      : await pricingService.listPricingRules(activeOnly);
    res.json({ success: true, data: rules });
  } catch (error) {
    next(error);
  }
});

router.post("/pricing/rules", validateBody(studioV2AdminPricingRuleSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rule = await pricingService.createPricingRule(req.body);
    res.status(201).json({ success: true, data: rule });
  } catch (error) {
    next(error);
  }
});

router.patch("/pricing/rules/:id", validateParams(uuidParam), validateBody(studioV2AdminPricingRuleUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rule = await pricingService.updatePricingRule(req.params.id, req.body);
    res.json({ success: true, data: rule });
  } catch (error) {
    next(error);
  }
});

router.delete("/pricing/rules/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await pricingService.deletePricingRule(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get("/pricing/charges", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const charges = await pricingService.listPricingCharges(
      req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined
    );
    res.json({ success: true, data: charges });
  } catch (error) {
    next(error);
  }
});

router.post("/pricing/charges", validateBody(studioV2AdminPricingChargeSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const charge = await pricingService.createPricingCharge(req.body);
    res.status(201).json({ success: true, data: charge });
  } catch (error) {
    next(error);
  }
});

router.patch("/pricing/charges/:id", validateParams(uuidParam), validateBody(studioV2AdminPricingChargeUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const charge = await pricingService.updatePricingCharge(req.params.id, req.body);
    res.json({ success: true, data: charge });
  } catch (error) {
    next(error);
  }
});

router.delete("/pricing/charges/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await pricingService.deletePricingCharge(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/pricing/rule-charges", validateBody(studioV2AdminPricingRuleChargeSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const link = await getPricingRepo().createPricingRuleCharge(req.body);
    res.status(201).json({ success: true, data: link });
  } catch (error) {
    next(error);
  }
});

router.delete("/pricing/rule-charges/:ruleId/:chargeId", validateParams(z.object({ ruleId: z.string().uuid(), chargeId: z.string().uuid() })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await getPricingRepo().deletePricingRuleCharge(req.params.ruleId, req.params.chargeId);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/pricing/rule-conditions", validateBody(studioV2AdminPricingRuleConditionSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const condition = await getPricingRepo().createPricingRuleCondition(req.body);
    res.status(201).json({ success: true, data: condition });
  } catch (error) {
    next(error);
  }
});

router.delete("/pricing/rule-conditions/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await getPricingRepo().deletePricingRuleCondition(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get("/pricing/rules/:id/conditions", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conditions = await pricingService.listPricingRuleConditions(req.params.id);
    res.json({ success: true, data: conditions });
  } catch (error) {
    next(error);
  }
});

router.get("/pricing/rules/:id/charges", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ruleCharges = await pricingService.listPricingRuleCharges(req.params.id);
    res.json({ success: true, data: ruleCharges });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Compatibility Rules
// ===========================================================================

router.get("/compatibility/rules", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rules = await compatibilityService.listCompatibilityRules(
      req.query.activeOnly === "true" ? true : req.query.activeOnly === "false" ? false : undefined
    );
    res.json({ success: true, data: rules });
  } catch (error) {
    next(error);
  }
});

router.post("/compatibility/rules", validateBody(studioV2AdminCompatibilityRuleSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rule = await compatibilityService.createCompatibilityRule(req.body);
    res.status(201).json({ success: true, data: rule });
  } catch (error) {
    next(error);
  }
});

router.patch("/compatibility/rules/:id", validateParams(uuidParam), validateBody(studioV2AdminCompatibilityRuleUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rule = await compatibilityService.updateCompatibilityRule(req.params.id, req.body);
    res.json({ success: true, data: rule });
  } catch (error) {
    next(error);
  }
});

router.delete("/compatibility/rules/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await compatibilityService.deleteCompatibilityRule(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get("/compatibility/rules/:id/materials", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ruleMaterials = await compatibilityService.listCompatibilityRuleMaterials(req.params.id);
    res.json({ success: true, data: ruleMaterials });
  } catch (error) {
    next(error);
  }
});

router.post("/compatibility/rule-materials", validateBody(studioV2AdminCompatibilityRuleMaterialSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const link = await compatibilityService.addCompatibilityRuleMaterial(req.body);
    res.status(201).json({ success: true, data: link });
  } catch (error) {
    next(error);
  }
});

router.delete("/compatibility/rule-materials/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await compatibilityService.deleteCompatibilityRuleMaterial(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Media
// ===========================================================================

router.get("/media", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const media = await mediaService.listMedia({
      mediaTypeId: typeof req.query.mediaTypeId === "string" ? req.query.mediaTypeId : undefined,
      isPrimary: req.query.isPrimary === "true" ? true : req.query.isPrimary === "false" ? false : undefined,
    });
    res.json({ success: true, data: media });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/media",
  uploadProductImages.single("file"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = req.file;
      if (!file) throw new AppError("No file provided", 400);

      const result = await mediaService.uploadMedia({
        fileName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        mediaType: typeof req.body.mediaType === "string" ? req.body.mediaType : undefined,
        mediaTypeId: typeof req.body.mediaTypeId === "string" ? req.body.mediaTypeId : undefined,
        altText: typeof req.body.altText === "string" ? req.body.altText : undefined,
        isPrimary: req.body.isPrimary === "true" || req.body.isPrimary === true,
        materialId: typeof req.body.materialId === "string" ? req.body.materialId : undefined,
        variantId: typeof req.body.variantId === "string" ? req.body.variantId : undefined,
        baseDesignId: typeof req.body.baseDesignId === "string" ? req.body.baseDesignId : undefined,
        customerDesignId: typeof req.body.customerDesignId === "string" ? req.body.customerDesignId : undefined,
        displayOrder: req.body.displayOrder !== undefined ? Number(req.body.displayOrder) : undefined,
      });

      res.status(201).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// Removes media rows whose storage object was deleted directly in Supabase —
// keeps the admin media list and customer site in sync with the bucket.
router.post("/media/cleanup-missing", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await mediaService.cleanupMissingMedia();
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.patch("/media/:id", validateParams(uuidParam), validateBody(studioV2AdminMediaUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const media = await mediaService.updateMedia(req.params.id, req.body);
    res.json({ success: true, data: media });
  } catch (error) {
    next(error);
  }
});

router.delete("/media/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await mediaService.deleteMedia(req.params.id);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/media/:mediaId/link-material", validateParams(z.object({ mediaId: z.string().uuid() })), validateBody(studioV2AdminMediaLinkSchema.extend({ materialId: z.string().uuid(), variantId: z.string().uuid().optional() })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const link = await mediaService.linkMediaToMaterial(
      req.params.mediaId,
      req.body.materialId,
      req.body.displayOrder ?? 0,
      req.body.variantId ?? null
    );
    res.status(201).json({ success: true, data: link });
  } catch (error) {
    next(error);
  }
});

router.delete("/media/:mediaId/link-material/:materialId", validateParams(z.object({ mediaId: z.string().uuid(), materialId: z.string().uuid() })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const variantId = typeof req.query.variantId === "string" ? req.query.variantId : null;
    await mediaService.unlinkMediaFromMaterial(req.params.mediaId, req.params.materialId, variantId);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/media/:mediaId/link-design", validateParams(z.object({ mediaId: z.string().uuid() })), validateBody(studioV2AdminMediaLinkSchema.extend({ baseDesignId: z.string().uuid() })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const link = await mediaService.linkMediaToBaseDesign(
      req.params.mediaId,
      req.body.baseDesignId,
      req.body.displayOrder ?? 0
    );
    res.status(201).json({ success: true, data: link });
  } catch (error) {
    next(error);
  }
});

router.delete("/media/:mediaId/link-design/:baseDesignId", validateParams(z.object({ mediaId: z.string().uuid(), baseDesignId: z.string().uuid() })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await mediaService.unlinkMediaFromBaseDesign(req.params.mediaId, req.params.baseDesignId);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Reservations (admin visibility only — no customer exposure)
// ===========================================================================

router.get("/reservations", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const statuses = ["reserved", "allocated", "released", "consumed", "expired"];
    const types = ["checkout", "order"];
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    if (status && !statuses.includes(status)) {
      throw new AppError("Invalid reservation status filter", 400);
    }
    if (type && !types.includes(type)) {
      throw new AppError("Invalid reservation type filter", 400);
    }
    const reservations = await reservationService.listReservations({
      reservationStatus: status as any,
      reservationType: type as any,
      orderId: typeof req.query.orderId === "string" ? req.query.orderId : undefined,
      userId: typeof req.query.userId === "string" ? req.query.userId : undefined,
      limit: typeof req.query.limit === "string" ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data: reservations });
  } catch (error) {
    next(error);
  }
});

router.get("/reservations/:id", validateParams(uuidParam), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const reservation = await reservationService.getReservationById(req.params.id);
    const items = await reservationService.getReservationItems(reservation.id);
    res.json({ success: true, data: { reservation, items } });
  } catch (error) {
    next(error);
  }
});

// ===========================================================================
// Fulfillment & Order Snapshots
// ===========================================================================

router.get("/orders/:orderId/snapshots", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const snapshots = await fulfillmentService.getOrderStudioSnapshots(req.params.orderId);
    res.json({ success: true, data: snapshots });
  } catch (error) {
    next(error);
  }
});

router.post("/orders/:orderId/fulfill", validateParams(z.object({ orderId: z.string().min(1).max(64) })), validateBody(z.object({
  studioItems: z.array(z.object({
    payload: z.any(),
    quantity: z.number().int().positive(),
    reservationId: z.string().uuid().optional().nullable(),
    customerDesignId: z.string().uuid().optional().nullable(),
    assortmentChoices: z.record(z.string(), z.string().uuid()).optional(),
  })).min(1),
})), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await fulfillmentService.fulfillOrderStudioReservations({
      orderId: req.params.orderId,
      studioItems: req.body.studioItems,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

export default router;
