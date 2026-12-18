import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getAssetUrl, formatApiErrorMessage } from "@/lib/queryClient";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  studioApi,
  type StudioBaseDesign,
  type StudioCategory,
  type StudioBaseDesignDetail,
  type StudioCustomizationOptions,
  type StudioCustomizationMaterial,
  type StudioPriceQuote,
  type StudioDesignPayload,
  type StudioComponentSelection,
  type StudioVariantOption,
  type StudioVariantRecord,
} from "@/lib/studioApi";
import {
  CircularWireCanvas,
  type CustomerBeadSlot,
  type CustomerCharmSelection,
} from "@/components/studio-v2/CircularWireCanvas";
import { getVariantColorHex } from "@/lib/studio-v2/customerMaterials";
import { cn } from "@/lib/utils";
import { ArrowLeft, Check, ChevronDown, Gem, Loader2, Plus, RotateCcw, Ruler, ShoppingBag, Sparkles, X } from "lucide-react";

interface SlotSelection {
  materialId: string;
  /** variant id, or "__assortment__" for seller-assortment (no explicit variant) */
  variantId: string | null;
}

/**
 * One individually-customizable bead or spacer placement on the bracelet
 * strand. Every position keeps its own stable ID, exact variant and sequence
 * — placements are aggregated into variant quantities only for pricing and
 * inventory, never merged in the design state.
 */
interface BeadPlacement {
  id: string;
  /** construction method that permits this material */
  methodId: string;
  materialId: string;
  /** exact variant id, or null when assortment ("Any variant") */
  variantId: string | null;
  assortment: boolean;
}

/**
 * Optional add-on charm — unlike recipe charms (fixed at chain ends or the
 * designated spot), these have NO fixed position: they hang between beads,
 * can be dragged to any bead gap, swapped like beads, and each renders with
 * its own jump-ring bail. Capped by the design-level charm limit
 * (Admin -> Studio -> Design Limits, default 3, recipe charms included).
 */
interface CharmPlacement {
  id: string;
  methodId: string;
  materialId: string;
  variantId: string | null;
  assortment: boolean;
  /** index into the canvas between-bead spaces; null = auto position */
  betweenIndex: number | null;
}

const ASSORTMENT = "__assortment__";
const inr = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------
// In-category style/finish switching. The ten customer-facing configurations
// are addressed by design_code (MW-*/EL-*); toggles resolve to real records.
// ---------------------------------------------------------------------------

interface CategoryToggle {
  key: string;
  label: string;
}

interface BraceletCategory {
  /** design_code prefix: MW or EL */
  prefix: "MW" | "EL";
  subs: CategoryToggle[];
}

const BRACELET_CATEGORIES: BraceletCategory[] = [
  {
    prefix: "MW",
    subs: [
      { key: "NOHANG", label: "No Hanging" },
      { key: "SINGLE", label: "Single Hanging" },
      { key: "DOUBLE", label: "Double Hanging" },
    ],
  },
  {
    prefix: "EL",
    subs: [
      { key: "NOHANG", label: "No Hanging" },
      { key: "SINGLE", label: "Single Hanging" },
    ],
  },
];

const FINISH_TOGGLES: CategoryToggle[] = [
  { key: "SILVER", label: "Silver" },
  { key: "GOLD", label: "Gold" },
];

/** Parses "MW-NOHANG-GOLD" -> { prefix: "MW", sub: "NOHANG", finish: "GOLD" }. */
function parseDesignCode(code?: string | null) {
  const parts = (code ?? "").split("-");
  if (parts.length === 3 && (parts[0] === "MW" || parts[0] === "EL")) {
    return { prefix: parts[0] as "MW" | "EL", sub: parts[1], finish: parts[2] };
  }
  return null;
}

function categoryOfDesignCode(code?: string | null): string | null {
  const p = parseDesignCode(code);
  return p ? p.prefix : null;
}

function variantAttrs(v: { variantAttributes?: Record<string, any> }) {
  const attrs = v.variantAttributes ?? {};
  return Object.entries(attrs)
    .filter(([k]) => !/weight/i.test(k))
    .map(([k, val]) => `${k}: ${String(val)}`)
    .join(" · ");
}

// Material thumbnail: uploaded image when present, otherwise a soft
// colour swatch derived deterministically from the material name.
function MaterialThumb({
  mat,
  className = "w-9 h-9 rounded-lg",
}: {
  mat: { materialName?: string; imageUrl?: string | null };
  className?: string;
}) {
  if (mat.imageUrl) {
    return (
      <img
        src={mat.imageUrl}
        alt={mat.materialName ?? ""}
        className={`${className} object-cover shrink-0 border border-[#E6D8D0] dark:border-border`}
      />
    );
  }
  // No uploaded image — neutral brand placeholder (same warm palette as the
  // product catalogue placeholders) instead of a random colour gradient.
  const monogram = (mat.materialName ?? "?").split(/\s+/).filter(Boolean);
  const initials = monogram.length > 1
    ? (monogram[0][0] + monogram[1][0]).toUpperCase()
    : (mat.materialName ?? "?").slice(0, 2).toUpperCase();
  return (
    <span
      className={`${className} inline-flex items-center justify-center shrink-0 text-[9px] font-serif font-bold text-[#B76E79] bg-[#FAF9F6] dark:bg-[#1A1615] border border-[#B76E79]/30`}
      title={mat.materialName}
    >
      {initials}
    </span>
  );
}

// Tiny swatch for a variant chip: uploaded image, else colour-hex fallback.
function VariantDot({ variant }: { variant: { variantName?: string; variantSku?: string; variantAttributes?: Record<string, any>; imageUrl?: string | null } }) {
  if (variant.imageUrl) {
    return <img src={variant.imageUrl} alt="" className="w-4 h-4 rounded-full object-cover shrink-0" />;
  }
  const attrs = variant.variantAttributes ?? {};
  const color =
    attrs.color ?? attrs.colour ?? attrs.colorName ?? attrs.name ?? variant.variantName ?? variant.variantSku ?? null;
  const colorStr = typeof color === "string" ? color : "";
  if (/multicolou?r|multi[-\s]?colou?r/i.test(colorStr)) {
    return (
      <span
        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
        style={{ background: "conic-gradient(#F48FB1,#F9A825,#66BB6A,#42A5F5,#AB47BC,#F48FB1)" }}
      />
    );
  }
  const hex = getVariantColorHex(colorStr || null);
  return <span className="w-3 h-3 rounded-full shrink-0 border border-black/10" style={{ background: hex }} />;
}

// Variant chip visual: when the variant has its own uploaded image, show the
// actual variant picture large enough to inspect (the exact item being placed
// in the design). Falls back to the tiny VariantDot swatch otherwise.
function VariantThumb({ variant }: { variant: { variantName?: string; variantSku?: string; variantAttributes?: Record<string, any>; imageUrl?: string | null } }) {
  if (variant.imageUrl) {
    return (
      <img
        src={variant.imageUrl}
        alt=""
        className="w-9 h-9 rounded-lg object-contain bg-white dark:bg-[#1A1615] border border-[#E6D8D0] dark:border-border shrink-0"
      />
    );
  }
  return <VariantDot variant={variant} />;
}

export default function StudioDesignCustomize() {
  const { designId } = useParams<{ designId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [detail, setDetail] = useState<StudioBaseDesignDetail | null>(null);
  const [options, setOptions] = useState<StudioCustomizationOptions | null>(null);
  const [materialTypes, setMaterialTypes] = useState<
    Record<string, { code?: string; name: string }>
  >({});
  const [catalogMaterials, setCatalogMaterials] = useState<
    Record<string, { materialTypeId?: string; materialName?: string }>
  >({});
  const [extraVariants, setExtraVariants] = useState<Record<string, StudioVariantRecord[]>>({});
  const [zoomLevel, setZoomLevel] = useState(1);
  const [placements, setPlacements] = useState<BeadPlacement[]>([]);
  const [charmPlacements, setCharmPlacements] = useState<CharmPlacement[]>([]);
  // Customer wrist size (mm) — drives the recommended bead count and the
  // fit hint. Persisted with the draft like the rest of the design.
  const [wristMm, setWristMm] = useState(160);
  const [matFilter, setMatFilter] = useState<"all" | "beads" | "charms">("all");
  const [selectedBeadId, setSelectedBeadId] = useState<string | null>(null);
  // Material-type group key of the charm tapped on the canvas — drives the
  // same on-canvas detail card beads use.
  const [selectedCharmKey, setSelectedCharmKey] = useState<string | null>(null);
  const beadSeqRef = useRef(0);
  const charmSeqRef = useRef(0);
  const seededRef = useRef<string | null>(null);
  const requestedVariantsRef = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selections, setSelections] = useState<Record<string, SlotSelection>>({});
  // True once the user has customized anything (bead, variant, charm) —
  // drives the base-image ↔ live-canvas swap and draft persistence.
  const [dirty, setDirty] = useState(false);
  // Which material cards are expanded to reveal their variant chips —
  // keyed `${constructionMethodId}|${materialId}`.
  const [expandedMats, setExpandedMats] = useState<Record<string, boolean>>({});
  const [allDesigns, setAllDesigns] = useState<StudioBaseDesign[]>([]);
  const [studioCategories, setStudioCategories] = useState<StudioCategory[]>([]);
  // Tracks the studio category / family of the currently loaded design so
  // in-category switches preserve bead placements and material selections.
  const categoryRef = useRef<string | null>(null);
  const [quote, setQuote] = useState<StudioPriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const quoteSeq = useRef(0);

  // ---- Load design + options ----
  useEffect(() => {
    if (!designId) return;
    let cancelled = false;
    setLoading(true);
    requestedVariantsRef.current.clear();
    Promise.all([
      studioApi.getBaseDesign(designId),
      studioApi.getCustomizationOptions(designId),
      studioApi.listMaterialTypes().catch(() => [] as Array<{ id: string; typeCode?: string; typeName?: string }>),
      studioApi.listMaterials().catch(() => [] as any[]),
      studioApi.listBaseDesigns().catch(() => [] as StudioBaseDesign[]),
      studioApi.listCategories().catch(() => [] as StudioCategory[]),
    ])
      .then(([d, o, types, mats, designs, cats]) => {
        if (cancelled) return;
        setDetail(d);
        setOptions(o);
        setAllDesigns(Array.isArray(designs) ? designs : []);
        setStudioCategories(Array.isArray(cats) ? cats : []);
        // Same product category (MW↔MW, EL↔EL, or any categoryId): keep the
        // customer's bead placements and material selections. Different category
        // (or first load): start clean.
        const newCategory =
          d.design.categoryId ?? categoryOfDesignCode(o.designCode ?? d.design.designCode);
        if (newCategory !== null && newCategory === categoryRef.current) {
          // Switching within the same category preserves bead placements and
          // remaps each placement's methodId to the new design's active slot.
          const validSlotIds = new Set(o.slots.map((s) => s.constructionMethodId));
          const slotForMat = new Map<string, string>();
          for (const s of o.slots) {
            for (const m of s.materials) {
              if (!slotForMat.has(m.materialId)) slotForMat.set(m.materialId, s.constructionMethodId);
            }
          }
          const fallbackSlot = o.slots[0]?.constructionMethodId;
          const remapMethod = (mid: string, matId: string) =>
            validSlotIds.has(mid) ? mid : (slotForMat.get(matId) ?? fallbackSlot ?? mid);

          setPlacements((prev) =>
            prev.map((p) => ({ ...p, methodId: remapMethod(p.methodId, p.materialId) }))
          );
          setCharmPlacements((prev) =>
            prev.map((p) => ({ ...p, methodId: remapMethod(p.methodId, p.materialId) }))
          );
          setSelections((prev) => {
            const next: Record<string, SlotSelection> = {};
            for (const [k, sel] of Object.entries(prev)) {
              const idx = k.indexOf("|");
              if (idx > 0) {
                const oldMid = k.slice(0, idx);
                const rest = k.slice(idx + 1);
                const newMid = remapMethod(oldMid, sel.materialId);
                next[`${newMid}|${rest}`] = sel;
              } else {
                next[k] = sel;
              }
            }
            return next;
          });
          // Prevent the required-bead seeder from wiping preserved placements.
          seededRef.current = designId;
        } else {
          setPlacements([]);
          setCharmPlacements([]);
          setSelectedBeadId(null);
          setSelectedCharmKey(null);
          seededRef.current = null;
          beadSeqRef.current = 0;
          charmSeqRef.current = 0;
          setSelections({});
          setDirty(false);
        }
        categoryRef.current = newCategory;
        const map: Record<string, { code?: string; name: string }> = {};
        for (const t of types ?? [])
          map[t.id] = { code: t.typeCode, name: t.typeName || t.typeCode || "Options" };
        setMaterialTypes(map);
        const cat: Record<string, { materialTypeId?: string; materialName?: string }> = {};
        for (const m of mats ?? [])
          cat[m.id] = { materialTypeId: m.materialTypeId, materialName: m.materialName };
        setCatalogMaterials(cat);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(formatApiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [designId]);

  // ---- Group permitted materials within each slot by material type so a
  // customer can pick one material per type (e.g. beads AND charm AND
  // spacers) instead of only one material per construction method.
  const groupKey = (slotMethodId: string, mat: StudioCustomizationMaterial) =>
    `${slotMethodId}:${mat.materialTypeId || mat.materialId}`;

  const groupedSlots = useMemo(() => {
    if (!options) return [];
    return options.slots.map((slot) => {
      const groups = new Map<string, { typeId: string; label: string; materials: StudioCustomizationMaterial[] }>();
      for (const mat of slot.materials) {
        const typeId = mat.materialTypeId || mat.materialId;
        if (!groups.has(typeId)) {
          groups.set(typeId, {
            typeId,
            label: materialTypes[typeId]?.name ?? "Options",
            materials: [],
          });
        }
        groups.get(typeId)!.materials.push(mat);
      }
      return { slot, groups: [...groups.values()] };
    });
  }, [options, materialTypes]);

  // ---- Material-type classification helpers (must be declared before the
  // choices memo — they run during render). ----
  const typeKeyOfMaterial = (mat?: { materialTypeId?: string } | null) => {
    const info = mat?.materialTypeId ? materialTypes[mat.materialTypeId] : undefined;
    return `${info?.code ?? ""} ${info?.name ?? ""}`.toLowerCase();
  };
  const isCharmKind = (key: string) => /charm|pendant|drop|motif/.test(key);
  const isBeadKind = (key: string) =>
    !isCharmKind(key) &&
    /bead|crystal|gem|pearl|spacer|stone|shell|coin|letter|disc/.test(key);
  const isClaspKind = (key: string) => /clasp|lobster|toggle|magnet|safety|box/i.test(key);

  // ---- Design-level bead/charm limits. Resolved server-side per scope
  // (design -> style -> family -> defaults) from Admin -> Studio -> Design
  // Limits — delivered on the customization-options payload. Replaces the
  // old per-variant min_count/max_count aggregation. ----
  const designLimits = options?.limits ?? null;
  const BEAD_MIN = designLimits?.minBeads ?? 18;
  const BEAD_MAX = designLimits?.maxBeads ?? 30;
  const CHARM_MAX_TOTAL = Math.max(1, designLimits?.maxCharms ?? 3);

  // ---- All / Beads / Charms filter for the customization options panel.
  // Filtering is display-only — selections, pricing and canvas are untouched.
  const displayGroupedSlots = useMemo(() => {
    if (matFilter === "all") return groupedSlots;
    return groupedSlots
      .map(({ slot, groups }) => ({
        slot,
        groups: groups
          .map((g) => {
            const tk = typeKeyOfMaterial(g.materials[0]);
            const want = matFilter === "charms" ? isCharmKind(tk) : isBeadKind(tk);
            return want ? { ...g, materials: g.materials } : null;
          })
          .filter((g): g is NonNullable<typeof g> => g != null),
      }))
      .filter(({ groups }) => groups.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedSlots, matFilter, materialTypes]);

  // ---- Build price-quote choices: non-bead selections + aggregated bead
  // placements (identical variants collapse into quantity lines for pricing
  // and inventory; the design keeps every individual placement). ----
  const choices = useMemo(() => {
    if (!options) return [];
    const out: Array<{
      constructionMethodId: string;
      materialId: string;
      variantId?: string;
      quantity?: number;
      unitId?: string;
    }> = [];

    const validSlotIds = new Set(options.slots.map((s) => s.constructionMethodId));
    const slotByMatId = new Map<string, string>();
    for (const s of options.slots) {
      for (const m of s.materials) {
        if (!slotByMatId.has(m.materialId)) slotByMatId.set(m.materialId, s.constructionMethodId);
      }
    }
    const resolveMethodId = (methodId: string, materialId: string) =>
      validSlotIds.has(methodId)
        ? methodId
        : (slotByMatId.get(materialId) ?? options.slots[0]?.constructionMethodId ?? methodId);

    const findMat = (id: string) => {
      for (const { groups } of groupedSlots)
        for (const g of groups) {
          const m = g.materials.find((x) => x.materialId === id);
          if (m) return m;
        }
      return undefined;
    };

    for (const { slot, groups } of groupedSlots) {
      for (const group of groups) {
        // Bead/spacer materials are customized per-placement, and charm
        // materials per optional charm placement — neither uses group
        // selections.
        const gk = typeKeyOfMaterial(group.materials[0]);
        if (isBeadKind(gk) || isCharmKind(gk)) continue;
        const key = groupKey(slot.constructionMethodId, group.materials[0]);
        const sel = selections[key];
        if (!sel) continue;
        const material = group.materials.find((m) => m.materialId === sel.materialId);
        if (!material) continue;
        out.push({
          constructionMethodId: slot.constructionMethodId,
          materialId: sel.materialId,
          variantId: sel.variantId === ASSORTMENT ? undefined : (sel.variantId ?? undefined),
          quantity: material.requiredQuantity > 0 ? material.requiredQuantity : 1,
          unitId: material.unitId || material.baseUnitId,
        });
      }
    }

    // Aggregate individual bead placements by method+material+variant.
    const agg = new Map<
      string,
      { methodId: string; materialId: string; variantId: string | null; assortment: boolean; qty: number }
    >();
    for (const p of placements) {
      const k = `${p.methodId}|${p.materialId}|${p.variantId ?? "ANY"}`;
      const cur = agg.get(k) ?? {
        methodId: p.methodId,
        materialId: p.materialId,
        variantId: p.variantId,
        assortment: p.assortment,
        qty: 0,
      };
      cur.qty += 1;
      agg.set(k, cur);
    }
    for (const a of agg.values()) {
      const mat = findMat(a.materialId);
      out.push({
        constructionMethodId: resolveMethodId(a.methodId, a.materialId),
        materialId: a.materialId,
        variantId: a.assortment ? undefined : (a.variantId ?? undefined),
        quantity: a.qty,
        unitId: mat?.unitId || mat?.baseUnitId,
      });
    }

    // Optional add-on charms — one priced unit per placement.
    const cAgg = new Map<
      string,
      { methodId: string; materialId: string; variantId: string | null; assortment: boolean; qty: number }
    >();
    for (const p of charmPlacements) {
      const k = `${p.methodId}|${p.materialId}|${p.variantId ?? "ANY"}`;
      const cur = cAgg.get(k) ?? {
        methodId: p.methodId,
        materialId: p.materialId,
        variantId: p.variantId,
        assortment: p.assortment,
        qty: 0,
      };
      cur.qty += 1;
      cAgg.set(k, cur);
    }
    for (const a of cAgg.values()) {
      const mat = findMat(a.materialId);
      out.push({
        constructionMethodId: resolveMethodId(a.methodId, a.materialId),
        materialId: a.materialId,
        variantId: a.assortment ? undefined : (a.variantId ?? undefined),
        quantity: a.qty,
        unitId: mat?.unitId || mat?.baseUnitId,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, groupedSlots, selections, placements, charmPlacements, materialTypes]);

  // ---- Debounced price quote ----
  useEffect(() => {
    if (!designId || !options) return;
    const seq = ++quoteSeq.current;
    setQuoteLoading(true);
    setQuoteError(null);
    const delayMs = quote && quote.baseDesignId === designId ? 180 : 0;
    const t = setTimeout(() => {
      studioApi
        .priceQuote({ baseDesignId: designId, quantity: 1, choices })
        .then((q) => {
          if (quoteSeq.current === seq) setQuote(q);
        })
        .catch((err) => {
          if (quoteSeq.current === seq) {
            setQuote(null);
            setQuoteError(formatApiErrorMessage(err));
          }
        })
        .finally(() => {
          if (quoteSeq.current === seq) setQuoteLoading(false);
        });
    }, delayMs);
    return () => clearTimeout(t);
  }, [designId, options, choices]);

  // ---- Visualizer data ----
  const materialById = useMemo(() => {
    const map = new Map<string, StudioCustomizationMaterial>();
    for (const slot of options?.slots ?? [])
      for (const m of slot.materials) map.set(m.materialId, m);
    return map;
  }, [options]);

  // design_code -> record, for in-category style/finish switching.
  const designsByCode = useMemo(() => {
    const map = new Map<string, { id: string; isActive?: boolean }>();
    for (const d of allDesigns) map.set(d.designCode, d);
    return map;
  }, [allDesigns]);

  const findVariant = (
    materialId: string,
    variantId: string
  ): StudioVariantOption | StudioVariantRecord | undefined => {
    const fromOptions = materialById.get(materialId)?.variants.find(
      (v) => v.id === variantId
    );
    if (fromOptions) return fromOptions;
    return extraVariants[materialId]?.find((v) => v.id === variantId);
  };

  const pickAttr = (attrs: Record<string, any>, keys: string[]) => {
    if (!attrs) return undefined;
    const lower = new Map(Object.keys(attrs).map((k) => [k.toLowerCase(), k]));
    for (const k of keys) {
      const real = lower.get(k);
      if (real && attrs[real] != null && attrs[real] !== "") return String(attrs[real]);
    }
    return undefined;
  };

  interface ComponentVisual {
    typeKey: string;
    source: string;
    constructionMethodId: string;
    materialId: string;
    variantId: string | null;
    assortment: boolean;
    color?: string;
    finish?: string;
    sizeLabel?: string;
    colorHex: string;
    isCrackle: boolean;
    materialName: string;
    variantSku?: string | null;
    variantName?: string | null;
    imageUrl?: string | null;
    price: number;
    quantity: number;
  }

  // Local component list for canvas rendering — the fixed recipe BOM
  // (detail.components) plus the customer's current customization choices.
  // Deliberately independent of the price quote: the bracelet repaints
  // instantly on every edit and `quote` only drives the price panel.
  const visualComponents = useMemo<ComponentVisual[]>(() => {
    const out: ComponentVisual[] = [];
    const resolveOne = (c: {
      constructionMethodId: string;
      materialId: string;
      variantId: string | null;
      assortment: boolean;
      eligibleVariantIds?: string[];
      quantity: number;
      source: string;
      positionOrder?: number;
      materialName?: string | null;
      variantName?: string | null;
      variantSku?: string | null;
      lineTotal?: number;
    }) => {
      const mat = materialById.get(c.materialId);
      const catTypeId = mat?.materialTypeId ?? catalogMaterials[c.materialId]?.materialTypeId;
      const typeInfo = catTypeId ? materialTypes[catTypeId] : undefined;
      const typeKey = `${typeInfo?.code ?? ""} ${typeInfo?.name ?? ""}`.toLowerCase();

      let attrs: Record<string, any> = {};
      let variantSku = c.variantSku ?? null;
      let variantName = c.variantName ?? null;
      let variantImageUrl: string | null = null;
      const tryVariant = (vid?: string | null) => {
        if (!vid) return;
        const v = findVariant(c.materialId, vid);
        if (v) {
          attrs = v.variantAttributes ?? {};
          variantSku = v.variantSku ?? variantSku;
          variantName = v.variantName ?? variantName;
          variantImageUrl = (v as { imageUrl?: string | null }).imageUrl ?? variantImageUrl;
        }
      };
      if (c.variantId) tryVariant(c.variantId);
      else
        tryVariant(
          c.eligibleVariantIds?.[0] ??
            mat?.variants?.[0]?.id ??
            extraVariants[c.materialId]?.[0]?.id
        );

      const color = pickAttr(attrs, ["color", "colour", "gemstone", "stone"]);
      const finish = pickAttr(attrs, ["finish", "metalfinish"]);
      const sizeLabel =
        pickAttr(attrs, ["size", "diameter", "diameterMm", "sizeLabel", "sizeMm"]) ??
        (isBeadKind(typeKey) ? "8mm" : null);
      const colorHex = getVariantColorHex(color, finish);
      const isCrackle = /crackle/i.test(
        `${color ?? ""} ${finish ?? ""} ${variantName ?? ""} ${mat?.materialName ?? ""}`
      );

      out.push({
        typeKey,
        source: c.source,
        constructionMethodId: c.constructionMethodId,
        materialId: c.materialId,
        variantId: c.variantId,
        assortment: c.assortment,
        color,
        finish,
        sizeLabel,
        colorHex,
        isCrackle,
        materialName:
          mat?.materialName ?? catalogMaterials[c.materialId]?.materialName ?? c.materialName ?? "Material",
        variantSku,
        variantName,
        // Variant's own photo only (exact variantId) — assortment recipe
        // components keep the procedural bead rendering.
        imageUrl: c.variantId ? variantImageUrl : null,
        price: c.lineTotal ?? 0,
        quantity: Math.max(1, Math.round(c.quantity || 1)),
      });
    };

    // variantId -> materialId fallback for recipe components whose joined
    // materialId is missing (e.g. stale cached payloads).
    const variantMaterial = new Map<string, string>();
    for (const slot of options?.slots ?? [])
      for (const m of slot.materials)
        for (const v of m.variants ?? []) variantMaterial.set(v.id, m.materialId);
    for (const [mid, vs] of Object.entries(extraVariants))
      for (const v of vs ?? []) variantMaterial.set(v.id, mid);

    for (const comp of detail?.components ?? []) {
      const materialId = comp.materialId ?? variantMaterial.get(comp.variantId) ?? null;
      if (!materialId) continue;
      resolveOne({
        constructionMethodId: comp.constructionMethodId,
        materialId,
        variantId: comp.variantId,
        assortment: false,
        quantity: comp.requiredQuantity,
        source: "base_recipe",
        positionOrder: comp.positionOrder,
      });
    }
    for (const ch of choices) {
      resolveOne({
        constructionMethodId: ch.constructionMethodId,
        materialId: ch.materialId,
        variantId: ch.variantId ?? null,
        assortment: !ch.variantId,
        quantity: ch.quantity ?? 1,
        source: "customization",
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, choices, materialById, extraVariants, materialTypes, catalogMaterials, options]);

  // Fetch variants for recipe materials that are not part of the
  // customization options (their attributes drive bead colors).
  useEffect(() => {
    const missing = new Set<string>();
    for (const c of visualComponents) {
      if (requestedVariantsRef.current.has(c.materialId)) continue;
      const known =
        (materialById.get(c.materialId)?.variants?.length ?? 0) > 0 ||
        (extraVariants[c.materialId]?.length ?? 0) > 0;
      if (!known) missing.add(c.materialId);
    }
    if (missing.size === 0) return;
    for (const id of missing) requestedVariantsRef.current.add(id);
    let cancelled = false;
    Promise.all(
      [...missing].map((id) =>
        studioApi
          .getMaterialVariants(id)
          .then((vs) => [id, vs] as const)
          .catch(() => [id, [] as StudioVariantRecord[]] as const)
      )
    ).then((entries) => {
      if (cancelled) return;
      setExtraVariants((prev) => {
        const next = { ...prev };
        for (const [id, vs] of entries) next[id] = vs;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualComponents, materialById]);

  // Rendered counts of the FIXED recipe construction — bead strand budget and
  // charm cap both include these, so customer additions stay within limits.
  const recipeTotals = useMemo(() => {
    let beads = 0;
    let charms = 0;
    // Optional add-on charms are priced as customization components too —
    // skip them here (they're counted via charmPlacements.length) so the
    // bracelet-wide charm cap isn't double-counted.
    const optRemaining = new Map<string, number>();
    for (const cp of charmPlacements) {
      const sig = `${cp.methodId}|${cp.materialId}|${cp.variantId ?? "ANY"}`;
      optRemaining.set(sig, (optRemaining.get(sig) ?? 0) + 1);
    }
    for (const v of visualComponents) {
      if (isBeadKind(v.typeKey) && v.source === "base_recipe")
        beads += Math.min(v.quantity, 40);
      else if (isCharmKind(v.typeKey)) {
        const sig = `${v.constructionMethodId}|${v.materialId}|${v.variantId ?? "ANY"}`;
        const skip = Math.min(v.quantity, optRemaining.get(sig) ?? 0);
        optRemaining.set(sig, (optRemaining.get(sig) ?? 0) - skip);
        charms += Math.min(Math.max(0, v.quantity - skip), 3);
      }
    }
    return { beads, charms };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualComponents, charmPlacements]);

  const totalBeads = recipeTotals.beads + placements.length;
  // Recipe charms already occupy slots in the bracelet-wide charm cap.
  const optionalCharmSlots = Math.max(0, CHARM_MAX_TOTAL - recipeTotals.charms);
  const maxBeadPlacements = Math.max(0, BEAD_MAX - recipeTotals.beads);

  // When the resolved design limits tighten — e.g. switching from a design
  // allowing 5 charms to one allowing 3 — drop the most recently added
  // placements so the design never exceeds its caps.
  useEffect(() => {
    if (charmPlacements.length > optionalCharmSlots) {
      setCharmPlacements((prev) => prev.slice(0, optionalCharmSlots));
      setDirty(true);
      toast({
        title: "Charm limit updated",
        description: `This design allows ${CHARM_MAX_TOTAL} charm${CHARM_MAX_TOTAL === 1 ? "" : "s"} — extra charms were removed.`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charmPlacements.length, optionalCharmSlots]);

  useEffect(() => {
    if (placements.length > maxBeadPlacements) {
      setPlacements((prev) => prev.slice(0, maxBeadPlacements));
      setDirty(true);
      toast({
        title: "Bead limit updated",
        description: `This design holds a maximum of ${BEAD_MAX} beads — extra beads were removed.`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placements.length, maxBeadPlacements]);

  // Visual attributes for one optional charm placement (mirrors
  // placementVisual but also resolves the charm image for the canvas).
  const charmPlacementVisual = (cp: CharmPlacement) => {
    const base = placementVisual(cp);
    const mat = materialById.get(cp.materialId);
    const v = cp.variantId
      ? findVariant(cp.materialId, cp.variantId)
      : (mat?.variants?.[0] ?? extraVariants[cp.materialId]?.[0]);
    // Only the exact chosen variant's own photo — variants without an
    // upload (and assortment placements) keep the keyword-matched SVG
    // charm motifs. Material photos never override a variant's motif.
    const imageUrl = cp.variantId
      ? ((v as { imageUrl?: string | null } | undefined)?.imageUrl ?? null)
      : null;
    const price = (mat?.baseSellingRate ?? 0) + ((v as { sellingRateModifier?: number } | undefined)?.sellingRateModifier ?? 0);
    return { ...base, imageUrl, price };
  };

  // Builds the seeded placements for REQUIRED (non-optional) bead/spacer
  // materials — part of the fixed base construction, editable individually.
  const buildSeedPlacements = (): BeadPlacement[] => {
    const seeds: BeadPlacement[] = [];
    if (!options) return seeds;
    for (const slot of options.slots) {
      for (const mat of slot.materials) {
        if (!isBeadKind(typeKeyOfMaterial(mat))) continue;
        if (mat.isOptional || !(mat.requiredQuantity > 0)) continue;
        const count = Math.min(Math.round(mat.requiredQuantity), 72);
        const assortment = mat.selectionPolicy === "seller_random" || mat.variants.length > 1;
        for (let i = 0; i < count; i++) {
          seeds.push({
            id: `bp-${beadSeqRef.current++}`,
            methodId: slot.constructionMethodId,
            materialId: mat.materialId,
            variantId: assortment ? null : (mat.variants[0]?.id ?? null),
            assortment,
          });
        }
      }
    }
    return seeds;
  };

  const draftKey = () => `studio-draft-${categoryRef.current ?? designId}`;

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey());
    } catch {}
  };

  // Seed placements — or restore a saved draft for this bracelet family.
  useEffect(() => {
    if (!options || !designId || seededRef.current === designId) return;
    seededRef.current = designId;

    // Draft restore: a previous visit saved bead placements + material
    // selections under the family key (MW / EL). Validate material ids
    // against the currently permitted options before applying.
    try {
      const raw = localStorage.getItem(draftKey());
      if (raw) {
        const draft = JSON.parse(raw);
        const validMatIds = new Set<string>();
        const validSlotIds = new Set<string>();
        const slotByMat = new Map<string, string>();
        for (const s of options.slots) {
          validSlotIds.add(s.constructionMethodId);
          for (const m of s.materials) {
            validMatIds.add(m.materialId);
            if (!slotByMat.has(m.materialId)) slotByMat.set(m.materialId, s.constructionMethodId);
          }
        }
        const fallbackSlot = options.slots[0]?.constructionMethodId;
        const fixMethod = (mid: string, matId: string) =>
          validSlotIds.has(mid) ? mid : (slotByMat.get(matId) ?? fallbackSlot ?? mid);

        const dPlacements = (draft.placements ?? [])
          .filter((p: BeadPlacement) => validMatIds.has(p.materialId))
          .map((p: BeadPlacement) => ({ ...p, methodId: fixMethod(p.methodId, p.materialId) }));
        const dCharms = (draft.charmPlacements ?? [])
          .filter((p: CharmPlacement) => validMatIds.has(p.materialId))
          .map((p: CharmPlacement) => ({ ...p, methodId: fixMethod(p.methodId, p.materialId) }));
        const dSelections: Record<string, SlotSelection> = {};
        for (const [k, v] of Object.entries(draft.selections ?? {})) {
          const sel = v as SlotSelection;
          if (validMatIds.has(sel.materialId)) {
            const sep = k.indexOf("|");
            const nextKey =
              sep > 0 ? `${fixMethod(k.slice(0, sep), sel.materialId)}|${k.slice(sep + 1)}` : k;
            dSelections[nextKey] = sel;
          }
        }
        if (dPlacements.length > 0 || dCharms.length > 0 || Object.keys(dSelections).length > 0) {
          setPlacements(dPlacements);
          setCharmPlacements(dCharms);
          if (typeof draft.wristMm === "number" && draft.wristMm >= 100 && draft.wristMm <= 260)
            setWristMm(draft.wristMm);
          setSelections(dSelections);
          setSelectedBeadId(null);
          setDirty(true);
          // Keep generated bead ids unique after restored placements.
          for (const p of dPlacements) {
            const n = parseInt(p.id.split("-")[1] ?? "0", 10);
            if (!Number.isNaN(n) && n >= beadSeqRef.current) beadSeqRef.current = n + 1;
          }
          for (const p of dCharms) {
            const n = parseInt(p.id.split("-")[1] ?? "0", 10);
            if (!Number.isNaN(n) && n >= charmSeqRef.current) charmSeqRef.current = n + 1;
          }
          toast({
            title: "Draft restored",
            description: "Your previous design was loaded — use Reset to start over.",
          });
          return;
        }
      }
    } catch {
      // Corrupt draft — fall through to fresh seeding.
    }

    const seeds = buildSeedPlacements();
    if (seeds.length > 0) setPlacements(seeds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, designId, materialTypes]);

  // Persist the in-progress design as a draft whenever the user customizes.
  useEffect(() => {
    if (!designId || !options) return;
    if (!dirty) return;
    try {
      localStorage.setItem(
        draftKey(),
        JSON.stringify({ placements, charmPlacements, selections, wristMm, savedAt: Date.now() })
      );
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placements, charmPlacements, selections, wristMm, dirty, designId, options]);

  // Tap anywhere outside the on-canvas variant card (options panel, empty
  // canvas, page background) dismisses it — interactive canvas elements
  // (beads, charms, drag handles) are excluded so they keep their own
  // behaviour. Declared before the early returns to keep hook order stable.
  const canvasCardRef = useRef<HTMLDivElement | null>(null);
  const canvasCardOpen = Boolean(selectedBeadId) || Boolean(selectedCharmKey);
  useEffect(() => {
    if (!canvasCardOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t) return;
      if (canvasCardRef.current?.contains(t)) return;
      if (t.closest?.(".cursor-pointer, .cursor-grab")) return;
      setSelectedBeadId(null);
      setSelectedCharmKey(null);
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [canvasCardOpen]);

  // Admin assembly config from the primary construction method (falls back to
  // the first method that defines one). Drives layout, closure and finish.
  const assemblyConfig = useMemo<Record<string, any>>(() => {
    const slots = options?.slots ?? [];
    const withConfig = slots.filter((s) => s.assemblyConfig && Object.keys(s.assemblyConfig).length > 0);
    const chosen = withConfig.find((s) => s.isPrimaryMethod) ?? withConfig[0];
    const slotCfg = (chosen?.assemblyConfig as Record<string, any>) ?? {};
    // Design-level config (where the admin node-graph editor saves
    // assemblyStructure) takes precedence over method-level defaults.
    const designCfg = (options?.assemblyConfig as Record<string, any>) ?? {};
    return { ...slotCfg, ...designCfg };
  }, [options]);

  const primaryMethodCode = useMemo(() => {
    const slots = options?.slots ?? [];
    return (slots.find((s) => s.isPrimaryMethod) ?? slots[0])?.methodCode ?? "";
  }, [options]);

  const canvasLayout: "memory_wire" | "closed_loop" = useMemo(() => {
    const explicit = String(assemblyConfig.layoutType ?? "").toLowerCase();
    if (explicit === "closed_loop" || explicit === "elastic" || explicit === "loop")
      return "closed_loop";
    if (explicit === "memory_wire" || explicit === "memory-wire" || explicit === "arc")
      return "memory_wire";
    // Heuristic fallback for methods without saved config yet.
    return /elastic|thread|cord|stretch|knit|wireless/i.test(primaryMethodCode) &&
      !/memory/i.test(primaryMethodCode)
      ? "closed_loop"
      : "memory_wire";
  }, [assemblyConfig, primaryMethodCode]);

  // Resolve the visual attributes for one bead placement (exact variant, or
  // first variant as the representative for assortment placements).
  const placementVisual = (p: BeadPlacement) => {
    const mat = materialById.get(p.materialId);
    const catTypeId = mat?.materialTypeId ?? catalogMaterials[p.materialId]?.materialTypeId;
    const typeInfo = catTypeId ? materialTypes[catTypeId] : undefined;
    const typeKey = `${typeInfo?.code ?? ""} ${typeInfo?.name ?? ""}`.toLowerCase();

    let attrs: Record<string, any> = {};
    let variantSku: string | null = null;
    let variantName: string | null = null;
    let variantImageUrl: string | null = null;
    const tryVariant = (vid?: string | null) => {
      if (!vid) return;
      const v = findVariant(p.materialId, vid);
      if (v) {
        attrs = v.variantAttributes ?? {};
        variantSku = v.variantSku ?? null;
        variantName = v.variantName ?? null;
        variantImageUrl = (v as { imageUrl?: string | null }).imageUrl ?? null;
      }
    };
    if (p.variantId) tryVariant(p.variantId);
    else tryVariant(mat?.variants?.[0]?.id);

    const color = pickAttr(attrs, ["color", "colour", "gemstone", "stone"]);
    // Variant finish attribute wins; fall back to the material-level finish
    // tag so per-charm jump rings match the charm's own finish.
    const finish = pickAttr(attrs, ["finish", "metalfinish"]) ?? mat?.finish ?? null;
    const sizeLabel =
      pickAttr(attrs, ["size", "diameter", "diameterMm", "sizeLabel", "sizeMm"]) ??
      (isBeadKind(typeKey) ? "8mm" : null);
    return {
      typeKey,
      materialName: mat?.materialName ?? "Bead",
      variantSku,
      variantName,
      color,
      finish,
      sizeLabel,
      colorHex: getVariantColorHex(color, finish),
      isCrackle: /crackle/i.test(
        `${color ?? ""} ${finish ?? ""} ${variantName ?? ""} ${mat?.materialName ?? ""}`
      ),
      // Only the exact chosen variant's own photo renders on the canvas —
      // assortment placements and variants without an upload keep the old
      // procedural/keyword-matched rendering. Material photos never
      // override a variant's motif on the bracelet.
      imageUrl: p.variantId ? variantImageUrl : null,
    };
  };

  const canvasModel = useMemo(() => {
    interface StrandEntry {
      key: string;
      /** stable placement id for customer beads; undefined for fixed recipe beads */
      placementId?: string;
      fixed: boolean;
      materialId: string;
      variantId: string | null;
      assortment: boolean;
      slot: CustomerBeadSlot;
    }
    const strand: StrandEntry[] = [];
    const charms: CustomerCharmSelection[] = [];
    // Rendered charm id -> customization group key, so tapping a charm on
    // the canvas opens the same detail card as tapping a bead.
    const charmMeta: Record<string, { key: string }> = {};
    let charmSeq = 0;
    let claspCount = 0;
    let jumpRingCount = 0;
    let chainCount = 0;
    let sawGold = false;
    let seq = 0;
    // Optional add-on charms arrive as priced components too — consume their
    // quantities here so they don't render twice (they render from
    // `charmPlacements` below at their chosen between-bead positions).
    const optCharmRemaining = new Map<string, number>();
    for (const cp of charmPlacements) {
      const sig = `${cp.methodId}|${cp.materialId}|${cp.variantId ?? "ANY"}`;
      optCharmRemaining.set(sig, (optCharmRemaining.get(sig) ?? 0) + 1);
    }
    // Per-role finish resolved from each BOM component's actual variant
    // attributes — replaces the old global metalFinish recolouring.
    const roleFinish: Record<string, string | null> = {};
    const finishTokenFor = (v: ComponentVisual, l: string, t: string): string | null => {
      // Strand filaments (elastic cord, thread, nylon) are never metallic.
      // Memory wire is a "wire"-type material and stays metallic.
      if (t.includes("cord") || /elastic|cord|thread|nylon/.test(l))
        return "transparent";
      const f = (v.finish ?? "").toLowerCase();
      if (/gold|brass/.test(f)) return "gold";
      if (/silver|white|platinum/.test(f)) return "silver";
      if (/transparent|clear/.test(f)) return "transparent";
      if (/gold|brass/.test(l)) return "gold";
      if (/silver/.test(l)) return "silver";
      return null;
    };

    for (const v of visualComponents) {
      const t = v.typeKey;
      const qty = v.quantity;
      if (/gold/i.test(`${v.color ?? ""} ${v.finish ?? ""} ${v.materialName} ${v.variantName ?? ""}`))
        sawGold = true;

      if (isCharmKind(t)) {
        const optSig = `${v.constructionMethodId}|${v.materialId}|${v.variantId ?? "ANY"}`;
        const optSkip = Math.min(qty, optCharmRemaining.get(optSig) ?? 0);
        optCharmRemaining.set(optSig, (optCharmRemaining.get(optSig) ?? 0) - optSkip);
        const renderQty = Math.max(0, qty - optSkip);
        const cmat = materialById.get(v.materialId);
        const cTypeId = cmat?.materialTypeId || v.materialId;
        const cKey = `${v.constructionMethodId}:${cTypeId}`;
        for (let i = 0; i < Math.min(renderQty, 3); i++) {
          const cid = `charm-${v.materialId}-${charmSeq++}`;
          charms.push({
            id: cid,
            materialId: v.materialName,
            materialName: v.materialName,
            variantSku: v.variantSku ?? "",
            name: v.variantName ?? v.materialName,
            color: v.color,
            finish: v.finish,
            price: v.price,
            imageUrl: v.imageUrl ?? undefined,
          });
          charmMeta[cid] = { key: cKey };
        }
      } else if (isBeadKind(t)) {
        // Only FIXED recipe beads render from components. Bead-type
        // customization components are the aggregated placement lines — they
        // are rendered individually from `placements` below.
        if (v.source === "base_recipe") {
          const count = Math.min(qty, 40);
          for (let i = 0; i < count; i++) {
            strand.push({
              key: `recipe-bead-${seq++}`,
              fixed: true,
              materialId: v.materialId,
              variantId: v.variantId,
              assortment: v.assortment,
              slot: {
                index: strand.length,
                variantSku: v.variantSku ?? undefined,
                materialName: v.materialName,
                color: v.color,
                finish: v.finish,
                sizeLabel: v.sizeLabel,
                colorHex: v.colorHex,
                isCrackle: v.isCrackle,
                imageUrl: v.imageUrl ?? undefined,
              },
            });
          }
        }
      } else {
        const label = `${v.materialName} ${v.variantName ?? ""} ${v.variantSku ?? ""}`;
        const l = label.toLowerCase();
        if (isClaspKind(t) || isClaspKind(label)) claspCount += qty;
        if (/jump|ring/i.test(label)) jumpRingCount += qty;
        if (/chain|extension/i.test(label)) chainCount += qty;

        // Map the component onto a renderer role and record its variant finish.
        const role = isClaspKind(l)
          ? "clasp"
          : /jump|ring/.test(l)
            ? "jumpRing"
            : /chain|extension/.test(l) || t.includes("chain")
              ? "chain"
              : /connector|end ?loop|loop ?end/.test(l)
                ? "connector"
                : t.includes("wire") || t.includes("cord") || /memory ?wire|elastic|cord|thread|nylon/.test(l)
                  ? "wire"
                  : null;
        if (role && roleFinish[role] === undefined)
          roleFinish[role] = finishTokenFor(v, l, t);
      }
    }

    // Individual customer placements — each keeps its own variant/identity.
    const recipeCount = strand.length;
    for (const p of placements.slice(0, Math.max(0, 72 - recipeCount))) {
      const pv = placementVisual(p);
      strand.push({
        key: `pl-${p.id}`,
        placementId: p.id,
        fixed: false,
        materialId: p.materialId,
        variantId: p.variantId,
        assortment: p.assortment,
        slot: {
          index: strand.length,
          variantSku: pv.variantSku ?? undefined,
          materialName: pv.materialName,
          color: pv.color,
          finish: pv.finish,
          sizeLabel: pv.sizeLabel,
          colorHex: pv.colorHex,
          isCrackle: pv.isCrackle,
          imageUrl: pv.imageUrl ?? undefined,
        },
      });
    }

    // Closure config drives how many BASE charm slots the design has —
    // computed before the charm loop so placements can be split into
    // base-positioned charms vs free optional add-ons.
    const configuredClosure = String(assemblyConfig.closureConfig ?? "");
    const closureConfig: "double_chain" | "single_chain" | "no_hanging" =
      configuredClosure === "double_chain" || configuredClosure === "single_chain" || configuredClosure === "no_hanging"
        ? configuredClosure
        : canvasLayout === "closed_loop"
          ? "no_hanging"
          : claspCount >= 2
            ? "double_chain"
            : claspCount === 1
              ? "single_chain"
              : "no_hanging";
    // Base charm slots come from the admin-built assembly (charmSlotA/B):
    // double-chain designs hold two, every other design holds one.
    const charmBaseCount = closureConfig === "double_chain" ? 2 : 1;

    // Customer charm placements. The first `charmBaseCount` occupy the
    // design's fixed attachment slots (rendered by the canvas at the admin
    // positions, no jump-ring bail — the assembly hardware connects them).
    // The rest are optional add-ons: free position between beads, each with
    // its own jump-ring bail.
    const recipeCharmRendered = charms.length;
    charmPlacements.forEach((cp, i) => {
      const isBaseSlot = i < charmBaseCount;
      const cv = charmPlacementVisual(cp);
      const cid = `opt-${cp.id}`;
      charms.push({
        id: cid,
        materialId: cv.materialName,
        materialName: cv.materialName,
        variantSku: cv.variantSku ?? "",
        name: cv.variantName ?? cv.materialName,
        color: cv.color,
        finish: cv.finish,
        price: cv.price,
        betweenIndex: isBaseSlot ? null : cp.betweenIndex,
        imageUrl: cv.imageUrl ?? undefined,
        addOn: !isBaseSlot,
      });
      charmMeta[cid] = { key: `opt:${cp.id}` };
    });

    const slots: CustomerBeadSlot[] = strand.map((e, i) => ({
      ...e.slot,
      index: i,
    }));

    const detectedFinish: "silver" | "gold" = sawGold ? "gold" : "silver";
    const allowedFinishes = Array.isArray(assemblyConfig.allowedMetalFinishes)
      ? (assemblyConfig.allowedMetalFinishes as string[]).filter(
          (f): f is "silver" | "gold" => f === "silver" || f === "gold"
        )
      : [];
    const defaultFinish: "silver" | "gold" =
      assemblyConfig.defaultMetalFinish === "gold" || assemblyConfig.defaultMetalFinish === "silver"
        ? assemblyConfig.defaultMetalFinish
        : detectedFinish;
    // Finish comes from the loaded base design's actual BOM variants — the
    // in-category finish toggle switches designs, it never just recolours.
    const metalFinish = defaultFinish;

    const selectedIdx = selectedBeadId
      ? placements.findIndex((p) => p.id === selectedBeadId)
      : -1;

    return {
      slots,
      charms,
      charmMeta,
      metalFinish,
      closureConfig,
      layout: canvasLayout,
      maxCharmsAllowed: Math.max(CHARM_MAX_TOTAL, recipeCharmRendered),
      hasVisual: visualComponents.length > 0 || strand.length > 0,
      recipeCount,
      focusedSlotIndex: selectedIdx >= 0 ? recipeCount + selectedIdx : null,
      // Recipe-driven finishing hardware counts for closed-loop (elastic)
      // bottom-middle assembly — never hardcoded in the renderer.
      bottomHardware: {
        clasp: claspCount,
        jumpRings: jumpRingCount,
        chains: chainCount,
      },
      // Per-variant finishes for every rendered hardware role. Terminal
      // loops inherit the strand/wire variant finish (they ARE the wire ends).
      hardwareFinishes: {
        wire: roleFinish.wire ?? null,
        connector: roleFinish.connector ?? roleFinish.wire ?? null,
        jumpRing: roleFinish.jumpRing ?? null,
        clasp: roleFinish.clasp ?? null,
        chain: roleFinish.chain ?? null,
      },
      beadSequence: strand.map((e) => ({
        id: e.placementId,
        kind: (e.fixed ? "recipe" : "placement") as "recipe" | "placement",
        materialId: e.materialId,
        variantId: e.variantId,
        assortment: e.assortment || undefined,
      })),
      allowedFinishes,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualComponents, placements, charmPlacements, selectedBeadId, assemblyConfig, canvasLayout, materialById, extraVariants, materialTypes, catalogMaterials]);

  // Drag-reorder: only customer placements move; fixed recipe beads keep
  // their construction positions (indices below recipeCount are off-limits).
  const handleReorderSlots = useCallback((from: number, to: number) => {
    const r = canvasModel.recipeCount;
    if (from < r || to < r || from === to) return;
    setDirty(true);
    setPlacements((prev) => {
      const next = [...prev];
      const fi = from - r;
      const ti = to - r;
      if (fi < 0 || fi >= next.length || ti < 0 || ti >= next.length) return prev;
      const [moved] = next.splice(fi, 1);
      next.splice(ti, 0, moved);
      return next;
    });
  }, [canvasModel.recipeCount]);

  // ---- Individual bead placement operations ----
  const addBead = (material: StudioCustomizationMaterial, methodId: string, variantId?: string | null) => {
    if (placements.length >= 72 || totalBeads >= BEAD_MAX) {
      if (totalBeads >= BEAD_MAX)
        toast({ title: "Bead limit reached", description: `This design holds a maximum of ${BEAD_MAX} beads.` });
      return;
    }
    const explicit = variantId && variantId !== ASSORTMENT;
    const assortment = !explicit && (material.selectionPolicy === "seller_random" || material.variants.length > 1);
    const resolvedVariantId = explicit ? variantId! : assortment ? null : (material.variants[0]?.id ?? null);
    if (resolvedVariantId) {
      const avail = stockAvailableFor(material.materialId, resolvedVariantId);
      if (avail != null && beadsOnVariant(material.materialId, resolvedVariantId) >= avail) {
        stockBlockToast(material.materialName, avail);
        return;
      }
    }
    setDirty(true);
    const p: BeadPlacement = {
      id: `bp-${beadSeqRef.current++}`,
      methodId,
      materialId: material.materialId,
      variantId: resolvedVariantId,
      assortment,
    };
    setPlacements((prev) => {
      // Insert after the currently selected bead when one is focused.
      if (selectedBeadId) {
        const idx = prev.findIndex((x) => x.id === selectedBeadId);
        if (idx >= 0) {
          const next = [...prev];
          next.splice(idx + 1, 0, p);
          return next;
        }
      }
      return [...prev, p];
    });
    // Don't auto-focus the card — it opens only when the user taps the
    // bead on the canvas, so adding several beads stays uninterrupted.
  };

  const updateBeadVariant = (placementId: string, variantId: string) => {
    if (variantId !== ASSORTMENT) {
      const p = placements.find((x) => x.id === placementId);
      const avail = p ? stockAvailableFor(p.materialId, variantId) : null;
      if (avail != null && p) {
        const others = beadsOnVariant(p.materialId, variantId) -
          (p.variantId === variantId && !p.assortment ? 1 : 0);
        if (others + 1 > avail) {
          stockBlockToast(p.materialId, avail);
          return;
        }
      }
    }
    setDirty(true);
    setPlacements((prev) =>
      prev.map((p) =>
        p.id === placementId
          ? variantId === ASSORTMENT
            ? { ...p, variantId: null, assortment: true }
            : { ...p, variantId, assortment: false }
          : p
      )
    );
  };

  // Beads may always be removed — even below BEAD_MIN — so customers can
  // swap colours/variants freely. The minimum is enforced when the design
  // is validated at add-to-cart, not during editing.
  const removeBead = (placementId: string) => {
    setDirty(true);
    setPlacements((prev) => prev.filter((p) => p.id !== placementId));
    setSelectedBeadId((cur) => (cur === placementId ? null : cur));
  };

  // Remove every placed bead matching a material + variant signature —
  // powers the × on each variant chip in the design options.
  const removeBeadsMatching = (
    materialId: string,
    variantId: string | null,
    assortment: boolean
  ) => {
    const removing = placements.filter(
      (p) =>
        p.materialId === materialId &&
        p.assortment === assortment &&
        (p.variantId ?? null) === variantId
    ).length;
    if (removing === 0) return;
    setDirty(true);
    setPlacements((prev) => {
      const next = prev.filter(
        (p) =>
          !(
            p.materialId === materialId &&
            p.assortment === assortment &&
            (p.variantId ?? null) === variantId
          )
      );
      setSelectedBeadId((cur) =>
        cur && !next.some((p) => p.id === cur) ? null : cur
      );
      return next;
    });
  };

  const beadCountFor = (
    materialId: string,
    variantId: string | null,
    assortment: boolean
  ) =>
    placements.filter(
      (p) =>
        p.materialId === materialId &&
        p.assortment === assortment &&
        (p.variantId ?? null) === variantId
    ).length;

  // ---- Stock enforcement ----
  // availableQuantity comes from the customization-options API (on_hand -
  // reserved). Only explicit variant picks can be checked client-side;
  // assortment picks are validated server-side at checkout.
  const stockAvailableFor = (materialId: string, variantId: string | null): number | null => {
    if (!variantId) return null;
    const v = materialById.get(materialId)?.variants.find((x) => x.id === variantId);
    return v?.availableQuantity ?? null;
  };
  const beadsOnVariant = (materialId: string, variantId: string) =>
    placements.filter((p) => p.materialId === materialId && !p.assortment && p.variantId === variantId).length;
  const charmsOnVariant = (materialId: string, variantId: string) =>
    charmPlacements.filter((cp) => cp.materialId === materialId && !cp.assortment && cp.variantId === variantId).length;
  const stockBlockToast = (materialName: string, available: number) =>
    toast({
      title: "Out of stock",
      description: `Only ${available} unit${available === 1 ? "" : "s"} of ${materialName} available — remove some or pick another variant.`,
      variant: "destructive",
    });

  // ---- Optional add-on charm operations ----
  // Charms are free-positioned like beads: no fixed slot, hang between
  // beads, draggable to any bead gap, each rendered with its own jump ring.
  const addCharm = (material: StudioCustomizationMaterial, methodId: string, variantId?: string | null) => {
    if (charmPlacements.length >= optionalCharmSlots) {
      toast({
        title: "Charm limit reached",
        description: `This design holds a maximum of ${CHARM_MAX_TOTAL} charms.`,
      });
      return;
    }
    const explicit = variantId && variantId !== ASSORTMENT;
    const assortment =
      !explicit &&
      (material.selectionPolicy === "seller_random" || material.variants.length > 1);
    const resolvedVariantId = explicit ? variantId! : assortment ? null : (material.variants[0]?.id ?? null);
    if (resolvedVariantId) {
      const avail = stockAvailableFor(material.materialId, resolvedVariantId);
      if (avail != null && charmsOnVariant(material.materialId, resolvedVariantId) >= avail) {
        stockBlockToast(material.materialName, avail);
        return;
      }
    }
    setDirty(true);
    const cp: CharmPlacement = {
      id: `cp-${charmSeqRef.current++}`,
      methodId,
      materialId: material.materialId,
      variantId: resolvedVariantId,
      assortment,
      betweenIndex: null,
    };
    setCharmPlacements((prev) => [...prev, cp]);
  };

  const updateCharmVariant = (charmId: string, variantId: string) => {
    if (variantId !== ASSORTMENT) {
      const cp = charmPlacements.find((x) => x.id === charmId);
      const avail = cp ? stockAvailableFor(cp.materialId, variantId) : null;
      if (avail != null && cp) {
        const others = charmsOnVariant(cp.materialId, variantId) -
          (cp.variantId === variantId && !cp.assortment ? 1 : 0);
        if (others + 1 > avail) {
          stockBlockToast(cp.materialId, avail);
          return;
        }
      }
    }
    setDirty(true);
    setCharmPlacements((prev) =>
      prev.map((cp) =>
        cp.id === charmId
          ? variantId === ASSORTMENT
            ? { ...cp, variantId: null, assortment: true }
            : { ...cp, variantId, assortment: false }
          : cp
      )
    );
  };

  const removeCharmPlacement = (charmId: string) => {
    setDirty(true);
    setCharmPlacements((prev) => prev.filter((cp) => cp.id !== charmId));
    setSelectedCharmKey((cur) => (cur === `opt:${charmId}` ? null : cur));
  };

  // Canvas drag: only optional (`opt-`) charms move; recipe charms keep their
  // fixed construction positions.
  const moveCharmToBetween = useCallback((charmId: string, betweenIndex: number) => {
    if (!charmId.startsWith("opt-")) return;
    const cpId = charmId.slice(4);
    setDirty(true);
    setCharmPlacements((prev) =>
      prev.map((cp) => (cp.id === cpId ? { ...cp, betweenIndex } : cp))
    );
  }, []);

  const charmCountFor = (materialId: string) =>
    charmPlacements.filter((cp) => cp.materialId === materialId).length;

  // Stable canvas callbacks — keep CircularWireCanvas memoized so unrelated
  // page renders (e.g. price-quote updates) don't repaint the SVG.
  const handleCanvasSlotClick = useCallback(
    (idx: number) => {
      // Slots below recipeCount are fixed recipe beads; the rest map 1:1
      // onto customer placements.
      const pi = idx - canvasModel.recipeCount;
      setSelectedCharmKey(null);
      if (pi >= 0 && pi < placements.length) {
        const p = placements[pi];
        setSelectedBeadId((cur) => (cur === p.id ? null : p.id));
      }
    },
    [canvasModel.recipeCount, placements]
  );

  const handleCanvasCharmClick = useCallback(
    (id?: string) => {
      if (!id) return;
      const meta = canvasModel.charmMeta[id];
      if (meta) {
        setSelectedBeadId(null);
        setSelectedCharmKey(meta.key);
      }
    },
    [canvasModel.charmMeta]
  );

  // Remove every optional charm matching a material + variant signature —
  // powers the × on each variant chip in the design options.
  const removeCharmMatching = (
    materialId: string,
    variantId: string | null,
    assortment: boolean
  ) => {
    setDirty(true);
    setCharmPlacements((prev) =>
      prev.filter(
        (cp) =>
          !(
            cp.materialId === materialId &&
            cp.assortment === assortment &&
            (cp.variantId ?? null) === variantId
          )
      )
    );
  };

  // ---- Wrist-size fit: recommended bead count ----
  // Estimated strand length ≈ bead count × average bead diameter (mm).
  // Target = wrist + a small ease allowance for the closure. The result is
  // clamped to the admin-configured min/max strand limits.
  const recommendedBeads = useMemo(() => {
    if (!options) return null;
    let sum = 0;
    let count = 0;
    for (const p of placements) {
      const pv = placementVisual(p);
      const m = (pv.sizeLabel ?? "").match(/(\d+(?:\.\d+)?)\s*mm/i);
      sum += m ? parseFloat(m[1]) : 8;
      count++;
    }
    const avgMm = count > 0 ? sum / count : 8;
    const targetMm = wristMm + 15;
    return Math.max(BEAD_MIN, Math.min(BEAD_MAX, Math.round(targetMm / avgMm)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wristMm, placements, options, BEAD_MIN, BEAD_MAX]);

  // One-tap "fit to wrist": grow or shrink the customer bead strand to the
  // recommended count. Added beads reuse the most-used placed material;
  // removals come off the end of the strand (recipe beads never move).
  const applyRecommendedBeads = () => {
    const target = recommendedBeads;
    if (target == null) return;
    const current = totalBeads;
    const diff = target - current;
    if (diff === 0) return;
    setDirty(true);
    if (diff > 0) {
      const freq = new Map<string, { n: number; methodId: string }>();
      for (const p of placements) {
        const cur = freq.get(p.materialId);
        if (cur) cur.n += 1;
        else freq.set(p.materialId, { n: 1, methodId: p.methodId });
      }
      let mat: StudioCustomizationMaterial | undefined;
      let methodId = "";
      let best = -1;
      for (const [mid, f] of freq) {
        const m = materialById.get(mid);
        if (m && f.n > best) {
          best = f.n;
          mat = m;
          methodId = f.methodId;
        }
      }
      if (!mat) {
        for (const { slot, groups } of groupedSlots) {
          for (const g of groups) {
            const m = g.materials.find((x) => isBeadKind(typeKeyOfMaterial(x)));
            if (m) {
              mat = m;
              methodId = slot.constructionMethodId;
              break;
            }
          }
          if (mat) break;
        }
      }
      if (!mat || !methodId) return;
      const assortment =
        mat.selectionPolicy === "seller_random" || mat.variants.length > 1;
      const variantId = assortment ? null : (mat.variants[0]?.id ?? null);
      const add = Math.min(diff, BEAD_MAX - current, 72 - placements.length);
      if (add <= 0) return;
      setPlacements((prev) => [
        ...prev,
        ...Array.from({ length: add }, () => ({
          id: `bp-${beadSeqRef.current++}`,
          methodId,
          materialId: mat!.materialId,
          variantId,
          assortment,
        })),
      ]);
    } else {
      const removeCount = Math.min(-diff, placements.length);
      if (removeCount <= 0) return;
      setPlacements((prev) => prev.slice(0, Math.max(0, prev.length - removeCount)));
    }
  };

  // Human label for a selection's variant ("Blue", "Any variant", ...).
  const variantLabelOf = (
    mat: StudioCustomizationMaterial | undefined,
    variantId: string | null
  ) => {
    if (!mat) return "";
    if (mat.selectionPolicy === "seller_random") return "Random variant";
    if (!variantId || variantId === ASSORTMENT) return "Any variant";
    const v = mat.variants.find((x) => x.id === variantId);
    return v?.variantName || v?.variantSku || "Variant";
  };

  // ---- Selection helpers (keyed by method+material-type group) ----
  const selectMaterial = (key: string, material: StudioCustomizationMaterial) => {
    setDirty(true);
    setSelections((prev) => {
      const next = { ...prev };
      const variants = material.variants;
      let variantId: string | null = null;
      if (variants.length === 1) variantId = variants[0].id;
      else if (variants.length > 1) variantId = ASSORTMENT;
      // seller_random materials expose no variants — null variantId resolves
      // to seller assortment server-side.
      next[key] = { materialId: material.materialId, variantId };
      return next;
    });
  };

  // One-click material+variant selection for non-bead groups: clicking a
  // variant chip selects that exact variant without a separate material step.
  const selectMaterialVariant = (key: string, material: StudioCustomizationMaterial, variantId: string) => {
    setDirty(true);
    setSelections((prev) => {
      const cur = prev[key];
      // Clicking the already-active variant deselects the whole group —
      // gives users a one-tap way to remove a selection.
      if (cur && cur.materialId === material.materialId && cur.variantId === variantId) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: { materialId: material.materialId, variantId } };
    });
  };

  const matKey = (methodId: string, materialId: string) => `${methodId}|${materialId}`;
  const toggleMatExpanded = (methodId: string, materialId: string) =>
    setExpandedMats((prev) => ({ ...prev, [matKey(methodId, materialId)]: !prev[matKey(methodId, materialId)] }));

  const clearGroup = (key: string) => {
    setDirty(true);
    setSelections((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // "Undo all" — back to the untouched base design: required construction
  // beads re-seeded, every material/variant selection cleared, draft removed.
  const resetToBase = () => {
    setPlacements(buildSeedPlacements());
    setCharmPlacements([]);
    setSelections({});
    setSelectedBeadId(null);
    setSelectedCharmKey(null);
    setDirty(false);
    clearDraft();
  };

  // ---- Add to cart ----
  const handleAddToCart = async () => {
    if (!designId || !detail || !options || !quote) return;
    if (!user) {
      toast({ title: "Please log in", description: "You need an account to add designs to your cart.", variant: "destructive" });
      navigate("/login");
      return;
    }
    if (totalBeads < BEAD_MIN) {
      toast({
        title: "Minimum beads",
        description: `This design requires at least ${BEAD_MIN} beads before it can be added to your cart.`,
        variant: "destructive",
      });
      return;
    }
    setAdding(true);
    try {
      const preview =
        detail.media.find((m) => m.isPrimary) ?? detail.media[0];
      const payload: StudioDesignPayload = {
        version: 2,
        baseDesignId: designId,
        designCode: options.designCode,
        designName: options.designName || detail.design.designName,
        components: quote.components,
        unitPrice: quote.unitPrice,
        priceBreakdown: quote.priceBreakdown,
        previewImageUrl: preview?.storageUrl ?? null,
        beadSequence:
          canvasModel.beadSequence.length > 0 ? canvasModel.beadSequence : undefined,
      };

      await studioApi.addDesignToCart(payload, 1);
      clearDraft();
      setDirty(false);

      toast({
        title: "Added to cart",
        description: `${payload.designName} has been added to your cart.`,
      });
      navigate("/cart");
    } catch (err: any) {
      toast({
        title: "Could not add design",
        description: formatApiErrorMessage(err),
        variant: "destructive",
      });
    } finally {
      setAdding(false);
    }
  };

  // ---- Render ----
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF7F4] dark:bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#B66F72]" />
      </div>
    );
  }

  if (loadError || !detail || !options) {
    return (
      <div className="min-h-screen bg-[#FBF7F4] dark:bg-background pt-28 pb-16 px-4 text-center">
        <SEO title="Design Your Own | Renu's Collections" />
        <Gem className="w-10 h-10 text-[#D8C4BC] mx-auto mb-4" />
        <p className="text-[#B66F72] mb-4">{loadError || "Design not found"}</p>
        <Link to="/studio">
          <Button variant="outline">Back to Studio</Button>
        </Link>
      </div>
    );
  }

  const preview = detail.media.find((m) => m.isPrimary) ?? detail.media[0];
  const customizationCount = Object.keys(selections).length + placements.length + charmPlacements.length;
  const selectedPlacement = placements.find((p) => p.id === selectedBeadId) ?? null;
  const selectedPlacementMat = selectedPlacement
    ? materialById.get(selectedPlacement.materialId)
    : undefined;

  // ---- On-canvas detail card — identical UX for beads and charms ----
  const beadCardVisual = selectedPlacement ? placementVisual(selectedPlacement) : null;
  const beadCardPos = selectedPlacement
    ? placements.findIndex((p) => p.id === selectedPlacement.id) + 1
    : 0;

  // Optional add-on charm tapped on the canvas — keyed `opt:<placementId>`.
  let optCharmCard: {
    cp: CharmPlacement;
    mat: StudioCustomizationMaterial;
    visual: ReturnType<typeof charmPlacementVisual>;
    isBaseSlot: boolean;
  } | null = null;
  if (selectedCharmKey?.startsWith("opt:")) {
    const cpId = selectedCharmKey.slice(4);
    const cp = charmPlacements.find((x) => x.id === cpId);
    const mat = cp ? materialById.get(cp.materialId) : undefined;
    // The first N placements occupy the design's fixed base charm slots
    // (same rule as canvasModel); the rest are free optional add-ons.
    const baseCount = canvasModel.closureConfig === "double_chain" ? 2 : 1;
    const cpIndex = cp ? charmPlacements.findIndex((x) => x.id === cp.id) : -1;
    if (cp && mat) optCharmCard = { cp, mat, visual: charmPlacementVisual(cp), isBaseSlot: cpIndex >= 0 && cpIndex < baseCount };
  }

  // Resolve the tapped charm back to its material-type group selection.
  let charmCard: {
    key: string;
    mat: StudioCustomizationMaterial;
    sel: SlotSelection;
  } | null = null;
  if (selectedCharmKey && !selectedCharmKey.startsWith("opt:")) {
    for (const { slot, groups } of groupedSlots) {
      for (const group of groups) {
        const k = groupKey(slot.constructionMethodId, group.materials[0]);
        if (k !== selectedCharmKey) continue;
        const s = selections[k];
        const m = s ? group.materials.find((x) => x.materialId === s.materialId) : undefined;
        if (s && m) charmCard = { key: k, mat: m, sel: s };
      }
    }
  }
  const showCanvasCard = Boolean(beadCardVisual || charmCard || optCharmCard);

  // ---- In-category style/finish switching ----
  // Resolves sibling base designs via categoryId/subcategoryId first, with
  // legacy designCode prefix matching (MW/EL) as fallback.
  const parsedCode = parseDesignCode(options.designCode ?? detail.design.designCode);
  const categoryCfg = parsedCode
    ? BRACELET_CATEGORIES.find((c) => c.prefix === parsedCode.prefix) ?? null
    : null;
  const switchDesign = (sub: string, fin: string) => {
    const target = designsByCode.get(`${parsedCode!.prefix}-${sub}-${fin}`);
    if (target && target.isActive !== false) navigate(`/studio/${target.id}`);
  };

  const activeCategoryNode = detail.design.categoryId
    ? studioCategories.find((c) => c.id === detail.design.categoryId) ?? null
    : null;
  const dynamicSiblingDesigns = detail.design.categoryId
    ? allDesigns.filter((d) => d.isActive !== false && d.categoryId === detail.design.categoryId)
    : [];
  const dynamicSubs = activeCategoryNode?.subcategories?.filter((s) =>
    dynamicSiblingDesigns.some((d) => d.subcategoryId === s.id)
  ) ?? [];
  const designFinishKey = (d: StudioBaseDesign) => {
    const cfg = String(d.assemblyConfig?.metalFinish ?? "").trim().toUpperCase();
    if (cfg && cfg !== "NONE" && cfg !== "OTHER") return cfg;
    const tail = (d.designCode ?? "").split("-").pop()?.toUpperCase() ?? "";
    return tail === "SILVER" || tail === "GOLD" || tail === "ROSE_GOLD" || tail === "ANTIQUE" ? tail : "";
  };
  const currentSubId = detail.design.subcategoryId ?? "";
  const dynamicDesignsInSub = dynamicSubs.length > 0
    ? dynamicSiblingDesigns.filter((d) => (d.subcategoryId ?? "") === currentSubId)
    : dynamicSiblingDesigns;
  const dynamicFinishes = Array.from(
    new Set(dynamicDesignsInSub.map(designFinishKey).filter(Boolean))
  );
  const currentFinishKey = designFinishKey(detail.design);
  const showDynamicSwitcher =
    Boolean(detail.design.categoryId) && (dynamicSubs.length > 1 || dynamicDesignsInSub.length > 1);

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO
        title={`${detail.design.designName} | Design Your Own`}
        description={detail.design.description ?? undefined}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <Link
          to="/studio"
          className="inline-flex items-center gap-2 text-sm text-[#756861] dark:text-muted-foreground hover:text-[#B66F72] mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> All designs
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Left: preview + info */}
          <div className="lg:col-span-2">
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">
              {detail.design.designName}
            </h1>
            {detail.design.description && (
              <p className="text-sm text-[#756861] dark:text-muted-foreground mt-2">
                {detail.design.description}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant="secondary" className="bg-[#B66F72]/10 text-[#B66F72] border-0">
                {detail.components.length} fixed components
              </Badge>
              {options.slots.length > 0 && (
                <Badge variant="secondary" className="bg-[#F1E6DF] text-[#756861] border-0">
                  {options.slots.length} customization options
                </Badge>
              )}
            </div>
            <div className="aspect-square rounded-2xl overflow-hidden bg-[#F6EFEA] border border-[#E6D8D0] dark:border-border relative mt-4">
              {!dirty && preview?.storageUrl ? (
                <img
                  src={getAssetUrl(preview.storageUrl)}
                  alt={detail.design.designName}
                  className="w-full h-full object-cover"
                />
              ) : canvasModel.hasVisual ? (
                <CircularWireCanvas
                  slots={canvasModel.slots}
                  charms={canvasModel.charms}
                  maxCharmsAllowed={canvasModel.maxCharmsAllowed}
                  metalFinish={canvasModel.metalFinish}
                  closureConfig={canvasModel.closureConfig}
                  focusedCharmId={null}
                  onSlotClick={handleCanvasSlotClick}
                  onCharmClick={handleCanvasCharmClick}
                  onReorderSlots={handleReorderSlots}
                  onMoveCharmToBetweenIndex={moveCharmToBetween}
                  layout={canvasModel.layout}
                  assemblyStructure={(assemblyConfig.assemblyStructure ??
                    (assemblyConfig.nodes ? assemblyConfig : null)) as any}
                  bottomHardware={canvasModel.bottomHardware}
                  hardwareFinishes={canvasModel.hardwareFinishes}
                  focusedSlotIndex={canvasModel.focusedSlotIndex}
                  zoomLevel={zoomLevel}
                  setZoomLevel={setZoomLevel}
                />
              ) : preview?.storageUrl ? (
                <img
                  src={getAssetUrl(preview.storageUrl)}
                  alt={detail.design.designName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Gem className="w-16 h-16 text-[#D8C4BC]" />
                </div>
              )}
              {dirty && (
                <button
                  type="button"
                  onClick={resetToBase}
                  className="absolute top-2 left-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/90 dark:bg-card/90 border border-[#E6D8D0] dark:border-border px-3 py-1.5 text-[11px] font-medium text-[#756861] dark:text-muted-foreground hover:text-[#B66F72] hover:border-[#B66F72]/50 shadow-sm transition-colors"
                  title="Remove all customizations and return to the base design"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset to base
                </button>
              )}

              {/* On-canvas variant card — identical for beads and charms:
                  tap a bead or charm on the bracelet to inspect it, switch
                  its variant, or remove it. */}
              {showCanvasCard && (
                <div
                  ref={canvasCardRef}
                  className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-sm rounded-xl border border-[#E6D8D0] dark:border-border bg-white/95 dark:bg-card/95 backdrop-blur px-3 py-2.5 shadow-lg"
                >
                  {beadCardVisual && selectedPlacement ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="flex items-center gap-2 min-w-0">
                          <MaterialThumb mat={selectedPlacementMat ?? { materialName: beadCardVisual.materialName }} className="w-7 h-7 rounded-lg" />
                          <span className="min-w-0">
                            <span className="text-xs font-medium text-[#3E2F2A] dark:text-foreground truncate block">
                              Bead #{beadCardPos} — {beadCardVisual.materialName}
                            </span>
                            <span className="text-[10px] text-[#756861] dark:text-muted-foreground truncate block">
                              {beadCardVisual.variantName ?? variantLabelOf(selectedPlacementMat, selectedPlacement.variantId)}
                              {beadCardVisual.sizeLabel ? ` · ${beadCardVisual.sizeLabel}` : ""}
                            </span>
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedBeadId(null)}
                          className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#756861] hover:bg-[#F1E6DF] shrink-0"
                          aria-label="Close"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {selectedPlacementMat?.selectionPolicy === "seller_random" ? (
                        <p className="text-[10px] text-[#756861] dark:text-muted-foreground">
                          Variant chosen by our team when your piece is crafted.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {selectedPlacementMat && selectedPlacementMat.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => updateBeadVariant(selectedPlacement.id, ASSORTMENT)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border ${
                                selectedPlacement.assortment
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              Any variant
                            </button>
                          )}
                          {selectedPlacementMat?.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => updateBeadVariant(selectedPlacement.id, v.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border inline-flex items-center gap-1 ${
                                !selectedPlacement.assortment && selectedPlacement.variantId === v.id
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              <VariantThumb variant={v} />
                              {v.variantName || v.variantSku || "Variant"}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-[#F1E6DF] dark:border-border pt-1.5">
                        <button
                          type="button"
                          onClick={() => removeBead(selectedPlacement.id)}
                          className="text-[11px] text-red-500 hover:text-red-700 font-medium"
                        >
                          Remove bead
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedBeadId(null)}
                          className="text-[11px] text-[#756861] dark:text-muted-foreground hover:text-[#B66F72]"
                        >
                          Done
                        </button>
                      </div>
                    </>
                  ) : optCharmCard ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="flex items-center gap-2 min-w-0">
                          <MaterialThumb mat={optCharmCard.mat} className="w-7 h-7 rounded-lg" />
                          <span className="min-w-0">
                            <span className="text-xs font-medium text-[#3E2F2A] dark:text-foreground truncate block">
                              {optCharmCard.isBaseSlot ? "Charm" : "Optional charm"} — {optCharmCard.mat.materialName}
                            </span>
                            <span className="text-[10px] text-[#756861] dark:text-muted-foreground truncate block">
                              {optCharmCard.visual.variantName ?? variantLabelOf(optCharmCard.mat, optCharmCard.cp.variantId)}
                              {!optCharmCard.isBaseSlot && " · drag on bracelet to move"}
                            </span>
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedCharmKey(null)}
                          className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#756861] hover:bg-[#F1E6DF] shrink-0"
                          aria-label="Close"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {optCharmCard.mat.selectionPolicy === "seller_random" ? (
                        <p className="text-[10px] text-[#756861] dark:text-muted-foreground">
                          Variant chosen by our team when your piece is crafted.
                        </p>
                      ) : optCharmCard.mat.variants.length === 0 ? (
                        <p className="text-[10px] text-[#756861] dark:text-muted-foreground">No variants available.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {optCharmCard.mat.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => updateCharmVariant(optCharmCard.cp.id, ASSORTMENT)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border ${
                                optCharmCard.cp.assortment
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              Any variant
                            </button>
                          )}
                          {optCharmCard.mat.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => updateCharmVariant(optCharmCard.cp.id, v.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border inline-flex items-center gap-1 ${
                                !optCharmCard.cp.assortment && optCharmCard.cp.variantId === v.id
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              <VariantThumb variant={v} />
                              {v.variantName || v.variantSku || "Variant"}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-[#F1E6DF] dark:border-border pt-1.5">
                        <button
                          type="button"
                          onClick={() => removeCharmPlacement(optCharmCard.cp.id)}
                          className="text-[11px] text-red-500 hover:text-red-700 font-medium"
                        >
                          Remove charm
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedCharmKey(null)}
                          className="text-[11px] text-[#756861] dark:text-muted-foreground hover:text-[#B66F72]"
                        >
                          Done
                        </button>
                      </div>
                    </>
                  ) : charmCard ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="flex items-center gap-2 min-w-0">
                          <MaterialThumb mat={charmCard.mat} className="w-7 h-7 rounded-lg" />
                          <span className="min-w-0">
                            <span className="text-xs font-medium text-[#3E2F2A] dark:text-foreground truncate block">
                              {charmCard.mat.materialName}
                            </span>
                            <span className="text-[10px] text-[#756861] dark:text-muted-foreground truncate block">
                              {variantLabelOf(charmCard.mat, charmCard.sel.variantId)}
                            </span>
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedCharmKey(null)}
                          className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#756861] hover:bg-[#F1E6DF] shrink-0"
                          aria-label="Close"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {charmCard.mat.selectionPolicy === "seller_random" ? (
                        <p className="text-[10px] text-[#756861] dark:text-muted-foreground">
                          Variant chosen by our team when your piece is crafted.
                        </p>
                      ) : charmCard.mat.variants.length === 0 ? (
                        <p className="text-[10px] text-[#756861] dark:text-muted-foreground">No variants available.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {charmCard.mat.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => selectMaterialVariant(charmCard.key, charmCard.mat, ASSORTMENT)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border ${
                                charmCard.sel.variantId === ASSORTMENT
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              Any variant
                            </button>
                          )}
                          {charmCard.mat.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => selectMaterialVariant(charmCard.key, charmCard.mat, v.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border inline-flex items-center gap-1 ${
                                charmCard.sel.variantId === v.id
                                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground"
                              }`}
                            >
                              <VariantThumb variant={v} />
                              {v.variantName || v.variantSku || "Variant"}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-[#F1E6DF] dark:border-border pt-1.5">
                        <button
                          type="button"
                          onClick={() => clearGroup(charmCard.key)}
                          className="text-[11px] text-red-500 hover:text-red-700 font-medium"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedCharmKey(null)}
                          className="text-[11px] text-[#756861] dark:text-muted-foreground hover:text-[#B66F72]"
                        >
                          Done
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </div>

            {showDynamicSwitcher ? (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[#E6D8D0] dark:border-border bg-white/70 dark:bg-card/60 px-3 py-2.5">
                {dynamicSubs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                      Style
                    </span>
                    {dynamicSubs.map((s) => {
                      const subDesigns = dynamicSiblingDesigns.filter((d) => d.subcategoryId === s.id);
                      const target =
                        subDesigns.find((d) => designFinishKey(d) === currentFinishKey) ??
                        subDesigns[0] ??
                        null;
                      const active = currentSubId === s.id;
                      const disabled = !target;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => target && navigate(`/studio/${target.id}`)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all ${
                            active
                              ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                              : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                          } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {dynamicFinishes.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                      Finish
                    </span>
                    {dynamicFinishes.map((finKey) => {
                      const target = dynamicDesignsInSub.find((d) => designFinishKey(d) === finKey) ?? null;
                      const active = currentFinishKey === finKey;
                      return (
                        <button
                          key={finKey}
                          type="button"
                          disabled={!target}
                          onClick={() => target && navigate(`/studio/${target.id}`)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all capitalize ${
                            active
                              ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                              : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                          }`}
                        >
                          {finKey.toLowerCase().replace(/_/g, " ")}
                        </button>
                      );
                    })}
                  </div>
                ) : dynamicDesignsInSub.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                      Design
                    </span>
                    {dynamicDesignsInSub.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => navigate(`/studio/${d.id}`)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all ${
                          d.id === detail.design.id
                            ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                            : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                        }`}
                      >
                        {d.designName || d.designCode}
                      </button>
                    ))}
                  </div>
                ) : null}
                <p className="text-[10px] text-[#756861]/70">
                  Switching style or finish keeps your bead and charm selections.
                </p>
              </div>
            ) : categoryCfg && parsedCode && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[#E6D8D0] dark:border-border bg-white/70 dark:bg-card/60 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                    Style
                  </span>
                  {categoryCfg.subs.map((s) => {
                    const target = designsByCode.get(`${parsedCode.prefix}-${s.key}-${parsedCode.finish}`);
                    const active = parsedCode.sub === s.key;
                    const disabled = !target || target.isActive === false;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        disabled={disabled}
                        onClick={() => switchDesign(s.key, parsedCode.finish)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all ${
                          active
                            ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                            : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                        } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                    Finish
                  </span>
                  {FINISH_TOGGLES.map((f) => {
                    const finKey = f.key.toUpperCase();
                    const target = designsByCode.get(`${parsedCode.prefix}-${parsedCode.sub}-${finKey}`);
                    const active = parsedCode.finish === finKey;
                    const disabled = !target || target.isActive === false;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        disabled={disabled}
                        onClick={() => switchDesign(parsedCode.sub, finKey)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all capitalize ${
                          active
                            ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                            : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                        } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[#756861]/70">
                  Switching style or finish keeps your bead and charm selections.
                </p>
              </div>
            )}

            {/* Design limits — resolved per design scope (Admin -> Studio ->
                Design Limits). Shown so customers know the bead/charm bounds
                before building. */}
            <div className="mt-4 rounded-xl border border-[#E6D8D0] dark:border-border bg-white/70 dark:bg-card/60 px-3 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground">
                This design allows
              </span>
              <span className="text-[11px] text-[#3E2F2A] dark:text-foreground">
                <span className="font-semibold">{BEAD_MIN}–{BEAD_MAX}</span> beads
              </span>
              <span className="text-[11px] text-[#3E2F2A] dark:text-foreground">
                up to <span className="font-semibold">{CHARM_MAX_TOTAL}</span> charm{CHARM_MAX_TOTAL === 1 ? "" : "s"}
              </span>
            </div>

            {/* Wrist size — adjustable fit target. Drives the recommended
                bead count; one tap resizes the strand to match. */}
            <div className="mt-4 rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card px-3 py-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-[#3E2F2A] dark:text-foreground inline-flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-[#B66F72]" /> Wrist size
                </span>
                <span className="text-xs font-semibold text-[#B66F72]">
                  {wristMm} mm ({(wristMm / 10).toFixed(1)} cm)
                </span>
              </div>
              <input
                type="range"
                min={130}
                max={220}
                step={5}
                value={wristMm}
                onChange={(e) => setWristMm(Number(e.target.value))}
                className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#B66F72]"
                aria-label="Wrist size in millimetres"
              />
              <div className="flex justify-between text-[10px] text-[#756861]/70">
                <span>130 mm</span>
                <span>220 mm</span>
              </div>
              {recommendedBeads != null && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#F1E6DF] dark:border-border pt-2">
                  <span className="text-[11px] text-[#756861] dark:text-muted-foreground">
                    {totalBeads === recommendedBeads
                      ? `Fits your wrist — ~${recommendedBeads} beads recommended`
                      : `~${recommendedBeads} beads recommended for this wrist`}
                  </span>
                  {totalBeads !== recommendedBeads && (
                    <button
                      type="button"
                      onClick={applyRecommendedBeads}
                      className="text-[11px] font-medium text-[#B66F72] hover:text-[#A05A5D] shrink-0 inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      {recommendedBeads > totalBeads ? "Add" : "Remove"} to fit
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs text-[#756861]/70 dark:text-muted-foreground mt-4">
              The base design and construction are fixed by our studio artisans.
              Choose from the permitted materials below to personalize your piece.
            </p>
          </div>

          {/* Right: customization slots — flows with normal page scroll so
              preview and options move together. */}
          <div className="lg:col-span-3 space-y-6">
            {options.slots.length > 0 && (
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#E6D8D0] dark:border-border bg-white/70 dark:bg-card/60 p-0.5">
                {(
                  [
                    ["all", "All"],
                    ["beads", "Beads"],
                    ["charms", "Charms"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMatFilter(key)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                      matFilter === key
                        ? "bg-[#B66F72] text-white"
                        : "text-[#756861] dark:text-muted-foreground hover:bg-[#F1E6DF] dark:hover:bg-muted"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {options.slots.length === 0 ? (
              <Card className="border-[#E6D8D0] dark:border-border">
                <CardContent className="p-6 text-center text-sm text-[#756861] dark:text-muted-foreground">
                  This design has no additional customization options yet —
                  you can add it to your cart as shown.
                </CardContent>
              </Card>
            ) : (
              displayGroupedSlots.map(({ slot, groups }) => (
                <Card
                  key={slot.constructionMethodId}
                  className="border-[#E6D8D0] dark:border-border"
                >
                  <CardContent className="p-5">
                    <div className="mb-4">
                      <h3 className="font-medium text-[#3E2F2A] dark:text-foreground flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#B66F72]" />
                        {slot.componentRoleName || slot.methodName}
                        {slot.isPrimaryMethod && (
                          <Badge className="bg-[#B66F72] text-white border-0 text-[10px]">
                            Primary
                          </Badge>
                        )}
                      </h3>
                      {slot.description && (
                        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1">
                          {slot.description}
                        </p>
                      )}
                    </div>

                    <div className="space-y-5">
                      {groups.map((group) => {
                        const key = groupKey(slot.constructionMethodId, group.materials[0]);
                        const sel = selections[key];
                        // ---- Bead / spacer groups: individual placement model ----
                        if (isBeadKind(typeKeyOfMaterial(group.materials[0]))) {
                          const groupMaterialIds = new Set(group.materials.map((m) => m.materialId));
                          const placedCount = (mid: string) =>
                            placements.filter((p) => p.materialId === mid).length;
                          const selInGroup =
                            selectedPlacement && groupMaterialIds.has(selectedPlacement.materialId)
                              ? selectedPlacement
                              : null;
                          const selMat = selInGroup ? materialById.get(selInGroup.materialId) : undefined;
                          const selPos = selInGroup ? placements.findIndex((p) => p.id === selInGroup.id) + 1 : 0;
                          const groupPlaced = placements.filter((p) =>
                            groupMaterialIds.has(p.materialId)
                          ).length;
                          return (
                            <div key={group.typeId}>
                              <div className="flex items-center justify-between mb-2">
                                <p className="text-xs font-medium uppercase tracking-wide text-[#756861] dark:text-muted-foreground">
                                  {group.label}
                                </p>
                                <span className="text-[10px] text-[#756861]/70">
                                  {groupPlaced} bead{groupPlaced === 1 ? "" : "s"} placed
                                </span>
                              </div>

                              {/* Each material expands to reveal variant chips —
                                  tapping a variant adds that bead directly.
                                  Materials render as compact square tiles. */}
                              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                                {group.materials.map((mat) => {
                                  const mKey = matKey(slot.constructionMethodId, mat.materialId);
                                  const open = !!expandedMats[mKey];
                                  const count = placedCount(mat.materialId);
                                  return (
                                    <div
                                      key={mat.materialId}
                                      className={`rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden ${open ? "col-span-full" : ""}`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleMatExpanded(slot.constructionMethodId, mat.materialId)}
                                        className="relative w-full flex flex-col items-center gap-1 px-2 py-2.5 text-center hover:bg-[#F6EFEA]/60 transition-colors"
                                      >
                                        <MaterialThumb mat={mat} className="w-11 h-11 rounded-xl" />
                                        <span className="text-[11px] font-medium text-[#3E2F2A] dark:text-foreground leading-tight line-clamp-2 w-full">
                                          {mat.materialName}
                                        </span>
                                        <span className="text-[9px] text-[#756861] dark:text-muted-foreground leading-tight">
                                          {inr(mat.baseSellingRate)} / bead
                                          {count > 0 && ` · ${count} placed`}
                                          {!mat.isOptional && " · req"}
                                        </span>
                                        <ChevronDown className={`absolute top-1.5 right-1.5 w-3.5 h-3.5 text-[#756861] transition-transform ${open ? "rotate-180" : ""}`} />
                                      </button>
                                      {open && (
                                        <div className="px-3 pb-3 pt-2 border-t border-[#F1E6DF] dark:border-border">
                                          {mat.selectionPolicy === "seller_random" ? (
                                            <div className="flex items-center justify-between gap-2">
                                              <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                                                Variant chosen by our team when your piece is crafted.
                                              </p>
                                              <span className="flex items-center gap-1.5 shrink-0">
                                                {beadCountFor(mat.materialId, null, true) > 0 && (
                                                  <>
                                                    <span className="text-[10px] text-[#756861]">
                                                      ×{beadCountFor(mat.materialId, null, true)}
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() => removeBeadsMatching(mat.materialId, null, true)}
                                                      className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#B66F72] hover:bg-[#B66F72]/15"
                                                      aria-label="Remove placed beads"
                                                    >
                                                      <X className="w-3 h-3" />
                                                    </button>
                                                  </>
                                                )}
                                                <Button
                                                  variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0"
                                                  onClick={() => addBead(mat, slot.constructionMethodId, ASSORTMENT)}
                                                >
                                                  <Plus className="w-3.5 h-3.5 mr-1" /> Add bead
                                                </Button>
                                              </span>
                                            </div>
                                          ) : mat.variants.length === 0 ? (
                                            <span className="flex items-center gap-1.5">
                                              {beadCountFor(mat.materialId, null, false) > 0 && (
                                                <>
                                                  <span className="text-[10px] text-[#756861]">
                                                    ×{beadCountFor(mat.materialId, null, false)} placed
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() => removeBeadsMatching(mat.materialId, null, false)}
                                                    className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#B66F72] hover:bg-[#B66F72]/15"
                                                    aria-label="Remove placed beads"
                                                  >
                                                    <X className="w-3 h-3" />
                                                  </button>
                                                </>
                                              )}
                                              <Button
                                                variant="outline" size="sm" className="h-7 px-2 text-xs"
                                                onClick={() => addBead(mat, slot.constructionMethodId, null)}
                                              >
                                                <Plus className="w-3.5 h-3.5 mr-1" /> Add bead
                                              </Button>
                                            </span>
                                          ) : (
                                            <div className="flex flex-wrap gap-1.5">
                                              {mat.variants.length > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => addBead(mat, slot.constructionMethodId, ASSORTMENT)}
                                                  className="px-2.5 py-1 rounded-lg text-[11px] border border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC] inline-flex items-center gap-1"
                                                >
                                                  Any variant
                                                  {beadCountFor(mat.materialId, null, true) > 0 && (
                                                    <span className="text-[#B66F72]">
                                                      ×{beadCountFor(mat.materialId, null, true)}
                                                    </span>
                                                  )}
                                                </button>
                                              )}
                                              {mat.variants.map((v) => {
                                                const vCount = beadCountFor(mat.materialId, v.id, false);
                                                return (
                                                  <span key={v.id} className="inline-flex items-center">
                                                    <button
                                                      type="button"
                                                      onClick={() => addBead(mat, slot.constructionMethodId, v.id)}
                                                      title={variantAttrs(v)}
                                                      className="px-2.5 py-1 rounded-lg text-[11px] border border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#B66F72] hover:text-[#B66F72] inline-flex items-center gap-1.5 rounded-r-none"
                                                    >
                                                      <VariantThumb variant={v} />
                                                      {v.variantName || v.variantSku || "Variant"}
                                                      {vCount > 0 && (
                                                        <span className="text-[#B66F72]">×{vCount}</span>
                                                      )}
                                                    </button>
                                                    {vCount > 0 && (
                                                      <button
                                                        type="button"
                                                        onClick={() => removeBeadsMatching(mat.materialId, v.id, false)}
                                                        className="px-1 py-1 rounded-r-lg border border-l-0 border-[#E6D8D0] dark:border-border text-[#B66F72] hover:bg-[#B66F72]/15"
                                                        aria-label={`Remove ${v.variantName ?? "variant"} beads`}
                                                      >
                                                        <X className="w-3 h-3" />
                                                      </button>
                                                    )}
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Selected bead editor — changes ONLY this bead */}
                              {selInGroup && selMat && (
                                <div className="mt-3 rounded-xl border border-[#B66F72]/40 bg-[#B66F72]/5 p-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <p className="text-xs font-medium text-[#3E2F2A] dark:text-foreground">
                                      Bead #{selPos} — {selMat.materialName}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => removeBead(selInGroup.id)}
                                      className="text-[10px] text-red-500 hover:text-red-700 flex items-center gap-1"
                                    >
                                      <X className="w-3 h-3" /> Remove bead
                                    </button>
                                  </div>
                                  {selMat.selectionPolicy === "seller_random" ? (
                                    <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                                      The exact variant will be selected by our team when your piece is crafted.
                                    </p>
                                  ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {selMat.variants.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => updateBeadVariant(selInGroup.id, ASSORTMENT)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all ${
                                          selInGroup.assortment
                                            ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                            : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                                        }`}
                                      >
                                        Any variant
                                      </button>
                                    )}
                                    {selMat.variants.map((v) => (
                                      <button
                                        key={v.id}
                                        type="button"
                                        onClick={() => updateBeadVariant(selInGroup.id, v.id)}
                                        title={variantAttrs(v)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all ${
                                          !selInGroup.assortment && selInGroup.variantId === v.id
                                            ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                            : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                                        }`}
                                      >
                                        {v.variantName || v.variantSku || "Variant"}
                                      </button>
                                    ))}
                                  </div>
                                  )}
                                  <p className="text-[10px] text-[#756861]/70 mt-2">
                                    Tap a bead on the bracelet preview to select it, drag to reorder.
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div key={group.typeId}>
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-xs font-medium uppercase tracking-wide text-[#756861] dark:text-muted-foreground">
                                {group.label}
                              </p>
                              {sel && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-xs text-[#756861] h-6 px-2"
                                  onClick={() => clearGroup(key)}
                                >
                                  Clear
                                </Button>
                              )}
                            </div>

                            {/* Materials — tap to expand, then tap a variant to
                                select it in one click. Rendered as square tiles. */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                              {group.materials.map((mat) => {
                                const mKey = matKey(slot.constructionMethodId, mat.materialId);
                                const open = !!expandedMats[mKey];
                                // Charm materials are add-on placements (like
                                // beads): each variant chip click adds one
                                // charm that hangs between beads with its own
                                // jump ring — no group selection, no fixed
                                // position.
                                if (isCharmKind(typeKeyOfMaterial(mat))) {
                                  const cCount = charmCountFor(mat.materialId);
                                  const atCap = charmPlacements.length >= optionalCharmSlots;
                                  const capHint = `Maximum ${CHARM_MAX_TOTAL} charms on this design`;
                                  return (
                                    <div
                                      key={mat.materialId}
                                      className={`rounded-xl border overflow-hidden transition-all ${open ? "col-span-full" : ""} ${
                                        cCount > 0
                                          ? "border-[#B66F72] bg-[#B66F72]/5 ring-1 ring-[#B66F72]"
                                          : "border-[#E6D8D0] dark:border-border bg-white dark:bg-card"
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleMatExpanded(slot.constructionMethodId, mat.materialId)}
                                        className="relative w-full flex flex-col items-center gap-1 px-2 py-2.5 text-center hover:bg-[#F6EFEA]/60 transition-colors"
                                      >
                                        <MaterialThumb mat={mat} className="w-11 h-11 rounded-xl" />
                                        <span className="text-[11px] font-medium text-[#3E2F2A] dark:text-foreground leading-tight line-clamp-2 w-full">
                                          {mat.materialName}
                                        </span>
                                        <span className="text-[9px] text-[#756861] dark:text-muted-foreground leading-tight">
                                          {inr(mat.baseSellingRate)} / charm
                                          {cCount > 0 && <span className="block text-[#B66F72]">×{cCount} added</span>}
                                        </span>
                                        <span className="absolute top-1.5 right-1.5 flex items-center gap-1">
                                          {cCount > 0 && <Check className="w-3.5 h-3.5 text-[#B66F72]" />}
                                          <ChevronDown className={`w-3.5 h-3.5 text-[#756861] transition-transform ${open ? "rotate-180" : ""}`} />
                                        </span>
                                      </button>
                                      {open && (
                                        <div className="px-3 pb-3 pt-2 border-t border-[#F1E6DF] dark:border-border">
                                          {mat.selectionPolicy === "seller_random" ? (
                                            <div className="flex items-center justify-between gap-2">
                                              <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                                                Variant chosen by our team when your piece is crafted.
                                              </p>
                                              <span className="flex items-center gap-1.5 shrink-0">
                                                {cCount > 0 && (
                                                  <>
                                                    <span className="text-[10px] text-[#756861]">×{cCount}</span>
                                                    <button
                                                      type="button"
                                                      onClick={() => removeCharmMatching(mat.materialId, null, true)}
                                                      className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#B66F72] hover:bg-[#B66F72]/15"
                                                      aria-label="Remove added charms"
                                                    >
                                                      <X className="w-3 h-3" />
                                                    </button>
                                                  </>
                                                )}
                                                <Button
                                                  variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0"
                                                  disabled={atCap}
                                                  title={atCap ? capHint : undefined}
                                                  onClick={() => addCharm(mat, slot.constructionMethodId, ASSORTMENT)}
                                                >
                                                  <Plus className="w-3.5 h-3.5 mr-1" /> Add charm
                                                </Button>
                                              </span>
                                            </div>
                                          ) : mat.variants.length === 0 ? (
                                            <div className="flex items-center justify-between gap-2">
                                              <p className="text-[11px] text-[#756861] dark:text-muted-foreground">No variants available.</p>
                                              <Button
                                                variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0"
                                                disabled={atCap}
                                                title={atCap ? capHint : undefined}
                                                onClick={() => addCharm(mat, slot.constructionMethodId)}
                                              >
                                                <Plus className="w-3.5 h-3.5 mr-1" /> Add charm
                                              </Button>
                                            </div>
                                          ) : (
                                            <div className="flex flex-wrap gap-1.5">
                                              {mat.variants.length > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => addCharm(mat, slot.constructionMethodId, ASSORTMENT)}
                                                  className="px-2.5 py-1 rounded-lg text-[11px] border border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC] inline-flex items-center gap-1"
                                                >
                                                  Any variant
                                                  {charmPlacements.filter((cp) => cp.materialId === mat.materialId && cp.assortment).length > 0 && (
                                                    <span className="text-[#B66F72]">
                                                      ×{charmPlacements.filter((cp) => cp.materialId === mat.materialId && cp.assortment).length}
                                                    </span>
                                                  )}
                                                </button>
                                              )}
                                              {mat.variants.map((v) => {
                                                const vCount = charmPlacements.filter(
                                                  (cp) => cp.materialId === mat.materialId && !cp.assortment && cp.variantId === v.id
                                                ).length;
                                                return (
                                                  <span key={v.id} className="inline-flex items-center">
                                                    <button
                                                      type="button"
                                                      onClick={() => addCharm(mat, slot.constructionMethodId, v.id)}
                                                      title={variantAttrs(v)}
                                                      className="px-2.5 py-1 rounded-lg text-[11px] border border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#B66F72] hover:text-[#B66F72] inline-flex items-center gap-1.5 rounded-r-none"
                                                    >
                                                      <VariantThumb variant={v} />
                                                      {v.variantName || v.variantSku || "Variant"}
                                                      {vCount > 0 && (
                                                        <span className="text-[#B66F72]">×{vCount}</span>
                                                      )}
                                                    </button>
                                                    {vCount > 0 && (
                                                      <button
                                                        type="button"
                                                        onClick={() => removeCharmMatching(mat.materialId, v.id, false)}
                                                        className="px-1 py-1 rounded-r-lg border border-l-0 border-[#E6D8D0] dark:border-border text-[#B66F72] hover:bg-[#B66F72]/15"
                                                        aria-label={`Remove ${v.variantName ?? "variant"} charms`}
                                                      >
                                                        <X className="w-3 h-3" />
                                                      </button>
                                                    )}
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          )}
                                          {atCap && cCount === 0 && (
                                            <p className="text-[10px] text-[#756861]/70 mt-1.5">{capHint}</p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                }
                                const active = sel?.materialId === mat.materialId;
                                return (
                                  <div
                                    key={mat.materialId}
                                    className={`rounded-xl border overflow-hidden transition-all ${open ? "col-span-full" : ""} ${
                                      active
                                        ? "border-[#B66F72] bg-[#B66F72]/5 ring-1 ring-[#B66F72]"
                                        : "border-[#E6D8D0] dark:border-border bg-white dark:bg-card"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        toggleMatExpanded(slot.constructionMethodId, mat.materialId);
                                        // One click selects: single-variant
                                        // materials pick their only variant,
                                        // multi-variant materials start on
                                        // "Any variant" — a variant chip then
                                        // refines the choice. Never wipes an
                                        // already-active variant.
                                        if (sel?.materialId !== mat.materialId) {
                                          selectMaterial(key, mat);
                                        }
                                      }}
                                      className="relative w-full flex flex-col items-center gap-1 px-2 py-2.5 text-center hover:bg-[#F6EFEA]/60 transition-colors"
                                    >
                                      <MaterialThumb mat={mat} className="w-11 h-11 rounded-xl" />
                                      <span className="text-[11px] font-medium text-[#3E2F2A] dark:text-foreground leading-tight line-clamp-2 w-full">
                                        {mat.materialName}
                                      </span>
                                      <span className="text-[9px] text-[#756861] dark:text-muted-foreground leading-tight">
                                        {inr(mat.baseSellingRate)} / unit
                                        {mat.requiredQuantity > 1 && ` · qty ${mat.requiredQuantity}`}
                                        {!mat.isOptional && " · req"}
                                        {active && sel && (
                                          <span className="block text-[#B66F72]">
                                            {variantLabelOf(mat, sel.variantId)}
                                          </span>
                                        )}
                                      </span>
                                      <span className="absolute top-1.5 right-1.5 flex items-center gap-1">
                                        {active && <Check className="w-3.5 h-3.5 text-[#B66F72]" />}
                                        <ChevronDown className={`w-3.5 h-3.5 text-[#756861] transition-transform ${open ? "rotate-180" : ""}`} />
                                      </span>
                                    </button>
                                    {open && (
                                      <div className="px-3 pb-3 pt-2 border-t border-[#F1E6DF] dark:border-border">
                                        {mat.selectionPolicy === "seller_random" ? (
                                          <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                                              The exact variant will be selected by our team when your piece is crafted.
                                            </p>
                                            {active && sel && (
                                              <button
                                                type="button"
                                                onClick={() => clearGroup(key)}
                                                className="inline-flex items-center gap-1 text-[10px] text-[#B66F72] hover:text-red-600 shrink-0"
                                              >
                                                <X className="w-3 h-3" /> Remove
                                              </button>
                                            )}
                                          </div>
                                        ) : mat.variants.length === 0 ? (
                                          <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] text-[#756861] dark:text-muted-foreground">No variants available.</p>
                                            {active && sel && (
                                              <button
                                                type="button"
                                                onClick={() => clearGroup(key)}
                                                className="inline-flex items-center gap-1 text-[10px] text-[#B66F72] hover:text-red-600 shrink-0"
                                              >
                                                <X className="w-3 h-3" /> Remove
                                              </button>
                                            )}
                                          </div>
                                        ) : (
                                          <div>
                                            <div className="flex flex-wrap gap-1.5">
                                            {mat.variants.length > 1 && (
                                              <button
                                                type="button"
                                                onClick={() => selectMaterialVariant(key, mat, ASSORTMENT)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all inline-flex items-center gap-1 ${
                                                  sel?.variantId === ASSORTMENT
                                                    ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                                    : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
                                                }`}
                                              >
                                                Any variant
                                                {active && sel?.variantId === ASSORTMENT && (
                                                  <X className="w-3 h-3" />
                                                )}
                                              </button>
                                            )}
                                            {mat.variants.map((v) => {
                                              const vActive = active && sel?.variantId === v.id;
                                              return (
                                                <button
                                                  key={v.id}
                                                  type="button"
                                                  onClick={() => selectMaterialVariant(key, mat, v.id)}
                                                  title={variantAttrs(v)}
                                                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all inline-flex items-center gap-1.5 ${
                                                    vActive
                                                      ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                                                      : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#B66F72] hover:text-[#B66F72]"
                                                  }`}
                                                >
                                                  <VariantThumb variant={v} />
                                                  {v.variantName || v.variantSku || "Variant"}
                                                  {vActive && <X className="w-3 h-3" />}
                                                </button>
                                              );
                                            })}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}

            {/* Price summary — sits below the full material/variant list */}
            <Card className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-xs text-[#756861] dark:text-muted-foreground">
                      {customizationCount} customization{customizationCount === 1 ? "" : "s"} selected
                    </p>
                    <p className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">
                      {quoteLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-[#B66F72] inline" />
                      ) : quote ? (
                        inr(quote.unitPrice)
                      ) : (
                        "—"
                      )}
                      <span className="text-sm text-[#756861] font-sans"> / piece</span>
                    </p>
                  </div>
                  <Button
                    onClick={handleAddToCart}
                    disabled={adding || quoteLoading || !quote}
                    className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
                  >
                    {adding ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <ShoppingBag className="w-4 h-4 mr-2" />
                    )}
                    Add to Cart
                  </Button>
                </div>

                {quoteError && (
                  <p className="text-xs text-[#B66F72] mb-2">{quoteError}</p>
                )}

                {quote?.priceBreakdown?.lines?.length ? (
                  <div className="border-t border-[#F1E6DF] dark:border-border pt-3 space-y-1">
                    {quote.priceBreakdown.lines.slice(0, 8).map((l, i) => (
                      <div key={i} className="flex justify-between text-xs text-[#756861] dark:text-muted-foreground">
                        <span className="truncate pr-3">{l.label}</span>
                        <span className="shrink-0">{l.amount === 0 ? "Included" : inr(l.amount)}</span>
                      </div>
                    ))}
                    {quote.priceBreakdown.lines.length > 8 && (
                      <p className="text-[10px] text-[#756861]/60">
                        +{quote.priceBreakdown.lines.length - 8} more line items
                      </p>
                    )}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}
