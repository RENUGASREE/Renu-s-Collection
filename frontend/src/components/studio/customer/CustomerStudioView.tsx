import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { PublicMaterial, PublicVariant, MakingChargeConfig } from "@/lib/studio/studioApi";
import type {
  IStudioCategory,
  IStudioConstructionMethod,
  IStudioAssemblyStructure,
  IStudioDesignRule,
} from "@/types/studio.types";
import {
  fetchAssemblyStructure,
  fetchStudioDesignRules,
} from "@/lib/studio/independentStudioApi";
import { fetchMakingChargeForType } from "@/lib/studio/studioApi";
import {
  calculateTransparentPricing,
  TransparentPricingBreakdown,
  NodeSelectionItem,
} from "@/lib/studio/pricingEngine";
import { getVariantColorHex } from "@/lib/studio/customerMaterials";
import { BeadSelectorPanel } from "./BeadSelectorPanel";
import { CircularWireCanvas, CustomerBeadSlot, CustomerCharmSelection } from "./CircularWireCanvas";
import { DesignSummaryPanel } from "./DesignSummaryPanel";
import { ArrowLeft, Sparkles, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export interface CustomerStudioViewProps {
  subcatSlug?: string;
  categories: IStudioCategory[];
  methods: IStudioConstructionMethod[];
  materials: PublicMaterial[];
  selectedCategoryId?: string;
  selectedSubcategoryId: string;
  selectedMethodId: string;
}

const TOTAL_SLOTS = 18;

export const CustomerStudioView: React.FC<CustomerStudioViewProps> = ({
  subcatSlug = "memory-wire-bracelet",
  categories,
  methods,
  materials,
  selectedCategoryId,
  selectedSubcategoryId,
  selectedMethodId,
}) => {
  const { toast } = useToast();
  const navigate = useNavigate();

  // Determine method type from props
  const activeMethod = useMemo(() => methods.find((m) => m.id === selectedMethodId), [methods, selectedMethodId]);
  const isMemoryWire = useMemo(() => {
    if (!activeMethod) return subcatSlug?.includes("memory-wire") ?? true;
    return (
      activeMethod.slug === "memory-wire" ||
      activeMethod.baseMaterialType === "memory_wire" ||
      activeMethod.name?.toLowerCase().includes("memory wire")
    );
  }, [activeMethod, subcatSlug]);
  const isElasticThread = useMemo(() => {
    if (!activeMethod) return subcatSlug?.includes("elastic") ?? false;
    return (
      activeMethod.slug === "elastic-cord" ||
      activeMethod.slug === "elastic-thread" ||
      activeMethod.baseMaterialType === "elastic_cord" ||
      activeMethod.baseMaterialType === "elastic_thread" ||
      activeMethod.name?.toLowerCase().includes("elastic")
    );
  }, [activeMethod, subcatSlug]);
  const methodDisplayName = activeMethod?.name || (isMemoryWire ? "Memory Wire" : isElasticThread ? "Elastic Thread" : "Bracelet");

  // Loaded database entities
  const [assemblyStructure, setAssemblyStructure] = useState<IStudioAssemblyStructure | null>(null);
  const [designRules, setDesignRules] = useState<IStudioDesignRule[]>([]);
  const [makingChargeConfig, setMakingChargeConfig] = useState<MakingChargeConfig | null>(null);
  const [isLoadingAssembly, setIsLoadingAssembly] = useState(true);

  // Customer Configuration State (with localStorage persistence)
  const [metalFinish, setMetalFinish] = useState<"silver" | "gold">(() => {
    const saved = localStorage.getItem("renu_studio_metal_finish");
    return saved === "gold" || saved === "silver" ? saved : "silver";
  });

  // Get finish options from construction method or use defaults
  const availableFinishOptions = useMemo(() => {
    if (!activeMethod) return ["silver", "gold"];
    const methodFinishes = activeMethod.finishOptions;
    if (methodFinishes && methodFinishes.length > 0) {
      return methodFinishes;
    }
    // Fallback to defaults based on base material type
    if (activeMethod.baseMaterialType === "memory_wire") return ["silver", "gold"];
    if (activeMethod.baseMaterialType === "elastic_thread") return ["elastic_thread"];
    return ["elastic_thread"];
  }, [activeMethod, isMemoryWire]);

  // Get closure options from construction method or use defaults
  const availableClosureOptions = useMemo(() => {
    if (!activeMethod) return isMemoryWire ? ["double_chain", "single_chain", "no_hanging"] : ["standard_loop", "adjustable_loop"];
    const methodClosures = activeMethod.closureOptions;
    if (methodClosures && methodClosures.length > 0) {
      return methodClosures;
    }
    // Fallback to defaults based on base material type
    if (activeMethod.baseMaterialType === "memory_wire") return ["double_chain", "single_chain", "no_hanging"];
    if (activeMethod.baseMaterialType === "elastic_thread") return ["standard_loop", "adjustable_loop"];
    return ["standard_loop", "adjustable_loop"];
  }, [activeMethod, isMemoryWire]);

  const [selectedFinish, setSelectedFinish] = useState<string>(() => {
    const saved = localStorage.getItem("renu_studio_selected_finish");
    // If saved finish is in available options, use it; otherwise use first available
    if (saved && availableFinishOptions.includes(saved)) {
      return saved;
    }
    return availableFinishOptions[0] || "silver";
  });

  // Sync metalFinish with selectedFinish when it's a valid metal finish
  useEffect(() => {
    if (selectedFinish === "silver" || selectedFinish === "gold") {
      setMetalFinish(selectedFinish);
    }
  }, [selectedFinish]);

  const [closureConfig, setClosureConfig] = useState<"double_hanging" | "single_hanging" | "no_hanging">(() => {
    if (isMemoryWire) {
      const saved = localStorage.getItem("renu_studio_closure_config");
      return saved === "single_hanging" || saved === "double_hanging" || saved === "no_hanging" ? saved : "double_hanging";
    }
    return "no_hanging";
  });
  const [wristSizeCm, setWristSizeCm] = useState<number>(16.5);
  const [focusedSlotIndex, setFocusedSlotIndex] = useState<number | null>(null);
  const [focusedCharmId, setFocusedCharmId] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [isSaving, setIsSaving] = useState(false);

  // 18 Bead Slots along the circular Memory Wire
  const [slots, setSlots] = useState<CustomerBeadSlot[]>(() => {
    return Array.from({ length: TOTAL_SLOTS }, (_, i) => ({
      index: i,
    }));
  });

  // Attached Charms (Supports multiple charms up to rule allowance)
  const [charms, setCharms] = useState<CustomerCharmSelection[]>([]);

  // Max charms allowed dynamically resolved from database design rules (defaults to 3)
  const maxCharmsAllowed = useMemo(() => {
    const rule = designRules.find((r) => r.maxCharms && r.maxCharms > 0);
    return rule?.maxCharms ?? 3;
  }, [designRules]);

  // Min and Max bead components allowed dynamically resolved from database design rules (15–30)
  const minComponentsAllowed = useMemo(() => {
    const rule = designRules.find((r) => r.minComponents && r.minComponents > 0);
    return rule?.minComponents ?? 15;
  }, [designRules]);

  const maxComponentsAllowed = useMemo(() => {
    const rule = designRules.find((r) => r.maxComponents && r.maxComponents > 0);
    if (rule?.maxComponents) {
      return Math.max(rule.maxComponents, 30);
    }
    return 30;
  }, [designRules]);

  // Load Assembly Structure for currently selected closure configuration
  useEffect(() => {
    let cancelled = false;

    async function loadAssemblyForClosure() {
      if (!selectedMethodId) return;
      setIsLoadingAssembly(true);
      try {
        let asmData: IStudioAssemblyStructure | null = null;
        if (isMemoryWire || isElasticThread) {
          // Memory Wire & Elastic Thread: match by closureConfig
          asmData = await fetchAssemblyStructure(selectedMethodId, selectedSubcategoryId, closureConfig);
          if (!asmData) {
            asmData = await fetchAssemblyStructure(selectedMethodId, selectedSubcategoryId);
          }
        } else {
          // Other methods: just get the first published assembly
          asmData = await fetchAssemblyStructure(selectedMethodId, selectedSubcategoryId);
        }
        if (!cancelled) {
          if (asmData) {
            setAssemblyStructure(asmData);
          } else {
            console.warn(`No Admin Assembly found for method ${selectedMethodId}`);
            toast({
              title: "Assembly Configuration Notice",
              description: "Artisanal assembly layout is being calibrated by the Admin.",
              variant: "default",
            });
          }
        }
      } catch (err) {
        console.error("Failed to load closure assembly:", err);
      } finally {
        if (!cancelled) {
          setIsLoadingAssembly(false);
        }
      }
    }

    loadAssemblyForClosure();
    localStorage.setItem("renu_studio_closure_config", closureConfig);

    return () => {
      cancelled = true;
    };
  }, [selectedMethodId, selectedSubcategoryId, closureConfig, isMemoryWire, isElasticThread]);

  // Persist finish preference
  useEffect(() => {
    localStorage.setItem("renu_studio_selected_finish", selectedFinish);
  }, [selectedFinish]);

  // Load Design Rules & Making Charges
  useEffect(() => {
    let cancelled = false;

    async function loadStudioRules() {
      try {
        const [rulesData, mcData] = await Promise.all([
          fetchStudioDesignRules({
            categoryId: selectedSubcategoryId,
            constructionMethodId: selectedMethodId,
            onlyPublished: true,
          }).catch(() => []),
          fetchMakingChargeForType(subcatSlug, activeMethod?.slug || "memory-wire").catch(() => null),
        ]);

        if (!cancelled) {
          setDesignRules(Array.isArray(rulesData) ? rulesData : []);
          setMakingChargeConfig(mcData);
        }
      } catch (err) {
        console.error("Failed to load studio rules:", err);
      }
    }

    loadStudioRules();
    return () => {
      cancelled = true;
    };
  }, [selectedMethodId, selectedSubcategoryId, subcatSlug]);

  // Seed initial harmonious preset pattern once materials are loaded if slots are empty
  useEffect(() => {
    if (materials.length === 0) return;

    // Check if slots are currently all empty
    const allEmpty = slots.every((s) => !s.variantSku);
    if (!allEmpty) return;

    // Find Crackle Beads and Jelly Beads variants
    const crackleMat = materials.find((m) => m.code.includes("CRACKLE"));
    const jellyMat = materials.find((m) => m.code.includes("JELLY"));

    const crackleVariants = crackleMat?.variants || [];
    const jellyVariants = jellyMat?.variants || [];

    if (crackleVariants.length > 0 || jellyVariants.length > 0) {
      const amber = crackleVariants.find((v) => v.color?.toLowerCase().includes("amber")) || crackleVariants[0];
      const icyBlue = crackleVariants.find((v) => v.color?.toLowerCase().includes("icy blue")) || crackleVariants[1];
      const pink = jellyVariants.find((v) => v.color?.toLowerCase().includes("pink")) || crackleVariants[2];
      const purple = crackleVariants.find((v) => v.color?.toLowerCase().includes("purple")) || crackleVariants[3];

      const palette = [amber, icyBlue, pink, purple].filter(Boolean) as PublicVariant[];

      if (palette.length > 0) {
        const seededSlots = Array.from({ length: TOTAL_SLOTS }, (_, i) => {
          const variant = palette[i % palette.length];
          const isCrackle = crackleVariants.some((cv) => cv.sku === variant.sku);
          const mat = isCrackle ? crackleMat : jellyMat;
          return {
            index: i,
            variantSku: variant.sku,
            materialName: isCrackle ? "Crackle Glass Beads" : "Jelly Glass Beads",
            color: variant.color,
            finish: variant.finish,
            sizeLabel: variant.sizeLabel || "8mm",
            colorHex: getVariantColorHex(variant.color, variant.finish),
            isCrackle,
            imageUrl: variant.renderAssetUrl || variant.imageUrl || mat?.imageUrl,
          };
        });
        setSlots(seededSlots);
      }
    }

    // Seed default initial Crescent Moon charm if available and charms empty and in stock
    if (charms.length === 0) {
      const charmMat = materials.find((m) => m.materialType === "charm" && m.variants?.length > 0);
      if (charmMat && charmMat.variants?.[0]) {
        const v = charmMat.variants.find((vr) => (typeof vr.stock === "number" ? vr.stock > 0 : vr.inStock)) || charmMat.variants[0];
        const stock = typeof v.stock === "number" ? v.stock : (v.inStock ? 999 : 0);
        if (stock > 0) {
          setCharms([
            {
              id: `charm-init-${Date.now()}`,
              materialId: charmMat.id,
              variantSku: v.sku,
              name: v.color || charmMat.name,
              color: v.color,
              finish: v.finish,
              price: Number(v.sellingRate) || 8.0,
              imageUrl: v.renderAssetUrl || v.imageUrl || charmMat.imageUrl,
            },
          ]);
        }
      }
    }
  }, [materials]);

  // Helper to determine available stock for any variant SKU
  const getVariantAvailableStock = useCallback(
    (sku: string, material?: PublicMaterial): number => {
      const mat = material || materials.find((m) => m.variants?.some((v) => v.sku === sku));
      if (!mat || !mat.variants) return 0;
      const variant = mat.variants.find((v) => v.sku === sku);
      if (!variant) return 0;

      const isSellerRandom = mat.selectionPolicy === "seller_random_variant";
      if (isSellerRandom) {
        return mat.variants.reduce((sum, v) => sum + (typeof v.stock === "number" ? v.stock : 0), 0);
      }
      return typeof variant.stock === "number" ? variant.stock : (variant.inStock ? 999 : 0);
    },
    [materials]
  );

  // Validate entire design stock
  const validateDesignStock = useCallback((): { valid: boolean; error?: string } => {
    const skuTally: Record<string, { count: number; name: string }> = {};
    for (const slot of slots) {
      if (slot.variantSku) {
        const s = slot.variantSku;
        if (!skuTally[s]) skuTally[s] = { count: 0, name: slot.color ? `${slot.materialName} (${slot.color})` : slot.materialName || s };
        skuTally[s].count++;
      }
    }
    for (const charm of charms) {
      if (charm.variantSku) {
        const s = charm.variantSku;
        if (!skuTally[s]) skuTally[s] = { count: 0, name: charm.name || s };
        skuTally[s].count++;
      }
    }

    for (const [sku, item] of Object.entries(skuTally)) {
      const stock = getVariantAvailableStock(sku);
      if (item.count > stock) {
        return {
          valid: false,
          error: `Insufficient stock for "${item.name}". Required: ${item.count}, Available: ${stock}.`,
        };
      }
    }
    return { valid: true };
  }, [slots, charms, getVariantAvailableStock]);

  // Handle selecting a bead variant from the left panel
  const handleSelectBeadVariant = (variant: PublicVariant, material: PublicMaterial) => {
    const availableStock = getVariantAvailableStock(variant.sku, material);
    const beadName = variant.color ? `${material.name} (${variant.color})` : material.name;

    // Determine target slot index
    let targetIndex = focusedSlotIndex;
    if (targetIndex === null || targetIndex < 0 || targetIndex >= slots.length) {
      const emptyIdx = slots.findIndex((s) => !s.variantSku);
      targetIndex = emptyIdx !== -1 ? emptyIdx : 0;
    }

    const currentUsed = slots.filter((s) => s.variantSku === variant.sku && s.index !== targetIndex).length;
    if (currentUsed + 1 > availableStock) {
      toast({
        title: "Bead Out of Stock",
        description: `Selected bead "${beadName}" is out of available stock (${availableStock} in stock, ${currentUsed} already in your design).`,
        variant: "destructive",
      });
      return;
    }

    const isCrackle = material.code.includes("CRACKLE");
    const colorHex = getVariantColorHex(variant.color, variant.finish);

    setSlots((prevSlots) => {
      const updated = prevSlots.map((slot) => {
        if (slot.index === targetIndex) {
          return {
            ...slot,
            variantSku: variant.sku,
            materialName: material.name,
            color: variant.color,
            finish: variant.finish,
            sizeLabel: variant.sizeLabel || "8mm",
            colorHex,
            isCrackle,
            imageUrl: variant.renderAssetUrl || variant.imageUrl || material.imageUrl,
          };
        }
        return slot;
      });

      return updated;
    });

    // Advance focus to next slot for rapid sequential styling
    setFocusedSlotIndex((prev) => {
      if (prev === null) return null;
      return (prev + 1) % slots.length;
    });
  };

  // Handle selecting a charm variant from the left panel (Supports up to maxCharmsAllowed)
  const handleSelectCharmVariant = (variant: PublicVariant, material: PublicMaterial) => {
    const price = Number(variant.sellingRate) || 8.0;
    const charmName = variant.color || material.name;
    const availableStock = getVariantAvailableStock(variant.sku, material);

    // 1. If a specific charm is focused, replace that charm
    if (focusedCharmId) {
      const currentUsed = charms.filter((c) => c.variantSku === variant.sku && c.id !== focusedCharmId).length;
      if (currentUsed + 1 > availableStock) {
        toast({
          title: "Charm Out of Stock",
          description: `Selected charm "${charmName}" is out of available stock (${availableStock} in stock, ${currentUsed} already in your design).`,
          variant: "destructive",
        });
        return;
      }

      setCharms((prevCharms) => {
        const idx = prevCharms.findIndex((c) => c.id === focusedCharmId);
        if (idx === -1) return prevCharms;
        const next = [...prevCharms];
        next[idx] = {
          ...next[idx],
          materialId: material.id,
          variantSku: variant.sku,
          name: charmName,
          color: variant.color,
          finish: variant.finish,
          price,
          imageUrl: variant.renderAssetUrl || variant.imageUrl || material.imageUrl,
        };
        return next;
      });
      toast({
        title: "Charm Replaced",
        description: `Updated charm slot to ${charmName}.`,
      });
      return;
    }

    // 2. Check stock before adding new charm
    const currentUsed = charms.filter((c) => c.variantSku === variant.sku).length;
    if (currentUsed + 1 > availableStock) {
      toast({
        title: "Charm Out of Stock",
        description: `Selected charm "${charmName}" is out of available stock (${availableStock} in stock, ${currentUsed} already in your design).`,
        variant: "destructive",
      });
      return;
    }

    // If under limit, add new charm
    if (charms.length < maxCharmsAllowed) {
      const minOptIndex = closureConfig === "double_hanging" ? 2 : closureConfig === "single_hanging" ? 1 : 0;
      const isOptional = charms.length >= minOptIndex;
      const totalBetweenSpaces = Math.max(1, slots.length - 1);
      const defaultBetweenIdx = Math.floor(totalBetweenSpaces / 2);
      const assignedBetween = isOptional
        ? (focusedSlotIndex !== null ? Math.min(focusedSlotIndex, totalBetweenSpaces - 1) : defaultBetweenIdx)
        : undefined;

      const newCharm: CustomerCharmSelection = {
        id: `charm-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        materialId: material.id,
        variantSku: variant.sku,
        name: charmName,
        color: variant.color,
        finish: variant.finish,
        price,
        slotIndex: assignedBetween,
        betweenIndex: assignedBetween,
        imageUrl: variant.renderAssetUrl || variant.imageUrl || material.imageUrl,
      };
      setCharms((prev) => [...prev, newCharm]);
      toast({
        title: "Charm Attached",
        description: isOptional
          ? `Attached ${charmName} between Beads #${(assignedBetween ?? 0) + 1} & #${(assignedBetween ?? 0) + 2}. Drag or click any position to reposition.`
          : `Added ${charmName} to extension chain (${charms.length + 1} of ${maxCharmsAllowed} charms).`,
      });
      return;
    }

    // 3. Limit reached
    toast({
      title: `Charm Limit Reached (${maxCharmsAllowed} Max)`,
      description: `Your design allows up to ${maxCharmsAllowed} charms. Click an existing charm to replace it, or remove one to add another.`,
    });
  };

  // Handle removing a specific charm
  const handleRemoveCharm = (charmId: string) => {
    setCharms((prev) => prev.filter((c) => c.id !== charmId));
    if (focusedCharmId === charmId) {
      setFocusedCharmId(null);
    }
    toast({
      title: "Charm Removed",
      description: "The charm has been detached from your bracelet.",
    });
  };

  // Increase bead count (+1 slot)
  const handleIncreaseBeadCount = () => {
    if (slots.length >= maxComponentsAllowed) {
      toast({
        title: "Maximum Bead Positions Reached",
        description: `This bracelet allows up to ${maxComponentsAllowed} bead positions.`,
      });
      return;
    }

    setSlots((prev) => [
      ...prev,
      { index: prev.length },
    ]);
  };

  // Decrease bead count (-1 slot)
  const handleDecreaseBeadCount = () => {
    if (slots.length <= minComponentsAllowed) {
      toast({
        title: "Minimum Bead Positions Reached",
        description: `This bracelet requires at least ${minComponentsAllowed} bead positions.`,
      });
      return;
    }

    const lastSlot = slots[slots.length - 1];
    if (lastSlot.variantSku) {
      const beadName = lastSlot.color || lastSlot.materialName || "bead";
      if (
        !confirm(
          `Reducing the bead count will remove the ${beadName} in Slot #${slots.length}. Are you sure you want to remove it?`
        )
      ) {
        return;
      }
    }

    setSlots((prev) => prev.slice(0, prev.length - 1));
    if (focusedSlotIndex !== null && focusedSlotIndex >= slots.length - 1) {
      setFocusedSlotIndex(null);
    }
  };

  // Handle removing a bead from a slot
  const handleRemoveSlotBead = (slotIndex: number) => {
    setSlots((prev) =>
      prev.map((s) => {
        if (s.index === slotIndex) {
          return { index: slotIndex };
        }
        return s;
      })
    );
    toast({
      title: "Bead Removed",
      description: `Slot #${slotIndex + 1} cleared. Click any bead on the left to fill it.`,
    });
  };

  // Reorder slots (from drag-and-drop on canvas or sequence strip)
  const handleReorderSlots = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;

    setSlots((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.map((slot, idx) => ({ ...slot, index: idx }));
    });

    setFocusedSlotIndex(toIndex);
  };

  // Handle slot clicking
  const handleSlotClick = (index: number) => {
    // If an optional charm is focused, clicking a bead slot moves that charm to the between-bead space
    if (focusedCharmId) {
      const minOptIndex = closureConfig === "double_hanging" ? 2 : closureConfig === "single_hanging" ? 1 : 0;
      const charmIdx = charms.findIndex((c) => c.id === focusedCharmId);
      if (charmIdx >= minOptIndex) {
        const targetBetween = Math.min(index, Math.max(0, slots.length - 2));
        setCharms((prev) => {
          const next = [...prev];
          next[charmIdx] = { ...next[charmIdx], betweenIndex: targetBetween, slotIndex: targetBetween };
          return next;
        });
        toast({
          title: "Charm Repositioned",
          description: `Placed ${charms[charmIdx].name} between Beads #${targetBetween + 1} & #${targetBetween + 2}.`,
        });
        setFocusedCharmId(null);
        setFocusedSlotIndex(index);
        return;
      }
    }
    setFocusedSlotIndex((prev) => (prev === index ? null : index));
    setFocusedCharmId(null);
  };

  // Handle direct between-bead charm drag or placement
  const handleMoveCharmToBetweenIndex = (charmId: string, betweenIndex: number) => {
    setCharms((prev) =>
      prev.map((c) =>
        c.id === charmId ? { ...c, betweenIndex, slotIndex: betweenIndex } : c
      )
    );
    const found = charms.find((c) => c.id === charmId);
    toast({
      title: "Charm Moved",
      description: `Placed ${found?.name || "charm"} between Beads #${betweenIndex + 1} & #${betweenIndex + 2}.`,
    });
  };

  // Handle charm clicking
  const handleCharmClick = (charmId?: string) => {
    if (charmId) {
      setFocusedCharmId((prev) => (prev === charmId ? null : charmId));
      setFocusedSlotIndex(null);
    } else {
      toast({
        title: "Choose a Charm",
        description: `Select any charm from the left panel to attach (up to ${maxCharmsAllowed} charms allowed).`,
      });
    }
  };

  // Reset design
  const handleResetDesign = () => {
    setSlots(Array.from({ length: TOTAL_SLOTS }, (_, i) => ({ index: i })));
    setCharms([]);
    setFocusedSlotIndex(null);
    setFocusedCharmId(null);
    toast({
      title: "Design Reset",
      description: "Bracelet cleared. You can now place new beads from the left panel.",
    });
  };

  // Authoritative Pricing Calculation (Accounts for all beads and multiple charms)
  const pricingBreakdown = useMemo<TransparentPricingBreakdown>(() => {
    const nodes: NodeSelectionItem[] = [];

    // 1. Placed bead nodes
    for (const slot of slots) {
      if (slot.variantSku) {
        nodes.push({
          role: "bead",
          variantSku: slot.variantSku,
          label: slot.materialName,
          quantity: 1,
        });
      }
    }

    // 2. Attached charm nodes (all attached charms)
    for (const ch of charms) {
      if (ch.variantSku) {
        nodes.push({
          role: "charm",
          materialId: ch.materialId,
          variantSku: ch.variantSku,
          label: ch.name,
          quantity: 1,
        });
      }
    }

    return calculateTransparentPricing({
      categorySlug: subcatSlug,
      constructionMethodSlug: activeMethod?.slug || "memory-wire",
      materials,
      makingChargeConfig,
      metalFinish: isMemoryWire ? metalFinish : (selectedFinish === "gold" || selectedFinish === "silver" ? selectedFinish : "silver"),
      closureConfig: isMemoryWire ? closureConfig : "no_hanging",
      nodes,
    });
  }, [slots, charms, materials, makingChargeConfig, metalFinish, selectedFinish, closureConfig, subcatSlug, activeMethod, isMemoryWire]);

  // Handle Save Design
  const handleSaveDesign = async () => {
    const stockCheck = validateDesignStock();
    if (!stockCheck.valid) {
      toast({
        title: "Stock Limit Exceeded",
        description: stockCheck.error || "Some items in your design exceed available inventory.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const designPayload = {
        name: `My Custom ${methodDisplayName} Bracelet`,
        subcatSlug,
        metalFinish,
        closureConfig: isMemoryWire ? closureConfig : "no_hanging",
        wristSizeCm,
        beadsCount: slots.filter((s) => s.variantSku).length,
        slots,
        charms,
        totalPrice: pricingBreakdown.finalTotal,
        savedAt: new Date().toISOString(),
      };

      localStorage.setItem("renu_studio_saved_design", JSON.stringify(designPayload));

      toast({
        title: "Design Saved to Your Studio",
        description: `Your custom bracelet (₹${pricingBreakdown.finalTotal.toFixed(2)}) has been preserved.`,
      });
    } catch (e: any) {
      toast({
        title: "Save failed",
        description: e.message || "Could not save your design.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Add to Cart (Phase E Boundary)
  const handleAddToCart = () => {
    const stockCheck = validateDesignStock();
    if (!stockCheck.valid) {
      toast({
        title: "Stock Limit Exceeded",
        description: stockCheck.error || "Some items in your design exceed available inventory.",
        variant: "destructive",
      });
      return;
    }

    handleSaveDesign();

    toast({
      title: "Design Ready for Checkout (Phase E)",
      description: `Your design configuration (₹${pricingBreakdown.finalTotal.toFixed(
        2
      )}) is validated and saved. Studio Cart & Payment will connect in Phase E.`,
    });
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Top Navigation & Status Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-card p-4 rounded-3xl border border-[#E8DFD8] dark:border-border shadow-xs">
        <div className="flex items-center gap-3">
          <Link to="/create-your-own">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl border-[#E8DFD8] text-xs gap-1.5 h-9 font-medium hover:bg-[#F5EFEB]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Studio</span>
            </Button>
          </Link>
          <div>
            <h1 className="font-playfair text-lg font-bold text-[#342824] dark:text-foreground">
              Design your bracelet
            </h1>
            <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
              Interactive {methodDisplayName} Atelier • Drag-and-drop bead placement • Multi-charm styling
            </p>
          </div>
        </div>

        {/* Live Status Pill */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1.5 bg-[#FAF8F5] dark:bg-muted/40 px-3 py-1.5 rounded-2xl border border-[#E8DFD8] text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-medium text-[#342824] dark:text-foreground">
              {assemblyStructure ? `${activeMethod?.name || "Assembly"} Active` : "Artisan Atelier Active"}
            </span>
          </div>
        </div>
      </div>

      {/* 3-Panel Main Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Bead & Charm Palette (3 cols) */}
        <div className="lg:col-span-3 h-[700px]">
          <BeadSelectorPanel
            materials={materials}
            selectedBeadSku={
              focusedSlotIndex !== null ? slots[focusedSlotIndex]?.variantSku : null
            }
            selectedCharmSku={
              focusedCharmId
                ? charms.find((c) => c.id === focusedCharmId)?.variantSku
                : charms[0]?.variantSku
            }
            selectedCharmSkus={charms.map((c) => c.variantSku)}
            focusedSlotIndex={focusedSlotIndex}
            onSelectBeadVariant={handleSelectBeadVariant}
            onSelectCharmVariant={handleSelectCharmVariant}
            metalFinish={metalFinish}
          />
        </div>

        {/* Centre Column: Circular Wire Canvas (6 cols) */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center">
          <CircularWireCanvas
            slots={slots}
            charms={charms}
            maxCharmsAllowed={maxCharmsAllowed}
            metalFinish={metalFinish}
            closureConfig={closureConfig}
            focusedSlotIndex={focusedSlotIndex}
            focusedCharmId={focusedCharmId}
            onSlotClick={handleSlotClick}
            onCharmClick={handleCharmClick}
            onRemoveSlotBead={handleRemoveSlotBead}
            onRemoveCharm={handleRemoveCharm}
            onReorderSlots={handleReorderSlots}
            onMoveCharmToBetweenIndex={handleMoveCharmToBetweenIndex}
            zoomLevel={zoomLevel}
            setZoomLevel={setZoomLevel}
            assemblyStructure={assemblyStructure}
            isElasticThread={isElasticThread}
          />
        </div>

        {/* Right Column: Your Design & Transparent Pricing (3 cols) */}
        <div className="lg:col-span-3 h-[700px]">
          <DesignSummaryPanel
            slots={slots}
            charms={charms}
            maxCharmsAllowed={maxCharmsAllowed}
            minComponentsAllowed={minComponentsAllowed}
            maxComponentsAllowed={maxComponentsAllowed}
            onIncreaseBeadCount={handleIncreaseBeadCount}
            onDecreaseBeadCount={handleDecreaseBeadCount}
            metalFinish={metalFinish}
            onMetalFinishChange={setMetalFinish}
            availableFinishOptions={availableFinishOptions}
            selectedFinish={selectedFinish}
            onSelectedFinishChange={setSelectedFinish}
            closureConfig={closureConfig}
            onClosureConfigChange={(config) => setClosureConfig(config as "double_hanging" | "single_hanging" | "no_hanging")}
            availableClosureOptions={availableClosureOptions}
            wristSizeCm={wristSizeCm}
            onWristSizeChange={setWristSizeCm}
            focusedSlotIndex={focusedSlotIndex}
            focusedCharmId={focusedCharmId}
            onSelectSlot={handleSlotClick}
            onSelectCharm={handleCharmClick}
            onRemoveCharm={handleRemoveCharm}
            onRemoveSlotBead={handleRemoveSlotBead}
            onReorderSlots={handleReorderSlots}
            onResetDesign={handleResetDesign}
            pricing={pricingBreakdown}
            onSaveDesign={handleSaveDesign}
            onAddToCart={handleAddToCart}
            isSaving={isSaving}
            isMemoryWire={isMemoryWire}
            isElasticThread={isElasticThread}
            methodDisplayName={methodDisplayName}
          />
        </div>
      </div>
    </div>
  );
};
