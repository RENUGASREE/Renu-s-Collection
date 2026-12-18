import { z } from "zod";
import { SELLING_UNITS, VISIBILITY_SCOPES } from "../models/StudioMaterial.js";

const mediaUrlSchema = z.string().min(1).max(2048).refine(
  (val) => {
    const trimmed = val.trim();
    if (/^(javascript|vbscript):/i.test(trimmed)) return false;
    if (/^data:image\/svg(\+xml)?/i.test(trimmed)) return false;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return true;
    if (trimmed.startsWith("/")) return true;
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) return true;
    return false;
  },
  { message: "Must be a valid web URL, relative path (/assets/...), or safe raster data:image URI" }
);

export const dimensionsSchema = z.object({
  lengthMm: z.number().min(0).optional(),
  widthMm: z.number().min(0).optional(),
  heightMm: z.number().min(0).optional(),
  diameterMm: z.number().min(0).optional(),
  holeDiameterMm: z.number().min(0).optional(),
  attachmentSizeMm: z.number().min(0).optional(),
});

export const transparentMediaUrlSchema = mediaUrlSchema.refine(
  (url) => {
    const cleanUrl = url.split("?")[0].toLowerCase();
    return !cleanUrl.endsWith(".jpg") && !cleanUrl.endsWith(".jpeg");
  },
  {
    message: "Transparent material image must be in a transparent format (PNG or WebP), not JPEG.",
  }
);

export const optionalMediaUrlSchema = z.preprocess(
  (val) => (val === "" || val === null || val === undefined ? undefined : typeof val === "string" ? val.trim() : val),
  mediaUrlSchema.optional().nullable()
);

export const optionalTransparentMediaUrlSchema = z.preprocess(
  (val) => (val === "" || val === null || val === undefined ? undefined : typeof val === "string" ? val.trim() : val),
  transparentMediaUrlSchema.optional().nullable()
);

export const createVariantSchema = z.object({
  sku: z.string().min(2).max(64).trim().toUpperCase(),
  color: z.string().max(80).optional(),
  finish: z.string().max(80).optional(),
  sizeLabel: z.string().min(1).max(60).trim(),
  dimensionsMm: dimensionsSchema.optional().default({}),
  sellingUnit: z.enum(SELLING_UNITS).default("piece"),
  purchaseCost: z.number().min(0).default(0),
  sellingRate: z.number().min(0),
  stock: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(5),
  isActive: z.boolean().default(true),
  imageUrl: optionalMediaUrlSchema,
  renderAssetUrl: optionalTransparentMediaUrlSchema,
});

export const updateVariantSchema = createVariantSchema.partial();

export const createMaterialSchema = z.object({
  name: z.string().min(1).max(150).trim(),
  code: z.string().min(2).max(64).trim().toUpperCase(),
  description: z.string().max(2000).optional(),
  materialType: z.string().min(1).max(64).trim().toLowerCase(),
  imageUrl: optionalMediaUrlSchema,
  renderAssetUrl: optionalTransparentMediaUrlSchema,
  additionalImages: z.array(mediaUrlSchema).optional().default([]),
  allowedJewelleryTypes: z.array(z.string().min(1)).min(1),
  supportedConstructionTypes: z.array(z.string().min(1)).optional().default([]),
  visibilityScopes: z.array(z.enum(VISIBILITY_SCOPES)).optional().default(["studio"]),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().optional().default(0),
  selectionPolicy: z.enum(["customer_selects_variant", "seller_random_variant"]).optional().default("customer_selects_variant"),
  assortmentNotes: z.string().max(1000).optional(),
  eligibleAssortmentSkus: z.array(z.string()).optional().default([]),
  variants: z.array(createVariantSchema).optional().default([]),
});

export const updateMaterialSchema = createMaterialSchema.partial().extend({
  syncVariantSkus: z.boolean().optional(),
});

export const createJewelleryTypeSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(64)
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]+$/, "Slug must only contain lowercase letters, numbers, hyphens, and underscores"),
  displayName: z.string().min(1).max(100).trim(),
  description: z.string().max(1000).optional(),
  imageUrl: mediaUrlSchema.optional(),
  displayOrder: z.number().int().optional().default(0),
  isEnabled: z.boolean().optional().default(true),
  isPublished: z.boolean().optional().default(false),
  designerStatus: z.enum(["available", "coming_soon", "maintenance"]).optional().default("coming_soon"),
  supportedConstructionTypes: z.array(z.string().min(1)).optional().default([]),
});

export const updateJewelleryTypeSchema = z.object({
  displayName: z.string().min(1).max(100).trim().optional(),
  description: z.string().max(1000).optional(),
  imageUrl: mediaUrlSchema.optional(),
  displayOrder: z.number().int().optional(),
  isEnabled: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  designerStatus: z.enum(["available", "coming_soon", "maintenance"]).optional(),
  supportedConstructionTypes: z.array(z.string().min(1)).optional(),
});

export const upsertDesignRuleSchema = z.object({
  minWristMm: z.number().min(50).max(300),
  maxWristMm: z.number().min(80).max(350),
  minComponents: z.number().int().min(1).max(200),
  maxComponents: z.number().int().min(1).max(200),
  permittedBeadSizesMm: z.array(z.number().positive()),
  allowedMaterialTypes: z.array(z.string().min(1)),
  maxCharms: z.number().int().min(0).default(5),
  charmCountMode: z.enum(["total_units", "distinct_types"]).optional().default("total_units"),
  fitAllowanceMm: z.number().min(0).default(10),
  requiresReviewThresholds: z
    .object({
      minComponentsForReview: z.number().int().optional(),
      maxComponentsForReview: z.number().int().optional(),
      notes: z.string().max(500).optional(),
    })
    .optional(),
  isActive: z.boolean().optional().default(true),
});

export const upsertMakingChargeSchema = z.object({
  baseFee: z.number().min(0),
  serviceCharges: z
    .array(
      z.object({
        name: z.string().min(1).max(100).trim(),
        fee: z.number().min(0),
        isOptional: z.boolean().default(true),
        description: z
          .string()
          .max(500)
          .optional()
          .nullable()
          .transform((v) => (v ? v.trim() : undefined)),
      })
    )
    .optional()
    .default([]),
  isActive: z.boolean().optional().default(true),
});

export const priceQuoteSchema = z.object({
  jewelleryType: z.string().min(1).trim(),
  constructionType: z.string().min(1).trim(),
  components: z
    .array(
      z.object({
        variantSku: z.string().min(1).trim().toUpperCase(),
        quantity: z.number().int().positive(),
      })
    )
    .min(1),
  selectedServiceCharges: z.array(z.string().trim()).optional().default([]),
});

export const materialQuerySchema = z.object({
  jewelleryType: z.string().optional(),
  materialType: z.string().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
});

export const createComponentTypeSchema = z.object({
  displayName: z.string().min(1).max(100).trim(),
  typeId: z
    .string()
    .min(1)
    .max(64)
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]+$/, "Internal identifier must contain only lowercase letters, numbers, underscores or hyphens")
    .optional(),
  description: z.string().max(1000).optional(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional().default(true),
});

export const updateComponentTypeSchema = z.object({
  displayName: z.string().min(1).max(100).trim().optional(),
  description: z.string().max(1000).optional(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

// ============================================================================
// Milestone 3: Saved Designs, Templates & Cart Schemas
// ============================================================================

export const savedDesignBeadSchema = z.object({
  materialId: z.string().min(1),
  variantSku: z.string().min(1).trim().toUpperCase(),
  displayName: z.string().min(1),
  diameterMm: z.number().min(0).default(0),
  imageUrl: z.string().default(""),
});

export const savedDesignCharmSchema = z.object({
  instanceId: z.string().min(1),
  anchorInstanceId: z.string().min(1),
  materialId: z.string().min(1),
  variantSku: z.string().min(1).trim().toUpperCase(),
  displayName: z.string().min(1),
  imageUrl: z.string().default(""),
});

export const saveDesignSchema = z.object({
  name: z.string().min(1).max(80).trim(),
  jewelleryType: z.string().min(1).default("bracelet"),
  constructionType: z.string().min(1).default("elastic_bead"),
  wristMm: z.number().min(0).max(500).optional().default(160),
  beadSequence: z.array(savedDesignBeadSchema).min(1),
  charms: z.array(savedDesignCharmSchema).optional().default([]),
  estimatedTotal: z.number().min(0).optional().default(0),
});

export const updateSavedDesignSchema = z.object({
  name: z.string().min(1).max(80).trim().optional(),
  wristMm: z.number().min(0).max(500).optional(),
  beadSequence: z.array(savedDesignBeadSchema).min(1).optional(),
  charms: z.array(savedDesignCharmSchema).optional(),
  estimatedTotal: z.number().min(0).optional(),
});

export const templateBeadSchema = z.object({
  variantSku: z.string().min(1).trim().toUpperCase(),
  displayName: z.string().min(1),
  imageUrl: z.string().default(""),
});

export const templateCharmSchema = z.object({
  anchorVariantSku: z.string().min(1).trim().toUpperCase(),
  variantSku: z.string().min(1).trim().toUpperCase(),
  displayName: z.string().min(1),
  imageUrl: z.string().default(""),
});

export const createDesignTemplateSchema = z.object({
  slug: z.string().min(2).max(64).trim().toLowerCase(),
  name: z.string().min(1).max(100).trim(),
  description: z.string().max(1000).optional(),
  thumbnailUrl: z.string().max(2048).optional(),
  jewelleryType: z.string().min(1).default("bracelet"),
  constructionType: z.string().min(1).default("elastic_bead"),
  wristMm: z.number().min(0).max(500).default(160),
  beadSequence: z.array(templateBeadSchema).min(1),
  charms: z.array(templateCharmSchema).optional().default([]),
  isPublished: z.boolean().optional().default(false),
  sortOrder: z.number().int().optional().default(0),
});

export const updateDesignTemplateSchema = createDesignTemplateSchema.partial();

export const addStudioDesignToCartSchema = z.object({
  savedDesignId: z.string().optional(),
  name: z.string().min(1).max(100).trim(),
  jewelleryType: z.string().min(1).default("bracelet"),
  constructionType: z.string().min(1).default("elastic_bead"),
  wristMm: z.number().min(0).max(500).optional().default(160),
  quantity: z.number().int().positive().optional().default(1),
  imageUrl: z.string().optional(),
  beadSequence: z.array(savedDesignBeadSchema).min(1),
  charms: z.array(savedDesignCharmSchema).optional().default([]),
  selectedServiceCharges: z.array(z.string().trim()).optional().default([]),
});

export const aiDesignPromptSchema = z.object({
  prompt: z.string().min(2).max(1000).trim(),
  jewelleryType: z.string().optional().default("bracelet"),
  occasion: z.string().max(100).optional(),
  colorTheme: z.string().max(100).optional(),
  budget: z.number().min(100).max(50000).optional(),
  style: z.string().max(100).optional(),
  wristMm: z.number().min(0).max(500).optional(),
});

// ============================================================================
// Studio V2 Configuration Validators (Phase 2A - Task 1.4)
// ============================================================================
// Read-only lookup parameter validation for Migration 010 configuration tables.
// These schemas validate query parameters for configuration retrieval.
// ============================================================================

// UUID validation for ID parameters
const uuidSchema = z.string().uuid();

// Active-only filter from query string (accepts "true"/"false" strings)
const activeOnlySchema = z
  .preprocess((val) => {
    if (typeof val === "string") {
      return val.toLowerCase() === "true";
    }
    return val;
  }, z.boolean().optional())
  .optional();

// ============================================================================
// Material Types
// ============================================================================

export const studioV2MaterialTypeByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2MaterialTypeByCodeSchema = z.object({
  code: z.string().min(1).max(100).trim(),
});

export const studioV2MaterialTypeQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Measurement Units
// ============================================================================

export const studioV2MeasurementUnitByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2MeasurementUnitByCodeSchema = z.object({
  code: z.string().min(1).max(50).trim(),
});

export const studioV2MeasurementUnitByTypeSchema = z.object({
  unitType: z.string().min(1).max(50).trim(),
  activeOnly: activeOnlySchema,
});

export const studioV2MeasurementUnitQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Component Roles
// ============================================================================

export const studioV2ComponentRoleByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2ComponentRoleByCodeSchema = z.object({
  code: z.string().min(1).max(100).trim(),
});

export const studioV2ComponentRoleQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Pricing Charge Behaviors
// ============================================================================

export const studioV2PricingChargeBehaviorByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2PricingChargeBehaviorByCodeSchema = z.object({
  code: z.string().min(1).max(50).trim(),
});

export const studioV2PricingChargeBehaviorQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Pricing Rule Behaviors
// ============================================================================

export const studioV2PricingRuleBehaviorByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2PricingRuleBehaviorByCodeSchema = z.object({
  code: z.string().min(1).max(100).trim(),
});

export const studioV2PricingRuleBehaviorQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Pricing Scope Types
// ============================================================================

export const studioV2PricingScopeTypeByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2PricingScopeTypeByTypeSchema = z.object({
  scopeType: z.string().min(1).max(50).trim(),
});

export const studioV2PricingScopeTypeQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Compatibility Rule Behaviors
// ============================================================================

export const studioV2CompatibilityRuleBehaviorByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2CompatibilityRuleBehaviorByCodeSchema = z.object({
  code: z.string().min(1).max(100).trim(),
});

export const studioV2CompatibilityRuleBehaviorQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// UI Behaviors
// ============================================================================

export const studioV2UiBehaviorByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2UiBehaviorByCodeSchema = z.object({
  code: z.string().min(1).max(100).trim(),
});

export const studioV2UiBehaviorByComponentSchema = z.object({
  componentName: z.string().min(1).max(100).trim(),
  activeOnly: activeOnlySchema,
});

export const studioV2UiBehaviorQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Media Types
// ============================================================================

export const studioV2MediaTypeByIdSchema = z.object({
  id: uuidSchema,
});

export const studioV2MediaTypeByTypeSchema = z.object({
  mediaType: z.string().min(1).max(50).trim(),
});

export const studioV2MediaTypeQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Aggregate Configuration Query
// ============================================================================

export const studioV2ConfigurationQuerySchema = z.object({
  activeOnly: activeOnlySchema,
});

// ============================================================================
// Studio V2 API Request Validators (Phase 2C)
// ============================================================================

export const studioV2CustomerChoiceSchema = z.object({
  categoryId: z.string().min(1).max(36).optional(),
  constructionMethodId: z.string().uuid().optional(), // deprecated alias
  materialId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.number().positive().max(10000).optional(),
  unitId: z.string().uuid().optional(),
  included: z.boolean().optional(),
});

export const studioV2PriceQuoteSchema = z.object({
  baseDesignId: z.string().uuid(),
  quantity: z.number().int().positive().max(1000).optional(),
  choices: z.array(studioV2CustomerChoiceSchema).max(100).optional(),
});

export const studioV2DesignPayloadSchema = z.object({
  version: z.literal(2),
  baseDesignId: z.string().uuid(),
  designCode: z.string().max(100).optional(),
  designName: z.string().min(1).max(200),
  unitPrice: z.number().min(0),
  previewImageUrl: z.string().max(2048).nullable().optional(),
  components: z.array(z.object({
    categoryId: z.string().min(1).max(36).optional(),
    constructionMethodId: z.string().uuid().optional(), // deprecated alias
    componentRoleId: z.string().uuid().nullable().optional(),
    materialId: z.string().uuid(),
    variantId: z.string().uuid().nullable().optional(),
    eligibleVariantIds: z.array(z.string().uuid()).optional(),
    assortment: z.boolean().optional(),
    quantity: z.number().positive(),
    unitId: z.string().uuid(),
    unitRate: z.number().min(0),
    lineTotal: z.number().min(0),
    isIncluded: z.boolean().optional(),
    source: z.enum(["base_recipe", "customization"]),
    positionOrder: z.number().int().optional(),
  })).min(1),
  priceBreakdown: z.object({
    recipeSubtotal: z.number(),
    customizationSubtotal: z.number(),
    makingCharges: z.number(),
    additionalBaseCharge: z.number(),
    pricingRuleCharges: z.number(),
    basePriceOverride: z.number().nullable(),
    baseCharge: z.number().nullable().optional(),
    unitPrice: z.number(),
    lines: z.array(z.any()).optional(),
  }).optional(),
  // Ordered individual bead placements — preserved verbatim into cart,
  // order items and the immutable order snapshot.
  beadSequence: z.array(z.object({
    id: z.string().max(100).optional(),
    kind: z.enum(["recipe", "placement"]).optional(),
    materialId: z.string().min(1).max(100),
    variantId: z.string().max(100).nullable().optional(),
    assortment: z.boolean().optional(),
  })).max(500).optional(),
});

// ---- Admin: materials ----
export const studioV2AdminMaterialSchema = z.object({
  materialCode: z.string().min(1).max(100),
  materialName: z.string().min(1).max(200),
  materialTypeId: z.string().uuid(),
  description: z.string().max(2000).optional().nullable(),
  baseUnitId: z.string().uuid(),
  baseSellingRate: z.number().min(0),
  purchaseCost: z.number().min(0).optional().nullable(),
  purchaseCostModifier: z.number().optional().nullable(),
  internalLabourCost: z.number().min(0).optional().nullable(),
  finish: z.string().max(80).optional().nullable(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminMaterialUpdateSchema = studioV2AdminMaterialSchema.partial();

export const studioV2AdminVariantSchema = z.object({
  materialId: z.string().uuid(),
  variantSku: z.string().min(1).max(100),
  variantName: z.string().min(1).max(200),
  variantAttributes: z.record(z.any()).optional(),
  sellingRateModifier: z.number().optional(),
  lowStockThreshold: z.number().min(0).nullable().optional(),
  isActive: z.boolean().optional(),
  minCount: z.number().int().min(0).nullable().optional(),
  maxCount: z.number().int().min(0).nullable().optional(),
  linkToCustomization: z.boolean().optional(),
});
export const studioV2AdminVariantUpdateSchema = studioV2AdminVariantSchema.partial().omit({ materialId: true });

export const studioV2AdminInventoryAdjustSchema = z.object({
  variantId: z.string().uuid(),
  unitId: z.string().uuid(),
  quantity: z.number().positive(),
  notes: z.string().max(500).optional(),
});

// ---- Admin: category construction profile + permitted materials ----
// (Replaces the removed construction-method admin schemas — migration 037.)
export const studioV2AdminCategoryMaterialSchema = z.object({
  categoryId: z.string().min(1).max(36),
  materialId: z.string().uuid(),
  requiredQuantity: z.number().positive(),
  unitId: z.string().uuid(),
  isOptional: z.boolean().optional(),
  positionOrder: z.number().int().optional(),
  selectionPolicy: z.enum(["customer_selects", "seller_random"]).optional(),
});
export const studioV2AdminCategoryMaterialUpdateSchema = studioV2AdminCategoryMaterialSchema.partial().omit({ categoryId: true });

export const studioV2AdminCategoryMaterialsReplaceSchema = z.object({
  materials: z.array(studioV2AdminCategoryMaterialSchema.omit({ categoryId: true })).max(200),
});

// ---- Admin: base designs ----
export const studioV2AdminBaseDesignSchema = z.object({
  designCode: z.string().min(1).max(100),
  designName: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  categoryId: z.string().max(36).optional().nullable(),
  subcategoryId: z.string().max(36).optional().nullable(),
  additionalBaseCharge: z.number().min(0).optional(),
  basePriceOverride: z.number().min(0).optional().nullable(),
  baseCharge: z.number().min(0).optional().nullable(),
  assemblyConfig: z.record(z.string(), z.any()).optional().nullable(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminBaseDesignUpdateSchema = studioV2AdminBaseDesignSchema.partial();

// ---- Admin: studio categories ----
export const studioV2AdminStudioCategorySchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100),
  parentId: z.string().max(36).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  coverImageUrl: z.string().max(2000).optional().nullable(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  status: z.enum(["draft", "coming_soon", "published"]).optional().nullable(),
  // Construction profile (was: construction method fields).
  componentRoleId: z.string().uuid().optional().nullable(),
  assemblyConfig: z.record(z.string(), z.any()).optional().nullable(),
  baseMaterialType: z.string().max(50).optional().nullable(),
});
export const studioV2AdminStudioCategoryUpdateSchema = studioV2AdminStudioCategorySchema.partial();

export const studioV2AdminBaseDesignComponentSchema = z.object({
  baseDesignId: z.string().uuid(),
  categoryId: z.string().min(1).max(36).optional(),
  constructionMethodId: z.string().uuid().optional(), // deprecated alias
  variantId: z.string().uuid(),
  requiredQuantity: z.number().positive(),
  unitId: z.string().uuid(),
  isPrimaryMethod: z.boolean().optional(),
  positionOrder: z.number().int().optional(),
});
export const studioV2AdminBaseDesignComponentUpdateSchema = studioV2AdminBaseDesignComponentSchema.partial().omit({ baseDesignId: true });

// ---- Admin: pricing ----
export const studioV2AdminPricingRuleSchema = z.object({
  ruleCode: z.string().min(1).max(100),
  ruleName: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  behaviorId: z.string().uuid(),
  scopeTypeId: z.string().uuid(),
  priority: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminPricingRuleUpdateSchema = studioV2AdminPricingRuleSchema.partial();

export const studioV2AdminPricingChargeSchema = z.object({
  chargeCode: z.string().min(1).max(100),
  chargeName: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  behaviorId: z.string().uuid(),
  chargeValue: z.number(),
  isTaxable: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminPricingChargeUpdateSchema = studioV2AdminPricingChargeSchema.partial();

export const studioV2AdminPricingRuleChargeSchema = z.object({
  pricingRuleId: z.string().uuid(),
  chargeId: z.string().uuid(),
});

export const studioV2AdminPricingRuleConditionSchema = z.object({
  pricingRuleId: z.string().uuid(),
  materialId: z.string().uuid().optional().nullable(),
  conditionType: z.string().min(1).max(100),
  conditionValue: z.any().optional().nullable(),
});

// ---- Admin: compatibility ----
export const studioV2AdminCompatibilityRuleSchema = z.object({
  ruleCode: z.string().min(1).max(100),
  ruleName: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  behaviorId: z.string().uuid(),
  priority: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminCompatibilityRuleUpdateSchema = studioV2AdminCompatibilityRuleSchema.partial();

export const studioV2AdminCompatibilityRuleMaterialSchema = z.object({
  compatibilityRuleId: z.string().uuid(),
  materialId: z.string().uuid(),
  materialGroup: z.string().max(100).optional().nullable(),
});

// ---- Admin: media ----
export const studioV2AdminMediaUpdateSchema = z.object({
  mediaTypeId: z.string().uuid().optional(),
  altText: z.string().max(500).optional().nullable(),
  isPrimary: z.boolean().optional(),
});

export const studioV2AdminMediaLinkSchema = z.object({
  mediaId: z.string().uuid(),
  displayOrder: z.number().int().min(0).optional(),
});

// ---- Admin: fulfillment ----
export const studioV2FulfillOrderSchema = z.object({
  orderId: z.string().min(1).max(64),
  studioItems: z.array(z.object({
    payload: studioV2DesignPayloadSchema,
    quantity: z.number().int().positive(),
    reservationId: z.string().uuid().optional().nullable(),
    customerDesignId: z.string().uuid().optional().nullable(),
    assortmentChoices: z.record(z.string(), z.string().uuid()).optional(),
  })).min(1),
});

export const studioV2AdminInventoryAdjustDeltaSchema = z.object({
  variantId: z.string().uuid(),
  unitId: z.string().uuid(),
  quantityDelta: z.number().refine((v) => v !== 0, { message: "quantityDelta cannot be zero" }),
  notes: z.string().max(500).optional(),
});

// ---- Admin: studio configuration lookups (material types, units, roles) ----
export const studioV2AdminMaterialTypeSchema = z.object({
  typeCode: z.string().min(1).max(100),
  typeName: z.string().min(1).max(255),
  description: z.string().max(2000).optional().nullable(),
  isActive: z.boolean().optional(),
  displayOrder: z.number().int().optional(),
});
export const studioV2AdminMaterialTypeUpdateSchema = studioV2AdminMaterialTypeSchema.partial();

export const studioV2AdminMeasurementUnitSchema = z.object({
  unitCode: z.string().min(1).max(50),
  unitName: z.string().min(1).max(100),
  unitType: z.string().min(1).max(50),
  baseUnitId: z.string().uuid().optional().nullable(),
  conversionFactor: z.number().positive().optional(),
  decimalPrecision: z.number().int().min(0).max(10).optional(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminMeasurementUnitUpdateSchema = studioV2AdminMeasurementUnitSchema.partial();

export const studioV2AdminComponentRoleSchema = z.object({
  roleCode: z.string().min(1).max(100),
  roleName: z.string().min(1).max(255),
  description: z.string().max(2000).optional().nullable(),
  defaultUnitId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});
export const studioV2AdminComponentRoleUpdateSchema = studioV2AdminComponentRoleSchema.partial();
