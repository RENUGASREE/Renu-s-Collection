import { useEffect, useMemo, useRef, useState } from "react";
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
import { adminStudioApi, uploadStudioMedia, type StudioMaterial, type StudioVariantRecord, type StudioLookups } from "@/lib/studioApi";
import { getAssetUrl } from "@/lib/queryClient";
import { optimizeImageFile, type OptimizedImage } from "@/lib/imageOptimizer";
import ImageOptimizationReview from "@/components/admin/ImageOptimizationReview";
import { Search, Plus, Pencil, Package, Loader2, ImagePlus, ImageOff, Trash2, Power } from "lucide-react";

const EMPTY_MATERIAL = {
  materialCode: "",
  materialName: "",
  materialTypeId: "",
  description: "",
  baseUnitId: "",
  baseSellingRate: 0,
  purchaseCost: "",
  purchaseCostModifier: "",
  internalLabourCost: "",
  finish: "",
  isActive: true,
};

const EMPTY_VARIANT = {
  variantSku: "",
  variantName: "",
  initialStock: "",
  sizeMm: "",
  sellingRateModifier: 0,
  lowStockThreshold: "",
  minCount: "",
  maxCount: "",
  isActive: true,
  linkToCustomization: true,
};

export default function AdminStudioMaterials() {
  const { toast } = useToast();
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [materialDialog, setMaterialDialog] = useSessionState("studio-materials:materialDialog", false);
  const [editingMaterial, setEditingMaterial] = useSessionState<StudioMaterial | null>("studio-materials:editingMaterial", null);
  const [materialForm, setMaterialForm] = useSessionState<any>("studio-materials:materialForm", EMPTY_MATERIAL);
  const [savingMaterial, setSavingMaterial] = useState(false);

  const [variantDialog, setVariantDialog] = useSessionState("studio-materials:variantDialog", false);
  const [editingVariant, setEditingVariant] = useSessionState<StudioVariantRecord | null>("studio-materials:editingVariant", null);
  const [variantMaterialId, setVariantMaterialId] = useSessionState<string>("studio-materials:variantMaterialId", "");
  const [variantForm, setVariantForm] = useSessionState<any>("studio-materials:variantForm", EMPTY_VARIANT);
  const [variantAttrRows, setVariantAttrRows] = useSessionState<Array<{ key: string; value: string }>>(
    "studio-materials:variantAttrRows",
    []
  );
  const [savingVariant, setSavingVariant] = useState(false);
  const [variantStock, setVariantStock] = useState<{ inventory: any; available: number } | null>(null);
  const [variantStockLoading, setVariantStockLoading] = useState(false);
  const [stockUpdate, setStockUpdate] = useState({ mode: "restock" as "restock" | "adjust", quantity: "", applying: false });

  const [expandedId, setExpandedId] = useSessionState<string | null>("studio-materials:expandedId", null);
  const [detailVariants, setDetailVariants] = useState<Record<string, StudioVariantRecord[]>>({});
  const [detailMedia, setDetailMedia] = useState<Record<string, any[]>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<{ materialId: string; variantId?: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reviewItems, setReviewItems] = useState<OptimizedImage[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [m, l] = await Promise.all([
        adminStudioApi.listMaterials(),
        adminStudioApi.getLookups(),
      ]);
      setMaterials(Array.isArray(m) ? m : []);
      setLookups(l);
    } catch (err: any) {
      toast({ title: "Failed to load materials", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (typeFilter !== null && m.materialTypeId !== typeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.materialName?.toLowerCase().includes(q) ||
        m.materialCode?.toLowerCase().includes(q)
      );
    });
  }, [materials, search, typeFilter]);

  const typeName = (id: string) =>
    lookups?.materialTypes.find((t: any) => t.id === id)?.typeName ??
    lookups?.materialTypes.find((t: any) => t.id === id)?.typeCode ??
    "—";
  const unitName = (id: string) =>
    lookups?.units.find((u: any) => u.id === id)?.unitName ??
    lookups?.units.find((u: any) => u.id === id)?.unitCode ??
    "—";

  const openCreateMaterial = () => {
    setEditingMaterial(null);
    setMaterialForm(EMPTY_MATERIAL);
    setMaterialDialog(true);
  };

  const openEditMaterial = (m: StudioMaterial) => {
    setEditingMaterial(m);
    setMaterialForm({
      materialCode: m.materialCode,
      materialName: m.materialName,
      materialTypeId: m.materialTypeId,
      description: m.description ?? "",
      baseUnitId: m.baseUnitId,
      baseSellingRate: m.baseSellingRate,
      purchaseCost: m.purchaseCost ?? "",
      purchaseCostModifier: m.purchaseCostModifier ?? "",
      internalLabourCost: m.internalLabourCost ?? "",
      finish: m.finish ?? "",
      isActive: m.isActive,
    });
    setMaterialDialog(true);
  };

  const saveMaterial = async () => {
    setSavingMaterial(true);
    try {
      const body = {
        materialCode: materialForm.materialCode,
        materialName: materialForm.materialName,
        materialTypeId: materialForm.materialTypeId,
        description: materialForm.description || null,
        baseUnitId: materialForm.baseUnitId,
        baseSellingRate: Number(materialForm.baseSellingRate) || 0,
        purchaseCost: materialForm.purchaseCost === "" ? null : Number(materialForm.purchaseCost),
        purchaseCostModifier:
          materialForm.purchaseCostModifier === "" ? null : Number(materialForm.purchaseCostModifier),
        internalLabourCost:
          materialForm.internalLabourCost === "" ? null : Number(materialForm.internalLabourCost),
        finish: materialForm.finish?.trim() ? materialForm.finish.trim() : null,
        isActive: materialForm.isActive,
      };
      if (editingMaterial) {
        await adminStudioApi.updateMaterial(editingMaterial.id, body);
      } else {
        await adminStudioApi.createMaterial(body);
      }
      toast({ title: editingMaterial ? "Material updated" : "Material created" });
      setMaterialDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingMaterial(false);
    }
  };

  const toggleExpand = async (m: StudioMaterial) => {
    if (expandedId === m.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(m.id);
    if (!detailVariants[m.id]) {
      setDetailLoading(m.id);
      try {
        const detail = await adminStudioApi.getMaterial(m.id);
        setDetailVariants((prev) => ({ ...prev, [m.id]: detail.variants ?? [] }));
        setDetailMedia((prev) => ({ ...prev, [m.id]: (detail as any).media ?? [] }));
      } catch {
        setDetailVariants((prev) => ({ ...prev, [m.id]: [] }));
        setDetailMedia((prev) => ({ ...prev, [m.id]: [] }));
      } finally {
        setDetailLoading(null);
      }
    }
  };

  const reloadMaterialDetail = async (materialId: string) => {
    try {
      const detail = await adminStudioApi.getMaterial(materialId);
      setDetailVariants((prev) => ({ ...prev, [materialId]: detail.variants ?? [] }));
      setDetailMedia((prev) => ({ ...prev, [materialId]: (detail as any).media ?? [] }));
    } catch { /* non-fatal */ }
  };

  const pickImage = (materialId: string, variantId?: string) => {
    setUploadTarget({ materialId, variantId });
    fileInputRef.current?.click();
  };

  const onImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !uploadTarget) return;
    // Optimize in-browser with the variant or material profile, then review.
    const optimized = await optimizeImageFile(
      file,
      uploadTarget.variantId ? "studio_variant" : "studio_material"
    );
    setReviewItems([optimized]);
    setReviewOpen(true);
  };

  const confirmImageUpload = async (filesToUpload: File[]) => {
    const target = uploadTarget;
    if (!target || filesToUpload.length === 0) {
      setReviewOpen(false);
      return;
    }
    setReviewOpen(false);
    setUploading(true);
    try {
      await uploadStudioMedia(filesToUpload[0], {
        materialId: target.materialId,
        variantId: target.variantId,
        altText: filesToUpload[0].name,
        isPrimary: true,
      });
      toast({ title: target.variantId ? "Variant image uploaded" : "Material image uploaded" });
      await reloadMaterialDetail(target.materialId);
    } catch (err: any) {
      toast({ title: "Upload failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setUploading(false);
      setUploadTarget(null);
    }
  };

  const removeImage = async (link: any) => {
    try {
      await adminStudioApi.unlinkMediaFromMaterial(link.mediaId, link.materialId, link.variantId);
      toast({ title: "Image removed" });
      await reloadMaterialDetail(link.materialId);
    } catch (err: any) {
      toast({ title: "Remove failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const loadVariantStock = async (variantId: string, materialId: string) => {
    const unitId = materials.find((m) => m.id === materialId)?.baseUnitId;
    if (!unitId) {
      setVariantStock(null);
      return;
    }
    setVariantStockLoading(true);
    try {
      const data = await adminStudioApi.getInventory(variantId, unitId);
      setVariantStock(data);
    } catch {
      setVariantStock(null);
    } finally {
      setVariantStockLoading(false);
    }
  };

  const openCreateVariant = (materialId: string) => {
    setVariantMaterialId(materialId);
    setEditingVariant(null);
    setVariantForm(EMPTY_VARIANT);
    setVariantAttrRows([]);
    setVariantStock(null);
    setStockUpdate({ mode: "restock", quantity: "", applying: false });
    setVariantDialog(true);
  };

  const openEditVariant = (v: StudioVariantRecord) => {
    setVariantMaterialId(v.materialId);
    setEditingVariant(v);
    setStockUpdate({ mode: "restock", quantity: "", applying: false });
    loadVariantStock(v.id, v.materialId);
    const vAttrs = (v.variantAttributes ?? {}) as Record<string, any>;
    setVariantForm({
      variantSku: v.variantSku ?? "",
      variantName: v.variantName ?? "",
      initialStock: "",
      sizeMm: vAttrs.sizeMm ?? vAttrs.diameterMm ?? "",
      sellingRateModifier: v.sellingRateModifier ?? 0,
      lowStockThreshold: v.lowStockThreshold != null ? String(v.lowStockThreshold) : "",
      minCount: v.minCount != null ? String(v.minCount) : "",
      maxCount: v.maxCount != null ? String(v.maxCount) : "",
      isActive: v.isActive,
      linkToCustomization: v.linkToCustomization !== false,
    });
    // sizeMm/diameterMm are edited via the dedicated field — keep them out of rows.
    setVariantAttrRows(
      Object.entries(vAttrs)
        .filter(([k]) => k !== "sizeMm" && k !== "diameterMm")
        .map(([key, value]) => ({
          key,
          value: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value),
        }))
    );
    setVariantDialog(true);
  };

  const coerceAttrValue = (raw: string): any => {
    const t = raw.trim();
    if (t === "true") return true;
    if (t === "false") return false;
    if (t !== "" && !Number.isNaN(Number(t))) return Number(t);
    return raw;
  };

  const saveVariant = async () => {
    setSavingVariant(true);
    try {
      const attrs: Record<string, any> = {};
      for (const row of variantAttrRows) {
        const key = row.key.trim();
        if (!key) continue;
        attrs[key] = coerceAttrValue(row.value);
      }
      const sizeMmNum = variantForm.sizeMm === "" ? null : Number(variantForm.sizeMm);
      if (sizeMmNum != null && !Number.isNaN(sizeMmNum)) {
        attrs.sizeMm = sizeMmNum;
        attrs.diameterMm = sizeMmNum;
      } else {
        delete attrs.sizeMm;
        delete attrs.diameterMm;
      }
      const body = {
        variantSku: variantForm.variantSku,
        variantName: variantForm.variantName,
        variantAttributes: attrs,
        sellingRateModifier: Number(variantForm.sellingRateModifier) || 0,
        lowStockThreshold: variantForm.lowStockThreshold === "" ? null : Number(variantForm.lowStockThreshold),
        minCount: variantForm.minCount === "" ? null : Number(variantForm.minCount),
        maxCount: variantForm.maxCount === "" ? null : Number(variantForm.maxCount),
        isActive: variantForm.isActive,
        linkToCustomization: variantForm.linkToCustomization !== false,
      };
      if (editingVariant) {
        await adminStudioApi.updateVariant(editingVariant.id, body);
      } else {
        const created = await adminStudioApi.createVariant({ ...body, materialId: variantMaterialId });
        // Opening stock — creates the inventory row + audited movement.
        const openingQty = Number(variantForm.initialStock);
        const unitId = materials.find((m) => m.id === variantMaterialId)?.baseUnitId;
        if (created?.id && unitId && Number.isFinite(openingQty) && openingQty > 0) {
          try {
            await adminStudioApi.restock({
              variantId: created.id,
              unitId,
              quantity: openingQty,
              notes: "Opening stock",
            });
          } catch (stockErr: any) {
            toast({
              title: "Variant created, but stock failed",
              description: formatApiErrorMessage(stockErr),
              variant: "destructive",
            });
          }
        }
      }
      toast({ title: editingVariant ? "Variant updated" : "Variant created" });
      setVariantDialog(false);
      // refresh expanded variants
      if (variantMaterialId) {
        const detail = await adminStudioApi.getMaterial(variantMaterialId);
        setDetailVariants((prev) => ({ ...prev, [variantMaterialId]: detail.variants ?? [] }));
      }
      load();
    } catch (err: any) {
      toast({
        title: "Save failed",
        description: formatApiErrorMessage(err),
        variant: "destructive",
      });
    } finally {
      setSavingVariant(false);
    }
  };

  const applyStockUpdate = async () => {
    if (!editingVariant) return;
    const qty = Number(stockUpdate.quantity);
    const unitId = materials.find((m) => m.id === variantMaterialId)?.baseUnitId;
    if (!unitId) {
      toast({ title: "Cannot update stock", description: "Material unit not found.", variant: "destructive" });
      return;
    }
    if (!Number.isFinite(qty) || qty === 0 || (stockUpdate.mode === "restock" && qty < 0)) {
      toast({ title: "Invalid quantity", description: stockUpdate.mode === "restock" ? "Enter a positive quantity to add." : "Enter a non-zero delta (+ or −).", variant: "destructive" });
      return;
    }
    setStockUpdate((s) => ({ ...s, applying: true }));
    try {
      const notes = "Stock update via variant form";
      if (stockUpdate.mode === "restock") {
        await adminStudioApi.restock({ variantId: editingVariant.id, unitId, quantity: qty, notes });
      } else {
        await adminStudioApi.adjustInventory({ variantId: editingVariant.id, unitId, quantityDelta: qty, notes });
      }
      const data = await adminStudioApi.getInventory(editingVariant.id, unitId);
      setVariantStock(data);
      setStockUpdate((s) => ({ ...s, quantity: "", applying: false }));
      toast({ title: "Stock updated" });
    } catch (err: any) {
      toast({ title: "Stock update failed", description: formatApiErrorMessage(err), variant: "destructive" });
      setStockUpdate((s) => ({ ...s, applying: false }));
    }
  };

  // expandedId persists across navigation (session state) but the fetched
  // variant/media maps do not — re-load detail for a restored expansion or
  // the panel shows "No variants yet" until it is collapsed and reopened.
  useEffect(() => {
    if (!expandedId || detailLoading || detailVariants[expandedId] !== undefined) return;
    let cancelled = false;
    (async () => {
      setDetailLoading(expandedId);
      try {
        const detail = await adminStudioApi.getMaterial(expandedId);
        if (!cancelled) {
          setDetailVariants((prev) => ({ ...prev, [expandedId]: detail.variants ?? [] }));
          setDetailMedia((prev) => ({ ...prev, [expandedId]: (detail as any).media ?? [] }));
        }
      } catch {
        if (!cancelled) {
          setDetailVariants((prev) => ({ ...prev, [expandedId]: [] }));
          setDetailMedia((prev) => ({ ...prev, [expandedId]: [] }));
        }
      } finally {
        if (!cancelled) setDetailLoading(null);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId, detailVariants, detailLoading]);

  // Activate/deactivate keeps the record for order history; hard delete
  // only succeeds when nothing references it (API returns 409 otherwise).
  const toggleMaterialActive = async (m: StudioMaterial) => {
    try {
      await adminStudioApi.updateMaterial(m.id, { isActive: !m.isActive });
      toast({ title: m.isActive ? "Material deactivated" : "Material activated" });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteMaterialNow = async (m: StudioMaterial) => {
    if (!window.confirm(`Permanently delete "${m.materialName}"? Only works if it has no variants or references. To hide it instead, deactivate it.`)) return;
    try {
      await adminStudioApi.deleteMaterial(m.id);
      toast({ title: "Material deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const toggleVariantActive = async (v: StudioVariantRecord, materialId: string) => {
    try {
      await adminStudioApi.updateVariant(v.id, { isActive: !v.isActive });
      toast({ title: v.isActive ? "Variant deactivated" : "Variant activated" });
      await reloadMaterialDetail(materialId);
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteVariantNow = async (v: StudioVariantRecord, materialId: string) => {
    if (!window.confirm(`Permanently delete variant "${v.variantName || v.variantSku || v.id}"? Only works if it has no stock movements or references. To hide it instead, deactivate it.`)) return;
    try {
      await adminStudioApi.deleteVariant(v.id);
      toast({ title: "Variant deleted" });
      await reloadMaterialDetail(materialId);
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Materials | Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Materials & Variants</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Studio material library — internal costs are admin-only.
            </p>
          </div>
          <Button onClick={openCreateMaterial} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white self-start">
            <Plus className="w-4 h-4 mr-2" /> New Material
          </Button>
        </div>

        <div className="relative mb-4 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#756861]" />
          <Input
            placeholder="Search materials…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 border-[#E6D8D0] dark:border-border"
          />
        </div>

        {(lookups?.materialTypes?.length ?? 0) > 0 && (
          <div className="flex items-center gap-2 flex-wrap mb-4">
            <span className="text-xs text-[#756861] dark:text-muted-foreground">Type:</span>
            <button
              type="button"
              onClick={() => setTypeFilter(null)}
              className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                typeFilter === null
                  ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                  : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#B66F72]"
              }`}
            >
              All types
            </button>
            {(lookups?.materialTypes ?? []).map((t: any) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(typeFilter === t.id ? null : t.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                  typeFilter === t.id
                    ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72]"
                    : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#B66F72]"
                }`}
              >
                {t.typeName ?? t.typeCode}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" />
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border">
            <CardContent className="p-10 text-center text-sm text-[#756861]">
              No materials found. Create your first studio material.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((m) => (
              <Card key={m.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      className="flex items-center gap-3 text-left flex-1 min-w-0"
                      onClick={() => toggleExpand(m)}
                    >
                      <Package className="w-5 h-5 text-[#B66F72] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-[#3E2F2A] dark:text-foreground truncate">
                            {m.materialName}
                          </span>
                          <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">
                            {m.materialCode}
                          </Badge>
                          {!m.isActive && (
                            <Badge variant="secondary" className="text-[10px] bg-red-100 text-red-700 border-0">
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-0.5">
                          {typeName(m.materialTypeId)} · ₹{Number(m.baseSellingRate).toLocaleString("en-IN")} / {unitName(m.baseUnitId)}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => openEditMaterial(m)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title={m.isActive ? "Deactivate (hide from customers)" : "Activate"}
                        onClick={() => toggleMaterialActive(m)}
                      >
                        <Power className={`w-3.5 h-3.5 ${m.isActive ? "text-green-600" : "text-[#756861]"}`} />
                      </Button>
                      <Button variant="ghost" size="sm" title="Delete permanently" onClick={() => deleteMaterialNow(m)}>
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  </div>

                  {expandedId === m.id && (
                    <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
                      {/* Images — optional; shown to customers when set */}
                      {(() => {
                        const links: any[] = detailMedia[m.id] ?? [];
                        const matLink = links.find((l) => !l.variantId);
                        const variantLink = (vid: string) => links.find((l) => l.variantId === vid);
                        const Thumb = ({ link, onPick, onRemove, uploading }: any) => (
                          <div className="flex items-center gap-2">
                            <div className="w-12 h-12 rounded-lg border border-[#E6D8D0] overflow-hidden bg-[#F6EFEA] flex items-center justify-center shrink-0">
                              {link?.storageUrl ? (
                                <img src={getAssetUrl(link.storageUrl)} alt={link.altText ?? ""} className="w-full h-full object-cover" />
                              ) : (
                                <ImagePlus className="w-4 h-4 text-[#D8C4BC]" />
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={uploading} onClick={onPick}>
                                {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : link?.storageUrl ? "Replace" : "Upload"}
                              </Button>
                              {link?.storageUrl && (
                                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-red-500" onClick={onRemove}>
                                  <ImageOff className="w-3 h-3" />
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                        return (
                          <div className="mb-4">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Material image</p>
                              <span className="text-[10px] text-[#756861]/70">Optional — customers see this in the studio</span>
                            </div>
                            <Thumb
                              link={matLink}
                              uploading={uploading && uploadTarget?.materialId === m.id && !uploadTarget?.variantId}
                              onPick={() => pickImage(m.id)}
                              onRemove={() => matLink && removeImage(matLink)}
                            />
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Variants</p>
                        <Button variant="outline" size="sm" onClick={() => openCreateVariant(m.id)}>
                          <Plus className="w-3.5 h-3.5 mr-1" /> Add variant
                        </Button>
                      </div>
                      {detailLoading === m.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#B66F72]" />
                      ) : (detailVariants[m.id] ?? []).length === 0 ? (
                        <p className="text-xs text-[#756861]">No variants yet.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {(detailVariants[m.id] ?? []).map((v) => (
                            <div
                              key={v.id}
                              className="flex items-center justify-between rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-2"
                            >
                              <div className="min-w-0">
                                <span className="text-sm text-[#3E2F2A] dark:text-foreground">
                                  {v.variantName || v.variantSku || "Variant"}
                                </span>
                                <span className="text-xs text-[#756861] ml-2">
                                  {v.variantSku && `SKU ${v.variantSku}`}
                                  {v.sellingRateModifier ? ` · ₹${v.sellingRateModifier} modifier` : ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {!v.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                                {(() => {
                                  const vLink = (detailMedia[m.id] ?? []).find((l: any) => l.variantId === v.id);
                                  return (
                                    <div className="flex items-center gap-1.5 mr-1">
                                      <div className="w-8 h-8 rounded-md border border-[#E6D8D0] overflow-hidden bg-[#F6EFEA] flex items-center justify-center">
                                        {vLink?.storageUrl ? (
                                          <img src={getAssetUrl(vLink.storageUrl)} alt="" className="w-full h-full object-cover" />
                                        ) : (
                                          <ImagePlus className="w-3 h-3 text-[#D8C4BC]" />
                                        )}
                                      </div>
                                      <Button variant="ghost" size="sm" className="h-7 px-1.5 text-[10px]" disabled={uploading} onClick={() => pickImage(m.id, v.id)}>
                                        {uploading && uploadTarget?.variantId === v.id ? <Loader2 className="w-3 h-3 animate-spin" /> : vLink?.storageUrl ? "Replace" : "Img"}
                                      </Button>
                                      {vLink?.storageUrl && (
                                        <Button variant="ghost" size="sm" className="h-7 px-1.5 text-red-500" onClick={() => removeImage(vLink)}>
                                          <ImageOff className="w-3 h-3" />
                                        </Button>
                                      )}
                                    </div>
                                  );
                                })()}
                                <Button variant="ghost" size="sm" onClick={() => openEditVariant(v)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title={v.isActive ? "Deactivate variant" : "Activate variant"}
                                  onClick={() => toggleVariantActive(v, m.id)}
                                >
                                  <Power className={`w-3.5 h-3.5 ${v.isActive ? "text-green-600" : "text-[#756861]"}`} />
                                </Button>
                                <Button variant="ghost" size="sm" title="Delete variant permanently" onClick={() => deleteVariantNow(v, m.id)}>
                                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onImageFile}
      />

      {/* Material dialog */}
      <Dialog open={materialDialog} onOpenChange={setMaterialDialog}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingMaterial ? "Edit Material" : "New Material"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Material code *</Label>
                <Input value={materialForm.materialCode} onChange={(e) => setMaterialForm({ ...materialForm, materialCode: e.target.value })} />
              </div>
              <div>
                <Label>Material type *</Label>
                <Select value={materialForm.materialTypeId} onValueChange={(v) => setMaterialForm({ ...materialForm, materialTypeId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.materialTypes ?? []).filter((t: any) => t.isActive !== false).map((t: any) => (
                      <SelectItem key={t.id} value={t.id}>{t.typeName || t.typeCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Material name *</Label>
              <Input value={materialForm.materialName} onChange={(e) => setMaterialForm({ ...materialForm, materialName: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Base unit *</Label>
                <Select value={materialForm.baseUnitId} onValueChange={(v) => setMaterialForm({ ...materialForm, baseUnitId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select unit" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.units ?? []).filter((u: any) => u.isActive !== false).map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>{u.unitName || u.unitCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Base selling rate (₹) *</Label>
                <Input type="number" min={0} value={materialForm.baseSellingRate} onChange={(e) => setMaterialForm({ ...materialForm, baseSellingRate: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Finish</Label>
              <Input
                value={materialForm.finish ?? ""}
                onChange={(e) => setMaterialForm({ ...materialForm, finish: e.target.value })}
                placeholder="e.g. silver, gold, rose gold"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Free text — used for finish-aware matching (e.g. jump-ring selection). Leave empty if not applicable.
              </p>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={materialForm.description} onChange={(e) => setMaterialForm({ ...materialForm, description: e.target.value })} rows={2} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Purchase cost</Label>
                <Input type="number" min={0} value={materialForm.purchaseCost} onChange={(e) => setMaterialForm({ ...materialForm, purchaseCost: e.target.value })} placeholder="Internal" />
              </div>
              <div>
                <Label>Cost modifier</Label>
                <Input type="number" value={materialForm.purchaseCostModifier} onChange={(e) => setMaterialForm({ ...materialForm, purchaseCostModifier: e.target.value })} placeholder="Internal" />
              </div>
              <div>
                <Label>Labour cost</Label>
                <Input type="number" min={0} value={materialForm.internalLabourCost} onChange={(e) => setMaterialForm({ ...materialForm, internalLabourCost: e.target.value })} placeholder="Internal" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={materialForm.isActive} onCheckedChange={(v) => setMaterialForm({ ...materialForm, isActive: v })} />
              <Label>Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaterialDialog(false)}>Cancel</Button>
            <Button onClick={saveMaterial} disabled={savingMaterial || !materialForm.materialCode || !materialForm.materialName || !materialForm.materialTypeId || !materialForm.baseUnitId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingMaterial && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingMaterial ? "Save changes" : "Create material"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Variant dialog */}
      <Dialog open={variantDialog} onOpenChange={setVariantDialog}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingVariant ? "Edit Variant" : "New Variant"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>SKU *</Label>
                <Input value={variantForm.variantSku} onChange={(e) => setVariantForm({ ...variantForm, variantSku: e.target.value })} />
              </div>
              <div>
                <Label>Variant name *</Label>
                <Input value={variantForm.variantName} onChange={(e) => setVariantForm({ ...variantForm, variantName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Size (mm)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={variantForm.sizeMm}
                  onChange={(e) => setVariantForm({ ...variantForm, sizeMm: e.target.value })}
                  placeholder="e.g. 8 — bead diameter used for preview sizing"
                />
              </div>
              <div>
                <Label>Selling rate modifier (₹)</Label>
                <Input type="number" value={variantForm.sellingRateModifier} onChange={(e) => setVariantForm({ ...variantForm, sellingRateModifier: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Low-stock threshold</Label>
              <Input
                type="number"
                min={0}
                value={variantForm.lowStockThreshold}
                onChange={(e) => setVariantForm({ ...variantForm, lowStockThreshold: e.target.value })}
                placeholder="e.g. 30 — warn when available stock is at or below this"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Min count (optional)</Label>
                <Input
                  type="number"
                  min={0}
                  value={variantForm.minCount}
                  onChange={(e) => setVariantForm({ ...variantForm, minCount: e.target.value })}
                  placeholder="e.g. 18 for beads"
                />
              </div>
              <div>
                <Label>Max count (optional)</Label>
                <Input
                  type="number"
                  min={0}
                  value={variantForm.maxCount}
                  onChange={(e) => setVariantForm({ ...variantForm, maxCount: e.target.value })}
                  placeholder="e.g. 30 beads / 3 charms"
                />
              </div>
            </div>
            {!editingVariant && (
              <div>
                <Label>Opening stock (optional)</Label>
                <Input
                  type="number"
                  min={0}
                  value={variantForm.initialStock}
                  onChange={(e) => setVariantForm({ ...variantForm, initialStock: e.target.value })}
                  placeholder="e.g. 100 — units currently on hand"
                />
                <p className="text-[11px] text-[#756861] dark:text-muted-foreground mt-1">
                  Sets the starting on-hand quantity. You can also update stock anytime from the Stock panel when editing, or in Studio → Inventory.
                </p>
              </div>
            )}
            {editingVariant && (
              <div className="rounded-xl border border-[#E6D8D0] dark:border-border p-3 space-y-2">
                <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Stock</p>
                {variantStockLoading ? (
                  <div className="flex justify-center py-3">
                    <Loader2 className="w-4 h-4 animate-spin text-[#B66F72]" />
                  </div>
                ) : variantStock ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-[#F6EFEA] dark:bg-muted p-2">
                        <p className="text-base font-semibold text-[#3E2F2A] dark:text-foreground">
                          {variantStock.inventory?.onHandQuantity ?? 0}
                        </p>
                        <p className="text-[10px] uppercase tracking-wide text-[#756861]">On hand</p>
                      </div>
                      <div className="rounded-lg bg-[#F6EFEA] dark:bg-muted p-2">
                        <p className="text-base font-semibold text-[#3E2F2A] dark:text-foreground">
                          {variantStock.inventory?.reservedQuantity ?? 0}
                        </p>
                        <p className="text-[10px] uppercase tracking-wide text-[#756861]">Reserved</p>
                      </div>
                      <div className="rounded-lg bg-[#B66F72]/10 p-2">
                        <p className="text-base font-semibold text-[#B66F72]">{variantStock.available ?? 0}</p>
                        <p className="text-[10px] uppercase tracking-wide text-[#756861]">Available</p>
                      </div>
                    </div>
                    {variantForm.lowStockThreshold !== "" &&
                      Number(variantForm.lowStockThreshold) >= 0 &&
                      (variantStock.available ?? 0) <= Number(variantForm.lowStockThreshold) && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Low stock — available is at or below the threshold.
                        </p>
                      )}
                    <div className="flex items-center gap-2">
                      <Select
                        value={stockUpdate.mode}
                        onValueChange={(v) => setStockUpdate((s) => ({ ...s, mode: v as "restock" | "adjust" }))}
                      >
                        <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="restock">Add stock</SelectItem>
                          <SelectItem value="adjust">Adjust ±</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        className="h-8 text-xs flex-1"
                        placeholder={stockUpdate.mode === "restock" ? "Qty to add" : "Delta (+/−)"}
                        value={stockUpdate.quantity}
                        onChange={(e) => setStockUpdate((s) => ({ ...s, quantity: e.target.value }))}
                      />
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-[#B66F72] hover:bg-[#A05A5D] text-white"
                        disabled={stockUpdate.applying || stockUpdate.quantity === ""}
                        onClick={applyStockUpdate}
                      >
                        {stockUpdate.applying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Apply"}
                      </Button>
                    </div>
                    <p className="text-[10px] text-[#756861]/80">
                      Every change is recorded as an audited inventory movement (same as Studio → Inventory).
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#756861]">No stock record yet — available is 0 until the first restock.</p>
                )}
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label>Attributes</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => setVariantAttrRows([...variantAttrRows, { key: "", value: "" }])}
                >
                  <Plus className="w-3 h-3 mr-1" /> Add
                </Button>
              </div>
              {variantAttrRows.length === 0 ? (
                <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                  No attributes. Common ones: color, finish, pattern, size — used for matching and display.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {variantAttrRows.map((row, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <Input
                        value={row.key}
                        onChange={(e) =>
                          setVariantAttrRows(variantAttrRows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))
                        }
                        placeholder="key (e.g. color)"
                        className="h-8 text-xs flex-1"
                      />
                      <Input
                        value={row.value}
                        onChange={(e) =>
                          setVariantAttrRows(variantAttrRows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))
                        }
                        placeholder="value (e.g. gold)"
                        className="h-8 text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-red-500 shrink-0"
                        onClick={() => setVariantAttrRows(variantAttrRows.filter((_, j) => j !== i))}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={variantForm.isActive} onCheckedChange={(v) => setVariantForm({ ...variantForm, isActive: v })} />
              <Label>Active</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={variantForm.linkToCustomization !== false}
                onCheckedChange={(v) => setVariantForm({ ...variantForm, linkToCustomization: v })}
              />
              <Label>Link with customization</Label>
            </div>
            <p className="text-[11px] text-[#756861] dark:text-muted-foreground -mt-2">
              When on, this variant appears in the customization-option form's
              variant picker so options can link to it (reuses its studio
              images — no re-upload). Turn off to hide it from that picker.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVariantDialog(false)}>Cancel</Button>
            <Button onClick={saveVariant} disabled={savingVariant || !variantForm.variantSku || !variantForm.variantName} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingVariant && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingVariant ? "Save changes" : "Create variant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImageOptimizationReview
        open={reviewOpen}
        items={reviewItems}
        uploading={uploading}
        onConfirm={confirmImageUpload}
        onCancel={() => {
          setReviewOpen(false);
          setUploadTarget(null);
        }}
      />

      <Footer />
    </div>
  );
}
