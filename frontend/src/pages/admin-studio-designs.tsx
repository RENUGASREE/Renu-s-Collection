import { useEffect, useState } from "react";
import { useSessionState } from "@/hooks/useSessionState";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import AdminNav from "@/components/AdminNav";
import StudioAdminNav from "@/components/StudioAdminNav";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage } from "@/lib/queryClient";
import {
  adminStudioApi,
  type StudioBaseDesign,
  type StudioBaseDesignComponent,
  type StudioCategoryMaterial,
  type StudioMaterial,
  type StudioLookups,
  type StudioMedia,
  type StudioCategory,
} from "@/lib/studioApi";
import { Plus, Pencil, Loader2, Gem, Trash2, CheckCircle2, XCircle, Image as ImageIcon, Boxes, ChevronDown, Power } from "lucide-react";
import { AssemblyGraphEditor } from "@/components/admin/AssemblyGraphEditor";
import { VisualAssemblyEditor } from "@/components/admin/VisualAssemblyEditor";

const EMPTY_DESIGN = {
  designCode: "",
  designName: "",
  description: "",
  categoryId: "",
  subcategoryId: "",
  additionalBaseCharge: 0,
  basePriceOverride: "",
  baseCharge: "", 
  isActive: false,
};

const EMPTY_COMPONENT = {
  categoryId: "",
  variantId: "",
  requiredQuantity: 1,
  unitId: "",
  isPrimaryMethod: false,
  positionOrder: 0,
};

// ---------------------------------------------------------------------------
// Design grouping: category (Memory Wire / Elastic Thread) -> subcategory
// (style) -> finish (Silver / Gold), parsed from design_code
// (MW-NOHANG-SILVER, ELASTIC-BRACELET-01, ...).
// ---------------------------------------------------------------------------
const SUB_LABELS: Record<string, string> = {
  NOHANG: "No Hanging",
  SINGLE: "Single Hanging",
  DOUBLE: "Double Hanging",
};
const FIN_LABELS: Record<string, string> = { SILVER: "Silver", GOLD: "Gold" };
const CATEGORY_ORDER = ["Memory Wire Bracelet", "Elastic Thread Bracelet", "Other Designs"];
const SUB_ORDER = ["No Hanging", "Single Hanging", "Double Hanging", "General"];
const FIN_ORDER = ["Silver", "Gold", "Other"];

function categorizeDesign(d: StudioBaseDesign) {
  const code = d.designCode ?? "";
  const parts = code.split("-");
  let cat = "Other Designs";
  let sub = "General";
  let fin = "Other";
  const isMw = parts[0] === "MW" || code.startsWith("MEMORY-WIRE");
  const isEl = parts[0] === "EL" || code.startsWith("ELASTIC");
  if (isMw) cat = "Memory Wire Bracelet";
  else if (isEl) cat = "Elastic Thread Bracelet";
  if ((isMw || isEl) && parts.length === 3) {
    sub = SUB_LABELS[parts[1]] ?? parts[1];
    fin = FIN_LABELS[parts[2]] ?? "Other";
  }
  return { cat, sub, fin };
}

export default function AdminStudioDesigns() {
  const { toast } = useToast();
  const [designs, setDesigns] = useState<StudioBaseDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  // Resolved construction profile per category node (role + permitted
  // materials) — categories replaced construction methods (migration 037).
  const [profiles, setProfiles] = useState<Record<string, { materials: StudioCategoryMaterial[] } | null>>({});
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [categories, setCategories] = useState<StudioCategory[]>([]);

  const [designDialog, setDesignDialog] = useSessionState("studio-designs:designDialog", false);
  const [editingDesign, setEditingDesign] = useSessionState<StudioBaseDesign | null>("studio-designs:editingDesign", null);
  const [designForm, setDesignForm] = useSessionState<any>("studio-designs:designForm", EMPTY_DESIGN);
  const [savingDesign, setSavingDesign] = useState(false);

  const [expandedId, setExpandedId] = useSessionState<string | null>("studio-designs:expandedId", null);
  const [detail, setDetail] = useState<{ components: StudioBaseDesignComponent[]; media: StudioMedia[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{ valid: boolean; errors: string[] } | null>(null);

  const [compDialog, setCompDialog] = useSessionState("studio-designs:compDialog", false);
  const [editingComp, setEditingComp] = useSessionState<StudioBaseDesignComponent | null>("studio-designs:editingComp", null);
  const [compForm, setCompForm] = useSessionState<any>("studio-designs:compForm", EMPTY_COMPONENT);
  const [savingComp, setSavingComp] = useState(false);

  const [visualDesign, setVisualDesign] = useSessionState<StudioBaseDesign | null>("studio-designs:visualDesign", null);

  // Collapsible group state for the category -> subcategory -> finish tree.
  const [openLevels, setOpenLevels] = useSessionState<Record<string, boolean>>("studio-designs:openLevels", {});
  const toggleLevel = (k: string) => setOpenLevels((p) => ({ ...p, [k]: !p[k] }));

  const load = async () => {
    try {
      setLoading(true);
      const [d, l, mats, cats] = await Promise.all([
        adminStudioApi.listBaseDesigns(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
        adminStudioApi.listCategories().catch(() => [] as StudioCategory[]),
      ]);
      setDesigns(Array.isArray(d) ? d : []);
      setLookups(l);
      setCategories(Array.isArray(cats) ? cats : []);
      const materialList = Array.isArray(mats) ? mats : [];
      const catList = Array.isArray(cats) ? cats : [];

      // Flatten the category tree (roots + subs) and resolve each node's
      // construction profile — permitted materials drive the variant picker.
      const flatCats: StudioCategory[] = [];
      for (const root of catList) {
        flatCats.push(root);
        for (const sub of root.subcategories ?? []) flatCats.push(sub);
      }
      const [materialsWithVariants, profileEntries] = await Promise.all([
        Promise.all(
          materialList.map(async (mat) => {
            try {
              const detail = await adminStudioApi.getMaterial(mat.id);
              return { ...mat, variants: detail.variants ?? [] } as StudioMaterial;
            } catch {
              return { ...mat, variants: [] } as StudioMaterial;
            }
          })
        ),
        Promise.all(
          flatCats.map(async (cat) => {
            try {
              const profile = await adminStudioApi.getCategoryProfile(cat.id);
              return [cat.id, profile ? { materials: profile.materials ?? [] } : null] as const;
            } catch {
              return [cat.id, null] as const;
            }
          })
        ),
      ]);
      setProfiles(Object.fromEntries(profileEntries));
      setMaterials(materialsWithVariants);
    } catch (err: any) {
      toast({ title: "Failed to load designs", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unitName = (id: string) =>
    lookups?.units.find((u: any) => u.id === id)?.unitName ??
    lookups?.units.find((u: any) => u.id === id)?.unitCode ??
    "—";

  // Flat category list (roots + subcategories) for pickers and name lookup.
  const flatCategories = (() => {
    const out: StudioCategory[] = [];
    for (const root of categories) {
      out.push(root);
      for (const sub of root.subcategories ?? []) out.push(sub);
    }
    return out;
  })();

  const categoryName = (id?: string | null) =>
    flatCategories.find((c) => c.id === id)?.name ?? "—";

  const categoryLabel = (c: StudioCategory) =>
    c.parentId ? `${flatCategories.find((p) => p.id === c.parentId)?.name ?? ""} — ${c.name}` : c.name;

  // Resolve a recipe component's variant -> material -> name for display
  const variantLabel = (variantId: string) => {
    for (const mat of materials) {
      const v = (mat.variants ?? []).find((vv) => vv.id === variantId);
      if (v) return `${mat.materialName} — ${v.variantName || v.variantSku || v.id.slice(0, 8)}`;
    }
    return variantId.slice(0, 8);
  };

  // Variants available for a chosen category: materials permitted by that
  // category's construction profile (resolved up the category ancestry).
  const variantsForCategory = (categoryId: string) => {
    const profile = profiles[categoryId];
    // No resolved profile (or none configured) = unrestricted, matching the
    // server rule that an empty permitted-materials list imposes no filter.
    const permittedMaterialIds = new Set<string>();
    for (const r of profile?.materials ?? []) if (r.materialId) permittedMaterialIds.add(r.materialId);
    const out: Array<{ material: StudioMaterial; variant: any }> = [];
    for (const mat of materials) {
      if (!mat.isActive) continue;
      if (permittedMaterialIds.size > 0 && !permittedMaterialIds.has(mat.id)) continue;
      for (const v of mat.variants ?? []) {
        if (v.isActive) out.push({ material: mat, variant: v });
      }
    }
    return out;
  };

  // expandedId persists across navigation (session state) but `detail` does
  // not — re-fetch it on return or the expanded panel shows stale empty data.
  useEffect(() => {
    if (!expandedId || detail !== null || detailLoading) return;
    let cancelled = false;
    setDetailLoading(true);
    adminStudioApi
      .getBaseDesign(expandedId)
      .then((data) => {
        if (!cancelled) setDetail({ components: data.components ?? [], media: data.media ?? [] });
      })
      .catch(() => {
        if (!cancelled) setDetail({ components: [], media: [] });
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId]);

  const toggleExpand = async (d: StudioBaseDesign) => {
    if (expandedId === d.id) {
      setExpandedId(null);
      setDetail(null);
      setValidationResult(null);
      return;
    }
    setExpandedId(d.id);
    setValidationResult(null);
    // detail fetch is now handled by the useEffect on expandedId
  };

  const saveDesign = async () => {
    setSavingDesign(true);
    try {
      const body = {
        designCode: designForm.designCode,
        designName: designForm.designName,
        description: designForm.description || null,
        categoryId: designForm.categoryId || null,
        subcategoryId: designForm.subcategoryId || null,
        additionalBaseCharge: Number(designForm.additionalBaseCharge) || 0,
        basePriceOverride: designForm.basePriceOverride === "" ? null : Number(designForm.basePriceOverride),
        baseCharge: designForm.baseCharge === "" ? null : Number(designForm.baseCharge),
        isActive: designForm.isActive,
      };
      if (editingDesign) {
        await adminStudioApi.updateBaseDesign(editingDesign.id, body);
      } else {
        await adminStudioApi.createBaseDesign(body);
      }
      toast({ title: editingDesign ? "Design updated" : "Design created" });
      setDesignDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingDesign(false);
    }
  };

  const runValidate = async (id: string) => {
    setValidating(true);
    try {
      const result = await adminStudioApi.validateBaseDesign(id);
      setValidationResult(result);
      if (result.valid) {
        toast({ title: "Design is valid and publishable" });
      }
    } catch (err: any) {
      toast({ title: "Validation failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setValidating(false);
    }
  };

  const openCreateComp = () => {
    setEditingComp(null);
    setCompForm(EMPTY_COMPONENT);
    setCompDialog(true);
  };

  const openEditComp = (c: StudioBaseDesignComponent) => {
    setEditingComp(c);
    setCompForm({
      categoryId: c.categoryId ?? c.constructionMethodId ?? "",
      variantId: c.variantId,
      requiredQuantity: c.requiredQuantity,
      unitId: c.unitId,
      isPrimaryMethod: c.isPrimaryMethod,
      positionOrder: c.positionOrder,
    });
    setCompDialog(true);
  };

  const saveComp = async () => {
    if (!expandedId) return;
    setSavingComp(true);
    try {
      const body = {
        baseDesignId: expandedId,
        categoryId: compForm.categoryId || undefined,
        variantId: compForm.variantId,
        requiredQuantity: Number(compForm.requiredQuantity) || 1,
        unitId: compForm.unitId,
        isPrimaryMethod: compForm.isPrimaryMethod,
        positionOrder: Number(compForm.positionOrder) || 0,
      };
      if (editingComp) {
        const { baseDesignId, ...rest } = body;
        await adminStudioApi.updateBaseDesignComponent(editingComp.id, rest);
      } else {
        await adminStudioApi.createBaseDesignComponent(body);
      }
      toast({ title: editingComp ? "Component updated" : "Component added" });
      setCompDialog(false);
      const data = await adminStudioApi.getBaseDesign(expandedId);
      setDetail({ components: data.components ?? [], media: data.media ?? [] });
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingComp(false);
    }
  };

  const deleteComp = async (c: StudioBaseDesignComponent) => {
    try {
      await adminStudioApi.deleteBaseDesignComponent(c.id);
      if (expandedId) {
        const data = await adminStudioApi.getBaseDesign(expandedId);
        setDetail({ components: data.components ?? [], media: data.media ?? [] });
      }
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const toggleDesignActive = async (d: StudioBaseDesign) => {
    try {
      await adminStudioApi.updateBaseDesign(d.id, { isActive: !d.isActive });
      toast({ title: d.isActive ? "Design unpublished" : "Design published" });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteDesign = async (d: StudioBaseDesign) => {
    if (!window.confirm(`Delete "${d.designName}" (${d.designCode})? This permanently removes the design and its recipe components.`)) return;
    try {
      await adminStudioApi.deleteBaseDesign(d.id);
      if (expandedId === d.id) setExpandedId(null);
      toast({ title: "Design deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  // Category -> subcategory -> finish -> designs tree.
  // Linked studio categories take precedence; design_code parsing is the
  // fallback for designs that have no category assigned yet.
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const rootCategories = categories.filter((c) => !c.parentId);
  const subcategoriesOf = (catId: string) => categories.filter((c) => c.parentId === catId);
  const designTree = new Map<string, Map<string, Map<string, StudioBaseDesign[]>>>();
  for (const d of designs) {
    const parsed = categorizeDesign(d);
    let cat = parsed.cat;
    let sub = parsed.sub;
    const fin = parsed.fin;
    if (d.categoryId) {
      const linked = categoryById.get(d.categoryId);
      if (linked) cat = linked.name;
    }
    if (d.subcategoryId) {
      const linkedSub = categoryById.get(d.subcategoryId);
      if (linkedSub) sub = linkedSub.name;
    }
    if (!designTree.has(cat)) designTree.set(cat, new Map());
    const subs = designTree.get(cat)!;
    if (!subs.has(sub)) subs.set(sub, new Map());
    const fins = subs.get(sub)!;
    if (!fins.has(fin)) fins.set(fin, []);
    fins.get(fin)!.push(d);
  }
  const byOrder = <T,>(keys: string[], order: string[]) =>
    [...keys].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Base Designs | Studio Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Base Designs</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Fixed recipes for Design Your Own. Customers customize materials only — never the recipe.
            </p>
          </div>
          <Button onClick={() => { setEditingDesign(null); setDesignForm(EMPTY_DESIGN); setDesignDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white self-start">
            <Plus className="w-4 h-4 mr-2" /> New Design
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" />
          </div>
        ) : designs.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border">
            <CardContent className="p-10 text-center text-sm text-[#756861]">
              No base designs yet. Create one, add recipe components, then validate and publish.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {CATEGORY_ORDER.map((cat) => {
              const subs = designTree.get(cat);
              if (!subs || subs.size === 0) return null;
              const catKey = `cat:${cat}`;
              const catOpen = !!openLevels[catKey];
              const catCount = [...subs.values()].reduce(
                (n, fins) => n + [...fins.values()].reduce((m, ds) => m + ds.length, 0),
                0
              );
              const catPublished = [...subs.values()].reduce(
                (n, fins) => n + [...fins.values()].reduce((m, ds) => m + ds.filter((d) => d.isActive).length, 0),
                0
              );
              return (
                <Card key={cat} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleLevel(catKey)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F6EFEA]/60 transition-colors"
                  >
                    <span className="min-w-0">
                      <span className="font-serif text-lg text-[#3E2F2A] dark:text-foreground">{cat}</span>
                      <span className="ml-2 text-[11px] text-[#756861]">
                        {catCount} design{catCount === 1 ? "" : "s"} · {catPublished} published
                      </span>
                    </span>
                    <ChevronDown className={`w-4 h-4 text-[#756861] shrink-0 transition-transform ${catOpen ? "rotate-180" : ""}`} />
                  </button>
                  {catOpen && (
                    <div className="px-4 pb-4 pt-3 border-t border-[#F1E6DF] dark:border-border space-y-2">
                      {byOrder([...subs.keys()], SUB_ORDER).map((sub) => {
                        const fins = subs.get(sub)!;
                        const subKey = `sub:${cat}|${sub}`;
                        const subOpen = !!openLevels[subKey];
                        const subCount = [...fins.values()].reduce((n, ds) => n + ds.length, 0);
                        const subPublished = [...fins.values()].reduce((n, ds) => n + ds.filter((d) => d.isActive).length, 0);
                        return (
                          <div key={sub} className="rounded-xl border border-[#E6D8D0] dark:border-border overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleLevel(subKey)}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-[#F6EFEA]/60 transition-colors"
                            >
                              <span className="text-sm font-medium text-[#3E2F2A] dark:text-foreground">{sub}</span>
                              <span className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] text-[#756861]">{subCount} · {subPublished} pub</span>
                                <ChevronDown className={`w-3.5 h-3.5 text-[#756861] transition-transform ${subOpen ? "rotate-180" : ""}`} />
                              </span>
                            </button>
                            {subOpen && (
                              <div className="border-t border-[#F1E6DF] dark:border-border px-3 py-3 space-y-4">
                                {byOrder([...fins.keys()], FIN_ORDER).map((fin) => {
                                  const finDesigns = fins.get(fin)!;
                                  const finKey = `fin:${cat}|${sub}|${fin}`;
                                  const finOpen = !!openLevels[finKey];
                                  return (
                                    <div key={fin}>
                                      <button
                                        type="button"
                                        onClick={() => toggleLevel(finKey)}
                                        className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#756861] hover:text-[#B66F72] transition-colors mb-2"
                                      >
                                        <span>{fin}</span>
                                        <span className="font-normal normal-case">({finDesigns.length})</span>
                                        <ChevronDown className={`w-3 h-3 transition-transform ${finOpen ? "rotate-180" : ""}`} />
                                      </button>
                                      {finOpen && (
                                        <div className="space-y-3">
                                          {finDesigns.map((d) => (
              <Card key={d.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <button className="flex items-center gap-3 text-left flex-1 min-w-0" onClick={() => toggleExpand(d)}>
                      <Gem className="w-5 h-5 text-[#B66F72] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-[#3E2F2A] dark:text-foreground">{d.designName}</span>
                          <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{d.designCode}</Badge>
                          {d.isActive ? (
                            <Badge className="text-[10px] bg-green-100 text-green-700 border-0">Published</Badge>
                          ) : (
                            <Badge className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">Draft</Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#756861] mt-0.5">
                          {d.description ? `${d.description.slice(0, 80)}${d.description.length > 80 ? "…" : ""}` : "No description"}
                          {d.basePriceOverride != null && ` · override ₹${d.basePriceOverride}`}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setVisualDesign(d)}
                        title="Visual editor — drag hardware nodes on the bracelet canvas"
                        className="border-[#B66F72]/40 text-[#B66F72] hover:bg-[#B66F72]/5"
                      >
                        <Boxes className="w-3.5 h-3.5 mr-1" /> Visual editor
                      </Button>
                      <Button
                        variant={expandedId === d.id ? "default" : "outline"}
                        size="sm"
                        onClick={() => toggleExpand(d)}
                        title="Edit recipe components and assembly structure"
                        className={expandedId === d.id ? "bg-[#B66F72] hover:bg-[#A05A5D] text-white" : ""}
                      >
                        <Pencil className="w-3.5 h-3.5 mr-1" /> Edit design
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => runValidate(d.id)} disabled={validating}>
                        {validating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Validate"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        title="Edit name, description and pricing"
                        onClick={() => { setEditingDesign(d); setDesignForm({ designCode: d.designCode, designName: d.designName, description: d.description ?? "", categoryId: d.categoryId ?? "", subcategoryId: d.subcategoryId ?? "", additionalBaseCharge: d.additionalBaseCharge, basePriceOverride: d.basePriceOverride ?? "", baseCharge: d.baseCharge ?? "", isActive: d.isActive }); setDesignDialog(true); }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title={d.isActive ? "Unpublish (hide from customers)" : "Publish"}
                        onClick={() => toggleDesignActive(d)}
                      >
                        <Power className={`w-3.5 h-3.5 ${d.isActive ? "text-green-600" : "text-[#756861]"}`} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Delete design"
                        onClick={() => deleteDesign(d)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  </div>

                  {expandedId === d.id && (
                    <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
                      {detailLoading ? (
                        <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-[#B66F72]" /></div>
                      ) : (
                        <>
                          {validationResult && (
                            <div className={`mb-3 rounded-lg border p-3 text-sm ${validationResult.valid ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"}`}>
                              <div className="flex items-center gap-2 font-medium">
                                {validationResult.valid ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                                {validationResult.valid ? "Recipe is valid" : "Recipe has problems"}
                              </div>
                              {!validationResult.valid && validationResult.errors?.length > 0 && (
                                <ul className="list-disc ml-6 mt-1 text-xs space-y-0.5">
                                  {validationResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                                </ul>
                              )}
                            </div>
                          )}

                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Recipe components</p>
                            <Button variant="outline" size="sm" onClick={openCreateComp}>
                              <Plus className="w-3.5 h-3.5 mr-1" /> Add component
                            </Button>
                          </div>
                          {!detail || detail.components.length === 0 ? (
                            <p className="text-xs text-[#756861]">No recipe components. Add at least one with a primary method.</p>
                          ) : (
                            <div className="space-y-1.5">
                              {detail.components
                                .slice()
                                .sort((a, b) => a.positionOrder - b.positionOrder)
                                .map((c) => (
                                  <div key={c.id} className="flex items-center justify-between rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm text-[#3E2F2A] dark:text-foreground">
                                          {categoryName(c.categoryId ?? c.constructionMethodId)}
                                        </span>
                                        {c.isPrimaryMethod && (
                                          <Badge className="text-[10px] bg-[#B66F72]/15 text-[#B66F72] border-0">Primary</Badge>
                                        )}
                                      </div>
                                      <p className="text-xs text-[#756861]">
                                        {variantLabel(c.variantId)} · {c.requiredQuantity} {unitName(c.unitId)}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <Button variant="ghost" size="sm" onClick={() => openEditComp(c)}>
                                        <Pencil className="w-3.5 h-3.5" />
                                      </Button>
                                      <Button variant="ghost" size="sm" onClick={() => deleteComp(c)}>
                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                            </div>
                          )}

                          {/* Advanced fallback — the Visual editor button above is the
                              primary way to edit positions on the bracelet canvas. */}
                          <AssemblyGraphEditor design={d} materials={materials} onSaved={load} />

                          {detail && detail.media.length > 0 && (
                            <div className="mt-4">
                              <p className="text-xs font-medium text-[#756861] uppercase tracking-wide mb-2">Linked media</p>
                              <div className="flex gap-2 flex-wrap">
                                {detail.media.map((m) => (
                                  <a key={m.id} href={m.storageUrl ?? "#"} target="_blank" rel="noreferrer" className="block w-16 h-16 rounded-lg overflow-hidden border border-[#E6D8D0]">
                                    {m.storageUrl ? (
                                      <img src={m.storageUrl} alt={m.altText ?? ""} className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center bg-[#F6EFEA]"><ImageIcon className="w-4 h-4 text-[#D8C4BC]" /></div>
                                    )}
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Design dialog */}
      <Dialog open={designDialog} onOpenChange={setDesignDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingDesign ? "Edit Base Design" : "New Base Design"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Design code *</Label>
                <Input value={designForm.designCode} onChange={(e) => setDesignForm({ ...designForm, designCode: e.target.value })} />
              </div>
              <div>
                <Label>Design name *</Label>
                <Input value={designForm.designName} onChange={(e) => setDesignForm({ ...designForm, designName: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={designForm.description} onChange={(e) => setDesignForm({ ...designForm, description: e.target.value })} rows={2} />
            </div>
            {categories.length > 0 && (
              <div className="border-t border-[#E6D8D0] dark:border-border pt-3">
                <Label className="text-xs font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground mb-2">Category & Subcategory</Label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Category</Label>
                    <Select
                      value={designForm.categoryId || "__none__"}
                      onValueChange={(v) => setDesignForm({ ...designForm, categoryId: v === "__none__" ? "" : v, subcategoryId: "" })}
                    >
                      <SelectTrigger><SelectValue placeholder="Uncategorized" /></SelectTrigger>
                      <SelectContent className="max-h-48 overflow-y-auto">
                        <SelectItem value="__none__">Uncategorized</SelectItem>
                        {rootCategories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Subcategory</Label>
                    <Select
                      value={designForm.subcategoryId || "__none__"}
                      onValueChange={(v) => setDesignForm({ ...designForm, subcategoryId: v === "__none__" ? "" : v })}
                      disabled={!designForm.categoryId}
                    >
                      <SelectTrigger><SelectValue placeholder={designForm.categoryId ? "None" : "Pick a category first"} /></SelectTrigger>
                      <SelectContent className="max-h-48 overflow-y-auto">
                        <SelectItem value="__none__">None</SelectItem>
                        {subcategoriesOf(designForm.categoryId).map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Links this design to the customer-facing Studio gallery card.</p>
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Base charge (₹)</Label>
                <Input type="number" min={0} step="0.01" value={designForm.baseCharge} onChange={(e) => setDesignForm({ ...designForm, baseCharge: e.target.value })} placeholder="Optional" />
                <p className="text-xs text-muted-foreground mt-1">Collapses recipe material lines into one line. Blank = itemized.</p>
              </div>
              <div>
                <Label>Additional base charge (₹)</Label>
                <Input type="number" min={0} value={designForm.additionalBaseCharge} onChange={(e) => setDesignForm({ ...designForm, additionalBaseCharge: e.target.value })} />
              </div>
              <div>
                <Label>Base price override (₹)</Label>
                <Input type="number" min={0} value={designForm.basePriceOverride} onChange={(e) => setDesignForm({ ...designForm, basePriceOverride: e.target.value })} placeholder="Optional" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={designForm.isActive} onCheckedChange={(v) => setDesignForm({ ...designForm, isActive: v })} />
              <Label>Published (visible to customers)</Label>
            </div>
            {designForm.isActive && !editingDesign && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                Tip: create as draft first, add recipe components, run Validate, then publish.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDesignDialog(false)}>Cancel</Button>
            <Button onClick={saveDesign} disabled={savingDesign || !designForm.designCode || !designForm.designName} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingDesign && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingDesign ? "Save changes" : "Create design"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Component dialog */}
      <Dialog open={compDialog} onOpenChange={setCompDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingComp ? "Edit Recipe Component" : "Add Recipe Component"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Category *</Label>
              <Select value={compForm.categoryId} onValueChange={(v) => setCompForm({ ...compForm, categoryId: v, variantId: "" })}>
                <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  {flatCategories.filter((c) => c.isActive !== false).map((c) => (
                    <SelectItem key={c.id} value={c.id}>{categoryLabel(c)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-[#756861] mt-1">
                The category's construction profile defines which materials this component may use. Leave empty to use the design's own category.
              </p>
            </div>
            <div>
              <Label>Fixed variant * <span className="text-xs text-[#756861] font-normal">(explicit selection required)</span></Label>
              <Select value={compForm.variantId} onValueChange={(v) => setCompForm({ ...compForm, variantId: v })} disabled={!compForm.categoryId}>
                <SelectTrigger><SelectValue placeholder={compForm.categoryId ? "Select variant" : "Choose a category first"} /></SelectTrigger>
                <SelectContent>
                  {variantsForCategory(compForm.categoryId).map(({ material, variant }) => (
                    <SelectItem key={variant.id} value={variant.id}>
                      {material.materialName} — {variant.variantName || variant.variantSku || variant.id.slice(0, 8)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Quantity *</Label>
                <Input type="number" min={0} step="any" value={compForm.requiredQuantity} onChange={(e) => setCompForm({ ...compForm, requiredQuantity: e.target.value })} />
              </div>
              <div>
                <Label>Unit *</Label>
                <Select value={compForm.unitId} onValueChange={(v) => setCompForm({ ...compForm, unitId: v })}>
                  <SelectTrigger><SelectValue placeholder="Unit" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.units ?? []).filter((u: any) => u.isActive !== false).map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>{u.unitName || u.unitCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Position</Label>
                <Input type="number" min={0} value={compForm.positionOrder} onChange={(e) => setCompForm({ ...compForm, positionOrder: e.target.value })} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={compForm.isPrimaryMethod} onCheckedChange={(v) => setCompForm({ ...compForm, isPrimaryMethod: v })} />
              <Label>Primary category profile (exactly one per design)</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompDialog(false)}>Cancel</Button>
            <Button onClick={saveComp} disabled={savingComp || !compForm.variantId || !compForm.unitId || Number(compForm.requiredQuantity) <= 0} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingComp && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingComp ? "Save changes" : "Add component"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Visual assembly editor — drag hardware nodes on the bracelet canvas.
          Edits the same assemblyStructure the customer renderer consumes. */}
      <Dialog open={!!visualDesign} onOpenChange={(o) => { if (!o) setVisualDesign(null); }}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit Visual Structure — {visualDesign?.designName}
              <span className="block text-xs font-normal text-[#756861] mt-1">
                Drag connector, jump ring, chain, clasp and charm-anchor nodes. Positions save into the assembly structure used by the customer preview.
              </span>
            </DialogTitle>
          </DialogHeader>
          {visualDesign && (
            <VisualAssemblyEditor
              key={visualDesign.id}
              design={visualDesign}
              materials={materials}
              onSaved={() => { load(); }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
