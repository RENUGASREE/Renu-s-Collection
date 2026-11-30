import { Request, Response } from "express";
import { BaseDesignRepository } from "../repositories/baseDesignRepository";
import type {
  IBaseDesign,
  IBaseDesignNode,
  IBaseDesignConnection,
  IBaseDesignVariant,
} from "../types/baseDesign.types";

export class BaseDesignController {
  /**
   * GET /api/v1/base-designs
   * Get all base designs
   */
  static async getAll(_req: Request, res: Response) {
    try {
      const baseDesigns = await BaseDesignRepository.getAll();
      res.json({ success: true, data: baseDesigns });
    } catch (error) {
      console.error("Error fetching base designs:", error);
      res.status(500).json({ success: false, error: "Failed to fetch base designs" });
    }
  }

  /**
   * GET /api/v1/base-designs/:id
   * Get base design by ID with all related data
   */
  static async getById(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const baseDesign = await BaseDesignRepository.getById(id);
      
      if (!baseDesign) {
        res.status(404).json({ success: false, error: "Base design not found" });
        return;
      }
      
      res.json({ success: true, data: baseDesign });
    } catch (error) {
      console.error("Error fetching base design:", error);
      res.status(500).json({ success: false, error: "Failed to fetch base design" });
    }
  }

  /**
   * GET /api/v1/base-designs/category/:categoryId
   * Get base designs by category
   */
  static async getByCategory(req: Request, res: Response) {
    try {
      const { categoryId } = req.params;
      const baseDesigns = await BaseDesignRepository.getByCategory(categoryId);
      res.json({ success: true, data: baseDesigns });
    } catch (error) {
      console.error("Error fetching base designs by category:", error);
      res.status(500).json({ success: false, error: "Failed to fetch base designs" });
    }
  }

  /**
   * GET /api/v1/base-designs/:id/variant/:closureConfig/:metalFinish
   * Get base design variant
   */
  static async getVariant(req: Request, res: Response) {
    try {
      const { id, closureConfig, metalFinish } = req.params;
      const variant = await BaseDesignRepository.getByVariant(id, closureConfig, metalFinish);
      
      if (!variant) {
        res.status(404).json({ success: false, error: "Variant not found" });
        return;
      }
      
      res.json({ success: true, data: variant });
    } catch (error) {
      console.error("Error fetching variant:", error);
      res.status(500).json({ success: false, error: "Failed to fetch variant" });
    }
  }

  /**
   * POST /api/v1/base-designs
   * Create base design
   */
  static async create(req: Request, res: Response) {
    try {
      const data: Partial<IBaseDesign> = req.body;
      const baseDesign = await BaseDesignRepository.create(data);
      res.status(201).json({ success: true, data: baseDesign });
    } catch (error) {
      console.error("Error creating base design:", error);
      res.status(500).json({ success: false, error: "Failed to create base design" });
    }
  }

  /**
   * PUT /api/v1/base-designs/:id
   * Update base design
   */
  static async update(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const data: Partial<IBaseDesign> = req.body;
      const baseDesign = await BaseDesignRepository.update(id, data);
      res.json({ success: true, data: baseDesign });
    } catch (error) {
      console.error("Error updating base design:", error);
      res.status(500).json({ success: false, error: "Failed to update base design" });
    }
  }

  /**
   * DELETE /api/v1/base-designs/:id
   * Delete base design
   */
  static async delete(req: Request, res: Response) {
    try {
      const { id } = req.params;
      await BaseDesignRepository.delete(id);
      res.json({ success: true, message: "Base design deleted successfully" });
    } catch (error) {
      console.error("Error deleting base design:", error);
      res.status(500).json({ success: false, error: "Failed to delete base design" });
    }
  }

  /**
   * POST /api/v1/base-designs/:id/nodes
   * Create node
   */
  static async createNode(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const data: Partial<IBaseDesignNode> = { ...req.body, base_design_id: id };
      const node = await BaseDesignRepository.createNode(data);
      res.status(201).json({ success: true, data: node });
    } catch (error) {
      console.error("Error creating node:", error);
      res.status(500).json({ success: false, error: "Failed to create node" });
    }
  }

  /**
   * PUT /api/v1/base-designs/nodes/:nodeId
   * Update node
   */
  static async updateNode(req: Request, res: Response) {
    try {
      const { nodeId } = req.params;
      const data: Partial<IBaseDesignNode> = req.body;
      const node = await BaseDesignRepository.updateNode(nodeId, data);
      res.json({ success: true, data: node });
    } catch (error) {
      console.error("Error updating node:", error);
      res.status(500).json({ success: false, error: "Failed to update node" });
    }
  }

  /**
   * DELETE /api/v1/base-designs/nodes/:nodeId
   * Delete node
   */
  static async deleteNode(req: Request, res: Response) {
    try {
      const { nodeId } = req.params;
      await BaseDesignRepository.deleteNode(nodeId);
      res.json({ success: true, message: "Node deleted successfully" });
    } catch (error) {
      console.error("Error deleting node:", error);
      res.status(500).json({ success: false, error: "Failed to delete node" });
    }
  }

  /**
   * POST /api/v1/base-designs/:id/connections
   * Create connection
   */
  static async createConnection(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const data: Partial<IBaseDesignConnection> = { ...req.body, base_design_id: id };
      const connection = await BaseDesignRepository.createConnection(data);
      res.status(201).json({ success: true, data: connection });
    } catch (error) {
      console.error("Error creating connection:", error);
      res.status(500).json({ success: false, error: "Failed to create connection" });
    }
  }

  /**
   * PUT /api/v1/base-designs/connections/:connectionId
   * Update connection
   */
  static async updateConnection(req: Request, res: Response) {
    try {
      const { connectionId } = req.params;
      const data: Partial<IBaseDesignConnection> = req.body;
      const connection = await BaseDesignRepository.updateConnection(connectionId, data);
      res.json({ success: true, data: connection });
    } catch (error) {
      console.error("Error updating connection:", error);
      res.status(500).json({ success: false, error: "Failed to update connection" });
    }
  }

  /**
   * DELETE /api/v1/base-designs/connections/:connectionId
   * Delete connection
   */
  static async deleteConnection(req: Request, res: Response) {
    try {
      const { connectionId } = req.params;
      await BaseDesignRepository.deleteConnection(connectionId);
      res.json({ success: true, message: "Connection deleted successfully" });
    } catch (error) {
      console.error("Error deleting connection:", error);
      res.status(500).json({ success: false, error: "Failed to delete connection" });
    }
  }

  /**
   * POST /api/v1/base-designs/:id/variants
   * Create variant
   */
  static async createVariant(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const data: Partial<IBaseDesignVariant> = { ...req.body, base_design_id: id };
      const variant = await BaseDesignRepository.createVariant(data);
      res.status(201).json({ success: true, data: variant });
    } catch (error) {
      console.error("Error creating variant:", error);
      res.status(500).json({ success: false, error: "Failed to create variant" });
    }
  }

  /**
   * PUT /api/v1/base-designs/variants/:variantId
   * Update variant
   */
  static async updateVariant(req: Request, res: Response) {
    try {
      const { variantId } = req.params;
      const data: Partial<IBaseDesignVariant> = req.body;
      const variant = await BaseDesignRepository.updateVariant(variantId, data);
      res.json({ success: true, data: variant });
    } catch (error) {
      console.error("Error updating variant:", error);
      res.status(500).json({ success: false, error: "Failed to update variant" });
    }
  }

  /**
   * DELETE /api/v1/base-designs/variants/:variantId
   * Delete variant
   */
  static async deleteVariant(req: Request, res: Response) {
    try {
      const { variantId } = req.params;
      await BaseDesignRepository.deleteVariant(variantId);
      res.json({ success: true, message: "Variant deleted successfully" });
    } catch (error) {
      console.error("Error deleting variant:", error);
      res.status(500).json({ success: false, error: "Failed to delete variant" });
    }
  }
}
