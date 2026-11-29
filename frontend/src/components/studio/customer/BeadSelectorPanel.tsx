import React, { useState, useMemo } from "react";
import type { PublicMaterial, PublicVariant } from "@/lib/studio/studioApi";
import { getVariantColorHex } from "@/lib/studio/customerMaterials";
import { Search, Sparkles, Check, Info, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface BeadSelectorPanelProps {
  materials: PublicMaterial[];
  selectedBeadSku?: string | null;
  selectedCharmSku?: string | null;
  selectedCharmSkus?: string[];
  focusedSlotIndex: number | null;
  onSelectBeadVariant: (variant: PublicVariant, material: PublicMaterial) => void;
  onSelectCharmVariant: (variant: PublicVariant, material: PublicMaterial) => void;
  metalFinish?: "silver" | "gold";
}

type CategoryTab = "all" | "crackle" | "jelly" | "charms" | "hardware";

export const BeadSelectorPanel: React.FC<BeadSelectorPanelProps> = ({
  materials,
  selectedBeadSku,
  selectedCharmSku,
  selectedCharmSkus = [],
  focusedSlotIndex,
  onSelectBeadVariant,
  onSelectCharmVariant,
  metalFinish = "silver",
}) => {
  const [activeTab, setActiveTab] = useState<CategoryTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Filter materials based on search and tab
  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      // Tab filter
      if (activeTab === "crackle" && !m.code.includes("CRACKLE")) return false;
      if (activeTab === "jelly" && !m.code.includes("JELLY")) return false;
      if (activeTab === "charms" && m.materialType !== "charm") return false;
      if (
        activeTab === "hardware" &&
        m.materialType !== "memory_wire" &&
        m.materialType !== "clasp" &&
        m.materialType !== "connector" &&
        m.materialType !== "extension_chain"
      )
        return false;

      // Exclude spacers
      if (m.materialType === "spacer") return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = m.name.toLowerCase().includes(q);
        const codeMatch = m.code.toLowerCase().includes(q);
        const descMatch = (m.description || "").toLowerCase().includes(q);
        const variantMatch = (m.variants || []).some(
          (v) =>
            (v.color || "").toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q) ||
            (v.sizeLabel || "").toLowerCase().includes(q)
        );
        return nameMatch || codeMatch || descMatch || variantMatch;
      }

      return true;
    });
  }, [materials, activeTab, searchQuery]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-card rounded-3xl border border-[#E8DFD8] dark:border-border shadow-xs overflow-hidden">
      {/* Panel Header */}
      <div className="p-4 border-b border-[#F0E8E2] dark:border-border/60 bg-[#FDFBF9] dark:bg-muted/20">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-playfair text-base font-bold text-[#342824] dark:text-foreground">
            Choose Beads & Accents
          </h2>
          <Badge
            variant="outline"
            className="text-[10px] uppercase tracking-wider text-[#95565A] border-[#E6D8D0] bg-[#FBF7F3] dark:bg-muted font-sans font-medium"
          >
            {focusedSlotIndex !== null
              ? `Slot #${focusedSlotIndex + 1} Selected`
              : "Next Slot Ready"}
          </Badge>
        </div>
        <p className="text-[11px] text-[#756861] dark:text-muted-foreground leading-relaxed">
          {focusedSlotIndex !== null
            ? `Click any bead below to replace Slot #${focusedSlotIndex + 1}.`
            : "Click any bead to place it along the bracelet wire."}
        </p>

        {/* Search input */}
        <div className="relative mt-3">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A0938D]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search gemstones, colors, charms..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-white dark:bg-background border border-[#E6D8D0] dark:border-border focus:outline-none focus:ring-1 focus:ring-[#B66F72] text-[#342824] dark:text-foreground placeholder:text-[#A0938D]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#A0938D] hover:text-[#342824]"
            >
              ✕
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 mt-3 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: "all", label: "All Items" },
            { id: "crackle", label: "Crackle Glass" },
            { id: "jelly", label: "Jelly Beads" },
            { id: "charms", label: "Charms" },
            { id: "hardware", label: "Hardware" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as CategoryTab)}
              className={`px-3 py-1 text-[11px] rounded-full whitespace-nowrap font-medium transition-all ${
                activeTab === tab.id
                  ? "bg-[#342824] text-white shadow-xs"
                  : "bg-[#F5EFEB] dark:bg-muted text-[#756861] dark:text-muted-foreground hover:bg-[#EBE2DC] hover:text-[#342824]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Materials List / Grid */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {filteredMaterials.length === 0 ? (
          <div className="py-12 text-center">
            <Info className="w-6 h-6 mx-auto text-[#A0938D] mb-2" />
            <p className="text-xs text-[#756861] dark:text-muted-foreground">
              No materials match your current search.
            </p>
          </div>
        ) : (
          filteredMaterials.map((material) => {
            const isBead = material.materialType === "bead";
            const isCharm = material.materialType === "charm";
            const isHardware =
              material.materialType === "memory_wire" ||
              material.materialType === "clasp" ||
              material.materialType === "connector" ||
              material.materialType === "extension_chain";

            const isAssortment =
              material.selectionPolicy === "seller_random_variant" ||
              (material as any).selection_policy === "seller_random_assortment";

            return (
              <div
                key={material.id}
                className="bg-[#FAF8F5] dark:bg-muted/30 rounded-2xl p-3 border border-[#EFE7E0] dark:border-border/60"
              >
                {/* Material Header */}
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-playfair text-xs font-semibold text-[#342824] dark:text-foreground">
                      {material.name}
                    </span>
                    {isAssortment && (
                      <Badge
                        variant="secondary"
                        className="text-[9px] py-0 px-1.5 bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 font-sans"
                      >
                        Curated Assortment
                      </Badge>
                    )}
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[#95565A]">
                    {material.variants?.[0]?.sellingRate
                      ? `₹${Number(material.variants[0].sellingRate).toFixed(2)} / pc`
                      : ""}
                  </span>
                </div>

                {/* If Bead: Show actual variants in a 3-column color grid */}
                {isBead && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {material.variants.map((v) => {
                      const colorHex = getVariantColorHex(v.color, v.finish);
                      const isSelected = selectedBeadSku === v.sku;

                      return (
                        <button
                          key={v.sku}
                          type="button"
                          onClick={() => onSelectBeadVariant(v, material)}
                          className={`p-2 rounded-xl text-left transition-all border flex flex-col items-center gap-1.5 relative group ${
                            isSelected
                              ? "bg-white dark:bg-card border-[#B66F72] shadow-sm ring-1 ring-[#B66F72]/50"
                              : "bg-white dark:bg-card border-[#E8DFD8] dark:border-border hover:border-[#B66F72]/60 hover:shadow-xs"
                          }`}
                        >
                          {/* Photorealistic Bead Swatch Preview */}
                          <div className="relative w-10 h-10 flex items-center justify-center">
                            <div
                              className="w-8 h-8 rounded-full shadow-md relative transition-transform group-hover:scale-105"
                              style={{
                                background: `radial-gradient(circle at 35% 35%, #FFFFFF 0%, ${colorHex} 45%, ${adjustColorBrightness(
                                  colorHex,
                                  -35
                                )} 100%)`,
                                boxShadow: `0 3px 6px rgba(0,0,0,0.18), inset -2px -2px 4px rgba(0,0,0,0.3), inset 2px 2px 4px rgba(255,255,255,0.7)`,
                              }}
                            >
                              {/* Crackle texture overlay if Crackle Bead */}
                              {material.code.includes("CRACKLE") && (
                                <svg
                                  className="absolute inset-0 w-full h-full opacity-35 pointer-events-none rounded-full"
                                  viewBox="0 0 32 32"
                                >
                                  <path
                                    d="M10 8 L14 16 L12 24 M14 16 L20 18 L24 14 M18 10 L20 18"
                                    stroke="#FFFFFF"
                                    strokeWidth="0.8"
                                    fill="none"
                                  />
                                </svg>
                              )}
                              {/* Specular highlight */}
                              <div className="absolute top-1 left-1.5 w-2 h-1.5 bg-white rounded-full opacity-80 blur-[0.3px]" />
                            </div>

                            {isSelected && (
                              <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#B66F72] text-white flex items-center justify-center shadow-xs">
                                <Check className="w-2.5 h-2.5" />
                              </div>
                            )}
                          </div>

                          {/* Color Name & Size */}
                          <div className="text-center w-full">
                            <p className="text-[11px] font-medium text-[#342824] dark:text-foreground truncate w-full group-hover:text-[#B66F72]">
                              {v.color || "Standard"}
                            </p>
                            <p className="text-[9px] text-[#A0938D] font-mono">
                              {v.sizeLabel || "8mm"}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* If Charm: Show selectable charm motifs or assortment */}
                {isCharm && (
                  <div className="grid grid-cols-2 gap-2">
                    {material.variants.map((v) => {
                      const isSelected = selectedCharmSku === v.sku || selectedCharmSkus.includes(v.sku);
                      const charmRate = Number(v.sellingRate) || 8.0;

                      return (
                        <button
                          key={v.sku}
                          type="button"
                          onClick={() => onSelectCharmVariant(v, material)}
                          className={`p-2.5 rounded-xl text-left transition-all border flex items-center gap-2.5 relative group ${
                            isSelected
                              ? "bg-white dark:bg-card border-[#B66F72] shadow-sm ring-1 ring-[#B66F72]/50"
                              : "bg-white dark:bg-card border-[#E8DFD8] dark:border-border hover:border-[#B66F72]/60 hover:shadow-xs"
                          }`}
                        >
                          <div className="w-8 h-8 rounded-full bg-[#F5EFEB] dark:bg-muted flex items-center justify-center shrink-0 border border-[#E8DFD8]">
                            <Sparkles className="w-4 h-4 text-[#B66F72]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-medium text-[#342824] dark:text-foreground truncate group-hover:text-[#B66F72]">
                              {isAssortment
                                ? `${material.name}`
                                : v.color || material.name}
                            </p>
                            <p className="text-[10px] text-[#756861] dark:text-muted-foreground font-mono">
                              ₹{charmRate.toFixed(2)}
                            </p>
                          </div>
                          {isSelected && (
                            <div className="w-4 h-4 rounded-full bg-[#B66F72] text-white flex items-center justify-center shadow-xs shrink-0">
                              <Check className="w-2.5 h-2.5" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* If Hardware: Informational card */}
                {isHardware && (
                  <div className="text-xs text-[#756861] dark:text-muted-foreground bg-white dark:bg-card p-2.5 rounded-xl border border-[#E8DFD8] space-y-1">
                    <p className="font-medium text-[#342824] dark:text-foreground flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Artisan Hardware Package ({metalFinish === "gold" ? "Gold" : "Silver"})</span>
                    </p>
                    <p className="text-[11px]">
                      Stainless spring memory wire, jump rings, extension chains and lobster clasps are automatically matched to your selected finish.
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

/**
 * Utility to shade/lighten hex colors for 3D sphere gradient lighting
 */
function adjustColorBrightness(hex: string, percent: number): string {
  let num = parseInt(hex.replace("#", ""), 16);
  if (isNaN(num)) return hex;
  let amt = Math.round(2.55 * percent);
  let R = (num >> 16) + amt;
  let G = ((num >> 8) & 0x00ff) + amt;
  let B = (num & 0x0000ff) + amt;
  return (
    "#" +
    (
      0x1000000 +
      (R < 255 ? (R < 1 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 1 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 1 ? 0 : B) : 255)
    )
      .toString(16)
      .slice(1)
  );
}
