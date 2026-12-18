/**
 * ============================================================================
 * Studio V2 Domain Types (Phase 2C)
 * ============================================================================
 *
 * Customer-facing and service-level shapes for the Studio customization
 * system. These are NOT database rows — they describe the transient design
 * payload stored in `cart_items.studio_design` / `order_items.studio_design`
 * and exchanged through the Studio APIs.
 *
 * Design payload versioning: `version: 2` distinguishes Studio V2 designs
 * from any legacy studio payloads.
 */

// ---------------------------------------------------------------------------
// Component selection (customer choice or fixed recipe line)
// ---------------------------------------------------------------------------

export type StudioV2SelectionSource = "base_recipe" | "customization";

export interface IStudioV2ComponentSelection {
  /** Studio category supplying the construction profile for this component. */
  categoryId?: string;
  /** @deprecated Use categoryId (pre-037 payloads). */
  constructionMethodId?: string;
  /** Component role (e.g. "bead", "charm", "clasp") when known. */
  componentRoleId?: string | null;
  /** Material catalog entry. */
  materialId: string;
  /**
   * Explicit variant chosen by the customer.
   * `null`/`undefined` with `assortment: true` means seller assortment:
   * all eligible variants are reserved until fulfillment.
   */
  variantId?: string | null;
  /** Material name snapshot for display (denormalized). */
  materialName?: string;
  variantName?: string | null;
  variantSku?: string | null;
  /** All eligible variant IDs when seller assortment applies. */
  eligibleVariantIds?: string[];
  /** Whether the customer picks the variant or the seller assigns it. */
  assortment?: boolean;
  /**
   * Selection policy that produced this component. `seller_random` means the
   * customer must NOT pick a variant and fulfillment REQUIRES an explicit
   * admin variant choice — there is no silent default.
   */
  selectionPolicy?: "customer_selects" | "seller_random";
  /** Quantity required (already multiplied by cart quantity where relevant). */
  quantity: number;
  /** Measurement unit UUID. */
  unitId: string;
  /** Unit code snapshot (e.g. "piece", "mm"). */
  unitCode?: string;
  /** Selling rate per unit for this line (rate × quantity baked in `lineTotal`). */
  unitRate: number;
  /** Extended line total for one design unit. */
  lineTotal: number;
  /** True when the option is included in the base price (no extra charge). */
  isIncluded?: boolean;
  source: StudioV2SelectionSource;
  positionOrder?: number;
}

// ---------------------------------------------------------------------------
// Price calculation result
// ---------------------------------------------------------------------------

export interface IStudioV2PriceLine {
  label: string;
  amount: number;
  kind:
    | "base_recipe"
    | "customization"
    | "making_charge"
    | "additional_base_charge"
    | "pricing_rule"
    | "discount";
  detail?: string;
}

export interface IStudioV2PriceBreakdown {
  /** Recipe variant selling rates × quantities (per design unit). */
  recipeSubtotal: number;
  /** Customer-facing customization option charges. */
  customizationSubtotal: number;
  /** Making/service charges. */
  makingCharges: number;
  /** Base design additional charge. */
  additionalBaseCharge: number;
  /** Sum of applicable pricing-rule charges. */
  pricingRuleCharges: number;
  /** Explicit override price when configured on the base design. */
  basePriceOverride: number | null;
  /** Flat per-design base charge when configured (collapses recipe lines). */
  baseCharge?: number | null;
  /** Final per-unit customer price. */
  unitPrice: number;
  lines: IStudioV2PriceLine[];
}

// ---------------------------------------------------------------------------
// Full design payload persisted in cart_items.studio_design
// ---------------------------------------------------------------------------

/**
 * One individual bead/spacer placement in the customer bead sequence.
 * Preserves stable placement identity, exact variant and order — the
 * aggregated `components` lines remain the pricing/inventory source of
 * truth, while this sequence is the immutable visual design record.
 */
export interface IStudioV2BeadSequenceEntry {
  /** Stable client placement id (e.g. "bp-3"); absent for fixed recipe beads. */
  id?: string;
  /** "recipe" = fixed base-construction bead, "placement" = customer bead. */
  kind?: "recipe" | "placement";
  materialId: string;
  variantId?: string | null;
  assortment?: boolean;
}

export interface IStudioV2DesignPayload {
  version: 2;
  baseDesignId: string;
  designCode?: string;
  designName: string;
  /** Resolved component selections (recipe + customer choices). */
  components: IStudioV2ComponentSelection[];
  /** Authoritative per-unit price computed server-side. */
  unitPrice: number;
  priceBreakdown: IStudioV2PriceBreakdown;
  /** Preview image URL (admin-uploaded static media). */
  previewImageUrl?: string | null;
  /** Ordered individual bead placements (stable IDs + exact variants). */
  beadSequence?: IStudioV2BeadSequenceEntry[];
}

// ---------------------------------------------------------------------------
// API request shapes
// ---------------------------------------------------------------------------

/** Customer-submitted customization choice. */
export interface IStudioV2CustomerChoice {
  /** studio_categories.id the choice applies to. */
  categoryId?: string;
  /** @deprecated Use categoryId; accepted for backward compatibility. */
  constructionMethodId?: string;
  materialId: string;
  /** Explicit variant, or omit for seller assortment. */
  variantId?: string;
  quantity?: number;
  unitId?: string;
  /** Marks the choice as included (no extra charge) when admin allows. */
  included?: boolean;
}

export interface IStudioV2PriceQuoteRequest {
  baseDesignId: string;
  quantity?: number;
  choices?: IStudioV2CustomerChoice[];
}

export interface IStudioV2PriceQuoteResponse {
  success: true;
  baseDesignId: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  priceBreakdown: IStudioV2PriceBreakdown;
  components: IStudioV2ComponentSelection[];
}

// ---------------------------------------------------------------------------
// Reservation / fulfillment helper shapes
// ---------------------------------------------------------------------------

/** A single stock line that must be reserved/consumed/released. */
export interface IStudioV2StockLine {
  variantId: string;
  unitId: string;
  quantity: number;
  reservationItemId?: string;
}

export interface IStudioV2ReservationComputation {
  /** variantId -> list of reservation items (assortment may produce several). */
  items: Array<{
    variantId: string;
    unitId: string;
    quantity: number;
    sourceComponentIndex: number;
    assortmentGroupId?: string;
  }>;
}
