// ============================================================================
// NEW BASE DESIGN SYSTEM TYPES - FUTURE-ORIENTED ADMIN-DRIVEN ARCHITECTURE
// ============================================================================

/**
 * Base Design - The bracelet base shape (canvas) configured by admin
 * Frontend renders exactly what admin configures - no hardcoding
 */
export interface IBaseDesign {
  id: string;
  name: string;
  description?: string | null;
  
  // Category linkage
  category_id: string;
  subcategory_id?: string | null;
  
  // Canvas configuration
  canvas_width: number;
  canvas_height: number;
  view_box: string;
  
  // Base type configuration
  base_type: 'circular_360' | 'linear' | 'custom' | 'elastic_loop' | 'memory_wire_loop';
  base_shape_data?: {
    radius?: number;
    arc_start_deg?: number;
    arc_end_deg?: number;
    center_x?: number;
    center_y?: number;
    cord_diameter_mm?: number;
    wire_thickness_mm?: number;
    inner_diameter_mm?: number;
    [key: string]: any;
  };
  
  // Metadata
  is_published: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Node - Individual nodes (connectors, attachment points) within a base design
 */
export interface IBaseDesignNode {
  id: string;
  base_design_id: string;
  
  // Node identification
  node_key: string; // e.g., 'connector-a', 'connector-b', 'bottom-connector'
  role: 'connector' | 'attachment_point' | 'charm_slot' | 'lobster_clasp' | 'jump_ring' | 'extension_chain' | 'bracelet_base';
  display_name: string;
  
  // Position and dimensions (on 500x500 canvas)
  x: number;
  y: number;
  width: number;
  height: number;
  rotation_deg: number;
  z_index: number;
  
  // Visibility and configuration
  visible: boolean;
  is_customer_selectable: boolean;
  is_required: boolean;
  
  // Material linkage
  default_material_id?: string | null;
  default_variant_sku?: string | null;
  allowed_material_ids: string[];
  allowed_variant_skus: string[];
  
  // Custom configuration
  config_data: {
    chain_config?: {
      length_mm: number;
      curvature: number;
      link_spacing_px?: number;
      link_width_px?: number;
      link_height_px?: number;
      color?: string;
    };
    bead_config?: {
      color?: string;
      finish?: string;
      diameter_mm?: number;
    };
    [key: string]: any;
  };
  
  // Closure/finish applicability
  closure_applicability: ('no_hanging' | 'single_hanging' | 'double_hanging')[];
  finish_applicability: ('silver' | 'gold' | 'none')[];
  
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Connection - Connections between nodes
 */
export interface IBaseDesignConnection {
  id: string;
  base_design_id: string;
  
  // Connection identification
  connection_key: string;
  from_node_key: string;
  to_node_key: string;
  connection_type: string; // Made flexible to allow any connection type
  
  // Connection configuration
  config_data: Record<string, any>;
  
  // Closure/finish applicability
  closure_applicability: ('no_hanging' | 'single_hanging' | 'double_hanging')[];
  finish_applicability: ('silver' | 'gold' | 'none')[];
  
  created_at: string;
  updated_at: string;
}

/**
 * Base Design Variant - Closure/finish combinations with overrides
 */
export interface IBaseDesignVariant {
  id: string;
  base_design_id: string;
  
  // Variant identification
  variant_name: string;
  closure_config: 'no_hanging' | 'single_hanging' | 'double_hanging';
  metal_finish: 'silver' | 'gold' | 'none';
  
  // Variant-specific overrides
  override_nodes: Record<string, Partial<IBaseDesignNode>>;
  override_connections: Record<string, Partial<IBaseDesignConnection>>;
  additional_nodes: Partial<IBaseDesignNode>[];
  additional_connections: Partial<IBaseDesignConnection>[];
  
  // Metadata
  is_published: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

/**
 * Design Rule V2 - Enhanced design rules for new system
 */
export interface IDesignRuleV2 {
  id: string;
  name: string;
  description?: string | null;
  
  // Applicability
  base_design_id?: string | null;
  category_id?: string | null;
  construction_method_id?: string | null;
  
  // Design constraints
  min_wrist_mm?: number | null;
  max_wrist_mm?: number | null;
  min_components?: number | null;
  max_components?: number | null;
  max_charms?: number | null;
  charm_count_mode: 'total_units' | 'distinct_types';
  fit_allowance_mm?: number | null;
  
  // Material constraints
  permitted_bead_sizes_mm?: number[] | null;
  allowed_material_types?: string[] | null;
  
  // Custom rules
  custom_rules: Record<string, any>;
  
  // Metadata
  is_published: boolean;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

/**
 * Complete Base Design with all related data
 */
export interface IBaseDesignComplete extends IBaseDesign {
  nodes: IBaseDesignNode[];
  connections: IBaseDesignConnection[];
  variants: IBaseDesignVariant[];
  design_rules?: IDesignRuleV2[];
}

/**
 * Resolved Base Design for Frontend Rendering
 * This is what the frontend renderer receives after applying variant overrides
 */
export interface IResolvedBaseDesign {
  base: IBaseDesign;
  nodes: IBaseDesignNode[];
  connections: IBaseDesignConnection[];
  variant?: IBaseDesignVariant;
}

/**
 * Canvas Editor State for Admin
 */
export interface ICanvasEditorState {
  baseDesign: IBaseDesign | null;
  nodes: IBaseDesignNode[];
  connections: IBaseDesignConnection[];
  selectedNodeId: string | null;
  selectedConnectionId: string | null;
  isDragging: boolean;
  dragOffset: { x: number; y: number };
  zoom: number;
  pan: { x: number; y: number };
  closureConfig: 'no_hanging' | 'single_hanging' | 'double_hanging';
  metalFinish: 'silver' | 'gold' | 'none';
}

/**
 * Node Editor Props
 */
export interface INodeEditorProps {
  node: IBaseDesignNode;
  onSave: (node: IBaseDesignNode) => void;
  onCancel: () => void;
  availableMaterials: Array<{ id: string; name: string; sku: string }>;
}

/**
 * Connection Editor Props
 */
export interface IConnectionEditorProps {
  connection: IBaseDesignConnection;
  availableNodes: IBaseDesignNode[];
  onSave: (connection: IBaseDesignConnection) => void;
  onCancel: () => void;
}
