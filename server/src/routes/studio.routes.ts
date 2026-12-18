/**
 * ============================================================================
 * Studio Customer Routes (Phase 2D)
 * ============================================================================
 *
 * Customer-facing Studio V2 endpoints:
 * - Customer-safe material/variant listing (no costs, no inventory).
 * - Customer-safe base-design listing and details.
 * - Transient design price calculation.
 * - Compatibility validation.
 * - Customer-safe configuration lookups and media.
 *
 * Reservation management is intentionally NOT exposed here — reservations
 * are created internally during checkout.
 */

import { Router, Request, Response, NextFunction } from "express";
import { optionalAuth } from "../middleware/auth.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import {
  studioV2PriceQuoteSchema,
  studioV2DesignPayloadSchema,
} from "../validators/studio.validators.js";
import * as materialService from "../services/studio-material.service.js";
import * as baseDesignService from "../services/studio-base-design.service.js";
import * as pricingService from "../services/studio-pricing.service.js";
import * as compatibilityService from "../services/studio-compatibility.service.js";
import * as configService from "../services/studio-config.service.js";
import * as mediaService from "../services/studio-media.service.js";
import * as categoryService from "../services/studio-category.service.js";
import { z } from "zod";

const router = Router();

router.use(optionalAuth);

const materialListQuerySchema = z.object({
  materialTypeId: z.string().uuid().optional(),
  baseUnitId: z.string().uuid().optional(),
});

const compatibilityCheckSchema = z.object({
  selections: z.array(z.object({
    materialId: z.string().uuid(),
    categoryId: z.string().min(1).max(36).optional(),
    constructionMethodId: z.string().uuid().optional(), // deprecated alias
  })).min(1).max(200),
});

// ---------------------------------------------------------------------------
// Materials (customer-safe)
// ---------------------------------------------------------------------------

router.get("/materials", validateQuery(materialListQuerySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const materials = await materialService.listCustomerMaterials(req.query as any);
    res.json({ success: true, data: materials });
  } catch (error) {
    next(error);
  }
});

router.get("/materials/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const material = await materialService.getCustomerMaterialById(req.params.id);
    res.json({ success: true, data: material });
  } catch (error) {
    next(error);
  }
});

router.get("/materials/:id/variants", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const variants = await materialService.listCustomerVariantsByMaterial(req.params.id, true);
    res.json({ success: true, data: variants });
  } catch (error) {
    next(error);
  }
});

router.get("/materials/:id/media", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const media = await mediaService.getMaterialMediaList(req.params.id);
    res.json({ success: true, data: media });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Studio categories (customer-safe: published + active only)
// ---------------------------------------------------------------------------

router.get("/categories", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const all = await categoryService.listCategories({ activeOnly: true });
    // Published categories are fully open; coming_soon ones are visible to
    // customers as "Coming Soon" teasers. Drafts stay hidden.
    const visible = all.filter((c) => c.status === "published" || c.status === "coming_soon");
    const byParent = new Map<string | null, typeof visible>();
    for (const c of visible) {
      const key = c.parentId && visible.some((p) => p.id === c.parentId) ? c.parentId : null;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(c);
    }
    const roots = (byParent.get(null) ?? []).map((root) => ({
      ...root,
      subcategories: (byParent.get(root.id) ?? []).map((sub) => ({ ...sub, subcategories: [] })),
    }));
    res.json({ success: true, data: roots });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Base designs (customer-safe)
// ---------------------------------------------------------------------------

router.get("/base-designs", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const designs = await baseDesignService.listCustomerBaseDesigns();
    res.json({ success: true, data: designs });
  } catch (error) {
    next(error);
  }
});

router.get("/base-designs/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const detail = await baseDesignService.getCustomerBaseDesign(req.params.id);
    res.json({ success: true, data: detail });
  } catch (error) {
    next(error);
  }
});

// Permitted customization options for a published base design:
// recipe construction methods -> permitted materials -> active variants.
// Customer-safe only (no costs, labour or inventory fields).
router.get("/base-designs/:id/customization-options", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const options = await baseDesignService.getCustomerCustomizationOptions(req.params.id);
    res.json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Pricing (transient — nothing persisted)
// ---------------------------------------------------------------------------

router.post("/price-quote", validateBody(studioV2PriceQuoteSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { baseDesignId, quantity, choices } = req.body;
    const result = await pricingService.calculateDesignPrice({
      baseDesignId,
      quantity,
      choices,
    });

    res.json({
      success: true,
      data: {
        baseDesignId,
        quantity: quantity ?? 1,
        unitPrice: result.unitPrice,
        totalPrice: result.unitPrice * (quantity ?? 1),
        priceBreakdown: result.priceBreakdown,
        components: result.components,
      },
    });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Compatibility validation
// ---------------------------------------------------------------------------

router.post("/validate", validateBody(compatibilityCheckSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await compatibilityService.validateSelections(req.body.selections);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Customer-safe configuration lookups
// ---------------------------------------------------------------------------

router.get("/config/material-types", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await configService.getAllMaterialTypes(true) });
  } catch (error) {
    next(error);
  }
});

router.get("/config/measurement-units", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const unitType = typeof req.query.unitType === "string" ? req.query.unitType : undefined;
    const units = unitType
      ? await configService.getMeasurementUnitsByType(unitType, true)
      : await configService.getAllMeasurementUnits(true);
    res.json({ success: true, data: units });
  } catch (error) {
    next(error);
  }
});

router.get("/config/component-roles", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await configService.getAllComponentRoles(true) });
  } catch (error) {
    next(error);
  }
});

router.get("/config/ui-behaviors", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const component = typeof req.query.component === "string" ? req.query.component : undefined;
    const behaviors = component
      ? await configService.getUiBehaviorsByComponent(component, true)
      : await configService.getAllUiBehaviors(true);
    res.json({ success: true, data: behaviors });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Design payload validation (used by cart before persisting studio_design)
// ---------------------------------------------------------------------------

router.post("/validate-design", validateBody(studioV2DesignPayloadSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Structural validation passed via schema; additionally verify the base
    // design exists and is active, and that all material/variant references
    // resolve. Reprices the ACTUAL submitted customization components via the
    // same path used at checkout, so serverUnitPrice matches price-quote.
    const payload = req.body;
    const priced = await pricingService.repriceDesignPayload(payload);

    // Compare server-computed price against the client-supplied
    // payload price to detect tampering. Checkout still reprices
    // authoritatively inside the order transaction.
    res.json({
      success: true,
      data: {
        valid: true,
        serverUnitPrice: priced.unitPrice,
        suppliedUnitPrice: payload.unitPrice,
        priceBreakdown: priced.priceBreakdown,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
