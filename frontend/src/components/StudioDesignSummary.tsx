import React from "react";
import { Sparkles } from "lucide-react";

interface StudioDesignSummaryProps {
  studioDesign?: any;
  compact?: boolean;
}

/**
 * Shared read-only summary for Studio V2 custom-designed items across
 * checkout, customer order history, order receipts, and admin order views.
 */
export const StudioDesignSummary: React.FC<StudioDesignSummaryProps> = ({
  studioDesign,
  compact = false,
}) => {
  if (!studioDesign) return null;

  const isV2 = studioDesign.version === 2 || Array.isArray(studioDesign.components);
  const customComponents: any[] = isV2
    ? (studioDesign.components ?? []).filter((c: any) => c.source === "customization")
    : [];
  const totalCustomUnits = customComponents.reduce(
    (sum: number, c: any) => sum + (Number(c.quantity) || 1),
    0
  );

  // Deduplicate summarized material+variant lines cleanly.
  const groupedLabels = new Map<string, number>();
  for (const c of customComponents) {
    const label = [c.materialName || "Material", c.variantName].filter(Boolean).join(" — ");
    groupedLabels.set(label, (groupedLabels.get(label) ?? 0) + (Number(c.quantity) || 1));
  }

  return (
    <div className="mt-1.5 rounded-lg bg-[#FBF7F3] dark:bg-muted/30 border border-[#E6D8D0]/80 dark:border-border/50 px-2.5 py-2 text-[11px] space-y-1">
      <div className="flex items-center gap-1.5 font-medium text-[#95565A] dark:text-[#E8A598]">
        <Sparkles className="w-3 h-3 shrink-0" />
        <span>
          Custom Studio Design
          {studioDesign.designCode ? ` (${studioDesign.designCode})` : ""}
        </span>
      </div>

      {isV2 ? (
        <div className="text-[#756861] dark:text-muted-foreground space-y-0.5">
          {customComponents.length > 0 ? (
            <>
              <p>
                {totalCustomUnits} customized unit{totalCustomUnits === 1 ? "" : "s"}
                {!compact && studioDesign.components?.length
                  ? ` · ${studioDesign.components.length} total BOM entries`
                  : ""}
              </p>
              {!compact && groupedLabels.size > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {Array.from(groupedLabels.entries()).slice(0, 6).map(([label, qty]) => (
                    <span
                      key={label}
                      className="text-[10px] bg-white/80 dark:bg-background/60 px-1.5 py-0.5 rounded border border-[#E6D8D0]/60 dark:border-border/40 text-[#342824] dark:text-foreground"
                    >
                      {label} × {qty}
                    </span>
                  ))}
                  {groupedLabels.size > 6 && (
                    <span className="text-[10px] text-[#756861] dark:text-muted-foreground px-1">
                      +{groupedLabels.size - 6} more
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <p>{studioDesign.components?.length ?? 0} base component(s)</p>
          )}
        </div>
      ) : (
        <p className="text-[#756861] dark:text-muted-foreground">
          {studioDesign.beadSequence?.length || 0} beads
          {studioDesign.charms?.length ? ` · ${studioDesign.charms.length} charm(s)` : ""}
          {studioDesign.wristMm ? ` · ${studioDesign.wristMm}mm` : ""}
        </p>
      )}
    </div>
  );
};

export default StudioDesignSummary;
