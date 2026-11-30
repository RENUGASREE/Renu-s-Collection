import { Router } from "express";
import { BaseDesignController } from "../controllers/baseDesignController";
import * as baseDesignAIController from "../controllers/baseDesignAIController.js";

const router = Router();

/**
 * Base Design Routes
 * All routes are prefixed with /api/v1/base-designs
 */

router.get("/", BaseDesignController.getAll);
router.get("/:id", BaseDesignController.getById);
router.get("/category/:categoryId", BaseDesignController.getByCategory);
router.get("/:id/variant/:closureConfig/:metalFinish", BaseDesignController.getVariant);
router.post("/", BaseDesignController.create);
router.put("/:id", BaseDesignController.update);
router.delete("/:id", BaseDesignController.delete);

// Node routes
router.post("/:id/nodes", BaseDesignController.createNode);
router.put("/nodes/:nodeId", BaseDesignController.updateNode);
router.delete("/nodes/:nodeId", BaseDesignController.deleteNode);

// Connection routes
router.post("/:id/connections", BaseDesignController.createConnection);
router.put("/connections/:connectionId", BaseDesignController.updateConnection);
router.delete("/connections/:connectionId", BaseDesignController.deleteConnection);

// Variant routes
router.post("/:id/variants", BaseDesignController.createVariant);
router.put("/variants/:variantId", BaseDesignController.updateVariant);
router.delete("/variants/:variantId", BaseDesignController.deleteVariant);

// AI-powered design suggestions
router.post("/ai/suggestions", baseDesignAIController.generateAIBaseDesignSuggestions);
router.post("/ai/template", baseDesignAIController.generateTemplateBaseDesignEndpoint);

export default router;
