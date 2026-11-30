import { PostgresDatabase } from "../db/postgres.js";
import type {
  IBaseDesign,
  IBaseDesignNode,
  IBaseDesignConnection,
  IBaseDesignVariant,
  IBaseDesignComplete,
} from "../types/baseDesign.types";

export class BaseDesignRepository {
  /**
   * Get all base designs
   */
  static async getAll(): Promise<IBaseDesign[]> {
    const { rows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_designs 
       WHERE is_active = true 
       ORDER BY display_order ASC, name ASC`
    );
    return rows;
  }

  /**
   * Get base design by ID with all related data
   */
  static async getById(id: string): Promise<IBaseDesignComplete | null> {
    const { rows: baseRows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_designs WHERE id = $1`,
      [id]
    );

    if (baseRows.length === 0) return null;

    const baseDesign = baseRows[0];

    // Get nodes
    const { rows: nodeRows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_design_nodes 
       WHERE base_design_id = $1 
       ORDER BY z_index ASC, display_name ASC`,
      [id]
    );

    // Get connections
    const { rows: connectionRows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_design_connections 
       WHERE base_design_id = $1 
       ORDER BY connection_key ASC`,
      [id]
    );

    // Get variants
    const { rows: variantRows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_design_variants 
       WHERE base_design_id = $1 AND is_active = true 
       ORDER BY display_order ASC`,
      [id]
    );

    // Get design rules
    const { rows: ruleRows } = await PostgresDatabase.query(
      `SELECT * FROM studio_design_rules_v2 
       WHERE base_design_id = $1 AND is_active = true 
       ORDER BY name ASC`,
      [id]
    );

    return {
      ...baseDesign,
      nodes: nodeRows,
      connections: connectionRows,
      variants: variantRows,
      design_rules: ruleRows,
    };
  }

  /**
   * Get base designs by category
   */
  static async getByCategory(categoryId: string): Promise<IBaseDesign[]> {
    const { rows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_designs 
       WHERE category_id = $1 AND is_active = true 
       ORDER BY display_order ASC, name ASC`,
      [categoryId]
    );
    return rows;
  }

  /**
   * Get base design by closure config and finish
   */
  static async getByVariant(
    baseDesignId: string,
    closureConfig: string,
    metalFinish: string
  ): Promise<IBaseDesignVariant | null> {
    const { rows } = await PostgresDatabase.query(
      `SELECT * FROM studio_base_design_variants 
       WHERE base_design_id = $1 
       AND closure_config = $2 
       AND metal_finish = $3 
       AND is_active = true`,
      [baseDesignId, closureConfig, metalFinish]
    );
    return rows[0] || null;
  }

  /**
   * Create base design
   */
  static async create(data: Partial<IBaseDesign>): Promise<IBaseDesign> {
    const { rows } = await PostgresDatabase.query(
      `INSERT INTO studio_base_designs 
       (name, description, category_id, subcategory_id, canvas_width, canvas_height, 
        view_box, base_type, base_shape_data, is_published, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        data.name,
        data.description || null,
        data.category_id,
        data.subcategory_id || null,
        data.canvas_width || 500,
        data.canvas_height || 500,
        data.view_box || "0 0 500 500",
        data.base_type,
        JSON.stringify(data.base_shape_data || {}),
        data.is_published ?? false,
        data.is_active ?? true,
        data.display_order || 0,
      ]
    );
    return rows[0];
  }

  /**
   * Update base design
   */
  static async update(id: string, data: Partial<IBaseDesign>): Promise<IBaseDesign> {
    const { rows } = await PostgresDatabase.query(
      `UPDATE studio_base_designs 
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           category_id = COALESCE($4, category_id),
           subcategory_id = COALESCE($5, subcategory_id),
           canvas_width = COALESCE($6, canvas_width),
           canvas_height = COALESCE($7, canvas_height),
           view_box = COALESCE($8, view_box),
           base_type = COALESCE($9, base_type),
           base_shape_data = COALESCE($10, base_shape_data),
           is_published = COALESCE($11, is_published),
           is_active = COALESCE($12, is_active),
           display_order = COALESCE($13, display_order),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        data.name,
        data.description,
        data.category_id,
        data.subcategory_id,
        data.canvas_width,
        data.canvas_height,
        data.view_box,
        data.base_type,
        data.base_shape_data ? JSON.stringify(data.base_shape_data) : null,
        data.is_published,
        data.is_active,
        data.display_order,
      ]
    );
    return rows[0];
  }

  /**
   * Delete base design
   */
  static async delete(id: string): Promise<void> {
    await PostgresDatabase.query(
      `DELETE FROM studio_base_designs WHERE id = $1`,
      [id]
    );
  }

  /**
   * Create node
   */
  static async createNode(data: Partial<IBaseDesignNode>): Promise<IBaseDesignNode> {
    const { rows } = await PostgresDatabase.query(
      `INSERT INTO studio_base_design_nodes 
       (base_design_id, node_key, role, display_name, x, y, width, height, 
        rotation_deg, z_index, visible, is_customer_selectable, is_required,
        default_material_id, default_variant_sku, allowed_material_ids, allowed_variant_skus,
        config_data, closure_applicability, finish_applicability)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       RETURNING *`,
      [
        data.base_design_id,
        data.node_key,
        data.role,
        data.display_name,
        data.x,
        data.y,
        data.width || 16,
        data.height || 16,
        data.rotation_deg || 0,
        data.z_index || 10,
        data.visible ?? true,
        data.is_customer_selectable ?? false,
        data.is_required ?? false,
        data.default_material_id || null,
        data.default_variant_sku || null,
        data.allowed_material_ids || [],
        data.allowed_variant_skus || [],
        JSON.stringify(data.config_data || {}),
        data.closure_applicability || [],
        data.finish_applicability || [],
      ]
    );
    return rows[0];
  }

  /**
   * Update node
   */
  static async updateNode(id: string, data: Partial<IBaseDesignNode>): Promise<IBaseDesignNode> {
    const { rows } = await PostgresDatabase.query(
      `UPDATE studio_base_design_nodes 
       SET node_key = COALESCE($2, node_key),
           role = COALESCE($3, role),
           display_name = COALESCE($4, display_name),
           x = COALESCE($5, x),
           y = COALESCE($6, y),
           width = COALESCE($7, width),
           height = COALESCE($8, height),
           rotation_deg = COALESCE($9, rotation_deg),
           z_index = COALESCE($10, z_index),
           visible = COALESCE($11, visible),
           is_customer_selectable = COALESCE($12, is_customer_selectable),
           is_required = COALESCE($13, is_required),
           default_material_id = COALESCE($14, default_material_id),
           default_variant_sku = COALESCE($15, default_variant_sku),
           allowed_material_ids = COALESCE($16, allowed_material_ids),
           allowed_variant_skus = COALESCE($17, allowed_variant_skus),
           config_data = COALESCE($18, config_data),
           closure_applicability = COALESCE($19, closure_applicability),
           finish_applicability = COALESCE($20, finish_applicability),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        data.node_key,
        data.role,
        data.display_name,
        data.x,
        data.y,
        data.width,
        data.height,
        data.rotation_deg,
        data.z_index,
        data.visible,
        data.is_customer_selectable,
        data.is_required,
        data.default_material_id,
        data.default_variant_sku,
        data.allowed_material_ids,
        data.allowed_variant_skus,
        data.config_data ? JSON.stringify(data.config_data) : null,
        data.closure_applicability,
        data.finish_applicability,
      ]
    );
    return rows[0];
  }

  /**
   * Delete node
   */
  static async deleteNode(id: string): Promise<void> {
    await PostgresDatabase.query(
      `DELETE FROM studio_base_design_nodes WHERE id = $1`,
      [id]
    );
  }

  /**
   * Create connection
   */
  static async createConnection(data: Partial<IBaseDesignConnection>): Promise<IBaseDesignConnection> {
    const { rows } = await PostgresDatabase.query(
      `INSERT INTO studio_base_design_connections 
       (base_design_id, connection_key, from_node_key, to_node_key, connection_type,
        config_data, closure_applicability, finish_applicability)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        data.base_design_id,
        data.connection_key,
        data.from_node_key,
        data.to_node_key,
        data.connection_type,
        JSON.stringify(data.config_data || {}),
        data.closure_applicability || [],
        data.finish_applicability || [],
      ]
    );
    return rows[0];
  }

  /**
   * Update connection
   */
  static async updateConnection(id: string, data: Partial<IBaseDesignConnection>): Promise<IBaseDesignConnection> {
    const { rows } = await PostgresDatabase.query(
      `UPDATE studio_base_design_connections 
       SET connection_key = COALESCE($2, connection_key),
           from_node_key = COALESCE($3, from_node_key),
           to_node_key = COALESCE($4, to_node_key),
           connection_type = COALESCE($5, connection_type),
           config_data = COALESCE($6, config_data),
           closure_applicability = COALESCE($7, closure_applicability),
           finish_applicability = COALESCE($8, finish_applicability),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        data.connection_key,
        data.from_node_key,
        data.to_node_key,
        data.connection_type,
        data.config_data ? JSON.stringify(data.config_data) : null,
        data.closure_applicability,
        data.finish_applicability,
      ]
    );
    return rows[0];
  }

  /**
   * Delete connection
   */
  static async deleteConnection(id: string): Promise<void> {
    await PostgresDatabase.query(
      `DELETE FROM studio_base_design_connections WHERE id = $1`,
      [id]
    );
  }

  /**
   * Create variant
   */
  static async createVariant(data: Partial<IBaseDesignVariant>): Promise<IBaseDesignVariant> {
    const { rows } = await PostgresDatabase.query(
      `INSERT INTO studio_base_design_variants 
       (base_design_id, variant_name, closure_config, metal_finish,
        override_nodes, override_connections, additional_nodes, additional_connections,
        is_published, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        data.base_design_id,
        data.variant_name,
        data.closure_config,
        data.metal_finish,
        JSON.stringify(data.override_nodes || {}),
        JSON.stringify(data.override_connections || {}),
        JSON.stringify(data.additional_nodes || []),
        JSON.stringify(data.additional_connections || []),
        data.is_published ?? false,
        data.is_active ?? true,
        data.display_order || 0,
      ]
    );
    return rows[0];
  }

  /**
   * Update variant
   */
  static async updateVariant(id: string, data: Partial<IBaseDesignVariant>): Promise<IBaseDesignVariant> {
    const { rows } = await PostgresDatabase.query(
      `UPDATE studio_base_design_variants 
       SET variant_name = COALESCE($2, variant_name),
           closure_config = COALESCE($3, closure_config),
           metal_finish = COALESCE($4, metal_finish),
           override_nodes = COALESCE($5, override_nodes),
           override_connections = COALESCE($6, override_connections),
           additional_nodes = COALESCE($7, additional_nodes),
           additional_connections = COALESCE($8, additional_connections),
           is_published = COALESCE($9, is_published),
           is_active = COALESCE($10, is_active),
           display_order = COALESCE($11, display_order),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        data.variant_name,
        data.closure_config,
        data.metal_finish,
        data.override_nodes ? JSON.stringify(data.override_nodes) : null,
        data.override_connections ? JSON.stringify(data.override_connections) : null,
        data.additional_nodes ? JSON.stringify(data.additional_nodes) : null,
        data.additional_connections ? JSON.stringify(data.additional_connections) : null,
        data.is_published,
        data.is_active,
        data.display_order,
      ]
    );
    return rows[0];
  }

  /**
   * Delete variant
   */
  static async deleteVariant(id: string): Promise<void> {
    await PostgresDatabase.query(
      `DELETE FROM studio_base_design_variants WHERE id = $1`,
      [id]
    );
  }
}
