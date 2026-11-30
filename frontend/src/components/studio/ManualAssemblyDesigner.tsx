import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { getAssetUrl, apiRequest } from "@/lib/queryClient";
import {
  fetchAssemblyStructure,
  fetchAssemblyStructures,
  saveAssemblyStructure,
  deleteAssemblyStructure,
  fetchComponentTypes,
  IStudioComponentType,
} from "@/lib/studio/independentStudioApi";
import type {
  IStudioCategory,
  IStudioConstructionMethod,
  IStudioAssemblyStructure,
} from "@/types/studio.types";
import {
  Undo2,
  Redo2,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Layers,
  Link as LinkIcon,
  Sparkles,
  Move,
  RotateCw,
  Maximize2,
  Minimize2,
  Check,
  X,
  Circle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowLeft,
  ShoppingBag,
  Receipt,
} from "lucide-react";
import {
  calculateTransparentPricing,
  validateWithServerPriceQuote,
  TransparentPricingBreakdown,
  AUTHORITATIVE_HARDWARE_RATES,
} from "@/lib/studio/pricingEngine";
import {
  RealisticHardwareDefs,
  RealisticLobsterClasp,
  RealisticJumpRing,
  RealisticWireTerminalLoop,
} from "./customer/RealisticHardware";
import {
  getVariantColorHex,
} from "@/lib/studio/customerMaterials";
import {
  fetchMakingChargeForType,
  MakingChargeConfig,
} from "@/lib/studio/studioApi";

/**
 * Exact canonical SKU identifiers for Memory Wire base & closure hardware
 * directly mapped to Supabase studio_materials and studio_material_variants.
 */
export const MEMORY_WIRE_CANONICAL_SKUS = {
  silver: {
    bracelet_base: "MAT-MEMORY-WIRE-01-SIL",
    jump_ring: "MAT-JUMP-RING-01-4MM-SIL",
    lobster_clasp: "MAT-LOBSTER-CLASP-01-12MM-SIL",
    extension_chain: "MAT-EXTENSION-CHAIN-01-30MM-SIL",
  },
  gold: {
    bracelet_base: "MAT-MEMORY-WIRE-01-GLD",
    jump_ring: "MAT-JUMP-RING-01-4MM-GLD",
    lobster_clasp: "MAT-LOBSTER-CLASP-01-12MM-GLD",
    extension_chain: "MAT-EXTENSION-CHAIN-01-30MM-GLD",
  },
} as const;

/**
 * Elastic Thread canonical SKU identifiers
 * Elastic thread only has the base cord, no metal finishes or closures
 */
export const ELASTIC_THREAD_CANONICAL_SKUS = {
  elastic_thread: "MAT-ELASTIC-THREAD-01",
} as const;

export type MemoryWireHardwareRole =
  | "bracelet_base"
  | "jump_ring"
  | "lobster_clasp"
  | "extension_chain";

interface ManualAssemblyDesignerProps {
  categories: IStudioCategory[];
  methods: IStudioConstructionMethod[];
  materials?: any[];
  selectedCategoryId?: string;
  selectedSubcategoryId?: string;
  selectedMethodId?: string;
  customerMode?: boolean;
  onStructureSaved?: (saved: IStudioAssemblyStructure) => void;
  onAddToCart?: (design: any) => void;
}

const DEFAULT_BLANK_STRUCTURE: IStudioAssemblyStructure = {
  id: "",
  name: "New Blank Assembly",
  subcategoryId: null,
  constructionMethodId: "",
  canvasConfig: { width: 500, height: 500, viewBox: "0 0 500 500" },
  nodes: [], // Starts completely blank! No auto-generated bead patterns or clasps.
  connections: [],
  attachmentPoints: [],
  endpointA: { x: 180, y: 80, hangDirectionDeg: 90, assembly: null },
  endpointB: { x: 320, y: 80, hangDirectionDeg: 90, assembly: null },
  isPublished: false,
  isActive: true,
};

export const ManualAssemblyDesigner: React.FC<ManualAssemblyDesignerProps> = ({
  categories,
  methods,
  materials: materialsProp,
  selectedCategoryId: initialCatId,
  selectedSubcategoryId: initialSubcatId,
  selectedMethodId: initialMethodId,
  customerMode = false,
  onStructureSaved,
  onAddToCart,
}) => {
  const { toast } = useToast();

  // Selection states
  const [subcategoryId, setSubcategoryId] = useState<string>(initialSubcatId || "");
  const [methodId, setMethodId] = useState<string>(initialMethodId || "");

  // Structure & Editor states
  const [activeComponentTypes, setActiveComponentTypes] = useState<IStudioComponentType[]>([]);
  const [structure, setStructure] = useState<IStudioAssemblyStructure>(DEFAULT_BLANK_STRUCTURE);
  const [history, setHistory] = useState<IStudioAssemblyStructure[]>([]);
  const [redoStack, setRedoStack] = useState<IStudioAssemblyStructure[]>([]);
  const [isSaved, setIsSaved] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublished, setIsPublished] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [previewMode, setPreviewMode] = useState(customerMode);

  // Active selection inside canvas
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [selectedEndpoint, setSelectedEndpoint] = useState<"A" | "B" | null>(null);

  // Multi-base assemblies list & management
  const [assembliesList, setAssembliesList] = useState<IStudioAssemblyStructure[]>([]);
  const [isAddingBase, setIsAddingBase] = useState(false);
  const [newBaseTitle, setNewBaseTitle] = useState("");

  // Closure configuration & metal finish (Memory Wire only)
  const [closureConfig, setClosureConfig] = useState<"double_hanging" | "single_hanging" | "no_hanging">(
    structure.canvasConfig?.closureConfig || "double_hanging"
  );
  const [metalFinish, setMetalFinish] = useState<"silver" | "gold">(
    structure.canvasConfig?.metalFinish || "silver"
  );

  // Elastic Thread finish (single option only)
  const [elasticThreadFinish, setElasticThreadFinish] = useState<"elastic_thread">("elastic_thread");

  // Fallback Shared Materials loading if not provided via props
  const [localMaterials, setLocalMaterials] = useState<any[]>([]);
  const [showPriceBreakdown, setShowPriceBreakdown] = useState(false);

  useEffect(() => {
    if (!materialsProp || materialsProp.length === 0) {
      const endpoint = customerMode
        ? "/api/v1/studio/materials?scope=studio&limit=100"
        : "/api/v1/studio/admin/materials?limit=100";

      apiRequest("GET", endpoint)
        .then((res) => res.json())
        .then((json) => {
          if (json.success && Array.isArray(json.data)) {
            setLocalMaterials(json.data);
          }
        })
        .catch((err) => {
          console.warn("Failed to load materials from", endpoint, err);
          if (!customerMode) {
            apiRequest("GET", "/api/v1/studio/materials?scope=studio&limit=100")
              .then((res) => res.json())
              .then((json) => {
                if (json.success && Array.isArray(json.data)) {
                  setLocalMaterials(json.data);
                }
              })
              .catch(() => {});
          }
        });
    }
  }, [materialsProp, customerMode]);

  // Combined materials list from props or API
  const allMaterials = useMemo(
    () => (materialsProp && materialsProp.length > 0 ? materialsProp : localMaterials),
    [materialsProp, localMaterials]
  );

  // Safely resolve hardware variant against active Shared Materials
  const resolveHardwareVariant = useCallback(
    (role: MemoryWireHardwareRole, finish: "silver" | "gold") => {
      const targetSku = MEMORY_WIRE_CANONICAL_SKUS[finish][role];
      if (!targetSku) return null;

      for (const mat of allMaterials) {
        if (!mat.variants || !Array.isArray(mat.variants)) continue;
        const matchedVariant = mat.variants.find(
          (v: any) => v.sku?.trim().toUpperCase() === targetSku.toUpperCase()
        );
        if (matchedVariant) {
          const isMatActive = mat.isActive !== false;
          const isVarActive = matchedVariant.isActive !== false;
          return {
            materialId: mat.id || mat._id || null,
            variantSku: matchedVariant.sku,
            displayName: matchedVariant.name || mat.name,
            isActive: isMatActive && isVarActive,
            status: isMatActive && isVarActive ? ("active" as const) : ("inactive" as const),
          };
        }
      }

      // If variant not found in loaded shared materials, return the canonical SKU safely with status "missing"
      // Never fallback to an unrelated variant!
      return {
        materialId: null,
        variantSku: targetSku,
        displayName: targetSku,
        isActive: false,
        status: "missing" as const,
      };
    },
    [allMaterials]
  );

  // Dragging state
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [nodeDragStart, setNodeDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Current method info
  const activeMethod = useMemo(
    () => methods.find((m) => m.id === methodId) || null,
    [methods, methodId]
  );

  // Method isolation: Memory Wire and Elastic Thread checks
  const isMemoryWire = useMemo(
    () =>
      activeMethod?.slug === "memory-wire" ||
      activeMethod?.baseMaterialType === "memory_wire" ||
      activeMethod?.name?.toLowerCase().includes("memory wire"),
    [activeMethod]
  );

  const isElasticThread = useMemo(
    () =>
      activeMethod?.slug === "elastic-cord" ||
      activeMethod?.slug === "elastic-thread" ||
      activeMethod?.baseMaterialType === "elastic_cord" ||
      activeMethod?.baseMaterialType === "elastic_thread" ||
      activeMethod?.name?.toLowerCase().includes("elastic"),
    [activeMethod]
  );

  // Unified metallic palette for wire, loops, rings, chain and clasp (Memory Wire only)
  const metalPalette = useMemo(() => {
    if (!isMemoryWire) {
      // Elastic thread uses a simple neutral palette
      return {
        wireStroke: "#D4BAA8",
        wireHighlight: "#F5E7B8",
        wireShadow: "#A0938D",
        hardwareFill: "#E8E0D8",
        hardwareStroke: "#B0A0A0",
        ringStroke: "#D4BAA8",
        chainLink: "#D4BAA8",
        chainLine: "rgba(212, 186, 168, 0.3)",
      };
    }
    if (metalFinish === "gold") {
      return {
        wireStroke: "#C9A86A",
        wireHighlight: "#F5E7B8",
        wireShadow: "#8C6E38",
        hardwareFill: "#D4BF90",
        hardwareStroke: "#9E7E5A",
        ringStroke: "#C9A86A",
        chainLink: "#C9A86A",
        chainLine: "rgba(201, 168, 106, 0.3)",
      };
    }
    return {
      wireStroke: "#B0B7C3",
      wireHighlight: "#E8EDF5",
      wireShadow: "#6F7684",
      hardwareFill: "#C4CCD8",
      hardwareStroke: "#7A8290",
      ringStroke: "#A8B0BC",
      chainLink: "#A8B0BC",
      chainLine: "rgba(168, 176, 188, 0.3)",
    };
  }, [metalFinish, isMemoryWire]);

  // Robust Subcategory Extraction & Grouping (supports both category-tree and flat arrays)
  const subcategoryGroups = useMemo(() => {
    const parentMap = new Map<string, string>();
    categories.forEach((cat) => {
      if (cat.id && cat.name) {
        parentMap.set(cat.id, cat.name);
      }
    });

    const groups: { parentId: string; parentName: string; subcategories: IStudioCategory[] }[] = [];
    const groupMap = new Map<string, { parentId: string; parentName: string; subcategories: IStudioCategory[] }>();

    const hasNestedSubs = categories.some((c) => Array.isArray(c.subcategories) && c.subcategories.length > 0);

    if (hasNestedSubs) {
      categories.forEach((cat) => {
        if (cat.subcategories && cat.subcategories.length > 0) {
          groups.push({
            parentId: cat.id,
            parentName: cat.name,
            subcategories: cat.subcategories.filter((s) => s.isActive !== false),
          });
        }
      });
    } else {
      const parents = categories.filter((c) => !c.parentId);
      const subcats = categories.filter((c) => !!c.parentId && c.isActive !== false);

      parents.forEach((p) => {
        groupMap.set(p.id, { parentId: p.id, parentName: p.name, subcategories: [] });
      });

      subcats.forEach((sub) => {
        const pId = sub.parentId || "root";
        const pName = sub.parentId ? parentMap.get(sub.parentId) || "Other Categories" : "Categories";
        if (!groupMap.has(pId)) {
          groupMap.set(pId, { parentId: pId, parentName: pName, subcategories: [] });
        }
        groupMap.get(pId)!.subcategories.push(sub);
      });

      groupMap.forEach((g) => {
        if (g.subcategories.length > 0) {
          groups.push(g);
        }
      });
    }

    return groups;
  }, [categories]);

  const activeSubcat = useMemo(() => {
    const allSubs = subcategoryGroups.flatMap((g) => g.subcategories);
    return allSubs.find((s) => s.id === subcategoryId) || null;
  }, [subcategoryGroups, subcategoryId]);

  // Authoritative Craftsmanship Making Charge loading
  const [makingChargeConfig, setMakingChargeConfig] = useState<MakingChargeConfig | null>(null);

  useEffect(() => {
    const subcatSlug = activeSubcat?.slug || "memory-wire-bracelet";
    const methodSlug = activeMethod?.slug || "memory-wire";
    fetchMakingChargeForType(subcatSlug, methodSlug)
      .then((cfg) => {
        if (cfg) setMakingChargeConfig(cfg);
      })
      .catch((err) => console.warn("Failed to load making charge:", err));
  }, [activeSubcat?.slug, activeMethod?.slug]);

  // Authoritative itemized pricing breakdown based on actual variants and inventory rates
  const pricingBreakdown = useMemo<TransparentPricingBreakdown>(() => {
    return calculateTransparentPricing({
      categorySlug: activeSubcat?.slug || "memory-wire-bracelet",
      constructionMethodSlug: activeMethod?.slug || "memory-wire",
      materials: allMaterials,
      makingChargeConfig,
      metalFinish,
      closureConfig,
      nodes: (structure.nodes || []).map((n) => ({
        role: n.role,
        materialId: n.materialId,
        variantSku: n.variantSku,
        label: n.displayName || (n as any).label,
        quantity: 1,
      })),
    });
  }, [
    activeSubcat?.slug,
    activeMethod?.slug,
    allMaterials,
    makingChargeConfig,
    metalFinish,
    closureConfig,
    structure.nodes,
  ]);

  const totalPrice = pricingBreakdown.finalTotal;

  // Effective Endpoints: Memory Wire downward loops at (185, 404) and (315, 404)
  // Elastic Thread has NO endpoints - it's a continuous loop
  // Respects admin endpointAConfig and endpointBConfig from construction method
  const endpointA = useMemo(() => {
    if (!isMemoryWire) {
      // Elastic thread has no endpoints
      return null;
    }
    // Check if admin has disabled endpoint A
    if (activeMethod?.endpointAConfig?.visible === false) {
      return null;
    }
    if (structure.endpointA && structure.endpointA.y > 200) {
      return structure.endpointA;
    }
    return { x: 185, y: 404, hangDirectionDeg: 90, assembly: null };
  }, [isMemoryWire, structure.endpointA, activeMethod?.endpointAConfig?.visible]);

  const endpointB = useMemo(() => {
    if (!isMemoryWire) {
      // Elastic thread has no endpoints
      return null;
    }
    // Check if admin has disabled endpoint B
    if (activeMethod?.endpointBConfig?.visible === false) {
      return null;
    }
    if (structure.endpointB && structure.endpointB.y > 200) {
      return structure.endpointB;
    }
    return { x: 315, y: 404, hangDirectionDeg: 90, assembly: null };
  }, [isMemoryWire, structure.endpointB, activeMethod?.endpointBConfig?.visible]);

  // Push state to history
  const pushState = useCallback((next: IStudioAssemblyStructure) => {
    setHistory((prev) => [...prev.slice(-30), JSON.parse(JSON.stringify(structure))]);
    setRedoStack([]);
    setStructure(next);
    setIsSaved(false);
  }, [structure]);

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [JSON.parse(JSON.stringify(structure)), ...r]);
    setHistory((h) => h.slice(0, -1));
    setStructure(prev);
    setIsSaved(false);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[0];
    setHistory((h) => [...h, JSON.parse(JSON.stringify(structure))]);
    setRedoStack((r) => r.slice(1));
    setStructure(next);
    setIsSaved(false);
  };

  // Load active component types from database
  useEffect(() => {
    fetchComponentTypes(true)
      .then((types) => setActiveComponentTypes(types))
      .catch((err) => console.error("Failed to fetch active component types:", err));
  }, []);

  // Load structure whenever method or subcategory changes
  useEffect(() => {
    if (!methodId) {
      setStructure(DEFAULT_BLANK_STRUCTURE);
      return;
    }

    const load = async () => {
      setLoading(true);
      try {
        const list = await fetchAssemblyStructures(methodId, subcategoryId || undefined);
        setAssembliesList(list);

        const currentMethod = methods.find((m) => m.id === methodId);
        const methodIsMW =
          currentMethod?.slug === "memory-wire" ||
          currentMethod?.baseMaterialType === "memory_wire" ||
          currentMethod?.name?.toLowerCase().includes("memory wire");
        const methodIsElastic =
          currentMethod?.slug === "elastic-cord" ||
          currentMethod?.slug === "elastic-thread" ||
          currentMethod?.baseMaterialType === "elastic_cord" ||
          currentMethod?.baseMaterialType === "elastic_thread" ||
          currentMethod?.name?.toLowerCase().includes("elastic");

        // For Memory Wire, match by closureConfig; for Elastic Thread, just use first assembly
        const loaded = methodIsMW
          ? (list.find((a) => a.canvasConfig?.closureConfig === closureConfig) || list[0] || (await fetchAssemblyStructure(methodId, subcategoryId || undefined)))
          : (list[0] || (await fetchAssemblyStructure(methodId, subcategoryId || undefined)));

        if (loaded) {
          setStructure(loaded);
          setIsPublished(Boolean(loaded.isPublished));
          if (methodIsMW) {
            // Only set closure/finish state for Memory Wire
            if (loaded.canvasConfig?.closureConfig) {
              setClosureConfig(loaded.canvasConfig.closureConfig);
            }
            if (loaded.canvasConfig?.metalFinish) {
              setMetalFinish(loaded.canvasConfig.metalFinish as "silver" | "gold");
            }
          }
          // Elastic Thread has no closure config or metal finish
          setIsSaved(true);
        } else {
          setIsPublished(false);
          // Initialize a clean blank structure for this method
          const defaultCanvasConfig: any = {
            width: 500,
            height: 500,
            viewBox: "0 0 500 500",
          };

          if (methodIsMW) {
            defaultCanvasConfig.closureConfig = "double_hanging";
            defaultCanvasConfig.metalFinish = "silver";
          }
          // Elastic Thread has no closure config or metal finish

          const defaultEP_A = methodIsMW
            ? { x: 185, y: 404, hangDirectionDeg: 90, assembly: null }
            : methodIsElastic
            ? null // Elastic thread has no endpoints
            : { x: 180, y: 80, hangDirectionDeg: 90, assembly: null };

          const defaultEP_B = methodIsMW
            ? { x: 315, y: 404, hangDirectionDeg: 90, assembly: null }
            : methodIsElastic
            ? null // Elastic thread has no endpoints
            : { x: 320, y: 80, hangDirectionDeg: 90, assembly: null };

          setStructure({
            ...DEFAULT_BLANK_STRUCTURE,
            id: "",
            name: `${currentMethod?.name || "Method"} Visual Assembly`,
            subcategoryId: subcategoryId || null,
            constructionMethodId: methodId,
            canvasConfig: defaultCanvasConfig,
            endpointA: defaultEP_A,
            endpointB: defaultEP_B,
            nodes: [], // completely blank initial canvas!
            connections: [],
            attachmentPoints: [],
          });
          if (methodIsMW) {
            setClosureConfig("double_hanging");
            setMetalFinish("silver");
          }
          // Elastic thread has no closure/finish to set
          setIsSaved(true);
        }
      } catch (err: any) {
        toast({
          title: "Error loading structure",
          description: err.message,
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [methodId, subcategoryId, methods, toast]);

  // Select a base assembly from the list
  const handleSelectBaseAssembly = (asm: IStudioAssemblyStructure) => {
    setStructure(asm);
    setIsPublished(Boolean(asm.isPublished));
    if (asm.canvasConfig?.closureConfig) {
      setClosureConfig(asm.canvasConfig.closureConfig);
    }
    if (asm.canvasConfig?.metalFinish) {
      setMetalFinish(asm.canvasConfig.metalFinish);
    }
    setSelectedNodeId(null);
    setSelectedPointId(null);
    setIsSaved(true);
  };

  // Create a new base assembly configuration for this method/subcategory
  const handleCreateNewBaseAssembly = async () => {
    if (!methodId) {
      toast({ title: "Select a method first", variant: "destructive" });
      return;
    }
    const name = newBaseTitle.trim() || `${activeSubcat?.name || activeMethod?.name || "Jewellery"} - Base ${assembliesList.length + 1}`;
    setIsAddingBase(false);
    setNewBaseTitle("");
    setIsSaving(true);
    try {
      const canvasConfig: any = {
        width: 500,
        height: 500,
        viewBox: "0 0 500 500",
      };

      let baseNodes: any[] = [];
      let endpointA: any = null;
      let endpointB: any = null;

      if (isMemoryWire) {
        canvasConfig.metalFinish = metalFinish;
        canvasConfig.closureConfig = "no_hanging";
        
        baseNodes = [
          {
            id: `node-base-${Date.now()}`,
            role: "bracelet_base",
            displayName: "Memory Wire Base Strand (Open Arc)",
            materialId: null,
            variantSku: MEMORY_WIRE_CANONICAL_SKUS[metalFinish].bracelet_base,
            x: 250,
            y: 250,
            width: 360,
            height: 360,
            rotationDeg: 0,
            zIndex: 1,
            visible: true,
          }
        ];
        endpointA = { x: 185, y: 404, hangDirectionDeg: 90, assembly: null };
        endpointB = { x: 315, y: 404, hangDirectionDeg: 90, assembly: null };
      } else if (isElasticThread) {
        // Elastic Thread has no metal finish or closure config
        baseNodes = [
          {
            id: `node-base-${Date.now()}`,
            role: "bracelet_base",
            displayName: "Elastic Thread Continuous Loop",
            materialId: null,
            variantSku: ELASTIC_THREAD_CANONICAL_SKUS.elastic_thread,
            x: 250,
            y: 250,
            width: 360,
            height: 360,
            rotationDeg: 0,
            zIndex: 1,
            visible: true,
          }
        ];
        // Elastic thread has no endpoints
        endpointA = null;
        endpointB = null;
      } else {
        // Other methods
        baseNodes = [
          {
            id: `node-base-${Date.now()}`,
            role: "bracelet_base",
            displayName: "Base Wire / Cord Path",
            materialId: null,
            variantSku: null,
            x: 250,
            y: 250,
            width: 360,
            height: 360,
            rotationDeg: 0,
            zIndex: 1,
            visible: true,
          }
        ];
        endpointA = { x: 180, y: 80, hangDirectionDeg: 90, assembly: null };
        endpointB = { x: 320, y: 80, hangDirectionDeg: 90, assembly: null };
      }

      const newAsm = await saveAssemblyStructure({
        name,
        constructionMethodId: methodId,
        subcategoryId: subcategoryId || null,
        canvasConfig,
        nodes: baseNodes,
        connections: [],
        attachmentPoints: [],
        endpointA,
        endpointB,
        isPublished: true,
        isActive: true,
      });

      setStructure(newAsm);
      setIsPublished(Boolean(newAsm.isPublished));
      setIsSaved(true);
      const list = await fetchAssemblyStructures(methodId, subcategoryId || undefined);
      setAssembliesList(list);
      toast({
        title: "Base Assembly Created",
        description: `Created new base configuration "${name}".`,
      });
    } catch (err: any) {
      toast({
        title: "Failed to create base assembly",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Delete current base assembly configuration
  const handleDeleteCurrentBaseAssembly = async () => {
    if (!structure.id) {
      toast({ title: "Cannot delete unsaved base", variant: "destructive" });
      return;
    }
    if (!confirm(`Are you sure you want to delete the base configuration "${structure.name}"? This cannot be undone.`)) {
      return;
    }
    setIsSaving(true);
    try {
      await deleteAssemblyStructure(structure.id);
      toast({
        title: "Base Assembly Deleted",
        description: `Deleted "${structure.name}".`,
      });
      const remaining = await fetchAssemblyStructures(methodId, subcategoryId || undefined);
      setAssembliesList(remaining);
      if (remaining.length > 0) {
        handleSelectBaseAssembly(remaining[0]);
      } else {
        setStructure(DEFAULT_BLANK_STRUCTURE);
        setIsPublished(false);
      }
    } catch (err: any) {
      toast({
        title: "Failed to delete base assembly",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Method selection with intelligent subcategory auto-linking
  const handleSelectMethod = (newMethodId: string) => {
    setMethodId(newMethodId);
    if (!newMethodId) return;

    const chosen = methods.find((m) => m.id === newMethodId);
    if (!chosen) return;

    const allSubs = subcategoryGroups.flatMap((g) => g.subcategories);
    const isMW =
      chosen.slug === "memory-wire" ||
      chosen.baseMaterialType === "memory_wire" ||
      chosen.name?.toLowerCase().includes("memory wire");

    if (isMW) {
      const match = allSubs.find(
        (s) =>
          s.slug === "memory-wire-bracelet" ||
          s.name.toLowerCase().includes("memory wire") ||
          s.slug?.includes("memory")
      );
      if (match && (!subcategoryId || subcategoryId !== match.id)) {
        setSubcategoryId(match.id);
      }
    } else if (
      chosen.slug === "elastic-cord" ||
      chosen.baseMaterialType === "elastic_cord" ||
      chosen.name?.toLowerCase().includes("elastic")
    ) {
      const match = allSubs.find(
        (s) =>
          s.slug === "elastic-thread-bracelet" ||
          s.name.toLowerCase().includes("elastic") ||
          s.slug?.includes("elastic")
      );
      if (match && (!subcategoryId || subcategoryId !== match.id)) {
        setSubcategoryId(match.id);
      }
    }
  };

  // Subcategory selection with method auto-linking
  const handleSelectSubcategory = (newSubId: string) => {
    setSubcategoryId(newSubId);
    if (!newSubId) return;

    const allSubs = subcategoryGroups.flatMap((g) => g.subcategories);
    const chosenSub = allSubs.find((s) => s.id === newSubId);
    if (!chosenSub) return;

    const currentMethod = methods.find((m) => m.id === methodId);
    const isMWSub =
      chosenSub.slug?.includes("memory") || chosenSub.name?.toLowerCase().includes("memory wire");
    const isElasticSub =
      chosenSub.slug?.includes("elastic") || chosenSub.name?.toLowerCase().includes("elastic");

    if (isMWSub && currentMethod?.baseMaterialType !== "memory_wire") {
      const matchingMethod = methods.find(
        (m) =>
          m.slug === "memory-wire" ||
          m.baseMaterialType === "memory_wire" ||
          m.name?.toLowerCase().includes("memory wire")
      );
      if (matchingMethod) setMethodId(matchingMethod.id);
    } else if (isElasticSub && currentMethod?.baseMaterialType !== "elastic_cord") {
      const matchingMethod = methods.find(
        (m) =>
          m.slug === "elastic-cord" ||
          m.baseMaterialType === "elastic_cord" ||
          m.name?.toLowerCase().includes("elastic")
      );
      if (matchingMethod) setMethodId(matchingMethod.id);
    }
  };

  // Switch unified metal finish preview and update hardware material variants
  const handleToggleMetalFinish = (newFinish: "silver" | "gold") => {
    setMetalFinish(newFinish);
    const finishColor = newFinish === "gold" ? "#C9A86A" : "#A8B0BC";

    const resolvedWire = resolveHardwareVariant("bracelet_base", newFinish);
    const resolvedJr = resolveHardwareVariant("jump_ring", newFinish);
    const resolvedChain = resolveHardwareVariant("extension_chain", newFinish);
    const resolvedClasp = resolveHardwareVariant("lobster_clasp", newFinish);

    const updatedNodes = structure.nodes.map((n) => {
      if (n.role === "bracelet_base") {
        return {
          ...n,
          materialId: resolvedWire?.materialId ?? n.materialId ?? null,
          variantSku: isMemoryWire
            ? (resolvedWire?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[newFinish].bracelet_base)
            : (resolvedWire?.variantSku || n.variantSku),
        };
      }
      if (n.role === "jump_ring") {
        return {
          ...n,
          materialId: resolvedJr?.materialId ?? n.materialId ?? null,
          variantSku: isMemoryWire
            ? (resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[newFinish].jump_ring)
            : (resolvedJr?.variantSku || n.variantSku),
        };
      }
      if (n.role === "lobster_clasp") {
        return {
          ...n,
          materialId: resolvedClasp?.materialId ?? n.materialId ?? null,
          variantSku: isMemoryWire
            ? (resolvedClasp?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[newFinish].lobster_clasp)
            : (resolvedClasp?.variantSku || n.variantSku),
        };
      }
      if (n.role === "extension_chain") {
        return {
          ...n,
          materialId: resolvedChain?.materialId ?? n.materialId ?? null,
          variantSku: isMemoryWire
            ? (resolvedChain?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[newFinish].extension_chain)
            : (resolvedChain?.variantSku || n.variantSku),
          chainConfig: n.chainConfig
            ? { ...n.chainConfig, lengthMm: 30, color: finishColor }
            : { lengthMm: 30, curvature: 14, color: finishColor },
        };
      }
      return n;
    });

    const updatedStructure: IStudioAssemblyStructure = {
      ...structure,
      canvasConfig: {
        ...structure.canvasConfig,
        metalFinish: newFinish,
      },
      nodes: updatedNodes,
    };
    pushState(updatedStructure);
  };

  // Apply Closure Configuration Preset Layout (Double Hanging vs Single Hanging vs No Hanging)
  // Memory Wire ONLY - Elastic Thread has no closures
  const applyClosureLayout = async (config: "double_hanging" | "single_hanging" | "no_hanging", finish = metalFinish) => {
    // Only apply closure layout for Memory Wire
    if (!isMemoryWire) {
      toast({
        title: "Closure options not available",
        description: "Closure configurations are only available for Memory Wire construction.",
        variant: "destructive",
      });
      return;
    }

    // 1. If an actual published or saved assembly exists for this closure config, load it directly
    if (methodId) {
      try {
        const existingAsm = await fetchAssemblyStructure(methodId, subcategoryId || undefined, config);
        if (
          existingAsm &&
          (existingAsm.canvasConfig?.closureConfig === config ||
            (config === "no_hanging" && existingAsm.name?.toLowerCase().includes("no hanging")) ||
            (config === "single_hanging" && existingAsm.name?.toLowerCase().includes("single")) ||
            (config === "double_hanging" && existingAsm.name?.toLowerCase().includes("double")))
        ) {
          setStructure(existingAsm);
          setClosureConfig(config);
          if (existingAsm.canvasConfig?.metalFinish) {
            setMetalFinish(existingAsm.canvasConfig.metalFinish as "silver" | "gold");
          }
          setIsPublished(Boolean(existingAsm.isPublished));
          setIsSaved(true);
          setSelectedNodeId(null);
          setSelectedPointId(null);
          setSelectedEndpoint(null);
          toast({
            title: `Loaded ${config === "double_hanging" ? "Double Hanging" : config === "single_hanging" ? "Single Hanging" : "No Hanging"} Assembly`,
            description: `Loaded persisted Admin assembly: "${existingAsm.name}"`,
          });
          return;
        }
      } catch (e) {
        console.warn("Could not fetch assembly for closure config:", e);
      }
    }

    const palette = finish === "gold"
      ? { hardwareFill: "#D4BF90", hardwareStroke: "#9E7E5A", ringStroke: "#C9A86A", chainLink: "#C9A86A" }
      : { hardwareFill: "#C4CCD8", hardwareStroke: "#7A8290", ringStroke: "#A8B0BC", chainLink: "#A8B0BC" };

    const resolvedWire = resolveHardwareVariant("bracelet_base", finish);
    const resolvedJr = resolveHardwareVariant("jump_ring", finish);
    const resolvedChain = resolveHardwareVariant("extension_chain", finish);
    const resolvedClasp = resolveHardwareVariant("lobster_clasp", finish);

    // Retain base wire and bead/charm nodes, replace closure hardware
    const nonClosureNodes = structure.nodes.filter(
      (n) =>
        n.role !== "jump_ring" &&
        n.role !== "extension_chain" &&
        n.role !== "lobster_clasp" &&
        n.role !== "clasp"
    );

    let hasBase = nonClosureNodes.some((n) => n.role === "bracelet_base");
    let nodesToKeep = [...nonClosureNodes];
    if (!hasBase) {
      nodesToKeep.unshift({
        id: "node-base-wire",
        role: "bracelet_base",
        displayName: "Memory Wire Base Strand",
        materialId: resolvedWire?.materialId || null,
        variantSku: resolvedWire?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].bracelet_base,
        x: 250,
        y: 250,
        width: 320,
        height: 320,
        rotationDeg: 0,
        zIndex: 1,
        visible: true,
      });
    } else {
      nodesToKeep = nodesToKeep.map((n) => {
        if (n.role === "bracelet_base") {
          return {
            ...n,
            materialId: resolvedWire?.materialId ?? n.materialId ?? null,
            variantSku: resolvedWire?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].bracelet_base,
          };
        }
        return n;
      });
    }

    let closureNodes: typeof structure.nodes = [];

    if (config === "double_hanging") {
      closureNodes = [
        {
          id: "node-jr-a",
          role: "jump_ring",
          displayName: "Jump Ring A",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 185,
          y: 417,
          width: 14,
          height: 14,
          rotationDeg: 0,
          zIndex: 10,
          visible: true,
          closureConfig: "double_hanging",
        },
        {
          id: "node-chain-a",
          role: "extension_chain",
          displayName: "Extension Chain A",
          materialId: resolvedChain?.materialId || null,
          variantSku: resolvedChain?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].extension_chain,
          x: 185,
          y: 424,
          width: 30,
          height: 70,
          rotationDeg: 10,
          zIndex: 11,
          visible: true,
          closureConfig: "double_hanging",
          chainConfig: {
            lengthMm: 30,
            curvature: -14,
            linkSpacingPx: 7,
            linkWidthPx: 5,
            linkHeightPx: 9,
            color: palette.chainLink,
          },
        },
        {
          id: "node-jr-b",
          role: "jump_ring",
          displayName: "Jump Ring B",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 315,
          y: 417,
          width: 14,
          height: 14,
          rotationDeg: 0,
          zIndex: 10,
          visible: true,
          closureConfig: "double_hanging",
        },
        {
          id: "node-chain-b",
          role: "extension_chain",
          displayName: "Extension Chain B",
          materialId: resolvedChain?.materialId || null,
          variantSku: resolvedChain?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].extension_chain,
          x: 315,
          y: 424,
          width: 30,
          height: 70,
          rotationDeg: -10,
          zIndex: 11,
          visible: true,
          closureConfig: "double_hanging",
          chainConfig: {
            lengthMm: 30,
            curvature: 14,
            linkSpacingPx: 7,
            linkWidthPx: 5,
            linkHeightPx: 9,
            color: palette.chainLink,
          },
        },
        {
          id: "node-clasp",
          role: "lobster_clasp",
          displayName: "Connecting Lobster Clasp",
          materialId: resolvedClasp?.materialId || null,
          variantSku: resolvedClasp?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].lobster_clasp,
          x: 172,
          y: 412,
          width: 24,
          height: 36,
          rotationDeg: 130,
          zIndex: 12,
          visible: true,
          closureConfig: "double_hanging",
        },
      ];
    } else if (config === "single_hanging") {
      closureNodes = [
        {
          id: "node-jr-a",
          role: "jump_ring",
          displayName: "Jump Ring A",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 185,
          y: 405,
          width: 14,
          height: 14,
          rotationDeg: -12,
          zIndex: 10,
          visible: true,
          closureConfig: "single_hanging",
        },
        {
          id: "node-chain-a",
          role: "extension_chain",
          displayName: "Single Extension Chain A (Left)",
          materialId: resolvedChain?.materialId || null,
          variantSku: resolvedChain?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].extension_chain,
          x: 185,
          y: 412,
          width: 30,
          height: 70,
          rotationDeg: -10,
          zIndex: 11,
          visible: true,
          closureConfig: "single_hanging",
          chainConfig: {
            lengthMm: 30,
            curvature: -14,
            linkSpacingPx: 7,
            linkWidthPx: 5,
            linkHeightPx: 9,
            color: palette.chainLink,
          },
        },
        {
          id: "node-jr-b",
          role: "jump_ring",
          displayName: "Jump Ring B (Catch Connector)",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 315,
          y: 405,
          width: 14,
          height: 14,
          rotationDeg: 12,
          zIndex: 10,
          visible: true,
          closureConfig: "single_hanging",
        },
        {
          id: "node-clasp-b",
          role: "lobster_clasp",
          displayName: "Lobster Clasp B (Right Endpoint)",
          materialId: resolvedClasp?.materialId || null,
          variantSku: resolvedClasp?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].lobster_clasp,
          x: 328,
          y: 412,
          width: 24,
          height: 36,
          rotationDeg: 230,
          zIndex: 12,
          visible: true,
          closureConfig: "single_hanging",
        },
      ];
    } else {
      // no_hanging: Direct clasp with only connector jump rings and lobster clasp
      closureNodes = [
        {
          id: "node-jr-a",
          role: "jump_ring",
          displayName: "Jump Ring A (Catch Ring)",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 185,
          y: 405,
          width: 14,
          height: 14,
          rotationDeg: -12,
          zIndex: 10,
          visible: true,
          closureConfig: "no_hanging",
        },
        {
          id: "node-jr-b",
          role: "jump_ring",
          displayName: "Jump Ring B (Clasp Ring)",
          materialId: resolvedJr?.materialId || null,
          variantSku: resolvedJr?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].jump_ring,
          x: 315,
          y: 405,
          width: 14,
          height: 14,
          rotationDeg: 12,
          zIndex: 10,
          visible: true,
          closureConfig: "no_hanging",
        },
        {
          id: "node-clasp-b",
          role: "lobster_clasp",
          displayName: "Lobster Clasp (Right Endpoint)",
          materialId: resolvedClasp?.materialId || null,
          variantSku: resolvedClasp?.variantSku || MEMORY_WIRE_CANONICAL_SKUS[finish].lobster_clasp,
          x: 328,
          y: 412,
          width: 24,
          height: 36,
          rotationDeg: 230,
          zIndex: 12,
          visible: true,
          closureConfig: "no_hanging",
        },
      ];
    }

    // Generate physical structural connections
    const baseNode = nodesToKeep.find((n) => n.role === "bracelet_base");
    const connA = nodesToKeep.find((n) => n.id === "node-mx0nw2ig-2qjp" || (n.role === "connector" && n.x < 250));
    const connB = nodesToKeep.find((n) => n.id === "node-mx0nx0og-0or0" || (n.role === "connector" && n.x > 250));
    const charmA = nodesToKeep.find((n) => n.role === "charm" && n.x < 250);
    const charmB = nodesToKeep.find((n) => n.role === "charm" && n.x > 250);

    let closureConnections: Array<{
      id: string;
      fromNodeId: string;
      toNodeId: string;
      connectionType?: string;
    }> = [];

    if (config === "double_hanging") {
      closureConnections = [
        // Only create endpoint connections if endpoints exist (Memory Wire only)
        ...(baseNode && connA && endpointA ? [{ id: "conn-mw-to-conn-a", fromNodeId: baseNode.id, toNodeId: connA.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connA ? [{ id: "conn-conn-a-to-jr-a", fromNodeId: connA.id, toNodeId: "node-jr-a", connectionType: "connector_to_jumpring" }] : []),
        { id: "conn-jr-a-to-clasp", fromNodeId: "node-jr-a", toNodeId: "node-clasp", connectionType: "jumpring_to_clasp" },
        { id: "conn-jr-a-to-chain-a", fromNodeId: "node-jr-a", toNodeId: "node-chain-a", connectionType: "jumpring_to_chain" },
        ...(charmA ? [{ id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmA.id, connectionType: "chain_to_charm" }] : []),

        ...(baseNode && connB && endpointB ? [{ id: "conn-mw-to-conn-b", fromNodeId: baseNode.id, toNodeId: connB.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connB ? [{ id: "conn-conn-b-to-jr-b", fromNodeId: connB.id, toNodeId: "node-jr-b", connectionType: "connector_to_jumpring" }] : []),
        { id: "conn-jr-b-to-chain-b", fromNodeId: "node-jr-b", toNodeId: "node-chain-b", connectionType: "jumpring_to_chain" },
        ...(charmB ? [{ id: "conn-chain-b-to-charm-b", fromNodeId: "node-chain-b", toNodeId: charmB.id, connectionType: "chain_to_charm" }] : []),
      ];
    } else if (config === "single_hanging") {
      closureConnections = [
        // Only create endpoint connections if endpoints exist (Memory Wire only)
        ...(baseNode && connA && endpointA ? [{ id: "conn-mw-to-conn-a", fromNodeId: baseNode.id, toNodeId: connA.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connA ? [{ id: "conn-conn-a-to-jr-a", fromNodeId: connA.id, toNodeId: "node-jr-a", connectionType: "connector_to_jumpring" }] : []),
        { id: "conn-jr-a-to-chain-a", fromNodeId: "node-jr-a", toNodeId: "node-chain-a", connectionType: "jumpring_to_chain" },
        ...(charmA ? [{ id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmA.id, connectionType: "chain_to_charm" }] : []),

        ...(baseNode && connB && endpointB ? [{ id: "conn-mw-to-conn-b", fromNodeId: baseNode.id, toNodeId: connB.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connB ? [{ id: "conn-conn-b-to-jr-b", fromNodeId: connB.id, toNodeId: "node-jr-b", connectionType: "connector_to_jumpring" }] : []),
        { id: "conn-jr-b-to-clasp-b", fromNodeId: "node-jr-b", toNodeId: "node-clasp-b", connectionType: "jumpring_to_clasp" },
      ];
    } else {
      closureConnections = [
        // Only create endpoint connections if endpoints exist (Memory Wire only)
        ...(baseNode && connA && endpointA ? [{ id: "conn-mw-to-conn-a", fromNodeId: baseNode.id, toNodeId: connA.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connA ? [{ id: "conn-conn-a-to-jr-a", fromNodeId: connA.id, toNodeId: "node-jr-a", connectionType: "connector_to_jumpring" }] : []),
        ...(baseNode && connB && endpointB ? [{ id: "conn-mw-to-conn-b", fromNodeId: baseNode.id, toNodeId: connB.id, connectionType: "endpoint_to_connector" }] : []),
        ...(connB ? [{ id: "conn-conn-b-to-jr-b", fromNodeId: connB.id, toNodeId: "node-jr-b", connectionType: "connector_to_jumpring" }] : []),
        { id: "conn-jr-b-to-clasp-b", fromNodeId: "node-jr-b", toNodeId: "node-clasp-b", connectionType: "jumpring_to_clasp" },
      ];
    }

    const updatedStructure: IStudioAssemblyStructure = {
      ...structure,
      canvasConfig: {
        ...structure.canvasConfig,
        closureConfig: config,
        metalFinish: finish,
      },
      // Only set endpoints for Memory Wire
      endpointA: isMemoryWire ? { x: 185, y: 404, hangDirectionDeg: 90, assembly: null } : structure.endpointA,
      endpointB: isMemoryWire ? { x: 315, y: 404, hangDirectionDeg: 90, assembly: null } : structure.endpointB,
      nodes: [...nodesToKeep, ...closureNodes],
      connections: closureConnections,
    };

    setClosureConfig(config);
    pushState(updatedStructure);
    toast({
      title: `Closure Layout: ${config === "double_hanging" ? "Double Hanging" : config === "single_hanging" ? "Single Hanging" : "No Hanging"}`,
      description: `Applied hardware configuration in ${finish} finish.`,
    });
  };

  // Selected item references
  const selectedNode = useMemo(
    () => structure.nodes.find((n) => n.id === selectedNodeId) || null,
    [structure.nodes, selectedNodeId]
  );

  const selectedPoint = useMemo(
    () => structure.attachmentPoints.find((p) => p.id === selectedPointId) || null,
    [structure.attachmentPoints, selectedPointId]
  );

  // Active bead variants for customer and designer selection
  const availableBeadVariants = useMemo(() => {
    return allMaterials
      .filter((m) => m.materialType === "bead")
      .flatMap((m) =>
        (m.variants || [])
          .filter((v: any) => v.isActive !== false)
          .map((v: any) => ({
            materialId: m.id,
            materialName: m.name,
            sku: v.sku,
            color: v.color,
            finish: v.finish,
            sizeLabel: v.sizeLabel,
            sellingRate: Number(v.sellingRate) || 1.0,
            stock: v.stock,
            colorHex: getVariantColorHex(v.color, v.finish),
          }))
      );
  }, [allMaterials]);

  // Active charm variants for customer and designer selection
  const availableCharmVariants = useMemo(() => {
    return allMaterials
      .filter((m) => m.materialType === "charm")
      .flatMap((m) =>
        (m.variants || [])
          .filter((v: any) => v.isActive !== false)
          .map((v: any) => ({
            materialId: m.id,
            materialName: m.name,
            sku: v.sku,
            color: v.color,
            finish: v.finish,
            sizeLabel: v.sizeLabel,
            sellingRate: Number(v.sellingRate) || 8.0,
            stock: v.stock,
            selectionPolicy: m.selectionPolicy,
          }))
      );
  }, [allMaterials]);

  // Add component node to canvas
  const handleAddComponent = (
    role: string,
    label: string,
    variantData?: {
      sku: string;
      materialId: string;
      name: string;
      color?: string;
      finish?: string;
    }
  ) => {
    const id = `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let width = 24;
    let height = 24;
    let defaultX = 250;
    let defaultY = 250;
    let beadConfig: { color: string } | undefined = undefined;

    let chainConfig = undefined;
    if (role === "extension_chain") {
      width = 30;
      height = 70;
      defaultX = 320;
      defaultY = 120;
      chainConfig = {
        lengthMm: 30,
        curvature: 22,
        linkSpacingPx: 7,
        linkWidthPx: 5,
        linkHeightPx: 9,
        color: metalPalette.chainLink,
      };
    } else if (role === "lobster_clasp") {
      width = 24;
      height = 36;
      defaultX = 180;
      defaultY = 80;
    } else if (role === "jump_ring") {
      width = 14;
      height = 14;
      defaultX = 200;
      defaultY = 80;
    } else if (role === "bracelet_base") {
      width = 320;
      height = 320;
      defaultX = 250;
      defaultY = 250;
    }

    let variantSku: string | undefined = undefined;
    let materialId: string | undefined = undefined;
    if (
      isMemoryWire &&
      (role === "bracelet_base" ||
        role === "jump_ring" ||
        role === "lobster_clasp" ||
        role === "extension_chain")
    ) {
      const res = resolveHardwareVariant(role as MemoryWireHardwareRole, metalFinish);
      if (res) {
        variantSku = res.variantSku;
        materialId = res.materialId || undefined;
      }
    } else if (role === "bead") {
      if (variantData) {
        variantSku = variantData.sku;
        materialId = variantData.materialId;
        label = `${variantData.name} (${variantData.color || "8mm"})`;
        beadConfig = { color: getVariantColorHex(variantData.color, variantData.finish) };
      } else {
        const defaultVar = availableBeadVariants[0];
        if (defaultVar) {
          variantSku = defaultVar.sku;
          materialId = defaultVar.materialId;
          label = `${defaultVar.materialName} (${defaultVar.color || "8mm"})`;
          beadConfig = { color: defaultVar.colorHex };
        }
      }
    } else if (role === "charm" && variantData) {
      variantSku = variantData.sku;
      materialId = variantData.materialId;
      label = variantData.name;
    }

    const newNode = {
      id,
      role,
      displayName: label,
      materialId,
      variantSku,
      x: defaultX,
      y: defaultY,
      width,
      height,
      rotationDeg: 0,
      zIndex: structure.nodes.length + 1,
      visible: true,
      chainConfig,
      beadConfig,
    };

    pushState({
      ...structure,
      nodes: [...structure.nodes, newNode],
    });
    setSelectedNodeId(id);
    setSelectedPointId(null);
    setSelectedEndpoint(null);
  };

  // Add attachment point (charm slot)
  const handleAddAttachmentPoint = () => {
    const id = `point-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newPoint = {
      id,
      label: "Customer Charm Slot",
      parentNodeId: selectedNodeId || null,
      x: selectedNode ? selectedNode.x : 250,
      y: selectedNode ? selectedNode.y + selectedNode.height / 2 + 15 : 320,
      hangDirectionDeg: 90,
      isCustomerSelectable: true,
      linkedFieldKey: "charm",
      required: false,
    };

    pushState({
      ...structure,
      attachmentPoints: [...structure.attachmentPoints, newPoint],
    });
    setSelectedPointId(id);
    setSelectedNodeId(null);
  };

  // Dragging interaction
  const handleClickNode = (e: React.MouseEvent, nodeId: string) => {
    if (previewMode) return;
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    setSelectedPointId(null);
    setSelectedEndpoint(null);
  };

  const handleMouseDownNode = (e: React.MouseEvent, nodeId: string) => {
    if (previewMode) return;
    e.stopPropagation();
    const node = structure.nodes.find((n) => n.id === nodeId);
    if (!node) return;

    setSelectedNodeId(nodeId);
    setSelectedPointId(null);
    setSelectedEndpoint(null);
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setNodeDragStart({ x: node.x, y: node.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !selectedNode) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;

    const updatedNodes = structure.nodes.map((n) =>
      n.id === selectedNode.id
        ? {
            ...n,
            x: Math.round(nodeDragStart.x + dx),
            y: Math.round(nodeDragStart.y + dy),
          }
        : n
    );

    setStructure((prev) => ({ ...prev, nodes: updatedNodes }));
    setIsSaved(false);
  };

  const handleMouseUp = () => {
    if (isDragging) {
      setIsDragging(false);
      pushState(structure);
    }
  };

  // Save structure to backend
  const handleSave = async () => {
    if (!methodId) {
      toast({ title: "Select a method", description: "Please select a construction method first." });
      return;
    }

    setIsSaving(true);
    try {
      const payload: Partial<IStudioAssemblyStructure> = {
        ...structure,
        constructionMethodId: methodId,
        subcategoryId: subcategoryId || null,
        canvasConfig: {
          ...structure.canvasConfig,
          closureConfig,
          metalFinish,
        },
        endpointA,
        endpointB,
        isPublished,
      };

      const saved = await saveAssemblyStructure(payload);
      setStructure(saved);
      setIsPublished(Boolean(saved.isPublished));
      setIsSaved(true);
      if (onStructureSaved) onStructureSaved(saved);
      try {
        const list = await fetchAssemblyStructures(methodId, subcategoryId || undefined);
        setAssembliesList(list);
      } catch {}
      toast({
        title: isPublished ? "Visual Structure Saved & Published" : "Visual Structure Saved (Draft)",
        description: isPublished
          ? `Assembly structure is now published and live for ${activeMethod?.name || "method"}.`
          : `Manual visual layout persisted in draft mode for ${activeMethod?.name || "method"}.`,
      });
    } catch (err: any) {
      toast({
        title: "Save failed",
        description: err.message || "Failed to save visual assembly structure",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Delete selected entity
  const handleDeleteSelected = () => {
    if (selectedNodeId) {
      pushState({
        ...structure,
        nodes: structure.nodes.filter((n) => n.id !== selectedNodeId),
        connections: structure.connections.filter(
          (c) => c.fromNodeId !== selectedNodeId && c.toNodeId !== selectedNodeId
        ),
      });
      setSelectedNodeId(null);
    } else if (selectedPointId) {
      pushState({
        ...structure,
        attachmentPoints: structure.attachmentPoints.filter((p) => p.id !== selectedPointId),
      });
      setSelectedPointId(null);
    }
  };

  // Clear entire canvas to blank state
  const handleClearCanvas = () => {
    if (confirm("Reset visual assembly canvas to completely blank?")) {
      pushState({
        ...structure,
        nodes: [],
        connections: [],
        attachmentPoints: [],
      });
      setSelectedNodeId(null);
      setSelectedPointId(null);
      setSelectedEndpoint(null);
    }
  };

  // Calculate Bézier curve points for parametric extension chain links
  const renderParametricChain = (node: any) => {
    const cfg = node.chainConfig || { lengthMm: 30, curvature: 22, color: metalPalette.chainLink };
    const chainColor = cfg.color || metalPalette.chainLink;
    const p0 = { x: node.x, y: node.y };
    const hangLen = Math.max(25, (cfg.lengthMm || 30) * 1.3);
    const rad = ((node.rotationDeg || 0) * Math.PI) / 180;
    const p2 = {
      x: node.x + Math.sin(rad) * hangLen * 0.4,
      y: node.y + Math.cos(rad) * hangLen,
    };
    const curvature = cfg.curvature ?? 20;
    const p1 = {
      x: (p0.x + p2.x) / 2 + curvature * 0.5,
      y: (p0.y + p2.y) / 2 + Math.abs(curvature) * 0.7,
    };

    const linkSpacing = cfg.linkSpacingPx || 7;
    const chord = Math.hypot(p2.x - p0.x, p2.y - p0.y);
    const linkCount = Math.max(4, Math.round(chord / linkSpacing));
    const links = [];

    for (let i = 0; i <= linkCount; i++) {
      const t = i / linkCount;
      const lx = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
      const ly = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
      const isAlt = i % 2 === 0;

      links.push(
        <ellipse
          key={`chain-link-${i}`}
          cx={lx}
          cy={ly}
          rx={isAlt ? 3.5 : 2}
          ry={isAlt ? 5.5 : 4}
          fill="none"
          stroke={chainColor}
          strokeWidth="1.5"
        />
      );
    }

    return (
      <g key={node.id}>
        <path
          d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`}
          fill="none"
          stroke={metalPalette.chainLine}
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {links}
      </g>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Header & Selector Bar */}
      {customerMode ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-card p-4 rounded-2xl border border-[#E6D8D0] dark:border-border shadow-xs">
          <div className="flex items-center gap-3">
            <Link to="/create-your-own">
              <Button variant="outline" size="sm" className="rounded-xl border-[#E6D8D0] text-xs gap-1.5 h-9">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Canvases</span>
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-semibold text-[#B99A72] tracking-wider">
                  Bespoke Interactive Studio
                </span>
                <Badge className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px] py-0 px-2 font-normal">
                  <Sparkles className="w-2.5 h-2.5 mr-1 text-emerald-600 inline" />
                  Live Artisan Canvas
                </Badge>
              </div>
              <h2 className="font-playfair text-xl font-semibold text-[#342824] dark:text-foreground">
                {activeSubcat?.name || activeMethod?.name || "Memory Wire Bracelet Designer"}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPriceBreakdown((prev) => !prev)}
              className="rounded-xl border-[#E6D8D0] text-xs gap-1.5 h-9 bg-white dark:bg-card"
            >
              <Receipt className="w-3.5 h-3.5 text-[#B66F72]" />
              <span>Itemized: ₹{totalPrice}</span>
              {showPriceBreakdown ? <ChevronUp className="w-3 h-3 text-[#756861]" /> : <ChevronDown className="w-3 h-3 text-[#756861]" />}
            </Button>

            <Button
              type="button"
              onClick={() => {
                if (onAddToCart) {
                  onAddToCart({
                    methodId,
                    subcategoryId,
                    structure,
                    metalFinish,
                    closureConfig,
                    price: totalPrice,
                    pricingBreakdown,
                  });
                } else {
                  toast({
                    title: "Added to Cart",
                    description: `Your custom ${activeSubcat?.name || "bracelet"} (₹${totalPrice}) has been configured with authentic materials.`,
                  });
                }
              }}
              className="bg-[#B66F72] hover:bg-[#95565A] text-white text-xs px-5 rounded-xl gap-2 h-9 shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Add Creation to Cart (₹{totalPrice})</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-card p-4 rounded-2xl border border-[#E6D8D0] dark:border-border shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div>
              <Label className="text-[11px] font-semibold uppercase text-[#756861] dark:text-muted-foreground">
                Construction Method
              </Label>
              <select
                value={methodId}
                onChange={(e) => handleSelectMethod(e.target.value)}
                className="mt-1 block w-56 rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F3] dark:bg-background px-3 py-2 text-xs font-medium text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
              >
                <option value="">Select Construction Method...</option>
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.baseMaterialType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold uppercase text-[#756861] dark:text-muted-foreground">
                Studio Subcategory
              </Label>
              <select
                value={subcategoryId}
                onChange={(e) => handleSelectSubcategory(e.target.value)}
                className="mt-1 block w-60 rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F3] dark:bg-background px-3 py-2 text-xs font-medium text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
              >
                <option value="">Generic / All Subcategories</option>
                {subcategoryGroups.map((group) => (
                  <optgroup key={group.parentId} label={group.parentName}>
                    {group.subcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          {/* Global Actions */}
          <div className="flex items-center gap-2 flex-wrap self-end md:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewMode(!previewMode)}
              className={`text-xs gap-1.5 rounded-xl border-[#E6D8D0] ${
                previewMode ? "bg-[#342824] text-white" : ""
              }`}
            >
              {previewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{previewMode ? "Exit Preview" : "Customer Preview"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearCanvas}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 rounded-xl"
            >
              Clear Canvas
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const nextState = !isPublished;
                setIsPublished(nextState);
                setIsSaved(false);
                toast({
                  title: nextState ? "Publication Status: Published (Live)" : "Publication Status: Draft (Unpublished)",
                  description: nextState
                    ? "Click 'Save Assembly' to make this layout live in Customer Studio."
                    : "Click 'Save Assembly' to revert layout to an unpublished draft.",
                });
              }}
              className={`text-xs gap-1.5 rounded-xl border transition-colors ${
                isPublished
                  ? "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 hover:bg-amber-100"
              }`}
            >
              {isPublished ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Published (Live)</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Draft (Unpublished)</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              disabled={!methodId || isSaving}
              onClick={handleSave}
              className="bg-[#B66F72] hover:bg-[#95565A] text-white text-xs px-4 rounded-xl gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? "Saving..." : isSaved ? (isPublished ? "Saved (Live)" : "Saved (Draft)") : "Save Assembly"}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Authoritative Itemized Pricing Breakdown Card */}
      {showPriceBreakdown && (
        <Card className="border border-[#B66F72]/30 bg-white dark:bg-card rounded-2xl shadow-sm overflow-hidden animate-in fade-in-50 duration-200">
          <CardHeader className="py-3 px-4 bg-[#FBF7F3] dark:bg-muted/40 border-b border-[#E6D8D0]/60 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#95565A] flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-[#B66F72]" />
              Authoritative Jewellery Studio Pricing Breakdown
            </CardTitle>
            <span className="font-playfair text-[#95565A] font-bold text-sm">
              Total: ₹{pricingBreakdown.finalTotal.toFixed(2)}
            </span>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            {/* Hardware Items */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold text-[#756861] border-b border-[#E6D8D0]/40 pb-1">
                <span>Hardware Components ({closureConfig === "double_hanging" ? "Double Hanging Closure" : "Single Hanging Closure"})</span>
                <span className="font-mono text-[#342824]">₹{pricingBreakdown.hardwareSubtotal.toFixed(2)}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-2 text-[11px] text-[#756861]">
                {pricingBreakdown.hardwareItems.map((item) => (
                  <div key={item.variantSku} className="flex justify-between pr-2">
                    <span>• {item.variantName} (×{item.quantity})</span>
                    <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Beads Items */}
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between font-semibold text-[#756861] border-b border-[#E6D8D0]/40 pb-1">
                <span>Selected Bead & Gemstone Variants ({pricingBreakdown.beadItems.reduce((acc, i) => acc + i.quantity, 0)} beads placed)</span>
                <span className="font-mono text-[#342824]">₹{pricingBreakdown.beadsSubtotal.toFixed(2)}</span>
              </div>
              {pricingBreakdown.beadItems.length === 0 ? (
                <p className="text-[11px] text-[#A0938D] italic pl-2">No bead variants placed on canvas yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-2 text-[11px] text-[#756861]">
                  {pricingBreakdown.beadItems.map((item) => (
                    <div key={item.variantSku} className="flex justify-between pr-2">
                      <span>• {item.variantName} (×{item.quantity} @ ₹{item.unitPrice})</span>
                      <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Charms Items */}
            {pricingBreakdown.charmItems.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between font-semibold text-[#756861] border-b border-[#E6D8D0]/40 pb-1">
                  <span>Selected Charm Variants</span>
                  <span className="font-mono text-[#342824]">₹{pricingBreakdown.charmsSubtotal.toFixed(2)}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-2 text-[11px] text-[#756861]">
                  {pricingBreakdown.charmItems.map((item) => (
                    <div key={item.variantSku} className="flex justify-between pr-2">
                      <span>• {item.variantName} (×{item.quantity} @ ₹{item.unitPrice})</span>
                      <span className="font-mono">₹{item.subtotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Craftsmanship Base Fee & Grand Total */}
            <div className="pt-2 border-t border-[#E6D8D0] flex flex-col gap-1">
              <div className="flex justify-between text-[#756861]">
                <span>Artisan Craftsmanship Making Fee (Base Construction)</span>
                <span className="font-mono font-medium text-[#342824]">₹{pricingBreakdown.craftsmanshipBaseFee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-[#342824] pt-1 border-t border-[#E6D8D0]/60">
                <span>Final Design Studio Quote</span>
                <span className="font-playfair text-[#95565A] text-base">₹{pricingBreakdown.finalTotal.toFixed(2)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Base Assembly Configurations & Closure Bar (Works across ALL categories & methods) */}
      <div className="bg-white dark:bg-card px-4 py-3 rounded-2xl border border-[#B66F72]/30 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Base Assemblies list & selector */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[#756861] dark:text-muted-foreground uppercase tracking-wide flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#B66F72]" />
              Base Configurations:
            </span>

            <div className="flex items-center gap-1.5 flex-wrap">
              {assembliesList.map((asm) => {
                const isCurrent = structure.id === asm.id;
                return (
                  <button
                    key={asm.id}
                    type="button"
                    onClick={() => handleSelectBaseAssembly(asm)}
                    className={`px-3 py-1 text-xs rounded-xl font-medium transition-all flex items-center gap-1.5 ${
                      isCurrent
                        ? "bg-[#B66F72] text-white shadow-xs ring-2 ring-[#B66F72]/30"
                        : "bg-[#FBF7F3] dark:bg-muted text-[#756861] hover:text-[#342824] border border-[#E6D8D0] dark:border-border"
                    }`}
                  >
                    <span>{asm.name}</span>
                    {asm.isPublished && (
                      <span className={`w-1.5 h-1.5 rounded-full ${isCurrent ? "bg-white" : "bg-emerald-500"}`} />
                    )}
                  </button>
                );
              })}

              {/* Add New Base Button */}
              {isAddingBase ? (
                <div className="flex items-center gap-1">
                  <Input
                    value={newBaseTitle}
                    onChange={(e) => setNewBaseTitle(e.target.value)}
                    placeholder="Base design name…"
                    className="h-7 text-xs w-44 rounded-lg bg-white dark:bg-card border-[#B66F72]"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateNewBaseAssembly();
                      if (e.key === "Escape") setIsAddingBase(false);
                    }}
                  />
                  <Button
                    size="sm"
                    onClick={handleCreateNewBaseAssembly}
                    className="h-7 px-2 text-xs rounded-lg bg-[#B66F72] hover:bg-[#95565A] text-white"
                  >
                    Create
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setIsAddingBase(false)}
                    className="h-7 px-1.5 text-xs rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAddingBase(true)}
                  className="h-7 px-2.5 text-xs rounded-xl border-dashed border-[#B66F72]/50 text-[#B66F72] hover:bg-[#B66F72]/10"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  New Base
                </Button>
              )}

              {/* Delete Current Base Button */}
              {structure.id && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDeleteCurrentBaseAssembly}
                  title="Delete current base assembly structure"
                  className="h-7 px-2 text-xs rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Delete Base
                </Button>
              )}
            </div>
          </div>

          {/* Metal Finish Toggle & Layout Actions */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#756861] dark:text-muted-foreground uppercase tracking-wide">
                Finish:
              </span>
              {isMemoryWire ? (
                <div className="inline-flex rounded-xl bg-[#FBF7F3] dark:bg-muted p-1 border border-[#E6D8D0] dark:border-border">
                  <button
                    type="button"
                    onClick={() => handleToggleMetalFinish("silver")}
                    className={`px-2.5 py-0.5 text-xs rounded-lg font-medium transition-all ${
                      metalFinish === "silver"
                        ? "bg-[#5A6372] text-white shadow-xs"
                        : "text-[#756861] hover:text-[#342824]"
                    }`}
                  >
                    Silver
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleMetalFinish("gold")}
                    className={`px-2.5 py-0.5 text-xs rounded-lg font-medium transition-all ${
                      metalFinish === "gold"
                        ? "bg-[#B8860B] text-white shadow-xs"
                        : "text-[#756861] hover:text-[#342824]"
                    }`}
                  >
                    Gold
                  </button>
                </div>
              ) : isElasticThread ? (
                <div className="inline-flex rounded-xl bg-[#FBF7F3] dark:bg-muted p-1 border border-[#E6D8D0] dark:border-border">
                  <button
                    type="button"
                    disabled
                    className="px-2.5 py-0.5 text-xs rounded-lg font-medium bg-[#D4BAA8] text-white shadow-xs cursor-default"
                  >
                    Elastic Thread
                  </button>
                </div>
              ) : (
                <span className="text-[10px] text-[#756861] italic">No finish options for this method</span>
              )}
            </div>

            {isMemoryWire && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyClosureLayout(closureConfig)}
                className="text-xs rounded-xl border-[#B66F72]/30 text-[#95565A] hover:bg-[#B66F72]/10 h-7"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Reset Layout
              </Button>
            )}
          </div>
        </div>

        {/* Quick Closure Preset Buttons for Memory Wire */}
        {isMemoryWire && (
          <div className="flex items-center gap-2 pt-2 border-t border-[#E6D8D0]/60 dark:border-border/60">
            <span className="text-[11px] font-semibold text-[#756861] dark:text-muted-foreground uppercase tracking-wide">
              Memory Wire Hardware Preset:
            </span>
            <div className="inline-flex rounded-xl bg-[#FBF7F3] dark:bg-muted p-0.5 border border-[#E6D8D0] dark:border-border text-[11px]">
              <button
                type="button"
                onClick={() => applyClosureLayout("double_hanging")}
                className={`px-2.5 py-0.5 rounded-lg font-medium transition-all ${
                  closureConfig === "double_hanging"
                    ? "bg-[#B66F72] text-white shadow-xs"
                    : "text-[#756861] hover:text-[#342824]"
                }`}
              >
                Double Extension Chain
              </button>
              <button
                type="button"
                onClick={() => applyClosureLayout("single_hanging")}
                className={`px-2.5 py-0.5 rounded-lg font-medium transition-all ${
                  closureConfig === "single_hanging"
                    ? "bg-[#B66F72] text-white shadow-xs"
                    : "text-[#756861] hover:text-[#342824]"
                }`}
              >
                Single Extension Chain
              </button>
              <button
                type="button"
                onClick={() => applyClosureLayout("no_hanging")}
                className={`px-2.5 py-0.5 rounded-lg font-medium transition-all ${
                  closureConfig === "no_hanging"
                    ? "bg-[#B66F72] text-white shadow-xs"
                    : "text-[#756861] hover:text-[#342824]"
                }`}
              >
                Direct Clasp (No Hanging)
              </button>
            </div>
          </div>
        )}


        {/* Editable Base Title */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#E6D8D0]/60 dark:border-border/60">
          <Label className="text-[11px] text-[#756861] dark:text-muted-foreground uppercase tracking-wider shrink-0 font-medium">
            Active Assembly Title:
          </Label>
          <Input
            value={structure.name}
            onChange={(e) => {
              setStructure((prev) => ({ ...prev, name: e.target.value }));
              setIsSaved(false);
            }}
            placeholder="e.g. Standard Memory Wire with Extension Chain"
            className="h-7 text-xs bg-[#FBF7F3] dark:bg-muted/50 border-[#E6D8D0] dark:border-border max-w-md rounded-lg"
          />
        </div>

        {/* Resolved Shared Material SKUs Mapping */}
        {isMemoryWire && (
          <div className="w-full pt-2 border-t border-[#E6D8D0]/60 dark:border-border/60 flex items-center gap-2 text-[10px] text-[#756861] dark:text-muted-foreground flex-wrap">
            <span className="font-semibold uppercase tracking-wider text-[#95565A]">
              Resolved Shared Materials ({metalFinish}):
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FBF7F3] dark:bg-muted font-mono border border-[#E6D8D0] dark:border-border">
              Wire: {MEMORY_WIRE_CANONICAL_SKUS[metalFinish].bracelet_base}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FBF7F3] dark:bg-muted font-mono border border-[#E6D8D0] dark:border-border">
              Jump Ring: {MEMORY_WIRE_CANONICAL_SKUS[metalFinish].jump_ring}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FBF7F3] dark:bg-muted font-mono border border-[#E6D8D0] dark:border-border">
              Clasp: {MEMORY_WIRE_CANONICAL_SKUS[metalFinish].lobster_clasp}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FBF7F3] dark:bg-muted font-mono border border-[#E6D8D0] dark:border-border">
              Chain: {MEMORY_WIRE_CANONICAL_SKUS[metalFinish].extension_chain}
            </span>
          </div>
        )}
      </div>

      {/* Main Designer Area: Palette | Canvas | Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Toolbar / Component Palette */}
        <div className="lg:col-span-3 space-y-3">
          <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-2xl shadow-xs overflow-hidden">
            <CardHeader className="pb-3 border-b border-[#E6D8D0]/60">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#756861] dark:text-muted-foreground flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-[#B66F72]" />
                Manual Components
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              <p className="text-[11px] text-[#756861] dark:text-muted-foreground mb-2">
                Click a component to place it manually onto the blank canvas:
              </p>

              {/* Structural Base */}
              <button
                type="button"
                onClick={() =>
                  handleAddComponent(
                    "bracelet_base",
                    isMemoryWire ? "Memory Wire Base Strand" : "Base Wire / Cord Path"
                  )
                }
                className="w-full text-left px-3 py-2 rounded-xl border border-[#E6D8D0] hover:border-[#B66F72] bg-[#FBF7F3] hover:bg-[#F5ECE5] text-xs font-medium text-[#342824] dark:text-foreground transition-all flex items-center justify-between"
              >
                <span>{isMemoryWire ? "Memory Wire Base Strand (Open Arc)" : "Circular Base Strand"}</span>
                <Circle className="w-3.5 h-3.5 text-[#B66F72]" />
              </button>

              {/* Dynamic Database-backed Active Component Types */}
              {activeComponentTypes.length > 0 ? (
                activeComponentTypes.map((t) => (
                  <button
                    key={t.typeId}
                    type="button"
                    onClick={() => handleAddComponent(t.typeId, `${t.displayName} Placement Slot`)}
                    className="w-full text-left px-3 py-2 rounded-xl border border-[#E6D8D0] hover:border-[#B66F72] bg-[#FBF7F3] hover:bg-[#F5ECE5] text-xs font-medium text-[#342824] dark:text-foreground transition-all flex items-center justify-between"
                  >
                    <span>{t.displayName} Slot</span>
                    <span className="text-[10px] text-[#B0A0A0]">{t.typeId}</span>
                  </button>
                ))
              ) : (
                <button
                  type="button"
                  onClick={() => handleAddComponent("bead", "Bead Placement Slot")}
                  className="w-full text-left px-3 py-2 rounded-xl border border-[#E6D8D0] hover:border-[#B66F72] bg-[#FBF7F3] hover:bg-[#F5ECE5] text-xs font-medium text-[#342824] dark:text-foreground transition-all flex items-center justify-between"
                >
                  <span>Bead Slot</span>
                  <span className="text-[10px] text-[#B0A0A0]">bead</span>
                </button>
              )}

              {/* Customer Charm Attachment Slot */}
              <button
                type="button"
                onClick={handleAddAttachmentPoint}
                className="w-full text-left px-3 py-2 rounded-xl border border-[#B66F72]/40 bg-[#B66F72]/5 hover:bg-[#B66F72]/10 text-xs font-medium text-[#B66F72] transition-all flex items-center justify-between"
              >
                <span>+ Customer Charm Slot</span>
                <Sparkles className="w-3.5 h-3.5 text-[#B66F72]" />
              </button>

              {/* Active Shared Material Bead Variants */}
              {availableBeadVariants.length > 0 && (
                <div className="pt-2.5 border-t border-[#E6D8D0]/60 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-semibold text-[#95565A]">
                      Active Bead Variants
                    </span>
                    <Badge variant="outline" className="text-[9px] py-0 px-1 font-mono">
                      ₹1.00 / pc
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {availableBeadVariants.map((bv) => (
                      <button
                        key={bv.sku}
                        type="button"
                        onClick={() =>
                          handleAddComponent("bead", `${bv.materialName} (${bv.color})`, {
                            sku: bv.sku,
                            materialId: bv.materialId,
                            name: bv.materialName,
                            color: bv.color,
                            finish: bv.finish,
                          })
                        }
                        className="p-1.5 rounded-lg border border-[#E6D8D0] hover:border-[#B66F72] bg-[#FBF7F3] hover:bg-[#F5ECE5] text-[11px] text-left transition-all flex items-center gap-1.5 group"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs border border-white"
                          style={{ backgroundColor: bv.colorHex }}
                        />
                        <span className="truncate group-hover:text-[#B66F72] font-medium">
                          {bv.color}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Memory Wire Independent Endpoints */}
          {isMemoryWire && (
            <Card className="border border-[#B66F72]/30 bg-white dark:bg-card rounded-2xl shadow-xs overflow-hidden">
              <CardHeader className="pb-2 border-b border-[#E6D8D0]/60">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#95565A] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  Wire Endpoints (Downward Loops)
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-3 space-y-2 text-xs">
                <div
                  onClick={() => {
                    setSelectedEndpoint("A");
                    setSelectedNodeId(null);
                    setSelectedPointId(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                    selectedEndpoint === "A"
                      ? "border-[#B66F72] bg-[#B66F72]/10 font-semibold text-[#342824]"
                      : "border-[#E6D8D0] bg-[#FBF7F3] hover:border-[#B66F72]/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>Endpoint A (Start Loop)</span>
                    <Badge variant="outline" className="text-[9px]">
                      90° Downward
                    </Badge>
                  </div>
                  <p className="text-[10px] text-[#756861] mt-0.5">
                    Bottom-Left: ({endpointA.x}, {endpointA.y})
                  </p>
                </div>

                <div
                  onClick={() => {
                    setSelectedEndpoint("B");
                    setSelectedNodeId(null);
                    setSelectedPointId(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                    selectedEndpoint === "B"
                      ? "border-[#B66F72] bg-[#B66F72]/10 font-semibold text-[#342824]"
                      : "border-[#E6D8D0] bg-[#FBF7F3] hover:border-[#B66F72]/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>Endpoint B (End Loop)</span>
                    <Badge variant="outline" className="text-[9px]">
                      90° Downward
                    </Badge>
                  </div>
                  <p className="text-[10px] text-[#756861] mt-0.5">
                    Bottom-Right: ({endpointB.x}, {endpointB.y})
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Center: Interactive Manual Canvas */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div className="w-full bg-[#FAF9F6] dark:bg-[#1A1615] rounded-3xl border border-[#E6D8D0] dark:border-border/80 p-4 shadow-sm relative overflow-hidden flex flex-col items-center justify-center">
            {/* Canvas Header & Undo/Redo */}
            <div className="w-full flex items-center justify-between mb-2 px-2 text-xs text-[#756861]">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={history.length === 0}
                  onClick={handleUndo}
                  className="h-7 w-7 p-0 rounded-lg text-[#756861]"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  className="h-7 w-7 p-0 rounded-lg text-[#756861]"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </Button>
              </div>

              <span className="font-mono text-[10px] uppercase text-[#B0A0A0]">
                {structure.nodes.length} Components placed
              </span>

              {previewMode && (
                <Badge className="bg-emerald-600 text-white text-[10px]">Customer Preview Active</Badge>
              )}
            </div>

            {/* SVG Visual Canvas */}
            <svg
              ref={svgRef}
              viewBox={structure.canvasConfig.viewBox || "0 0 500 500"}
              className="w-full max-w-[480px] aspect-square rounded-2xl bg-white dark:bg-card border border-[#E6D8D0]/60 dark:border-border select-none"
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onClick={(e) => {
                // Only clear selection when clicking blank canvas, not components
                if (e.target === e.currentTarget) {
                  setSelectedNodeId(null);
                  setSelectedPointId(null);
                  setSelectedEndpoint(null);
                }
              }}
            >
              <defs>
                <RealisticHardwareDefs />
              </defs>
              {/* Subtle Grid Guides (hidden in preview mode) */}
              {!previewMode && (
                <g className="opacity-15 pointer-events-none">
                  <circle cx="250" cy="250" r="160" fill="none" stroke="#756861" strokeDasharray="3 3" />
                  <circle cx="250" cy="250" r="100" fill="none" stroke="#756861" strokeDasharray="3 3" />
                  <line x1="250" y1="50" x2="250" y2="450" stroke="#756861" strokeDasharray="3 3" />
                  <line x1="50" y1="250" x2="450" y2="250" stroke="#756861" strokeDasharray="3 3" />
                </g>
              )}

              {/* Blank Canvas Placeholder */}
              {structure.nodes.length === 0 && structure.attachmentPoints.length === 0 && (
                <g className="pointer-events-none select-none">
                  <circle cx="250" cy="210" r="28" fill="#F4EBE6" stroke="#D8C8BF" strokeWidth="1" strokeDasharray="3 3" />
                  <text
                    x="250"
                    y="215"
                    textAnchor="middle"
                    fill="#9E8E85"
                    fontSize="20"
                  >
                    +
                  </text>
                  <text
                    x="250"
                    y="262"
                    textAnchor="middle"
                    fill="#5C4D44"
                    fontSize="13"
                    fontWeight="600"
                  >
                    Your assembly canvas is empty.
                  </text>
                  <text
                    x="250"
                    y="282"
                    textAnchor="middle"
                    fill="#8C7D74"
                    fontSize="11"
                  >
                    Add the components you want to construct your jewellery.
                  </text>
                </g>
              )}

              {/* Memory Wire Endpoints Markers (hidden in preview mode) */}
              {!previewMode && isMemoryWire && (
                <>
                  <g
                    transform={`translate(${endpointA.x}, ${endpointA.y})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEndpoint("A");
                      setSelectedNodeId(null);
                      setSelectedPointId(null);
                    }}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="11"
                      fill={selectedEndpoint === "A" ? "#B66F72" : "rgba(182, 111, 114, 0.2)"}
                      stroke="#B66F72"
                      strokeWidth="1.5"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="bold"
                      fill={selectedEndpoint === "A" ? "#FFF" : "#B66F72"}
                    >
                      A
                    </text>
                  </g>

                  <g
                    transform={`translate(${endpointB.x}, ${endpointB.y})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEndpoint("B");
                      setSelectedNodeId(null);
                      setSelectedPointId(null);
                    }}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="11"
                      fill={selectedEndpoint === "B" ? "#B66F72" : "rgba(182, 111, 114, 0.2)"}
                      stroke="#B66F72"
                      strokeWidth="1.5"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="bold"
                      fill={selectedEndpoint === "B" ? "#FFF" : "#B66F72"}
                    >
                      B
                    </text>
                  </g>
                </>
              )}

              {/* Non-Memory Wire Endpoints Markers */}
              {!previewMode && !isMemoryWire && structure.endpointA && structure.endpointB && (
                <>
                  <g
                    transform={`translate(${structure.endpointA.x}, ${structure.endpointA.y})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEndpoint("A");
                      setSelectedNodeId(null);
                      setSelectedPointId(null);
                    }}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="11"
                      fill={selectedEndpoint === "A" ? "#B66F72" : "rgba(182, 111, 114, 0.2)"}
                      stroke="#B66F72"
                      strokeWidth="1.5"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="bold"
                      fill={selectedEndpoint === "A" ? "#FFF" : "#B66F72"}
                    >
                      A
                    </text>
                  </g>

                  <g
                    transform={`translate(${structure.endpointB.x}, ${structure.endpointB.y})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEndpoint("B");
                      setSelectedNodeId(null);
                      setSelectedPointId(null);
                    }}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="11"
                      fill={selectedEndpoint === "B" ? "#B66F72" : "rgba(182, 111, 114, 0.2)"}
                      stroke="#B66F72"
                      strokeWidth="1.5"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="bold"
                      fill={selectedEndpoint === "B" ? "#FFF" : "#B66F72"}
                    >
                      B
                    </text>
                  </g>
                </>
              )}

              {/* Render Structural Connections between nodes */}
              {structure.connections?.map((conn) => {
                const fromNode = structure.nodes.find((n) => n.id === conn.fromNodeId);
                const toNode = structure.nodes.find((n) => n.id === conn.toNodeId);
                if (!fromNode || !toNode) return null;
                return (
                  <g key={conn.id} pointerEvents="none">
                    <line
                      x1={fromNode.x}
                      y1={fromNode.y}
                      x2={toNode.x}
                      y2={toNode.y}
                      stroke="rgba(182, 111, 114, 0.45)"
                      strokeWidth="1.5"
                      strokeDasharray="4 2"
                    />
                  </g>
                );
              })}

              {/* Render Placed Nodes */}
              {structure.nodes.map((node) => {
                const isSelected = selectedNodeId === node.id && !previewMode;

                // Parametric Extension Chain
                if (node.role === "extension_chain") {
                  return (
                    <g
                      key={node.id}
                      className={previewMode ? "" : "cursor-move"}
                      onMouseDown={(e) => handleMouseDownNode(e, node.id)}
                      onClick={(e) => handleClickNode(e, node.id)}
                    >
                      {renderParametricChain(node)}
                      {isSelected && (
                        <circle cx={node.x} cy={node.y} r="6" fill="#B66F72" />
                      )}
                    </g>
                  );
                }

                // Base Strand (Memory Wire Open Arc vs Closed Strand)
                if (node.role === "bracelet_base") {
                  if (isMemoryWire) {
                    return (
                      <g
                        key={node.id}
                        className={previewMode ? "" : "cursor-move"}
                        onMouseDown={(e) => handleMouseDownNode(e, node.id)}
                        onClick={(e) => handleClickNode(e, node.id)}
                      >
                        {/* Memory Wire: Open Circular Base Path sweeping clockwise from Endpoint A (185, 396) to Endpoint B (315, 396) */}
                        {/* Shadow layer for realistic depth */}
                        <path
                          d="M 185 396 A 160 160 0 1 1 315 396"
                          fill="none"
                          stroke={metalPalette.wireShadow}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                        />
                        {/* Main metallic core spring wire */}
                        <path
                          d="M 185 396 A 160 160 0 1 1 315 396"
                          fill="none"
                          stroke={metalPalette.wireStroke}
                          strokeWidth="3.5"
                          strokeLinecap="round"
                        />
                        {/* Sheen highlight stroke */}
                        <path
                          d="M 185 396 A 160 160 0 1 1 315 396"
                          fill="none"
                          stroke={metalPalette.wireHighlight}
                          strokeWidth="1.2"
                          strokeLinecap="round"
                          opacity="0.85"
                        />

                        {/* Permanent wire eyelet loop at Endpoint A (185, 404) facing downward */}
                        <circle
                          cx="185"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireShadow}
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="185"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireStroke}
                          strokeWidth="2.5"
                        />
                        <circle
                          cx="185"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireHighlight}
                          strokeWidth="0.8"
                          opacity="0.9"
                        />

                        {/* Permanent wire eyelet loop at Endpoint B (315, 404) facing downward */}
                        <circle
                          cx="315"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireShadow}
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="315"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireStroke}
                          strokeWidth="2.5"
                        />
                        <circle
                          cx="315"
                          cy="404"
                          r="6.5"
                          fill="none"
                          stroke={metalPalette.wireHighlight}
                          strokeWidth="0.8"
                          opacity="0.9"
                        />

                        {/* Editor selection outline */}
                        {isSelected && (
                          <path
                            d="M 182 396 A 163 163 0 1 1 318 396"
                            fill="none"
                            stroke="#B66F72"
                            strokeWidth="1.5"
                            strokeDasharray="4 2"
                          />
                        )}
                      </g>
                    );
                  }

                  // Non-Memory Wire (Elastic Cord): continuous closed circle
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      className={previewMode ? "" : "cursor-move"}
                      onMouseDown={(e) => handleMouseDownNode(e, node.id)}
                      onClick={(e) => handleClickNode(e, node.id)}
                    >
                      <circle
                        cx="0"
                        cy="0"
                        r={node.width / 2}
                        fill="none"
                        stroke={metalPalette.wireStroke}
                        strokeWidth="3"
                        strokeDasharray={isSelected ? "4 2" : "none"}
                      />
                      {isSelected && (
                        <circle cx="0" cy="0" r={node.width / 2 + 6} fill="none" stroke="#B66F72" strokeWidth="1" strokeDasharray="3 3" />
                      )}
                    </g>
                  );
                }

                // Standard Components (Bead, Clasp, Jump Ring)
                const halfW = node.width / 2;
                const halfH = node.height / 2;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y}) rotate(${node.rotationDeg || 0})`}
                    className={previewMode ? "" : "cursor-move"}
                    onMouseDown={(e) => handleMouseDownNode(e, node.id)}
                    onClick={(e) => handleClickNode(e, node.id)}
                  >
                    {node.role === "lobster_clasp" ? (
                      <RealisticLobsterClasp
                        x={0}
                        y={0}
                        finish={metalFinish}
                        scale={1.1}
                      />
                    ) : node.role === "jump_ring" ? (
                      <RealisticJumpRing
                        x={0}
                        y={0}
                        finish={metalFinish}
                        outerRadius={halfW || 6}
                        innerRadius={halfW * 0.6 || 3.6}
                      />
                    ) : node.role === "connector" ? (
                      <RealisticWireTerminalLoop
                        x={0}
                        y={0}
                        finish={metalFinish}
                        curlDirection={node.x < 250 ? "left" : "right"}
                      />
                    ) : (
                      <circle
                        cx="0"
                        cy="0"
                        r={halfW}
                        fill={
                          node.beadConfig?.color ||
                          (() => {
                            if (node.variantSku) {
                              const found = availableBeadVariants.find((bv) => bv.sku === node.variantSku);
                              if (found) return found.colorHex;
                            }
                            return node.displayName ? getVariantColorHex(node.displayName) : "#F4B0C0";
                          })()
                        }
                        stroke="rgba(255, 255, 255, 0.7)"
                        strokeWidth="1"
                      />
                    )}

                    {/* Selection Box */}
                    {isSelected && (
                      <rect
                        x={-halfW - 3}
                        y={-halfH - 3}
                        width={node.width + 6}
                        height={node.height + 6}
                        fill="none"
                        stroke="#B66F72"
                        strokeWidth="1.5"
                        strokeDasharray="3 2"
                        rx="3"
                      />
                    )}
                  </g>
                );
              })}

              {/* Render Customer Charm Attachment Slots */}
              {structure.attachmentPoints.map((pt) => {
                const isSelected = selectedPointId === pt.id && !previewMode;
                return (
                  <g
                    key={pt.id}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    className={previewMode ? "" : "cursor-pointer"}
                    onClick={(e) => {
                      if (previewMode) return;
                      e.stopPropagation();
                      setSelectedPointId(pt.id);
                      setSelectedNodeId(null);
                      setSelectedEndpoint(null);
                    }}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="10"
                      fill={isSelected ? "#B66F72" : "rgba(182, 111, 114, 0.15)"}
                      stroke="#B66F72"
                      strokeWidth="1.5"
                    />
                    <Sparkles
                      x="-5"
                      y="-5"
                      width="10"
                      height="10"
                      className={isSelected ? "text-white" : "text-[#B66F72]"}
                    />
                    {isSelected && (
                      <text x="0" y="20" textAnchor="middle" fontSize="9" fill="#B66F72" fontWeight="600">
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right Inspector & Node Details */}
        <div className="lg:col-span-3 space-y-3">
          <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-2xl shadow-xs overflow-hidden">
            <CardHeader className="pb-3 border-b border-[#E6D8D0]/60">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#756861] dark:text-muted-foreground flex items-center justify-between">
                <span>Properties Inspector</span>
                {(selectedNodeId || selectedPointId) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleDeleteSelected}
                    className="h-6 px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-[11px]"
                  >
                    <Trash2 className="w-3 h-3 mr-1" /> Delete
                  </Button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3 text-xs space-y-3">
              {/* Selected Node Properties */}
              {selectedNode ? (
                <>
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">
                      Component
                    </Label>
                    {selectedNode.closureConfig && (
                      <Badge variant="outline" className="text-[9px] border-[#B66F72]/40 text-[#95565A]">
                        Closure Hardware
                      </Badge>
                    )}
                  </div>

                  <div>
                    <Input
                      value={selectedNode.displayName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStructure((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, displayName: val } : n
                          ),
                        }));
                      }}
                      className="h-8 text-xs rounded-xl"
                    />
                  </div>

                  {selectedNode.variantSku && (
                    <div className="p-2 rounded-xl bg-[#FBF7F3] dark:bg-muted/30 border border-[#E6D8D0] dark:border-border space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-semibold text-[#B0A0A0]">
                          Inventory SKU
                        </span>
                        {(() => {
                          const isHardware = [
                            "bracelet_base",
                            "jump_ring",
                            "lobster_clasp",
                            "extension_chain",
                          ].includes(selectedNode.role);
                          if (isHardware && isMemoryWire) {
                            const res = resolveHardwareVariant(
                              selectedNode.role as MemoryWireHardwareRole,
                              metalFinish
                            );
                            if (res?.status === "active") {
                              return (
                                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[9px]">
                                  Active Inventory
                                </Badge>
                              );
                            } else if (res?.status === "inactive") {
                              return (
                                <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[9px]">
                                  Inactive Variant
                                </Badge>
                              );
                            }
                            return (
                              <Badge variant="outline" className="text-[9px] text-stone-500">
                                Defined SKU
                              </Badge>
                            );
                          }
                          return null;
                        })()}
                      </div>
                      <p className="font-mono text-xs font-semibold text-[#342824] dark:text-foreground">
                        {selectedNode.variantSku}
                      </p>
                    </div>
                  )}

                  {/* Bead Material Variant Selector */}
                  {selectedNode.role === "bead" && availableBeadVariants.length > 0 && (
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-semibold text-[#95565A]">
                        Assigned Shared Bead Variant
                      </Label>
                      <select
                        value={selectedNode.variantSku || ""}
                        onChange={(e) => {
                          const sku = e.target.value;
                          const matched = availableBeadVariants.find((v) => v.sku === sku);
                          if (matched) {
                            setStructure((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? {
                                      ...n,
                                      variantSku: matched.sku,
                                      materialId: matched.materialId,
                                      displayName: `${matched.materialName} (${matched.color})`,
                                      beadConfig: { color: matched.colorHex },
                                    }
                                  : n
                              ),
                            }));
                          }
                        }}
                        className="w-full rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F3] dark:bg-background px-2.5 py-1.5 text-xs font-medium text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
                      >
                        <option value="">Select Active Bead Variant...</option>
                        {availableBeadVariants.map((bv) => (
                          <option key={bv.sku} value={bv.sku}>
                            {bv.materialName} - {bv.color} ({bv.sizeLabel || "8mm"}) — ₹{bv.sellingRate.toFixed(0)} ({bv.stock} in stock)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Charm Material Variant Selector */}
                  {selectedNode.role === "charm" && availableCharmVariants.length > 0 && (
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-semibold text-[#95565A]">
                        Assigned Charm Variant
                      </Label>
                      <select
                        value={selectedNode.variantSku || ""}
                        onChange={(e) => {
                          const sku = e.target.value;
                          const matched = availableCharmVariants.find((v) => v.sku === sku);
                          if (matched) {
                            setStructure((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? {
                                      ...n,
                                      variantSku: matched.sku,
                                      materialId: matched.materialId,
                                      displayName: matched.color ? `${matched.materialName} (${matched.color})` : matched.materialName,
                                    }
                                  : n
                              ),
                            }));
                          }
                        }}
                        className="w-full rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F3] dark:bg-background px-2.5 py-1.5 text-xs font-medium text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
                      >
                        <option value="">Select Charm Variant...</option>
                        {availableCharmVariants.map((cv) => (
                          <option key={cv.sku} value={cv.sku}>
                            {cv.materialName} {cv.color ? `(${cv.color})` : ""} — ₹{cv.sellingRate.toFixed(0)} ({cv.stock} in stock)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">X Pos</Label>
                      <Input
                        type="number"
                        value={selectedNode.x}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setStructure((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, x: val } : n
                            ),
                          }));
                        }}
                        className="h-8 text-xs rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">Y Pos</Label>
                      <Input
                        type="number"
                        value={selectedNode.y}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setStructure((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, y: val } : n
                            ),
                          }));
                        }}
                        className="h-8 text-xs rounded-xl mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">Width</Label>
                      <Input
                        type="number"
                        value={selectedNode.width}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setStructure((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, width: val } : n
                            ),
                          }));
                        }}
                        className="h-8 text-xs rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">Rotation</Label>
                      <Input
                        type="number"
                        value={selectedNode.rotationDeg || 0}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setStructure((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, rotationDeg: val } : n
                            ),
                          }));
                        }}
                        className="h-8 text-xs rounded-xl mt-1"
                      />
                    </div>
                  </div>

                  {/* Parametric Extension Chain Properties */}
                  {selectedNode.role === "extension_chain" && (
                    <div className="pt-2 border-t border-[#E6D8D0]/60 space-y-2">
                      <Label className="text-[10px] uppercase font-semibold text-[#95565A]">
                        Extension Chain Length (mm)
                      </Label>
                      <div className="flex items-center gap-2">
                        <Slider
                          min={20}
                          max={100}
                          step={5}
                          value={[selectedNode.chainConfig?.lengthMm || 30]}
                          onValueChange={([val]) => {
                            setStructure((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? {
                                      ...n,
                                      chainConfig: { ...n.chainConfig!, lengthMm: val },
                                    }
                                  : n
                              ),
                            }));
                          }}
                          className="flex-1"
                        />
                        <span className="font-mono text-xs w-10 text-right">
                          {selectedNode.chainConfig?.lengthMm || 30}mm
                        </span>
                      </div>

                      <Label className="text-[10px] uppercase font-semibold text-[#95565A]">
                        Gravitational Drape Curvature
                      </Label>
                      <div className="flex items-center gap-2">
                        <Slider
                          min={-40}
                          max={50}
                          step={2}
                          value={[selectedNode.chainConfig?.curvature ?? 22]}
                          onValueChange={([val]) => {
                            setStructure((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? {
                                      ...n,
                                      chainConfig: { ...n.chainConfig!, curvature: val },
                                    }
                                  : n
                              ),
                            }));
                          }}
                          className="flex-1"
                        />
                        <span className="font-mono text-xs w-10 text-right">
                          {selectedNode.chainConfig?.curvature ?? 22}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              ) : selectedPoint ? (
                /* Selected Attachment Point Properties */
                <>
                  <div>
                    <Label className="text-[10px] uppercase font-semibold text-[#B0A0A0]">
                      Slot Label
                    </Label>
                    <Input
                      value={selectedPoint.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStructure((prev) => ({
                          ...prev,
                          attachmentPoints: prev.attachmentPoints.map((p) =>
                            p.id === selectedPoint.id ? { ...p, label: val } : p
                          ),
                        }));
                      }}
                      className="h-8 text-xs rounded-xl mt-1"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="checkbox"
                      id="customerSelectable"
                      checked={selectedPoint.isCustomerSelectable}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setStructure((prev) => ({
                          ...prev,
                          attachmentPoints: prev.attachmentPoints.map((p) =>
                            p.id === selectedPoint.id ? { ...p, isCustomerSelectable: val } : p
                          ),
                        }));
                      }}
                      className="rounded accent-[#B66F72]"
                    />
                    <label htmlFor="customerSelectable" className="text-xs font-medium cursor-pointer">
                      Customer Selectable Charm
                    </label>
                  </div>
                </>
              ) : selectedEndpoint ? (
                /* Memory Wire Endpoint Configuration Details */
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Badge className="bg-[#B66F72]/15 text-[#95565A]">
                      Endpoint {selectedEndpoint} ({selectedEndpoint === "A" ? "Start Loop" : "End Loop"})
                    </Badge>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {metalFinish} Finish
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[#756861]">
                    {selectedEndpoint === "A"
                      ? "Fixed downward wire eyelet loop terminating the Memory Wire at the bottom-left."
                      : "Fixed downward wire eyelet loop terminating the Memory Wire at the bottom-right."}
                  </p>
                  <div className="p-2.5 rounded-xl bg-[#FBF7F3] dark:bg-muted/30 border border-[#E6D8D0] dark:border-border space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-[#756861]">
                      <span>Coordinates:</span>
                      <span className="font-mono text-[#342824] dark:text-foreground">
                        ({selectedEndpoint === "A" ? endpointA.x : endpointB.x},{" "}
                        {selectedEndpoint === "A" ? endpointA.y : endpointB.y})
                      </span>
                    </div>
                    <div className="flex justify-between text-[#756861]">
                      <span>Hang Direction:</span>
                      <span className="font-mono text-[#342824] dark:text-foreground">90° (Downward)</span>
                    </div>
                    <div className="flex justify-between text-[#756861]">
                      <span>Attached Closure:</span>
                      <span className="font-semibold text-[#B66F72]">
                        {selectedEndpoint === "A"
                          ? closureConfig === "double_hanging"
                            ? "Jump Ring A + Extension Chain A"
                            : "Jump Ring A + Lobster Clasp"
                          : closureConfig === "double_hanging"
                          ? "Jump Ring B + Extension Chain B"
                          : "Jump Ring B + Extension Chain B"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-[#B0A0A0]">
                  <HelpCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>Click on any placed component or charm slot to inspect its properties.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
