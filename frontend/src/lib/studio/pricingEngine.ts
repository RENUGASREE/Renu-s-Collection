/**
 * Independent Jewellery Design Studio — Authoritative Pricing Engine
 * Phase A: Real Shared Materials, SKU Variants & Transparent Pricing
 * 
 * Complies with:
 * Materials Subtotal = SUM(actual selected variant selling_rate × selected quantity)
 * Final Price = Materials Subtotal + Craftsmanship Base Fee + Configured Finishing Charges
 */

import type { PublicMaterial, PublicVariant, MakingChargeConfig, DesignPriceQuote } from "./studioApi";
import { fetchPriceQuote } from "./studioApi";

export interface PriceLineItem {
  materialId: string;
  materialName: string;
  materialType: string;
  variantSku: string;
  variantName?: string;
  color?: string;
  finish?: string;
  sizeLabel?: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  isHardware?: boolean;
}

export interface TransparentPricingBreakdown {
  hardwareItems: PriceLineItem[];
  hardwareSubtotal: number;
  beadItems: PriceLineItem[];
  beadsSubtotal: number;
  charmItems: PriceLineItem[];
  charmsSubtotal: number;
  materialsSubtotal: number;
  craftsmanshipBaseFee: number;
  serviceCharges: Array<{ name: string; fee: number }>;
  finishingChargesTotal: number;
  finalTotal: number;
  currency: string;
  closureConfig: "double_hanging" | "single_hanging" | "no_hanging";
  metalFinish: "silver" | "gold";
  calculatedAt: string;
}

/**
 * Authoritative Canonical SKUs for Memory Wire Hardware
 */
export const MEMORY_WIRE_HARDWARE_SKUS = {
  silver: {
    wire: "MAT-MEMORY-WIRE-01-SIL",
    jumpRing: "MAT-JUMP-RING-01-4MM-SIL",
    extensionChain: "MAT-EXTENSION-CHAIN-01-30MM-SIL",
    lobsterClasp: "MAT-LOBSTER-CLASP-01-12MM-SIL",
  },
  gold: {
    wire: "MAT-MEMORY-WIRE-01-GLD",
    jumpRing: "MAT-JUMP-RING-01-4MM-GLD",
    extensionChain: "MAT-EXTENSION-CHAIN-01-30MM-GLD",
    lobsterClasp: "MAT-LOBSTER-CLASP-01-12MM-GLD",
  },
};

/**
 * Verified base selling rates for standard hardware components (INR)
 */
export const AUTHORITATIVE_HARDWARE_RATES: Record<string, number> = {
  "MAT-MEMORY-WIRE-01-SIL": 3.0,
  "MAT-MEMORY-WIRE-01-GLD": 3.0,
  "MAT-JUMP-RING-01-4MM-SIL": 1.0,
  "MAT-JUMP-RING-01-4MM-GLD": 1.0,
  "MAT-EXTENSION-CHAIN-01-30MM-SIL": 2.0,
  "MAT-EXTENSION-CHAIN-01-30MM-GLD": 2.0,
  "MAT-LOBSTER-CLASP-01-12MM-SIL": 6.0,
  "MAT-LOBSTER-CLASP-01-12MM-GLD": 6.0,
};

export interface NodeSelectionItem {
  role: string;
  materialId?: string | null;
  variantSku?: string | null;
  label?: string;
  quantity?: number;
}

export interface CalculatePricingParams {
  categorySlug?: string;
  constructionMethodSlug?: string;
  materials: PublicMaterial[];
  makingChargeConfig?: MakingChargeConfig | null;
  metalFinish?: "silver" | "gold";
  closureConfig?: "double_hanging" | "single_hanging" | "no_hanging";
  nodes: NodeSelectionItem[];
  selectedServiceCharges?: string[];
}

/**
 * Resolves the unit selling rate for a specific SKU from loaded materials
 * or authoritative fallback defaults.
 */
function resolveVariantData(
  sku: string,
  materials: PublicMaterial[]
): {
  material: PublicMaterial | null;
  variant: PublicVariant | null;
  unitPrice: number;
} {
  for (const m of materials) {
    const v = (m.variants || []).find((variant) => variant.sku === sku);
    if (v) {
      return {
        material: m,
        variant: v,
        unitPrice: Number(v.sellingRate) || 0,
      };
    }
  }

  // Fallback for hardware canonical SKUs
  if (AUTHORITATIVE_HARDWARE_RATES[sku] !== undefined) {
    return {
      material: null,
      variant: null,
      unitPrice: AUTHORITATIVE_HARDWARE_RATES[sku],
    };
  }

  return { material: null, variant: null, unitPrice: 0 };
}

/**
 * Calculates authoritative, transparent design studio pricing.
 */
export function calculateTransparentPricing(params: CalculatePricingParams): TransparentPricingBreakdown {
  const metalFinish = params.metalFinish || "silver";
  const closureConfig = params.closureConfig || "double_hanging";
  const materials = params.materials || [];
  const nodes = params.nodes || [];
  const hardwareSkus = MEMORY_WIRE_HARDWARE_SKUS[metalFinish];

  // 1. Resolve Memory Wire Hardware Line Items based on closure configuration
  const hardwareItems: PriceLineItem[] = [];

  // 1x Memory Wire Base
  const wireData = resolveVariantData(hardwareSkus.wire, materials);
  hardwareItems.push({
    materialId: wireData.material?.id || "mat-memory-wire",
    materialName: wireData.material?.name || "Memory Wire Base",
    materialType: "memory_wire",
    variantSku: hardwareSkus.wire,
    variantName: `${metalFinish === "gold" ? "Gold" : "Silver"} Memory Wire`,
    color: metalFinish === "gold" ? "Gold" : "Silver",
    sizeLabel: "One Bracelet Length",
    unitPrice: wireData.unitPrice,
    quantity: 1,
    subtotal: wireData.unitPrice * 1,
    isHardware: true,
  });

  // 2x Jump Rings
  const jrData = resolveVariantData(hardwareSkus.jumpRing, materials);
  hardwareItems.push({
    materialId: jrData.material?.id || "mat-jump-rings",
    materialName: jrData.material?.name || "Jump Rings",
    materialType: "connector",
    variantSku: hardwareSkus.jumpRing,
    variantName: `${metalFinish === "gold" ? "Gold" : "Silver"} 4mm Jump Ring`,
    color: metalFinish === "gold" ? "Gold" : "Silver",
    sizeLabel: "4mm",
    unitPrice: jrData.unitPrice,
    quantity: 2,
    subtotal: jrData.unitPrice * 2,
    isHardware: true,
  });

  // Extension Chains: 2 for Double Hanging, 1 for Single Hanging, 0 for No Hanging
  const chainQty = closureConfig === "double_hanging" ? 2 : closureConfig === "single_hanging" ? 1 : 0;
  if (chainQty > 0) {
    const chainData = resolveVariantData(hardwareSkus.extensionChain, materials);
    hardwareItems.push({
      materialId: chainData.material?.id || "mat-extension-chains",
      materialName: chainData.material?.name || "Extension Chains",
      materialType: "extension_chain",
      variantSku: hardwareSkus.extensionChain,
      variantName: `${metalFinish === "gold" ? "Gold" : "Silver"} 30mm Extension Chain`,
      color: metalFinish === "gold" ? "Gold" : "Silver",
      sizeLabel: "30mm",
      unitPrice: chainData.unitPrice,
      quantity: chainQty,
      subtotal: chainData.unitPrice * chainQty,
      isHardware: true,
    });
  }

  // 1x Lobster Clasp
  const claspData = resolveVariantData(hardwareSkus.lobsterClasp, materials);
  hardwareItems.push({
    materialId: claspData.material?.id || "mat-lobster-clasps",
    materialName: claspData.material?.name || "Lobster Clasps",
    materialType: "clasp",
    variantSku: hardwareSkus.lobsterClasp,
    variantName: `${metalFinish === "gold" ? "Gold" : "Silver"} 12mm Lobster Clasp`,
    color: metalFinish === "gold" ? "Gold" : "Silver",
    sizeLabel: "12mm",
    unitPrice: claspData.unitPrice,
    quantity: 1,
    subtotal: claspData.unitPrice * 1,
    isHardware: true,
  });

  const hardwareSubtotal = hardwareItems.reduce((sum, item) => sum + item.subtotal, 0);

  // 2. Aggregate Beads and Charms from placed nodes
  const beadMap = new Map<string, { count: number; node: NodeSelectionItem }>();
  const charmMap = new Map<string, { count: number; node: NodeSelectionItem }>();

  for (const node of nodes) {
    // Only charge actual placed inventory items (ignore hardware nodes already charged above, placeholders, or empty slots)
    if (node.role === "bead" && node.variantSku) {
      const existing = beadMap.get(node.variantSku) || { count: 0, node };
      existing.count += (node.quantity || 1);
      beadMap.set(node.variantSku, existing);
    } else if (node.role === "charm" && node.variantSku) {
      const existing = charmMap.get(node.variantSku) || { count: 0, node };
      existing.count += (node.quantity || 1);
      charmMap.set(node.variantSku, existing);
    }
  }

  // Generate bead line items
  const beadItems: PriceLineItem[] = [];
  for (const [sku, { count }] of beadMap.entries()) {
    const data = resolveVariantData(sku, materials);
    const unitPrice = data.unitPrice > 0 ? data.unitPrice : 1.0; // Default Crackle/Jelly selling rate is ₹1
    const subtotal = Math.round(unitPrice * count * 100) / 100;
    beadItems.push({
      materialId: data.material?.id || "mat-bead",
      materialName: data.material?.name || "Crackle/Jelly Beads",
      materialType: "bead",
      variantSku: sku,
      variantName: data.variant?.color ? `${data.material?.name || "Beads"} (${data.variant.color})` : sku,
      color: data.variant?.color,
      finish: data.variant?.finish,
      sizeLabel: data.variant?.sizeLabel || "8mm",
      unitPrice,
      quantity: count,
      subtotal,
      isHardware: false,
    });
  }

  // Generate charm line items
  const charmItems: PriceLineItem[] = [];
  for (const [sku, { count }] of charmMap.entries()) {
    const data = resolveVariantData(sku, materials);
    const unitPrice = data.unitPrice > 0 ? data.unitPrice : 8.0; // Variant selling rate
    const subtotal = Math.round(unitPrice * count * 100) / 100;
    charmItems.push({
      materialId: data.material?.id || "mat-charm",
      materialName: data.material?.name || "Artisanal Charm",
      materialType: "charm",
      variantSku: sku,
      variantName: data.variant?.color ? `${data.material?.name || "Charm"} (${data.variant.color})` : (data.material?.name || sku),
      color: data.variant?.color,
      finish: data.variant?.finish,
      sizeLabel: data.variant?.sizeLabel || "Medium",
      unitPrice,
      quantity: count,
      subtotal,
      isHardware: false,
    });
  }

  const beadsSubtotal = beadItems.reduce((sum, item) => sum + item.subtotal, 0);
  const charmsSubtotal = charmItems.reduce((sum, item) => sum + item.subtotal, 0);
  const materialsSubtotal = Math.round((hardwareSubtotal + beadsSubtotal + charmsSubtotal) * 100) / 100;

  // 3. Resolve Craftsmanship Making Fee
  const craftsmanshipBaseFee = Number(params.makingChargeConfig?.baseFee) || 20.0;

  // 4. Resolve Finishing / Service Charges
  const activeServiceCharges = params.makingChargeConfig?.serviceCharges || [];
  const matchedServiceCharges: Array<{ name: string; fee: number }> = [];
  let finishingChargesTotal = 0;

  for (const requestedName of (params.selectedServiceCharges || [])) {
    const found = activeServiceCharges.find(
      (sc) => sc.name.toLowerCase() === requestedName.toLowerCase()
    );
    if (found) {
      matchedServiceCharges.push({ name: found.name, fee: found.fee });
      finishingChargesTotal += found.fee;
    }
  }

  const finalTotal = Math.round((materialsSubtotal + craftsmanshipBaseFee + finishingChargesTotal) * 100) / 100;

  return {
    hardwareItems,
    hardwareSubtotal,
    beadItems,
    beadsSubtotal,
    charmItems,
    charmsSubtotal,
    materialsSubtotal,
    craftsmanshipBaseFee,
    serviceCharges: matchedServiceCharges,
    finishingChargesTotal,
    finalTotal,
    currency: "INR",
    closureConfig,
    metalFinish,
    calculatedAt: new Date().toISOString(),
  };
}

/**
 * Validates the design price with the backend authoritative endpoint
 */
export async function validateWithServerPriceQuote(
  params: CalculatePricingParams
): Promise<DesignPriceQuote> {
  const breakdown = calculateTransparentPricing(params);

  // Prepare component input payload for backend
  const allLineItems = [
    ...breakdown.hardwareItems,
    ...breakdown.beadItems,
    ...breakdown.charmItems,
  ];

  const components = allLineItems.map((item) => ({
    variantSku: item.variantSku,
    quantity: item.quantity,
  }));

  const quote = await fetchPriceQuote(components, {
    jewelleryType: params.categorySlug || "memory-wire-bracelet",
    constructionType: params.constructionMethodSlug || "memory-wire",
    selectedServiceCharges: params.selectedServiceCharges || [],
  });

  return quote;
}
