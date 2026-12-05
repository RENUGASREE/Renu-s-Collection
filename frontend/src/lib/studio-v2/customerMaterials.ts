/**
 * Studio V2 visualizer helpers — color fallbacks for beads/charms when no
 * product image is available. Ported from the legacy customer studio.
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
