// ============================================================================
// NEW BASE DESIGN SYSTEM TYPES - BACKEND
// ============================================================================

/**
 * Base Design - The bracelet base shape (canvas) configured by admin
 */
export interface IBaseDesign {
  id: string;
  name: string;
  description?: string | null;
  category_id: string;
  subcategory_id?: string | null;
  canvas_width: number;
  canvas_height: number;
  view_box: string;
  base_type: 'circular_360' | 'linear' | 'custom' | 'elastic_loop' | 'memory_wire_loop';
  base_shape_data?: Record<string, any>;
  is_published: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Node
 */
export interface IBaseDesignNode {
  id: string;
  base_design_id: string;
  node_key: string;
  role: 'connector' | 'attachment_point' | 'charm_slot' | 'lobster_clasp' | 'jump_ring' | 'extension_chain' | 'bracelet_base';
  display_name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation_deg: number;
  z_index: number;
  visible: boolean;
  is_customer_selectable: boolean;
  is_required: boolean;
  default_material_id?: string | null;
  default_variant_sku?: string | null;
  allowed_material_ids: string[];
  allowed_variant_skus: string[];
  config_data: Record<string, any>;
  closure_applicability: string[];
  finish_applicability: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Connection
 */
export interface IBaseDesignConnection {
  id: string;
  base_design_id: string;
  connection_key: string;
  from_node_key: string;
  to_node_key: string;
  connection_type: string;
  config_data: Record<string, any>;
  closure_applicability: string[];
  finish_applicability: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Variant
 */
export interface IBaseDesignVariant {
  id: string;
  base_design_id: string;
  variant_name: string;
  closure_config: string;
  metal_finish: string;
  override_nodes: Record<string, any>;
  override_connections: Record<string, any>;
  additional_nodes: any[];
  additional_connections: any[];
  is_published: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Complete
 */
export interface IBaseDesignComplete {
  id: string;
  name: string;
  description?: string | null;
  category_id: string;
  subcategory_id?: string | null;
  canvas_width: number;
  canvas_height: number;
  view_box: string;
  base_type: string;
  base_shape_data?: Record<string, any>;
  is_published: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
  nodes: IBaseDesignNode[];
  connections: IBaseDesignConnection[];
  variants: IBaseDesignVariant[];
  design_rules?: any[];
}
