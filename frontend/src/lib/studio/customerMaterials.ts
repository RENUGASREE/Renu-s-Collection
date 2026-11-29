/**
 * Customer Studio Materials Service
 * Phase A: Real Shared Materials & SKU Variants
 * 
 * Provides safe, public access to active Shared Materials and variants
 * for customer jewellery design. Excludes purchase costs and private data.
 */

import { apiRequest } from "@/lib/queryClient";
import type { PublicMaterial, PublicVariant } from "./studioApi";

/**
 * Color fallback mapping for gemstones, beads and metals when images are unavailable.
 */
export const GEMSTONE_COLOR_FALLBACKS: Record<string, string> = {
  // Crackle Beads (8mm)
  "honey amber": "#E5A65E",
  "hot pink": "#E63988",
  "icy blue": "#85C7DE",
  "light green": "#99D5A3",
  "light pink": "#F4B8C7",
  "purple": "#8B62A4",
  "smoky grey": "#6C757D",
  "turquoise blue": "#17A2B8",

  // Jelly Beads (8mm)
  "baby pink": "#F8BBD0",
  "lavender": "#B39DDB",
  "raspberry pink": "#D81B60",
  "teal green": "#00897B",

  // Metals
  "silver": "#C0C0C0",
  "gold": "#D4AF37",
  "rose gold": "#B76E79",
  "antique bronze": "#8C7853",

  // Generic
  "white": "#F8F9FA",
  "black": "#212529",
  "clear": "#E8F4F8",
  "red": "#E63946",
  "blue": "#457B9D",
  "green": "#2A9D8F",
  "yellow": "#F4A261",
};

/**
 * Returns a hex color representation for a given color name and finish.
 */
export function getVariantColorHex(colorName?: string | null, finish?: string | null): string {
  if (!colorName) return "#E2E8F0";
  const normalized = colorName.toLowerCase().trim();
  
  if (GEMSTONE_COLOR_FALLBACKS[normalized]) {
    return GEMSTONE_COLOR_FALLBACKS[normalized];
  }

  // Substring matching
  for (const [key, hex] of Object.entries(GEMSTONE_COLOR_FALLBACKS)) {
    if (normalized.includes(key)) {
      return hex;
    }
  }

  return "#D1D5DB";
}

/**
 * Customer-safe material filter parameters
 */
export interface CustomerMaterialFilterOptions {
  categorySlug?: string;
  materialType?: string;
  search?: string;
}

/**
 * Fetches active public materials eligible for the customer studio.
 * Uses public /api/v1/studio/materials endpoint (purchase costs stripped).
 */
export async function fetchCustomerStudioMaterials(
  options?: CustomerMaterialFilterOptions
): Promise<PublicMaterial[]> {
  const query = new URLSearchParams();
  query.set("scope", "studio");
  query.set("limit", "100");
  
  if (options?.categorySlug) {
    query.set("jewelleryType", options.categorySlug);
  }
  if (options?.materialType) {
    query.set("materialType", options.materialType);
  }
  if (options?.search) {
    query.set("search", options.search);
  }

  const res = await apiRequest("GET", `/api/v1/studio/materials?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch studio materials: ${res.status}`);
  }

  const json = await res.json();
  if (!json.success || !Array.isArray(json.data)) {
    return [];
  }

  // Filter materials for customer studio:
  // 1. Must not be 'spacer' role (no Spacer Shared Material exists in inventory)
  // 2. Must have at least one active variant
  // 3. Keep only active variants with stock > 0
  const filtered: PublicMaterial[] = json.data
    .filter((m: PublicMaterial) => {
      if (m.materialType === "spacer") return false;
      const validVariants = (m.variants || []).filter((v: PublicVariant) => v.stock > 0 || v.inStock);
      return validVariants.length > 0;
    })
    .map((m: PublicMaterial) => ({
      ...m,
      variants: (m.variants || []).filter((v: PublicVariant) => v.stock > 0 || v.inStock),
    }));

  return filtered;
}

/**
 * Groups materials by customer-facing selection tabs.
 */
export interface CategorizedStudioMaterials {
  beads: PublicMaterial[];
  charms: PublicMaterial[];
  hardware: PublicMaterial[];
}

export function categorizeStudioMaterials(materials: PublicMaterial[]): CategorizedStudioMaterials {
  const beads: PublicMaterial[] = [];
  const charms: PublicMaterial[] = [];
  const hardware: PublicMaterial[] = [];

  for (const m of materials) {
    const type = m.materialType?.toLowerCase();
    if (type === "bead") {
      beads.push(m);
    } else if (type === "charm") {
      charms.push(m);
    } else if (
      type === "memory_wire" ||
      type === "clasp" ||
      type === "connector" ||
      type === "extension_chain" ||
      type === "hardware" ||
      type === "wire"
    ) {
      hardware.push(m);
    }
  }

  return { beads, charms, hardware };
}
