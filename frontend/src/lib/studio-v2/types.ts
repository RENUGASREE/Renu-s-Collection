// Minimal structural types for the Studio V2 visualizer (ported from the
// legacy customer studio). Only the fields consumed by the renderer are kept.

export interface IStudioAssemblyStructure {
  id: string;
  name: string;
  subcategory_id?: string | null;
  subcategoryId?: string | null;
  /** @deprecated Construction methods were replaced by category profiles. */
  construction_method_id?: string;
  /** @deprecated Construction methods were replaced by category profiles. */
  constructionMethodId?: string;
  canvasConfig: {
    width: number;
    height: number;
    viewBox: string;
    closureConfig?: "double_chain" | "single_chain" | "no_hanging";
    metalFinish?: "silver" | "gold";
    [key: string]: any;
  };
  nodes: Array<{
    id: string;
    role: string;
    displayName: string;
    materialId?: string | null;
    variantSku?: string | null;
    /** FK to the studio_base_design_components row this node consumes (BOM line). */
    bomComponentId?: string | null;
    /** Exact material variant UUID backing this node. */
    variantId?: string | null;
    customAssetUrl?: string | null;
    x: number;
    y: number;
    width: number;
    height: number;
    rotationDeg: number;
    zIndex: number;
    visible: boolean;
    closureConfig?: "double_chain" | "single_chain" | "no_hanging";
    chainConfig?: {
      lengthMm: number;
      curvature: number;
      linkSpacingPx?: number;
      linkWidthPx?: number;
      linkHeightPx?: number;
      color?: string;
    };
    beadConfig?: {
      color?: string;
      finish?: string;
      diameterMm?: number;
    };
    /** end_loop only: px the loop centre sits beyond the wire tip (default ~5.8). */
    loopOffsetPx?: number;
    /** end_loop only: degrees the offset direction tilts from the wire tangent (default 0). */
    loopTiltDeg?: number;
  }>;
  connections: Array<{
    id: string;
    fromNodeId: string;
    toNodeId: string;
    connectionType?: string;
  }>;
  attachmentPoints?: Array<{
    id: string;
    label: string;
    parentNodeId?: string | null;
    x: number;
    y: number;
    hangDirectionDeg: number;
    isCustomerSelectable: boolean;
    linkedFieldKey?: string | null;
    allowedMaterialIds?: string[];
    allowedVariantSkus?: string[];
    defaultVariantSku?: string | null;
    required?: boolean;
  }>;
  endpointA?: {
    x: number;
    y: number;
    hangDirectionDeg: number;
    assembly?: any;
  };
  endpointB?: {
    x: number;
    y: number;
    hangDirectionDeg: number;
    assembly?: any;
  };
  isPublished: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}
