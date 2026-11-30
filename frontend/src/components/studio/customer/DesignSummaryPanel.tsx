import React, { useState } from "react";
import type { CustomerBeadSlot, CustomerCharmSelection } from "./CircularWireCanvas";
import type { TransparentPricingBreakdown } from "@/lib/studio/pricingEngine";
import { getVariantColorHex } from "@/lib/studio/customerMaterials";
import {
  Trash2,
  Receipt,
  ChevronDown,
  ChevronUp,
  Heart,
  Bookmark,
  Sparkles,
  Ruler,
  ShieldCheck,
  CheckCircle2,
  ShoppingBag,
  ArrowLeft,
  ArrowRight,
  X,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface DesignSummaryPanelProps {
  slots: CustomerBeadSlot[];
  charms: CustomerCharmSelection[];
  maxCharmsAllowed: number;
  minComponentsAllowed?: number;
  maxComponentsAllowed?: number;
  onIncreaseBeadCount?: () => void;
  onDecreaseBeadCount?: () => void;
  metalFinish: "silver" | "gold";
  onMetalFinishChange: (finish: "silver" | "gold") => void;
  availableFinishOptions?: string[];
  selectedFinish?: string;
  onSelectedFinishChange?: (finish: string) => void;
  closureConfig: string;
  onClosureConfigChange: (config: string) => void;
  availableClosureOptions?: string[];
  wristSizeCm: number;
  onWristSizeChange: (sizeCm: number) => void;
  focusedSlotIndex: number | null;
  focusedCharmId: string | null;
  onSelectSlot: (index: number) => void;
  onSelectCharm: (charmId: string) => void;
  onRemoveCharm: (charmId: string) => void;
  onRemoveSlotBead: (index: number) => void;
  onReorderSlots: (fromIndex: number, toIndex: number) => void;
  onResetDesign: () => void;
  pricing: TransparentPricingBreakdown;
  onSaveDesign: () => void;
  onAddToCart: () => void;
  isSaving?: boolean;
  isMemoryWire?: boolean;
  isElasticThread?: boolean;
  methodDisplayName?: string;
}

const WRIST_SIZES = [
  { cm: 15.0, label: "15.0 cm (Petite)" },
  { cm: 16.0, label: "16.0 cm (Small)" },
  { cm: 16.5, label: "16.5 cm (Standard)" },
  { cm: 17.5, label: "17.5 cm (Medium)" },
  { cm: 18.5, label: "18.5 cm (Large)" },
];

export const DesignSummaryPanel: React.FC<DesignSummaryPanelProps> = ({
  slots,
  charms,
  maxCharmsAllowed,
  minComponentsAllowed = 15,
  maxComponentsAllowed = 30,
  onIncreaseBeadCount,
  onDecreaseBeadCount,
  metalFinish,
  onMetalFinishChange,
  availableFinishOptions = [],
  selectedFinish = "silver",
  onSelectedFinishChange,
  closureConfig,
  onClosureConfigChange,
  availableClosureOptions = [],
  wristSizeCm,
  onWristSizeChange,
  focusedSlotIndex,
  focusedCharmId,
  onSelectSlot,
  onSelectCharm,
  onRemoveCharm,
  onRemoveSlotBead,
  onReorderSlots,
  onResetDesign,
  pricing,
  onSaveDesign,
  onAddToCart,
  isSaving = false,
  isMemoryWire = true,
  isElasticThread = false,
  methodDisplayName = "Memory Wire",
}) => {
  const [showItemized, setShowItemized] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [draggedChipIndex, setDraggedChipIndex] = useState<number | null>(null);

  const filledBeadsCount = slots.filter((s) => s.variantSku).length;
  const isComplete = filledBeadsCount === slots.length;

  const focusedSlot = focusedSlotIndex !== null ? slots.find((s) => s.index === focusedSlotIndex) : null;

  // Drag reorder in sequence strip
  const handleChipDragStart = (e: React.DragEvent, index: number) => {
    setDraggedChipIndex(index);
    e.dataTransfer.setData("text/plain", index.toString());
  };

  const handleChipDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleChipDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedChipIndex !== null && draggedChipIndex !== targetIndex) {
      onReorderSlots(draggedChipIndex, targetIndex);
    }
    setDraggedChipIndex(null);
  };

  // Move focused bead one step left or right
  const handleMoveLeft = () => {
    if (focusedSlotIndex === null || focusedSlotIndex <= 0) return;
    onReorderSlots(focusedSlotIndex, focusedSlotIndex - 1);
  };

  const handleMoveRight = () => {
    if (focusedSlotIndex === null || focusedSlotIndex >= slots.length - 1) return;
    onReorderSlots(focusedSlotIndex, focusedSlotIndex + 1);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-card rounded-3xl border border-[#E8DFD8] dark:border-border shadow-xs overflow-hidden">
      {/* Panel Header */}
      <div className="p-4 border-b border-[#F0E8E2] dark:border-border/60 bg-[#FDFBF9] dark:bg-muted/20 flex items-center justify-between">
        <div>
          <h2 className="font-playfair text-base font-bold text-[#342824] dark:text-foreground">
            Your Design
          </h2>
          <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
            Bespoke {methodDisplayName} Bracelet
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (confirm("Reset all placed beads and charms to a blank bracelet?")) {
              onResetDesign();
            }
          }}
          className="text-[#A0938D] hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
          title="Reset Bracelet Design"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 1. Bead Sequence Visualizer Strip with Drag Reordering */}
        <div className="bg-[#FAF8F5] dark:bg-muted/30 rounded-2xl p-3 border border-[#EFE7E0] dark:border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#342824] dark:text-foreground">
              Bead Sequence Pattern
            </span>
            <span className="font-mono text-[11px] text-[#95565A]">
              {filledBeadsCount} / {slots.length} Placed
            </span>
          </div>
          <p className="text-[10px] text-[#A0938D]">
            Drag beads or use arrows below to reorder your pattern.
          </p>

          {/* Horizontal Swatch Strip */}
          <div className="flex items-center gap-1 overflow-x-auto py-1 scrollbar-none">
            {slots.map((s) => {
              const isFilled = Boolean(s.variantSku);
              const isFocused = focusedSlotIndex === s.index;
              const colorHex = s.colorHex || getVariantColorHex(s.color, s.finish);

              return (
                <button
                  key={`seq-${s.index}`}
                  type="button"
                  draggable={isFilled}
                  onDragStart={(e) => handleChipDragStart(e, s.index)}
                  onDragOver={handleChipDragOver}
                  onDrop={(e) => handleChipDrop(e, s.index)}
                  onClick={() => onSelectSlot(s.index)}
                  className={`relative w-7 h-7 rounded-full shrink-0 flex items-center justify-center transition-all cursor-grab active:cursor-grabbing ${
                    isFocused
                      ? "ring-2 ring-[#B66F72] scale-110 shadow-xs z-10"
                      : "hover:scale-105"
                  }`}
                  style={{
                    backgroundColor: isFilled ? colorHex : "#EFECE8",
                    border: isFilled
                      ? "1px solid rgba(255,255,255,0.7)"
                      : "1px dashed #C8BEB6",
                  }}
                  title={
                    isFilled
                      ? `Slot #${s.index + 1}: ${s.color || "Bead"} (Drag to reorder)`
                      : `Slot #${s.index + 1} (Empty)`
                  }
                >
                  {!isFilled && (
                    <span className="text-[9px] font-mono text-[#A0938D]">
                      {s.index + 1}
                    </span>
                  )}
                  {isFilled && (
                    <div className="w-1.5 h-1.5 rounded-full bg-white opacity-70 absolute top-1 left-1" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Focused Slot Controls (Move Left, Move Right, Remove) */}
          {focusedSlot && focusedSlot.variantSku && (
            <div className="pt-2 border-t border-[#E8DFD8] dark:border-border/60 flex items-center justify-between text-xs animate-in fade-in-50 duration-150">
              <div className="flex items-center gap-1.5 truncate pr-2">
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white"
                  style={{
                    backgroundColor:
                      focusedSlot.colorHex ||
                      getVariantColorHex(focusedSlot.color, focusedSlot.finish),
                  }}
                />
                <span className="font-medium text-[#342824] dark:text-foreground truncate text-[11px]">
                  Slot #{focusedSlot.index + 1}: {focusedSlot.color || "Bead"}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={focusedSlot.index === 0}
                  onClick={handleMoveLeft}
                  className="h-6 w-6 p-0 rounded-lg text-[#756861]"
                  title="Move Bead Left"
                >
                  <ArrowLeft className="w-3 h-3" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={focusedSlot.index === slots.length - 1}
                  onClick={handleMoveRight}
                  className="h-6 w-6 p-0 rounded-lg text-[#756861]"
                  title="Move Bead Right"
                >
                  <ArrowRight className="w-3 h-3" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemoveSlotBead(focusedSlot.index)}
                  className="h-6 w-6 p-0 rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  title="Remove Bead from Slot"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* 2. Selected Charms List (Up to 3 Charms) */}
        <div className="bg-[#FAF8F5] dark:bg-muted/30 rounded-2xl p-3 border border-[#EFE7E0] dark:border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#342824] dark:text-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#B66F72]" />
              Attached Charms ({charms.length} / {maxCharmsAllowed})
            </span>
            <Badge
              variant="outline"
              className="text-[9px] py-0 px-1 font-mono text-[#95565A] border-[#E8DFD8]"
            >
              Max {maxCharmsAllowed} Allowed
            </Badge>
          </div>

          {charms.length === 0 ? (
            <p className="text-[11px] text-[#A0938D] italic">
              No charms attached yet. Select a charm from the left panel to hang from the bracelet bail.
            </p>
          ) : (
            <div className="space-y-1.5">
              {charms.map((c, idx) => {
                const isFocused = focusedCharmId === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => onSelectCharm(c.id)}
                    className={`flex items-center justify-between p-2 rounded-xl border text-xs cursor-pointer transition-all ${
                      isFocused
                        ? "bg-white dark:bg-card border-[#B66F72] shadow-xs ring-1 ring-[#B66F72]/40"
                        : "bg-white dark:bg-card border-[#E8DFD8] hover:border-[#B66F72]/60"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 text-[10px] font-bold">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-[#342824] dark:text-foreground truncate text-[11px]">
                          {c.name}
                        </p>
                        <p className="text-[10px] text-[#756861] font-mono">
                          ₹{c.price.toFixed(2)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveCharm(c.id);
                      }}
                      className="text-[#A0938D] hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition-colors"
                      title="Detach Charm"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Custom Specifications (Bead Count, Wrist Size, Metal Finish, Closure) */}
        <div className="space-y-3">
          {/* Number of Beads Control */}
          <div className="flex items-center justify-between bg-white dark:bg-card p-2.5 rounded-2xl border border-[#E8DFD8] dark:border-border text-xs">
            <div>
              <p className="font-semibold text-[#342824] dark:text-foreground">Number of Beads</p>
              <p className="text-[10px] text-[#A0938D]">
                {slots.length} positions ({minComponentsAllowed}–{maxComponentsAllowed} allowed)
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-[#F5EFEB] dark:bg-muted p-1 rounded-xl border border-[#E6D8D0]">
              <button
                type="button"
                onClick={onDecreaseBeadCount}
                disabled={slots.length <= minComponentsAllowed}
                className="w-7 h-7 rounded-lg bg-white dark:bg-card border border-[#E8DFD8] text-[#342824] dark:text-foreground flex items-center justify-center font-bold text-sm hover:bg-[#FBF7F3] disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs"
                title="Decrease Bead Positions"
              >
                −
              </button>
              <span className="w-7 text-center font-mono font-bold text-xs text-[#342824] dark:text-foreground">
                {slots.length}
              </span>
              <button
                type="button"
                onClick={onIncreaseBeadCount}
                disabled={slots.length >= maxComponentsAllowed}
                className="w-7 h-7 rounded-lg bg-white dark:bg-card border border-[#E8DFD8] text-[#342824] dark:text-foreground flex items-center justify-center font-bold text-sm hover:bg-[#FBF7F3] disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs"
                title="Increase Bead Positions"
              >
                +
              </button>
            </div>
          </div>

          {/* Wrist Size Selector */}
          <div className="flex items-center justify-between bg-white dark:bg-card p-2.5 rounded-2xl border border-[#E8DFD8] dark:border-border text-xs">
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#B66F72]" />
              <div>
                <p className="font-semibold text-[#342824] dark:text-foreground">Wrist Size</p>
                <p className="text-[10px] text-[#A0938D]">Calibrated spring fit</p>
              </div>
            </div>
            <select
              value={wristSizeCm}
              onChange={(e) => onWristSizeChange(Number(e.target.value))}
              className="text-xs font-medium bg-[#FBF7F3] dark:bg-muted border border-[#E6D8D0] rounded-xl px-2.5 py-1 text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
            >
              {WRIST_SIZES.map((sz) => (
                <option key={sz.cm} value={sz.cm}>
                  {sz.label}
                </option>
              ))}
            </select>
          </div>

          {/* Unified Finish Toggle — based on admin-configured options */}
          {availableFinishOptions.length > 0 && (
          <div className="bg-white dark:bg-card p-2.5 rounded-2xl border border-[#E8DFD8] dark:border-border text-xs flex items-center justify-between">
            <span className="font-semibold text-[#342824] dark:text-foreground">
              {isMemoryWire ? "Hardware Finish" : isElasticThread ? "Thread Finish" : "Finish"}
            </span>
            <div className="inline-flex rounded-xl bg-[#F5EFEB] dark:bg-muted p-1 border border-[#E6D8D0]">
              {availableFinishOptions.map((finish) => {
                const isSelected = selectedFinish === finish;
                const getButtonClass = () => {
                  if (finish === "silver") {
                    return isSelected
                      ? "bg-[#5A6372] text-white shadow-xs"
                      : "text-[#756861] hover:text-[#342824]";
                  }
                  if (finish === "gold") {
                    return isSelected
                      ? "bg-[#C5A059] text-white shadow-xs"
                      : "text-[#756861] hover:text-[#342824]";
                  }
                  if (finish === "elastic_thread") {
                    return isSelected
                      ? "bg-[#D4BAA8] text-white shadow-xs"
                      : "text-[#756861] hover:text-[#342824]";
                  }
                  return isSelected
                    ? "bg-[#B66F72] text-white shadow-xs"
                    : "text-[#756861] hover:text-[#342824]";
                };
                const getLabel = () => {
                  if (finish === "silver") return "Silver";
                  if (finish === "gold") return "Gold";
                  if (finish === "elastic_thread") return "Elastic Thread";
                  return finish.charAt(0).toUpperCase() + finish.slice(1);
                };
                return (
                  <button
                    key={finish}
                    type="button"
                    onClick={() => onSelectedFinishChange?.(finish)}
                    className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${getButtonClass()}`}
                  >
                    {getLabel()}
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Closure Configuration Toggle — dynamic based on admin options */}
          {availableClosureOptions.length > 0 && (
          <div className="bg-white dark:bg-card p-2.5 rounded-2xl border border-[#E8DFD8] dark:border-border text-xs flex flex-col gap-2">
            <div>
              <p className="font-semibold text-[#342824] dark:text-foreground">
                {isMemoryWire ? "Closure Option" : isElasticThread ? "Loop Type" : "Configuration"}
              </p>
              <p className="text-[10px] text-[#A0938D]">
                {closureConfig === "double_hanging"
                  ? "Double Hanging (₹15 hardware)"
                  : closureConfig === "single_hanging"
                  ? "Single Hanging (₹13 hardware)"
                  : closureConfig === "no_hanging"
                  ? "Direct Clasp / No Hanging (₹8 hardware)"
                  : "Selected configuration"}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              {availableClosureOptions.map((option) => {
                const isSelected = closureConfig === option;
                const getLabel = () => {
                  if (option === "double_hanging") return "Double Hanging";
                  if (option === "single_hanging") return "Single Hanging";
                  if (option === "no_hanging") return "Direct Clasp / No Hanging";
                  return option.charAt(0).toUpperCase() + option.slice(1);
                };
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => onClosureConfigChange(option)}
                    className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-all ${
                      isSelected
                        ? "bg-[#B66F72] text-white shadow-xs"
                        : "text-[#756861] hover:text-[#342824]"
                    }`}
                  >
                    {getLabel()}
                  </button>
                );
              })}
            </div>
          </div>
          )}
        </div>

        {/* 4. Live Transparent Itemized Pricing Card */}
        <div className="bg-[#FAF8F5] dark:bg-muted/30 rounded-2xl p-3 border border-[#EFE7E0] dark:border-border/60 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-playfair text-xs font-bold text-[#342824] dark:text-foreground flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-[#B66F72]" />
              Price Calculation
            </span>
            <button
              type="button"
              onClick={() => setShowItemized(!showItemized)}
              className="text-[11px] font-medium text-[#B66F72] hover:text-[#95565A] flex items-center gap-0.5"
            >
              <span>{showItemized ? "Hide Details" : "View Itemized"}</span>
              {showItemized ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Quick Summary Lines */}
          <div className="space-y-1 text-xs text-[#756861] dark:text-muted-foreground">
            <div className="flex justify-between">
              <span>Hardware Package ({metalFinish === "gold" ? "Gold" : "Silver"})</span>
              <span className="font-mono text-[#342824] dark:text-foreground">
                ₹{pricing.hardwareSubtotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Beads Subtotal ({filledBeadsCount} placed)</span>
              <span className="font-mono text-[#342824] dark:text-foreground">
                ₹{pricing.beadsSubtotal.toFixed(2)}
              </span>
            </div>
            {pricing.charmsSubtotal > 0 && (
              <div className="flex justify-between">
                <span>Charms Subtotal ({charms.length} attached)</span>
                <span className="font-mono text-[#342824] dark:text-foreground">
                  ₹{pricing.charmsSubtotal.toFixed(2)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Artisan Making Fee</span>
              <span className="font-mono text-[#342824] dark:text-foreground">
                ₹{pricing.craftsmanshipBaseFee.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Expandable Itemized Line Items */}
          {showItemized && (
            <div className="pt-2 border-t border-[#E8DFD8] dark:border-border/60 space-y-2 text-[11px] text-[#756861] animate-in fade-in-50 duration-150">
              <div className="space-y-1">
                <p className="font-semibold text-[#342824] dark:text-foreground">
                  Hardware Breakdown:
                </p>
                {pricing.hardwareItems.map((item) => (
                  <div key={item.variantSku} className="flex justify-between pl-2">
                    <span>
                      • {item.variantName} (×{item.quantity})
                    </span>
                    <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                  </div>
                ))}
              </div>

              {pricing.beadItems.length > 0 && (
                <div className="space-y-1 pt-1">
                  <p className="font-semibold text-[#342824] dark:text-foreground">
                    Bead Variants:
                  </p>
                  {pricing.beadItems.map((item) => (
                    <div key={item.variantSku} className="flex justify-between pl-2">
                      <span>
                        • {item.variantName} (×{item.quantity} @ ₹{item.unitPrice})
                      </span>
                      <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}

              {pricing.charmItems.length > 0 && (
                <div className="space-y-1 pt-1">
                  <p className="font-semibold text-[#342824] dark:text-foreground">
                    Charm Motifs:
                  </p>
                  {pricing.charmItems.map((item) => (
                    <div key={item.variantSku} className="flex justify-between pl-2">
                      <span>
                        • {item.variantName} (×{item.quantity} @ ₹{item.unitPrice})
                      </span>
                      <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Final Total Row */}
          <div className="pt-2.5 border-t border-[#E8DFD8] dark:border-border flex items-center justify-between">
            <span className="font-playfair text-sm font-bold text-[#342824] dark:text-foreground">
              Total
            </span>
            <span className="font-playfair text-lg font-bold text-[#95565A]">
              ₹{pricing.finalTotal.toFixed(2)}
            </span>
          </div>
        </div>

        {/* 5. Fit & Guidance Status */}
        <div className="bg-emerald-50 dark:bg-emerald-950/20 p-2.5 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-tight">
            <p className="font-semibold">Calibrated Memory Wire Fit</p>
            <p className="opacity-90">
              {isComplete
                ? `All ${slots.length} bead slots filled for a full, secure wrap.`
                : `${slots.length - filledBeadsCount} slots available along the wire path.`}
            </p>
          </div>
        </div>

        {/* 6. Primary CTAs: Save Design & Add to Cart */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={onSaveDesign}
              disabled={isSaving}
              className="flex-1 rounded-2xl bg-[#342824] hover:bg-[#201815] text-white py-3 text-xs font-semibold shadow-xs"
            >
              <Bookmark className="w-3.5 h-3.5 mr-1.5" />
              <span>{isSaving ? "Saving Design..." : "Save Design"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsFavorited(!isFavorited)}
              className={`rounded-2xl border-[#E8DFD8] p-3 text-xs ${
                isFavorited ? "text-rose-600 bg-rose-50 border-rose-200" : "text-[#756861]"
              }`}
              title="Add to Wishlist"
            >
              <Heart className={`w-4 h-4 ${isFavorited ? "fill-rose-600" : ""}`} />
            </Button>
          </div>

          <Button
            type="button"
            onClick={onAddToCart}
            className="w-full rounded-2xl bg-[#B66F72] hover:bg-[#95565A] text-white py-3 text-xs font-semibold shadow-xs"
          >
            <ShoppingBag className="w-3.5 h-3.5 mr-1.5" />
            <span>Order Custom Bracelet (₹{pricing.finalTotal.toFixed(2)})</span>
          </Button>
        </div>

        {/* 7. Artisan Value / Trust Badges */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E8DFD8]/60 text-center text-[10px] text-[#756861] dark:text-muted-foreground">
          <div className="flex flex-col items-center gap-1">
            <Ruler className="w-3.5 h-3.5 text-[#B66F72]" />
            <span>Custom fit</span>
            <span className="text-[9px] text-[#A0938D]">Made for you</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#B66F72]" />
            <span>Quality stones</span>
            <span className="text-[9px] text-[#A0938D]">Hand selected</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-[#B66F72]" />
            <span>Unique design</span>
            <span className="text-[9px] text-[#A0938D]">One of a kind</span>
          </div>
        </div>
      </div>
    </div>
  );
};
