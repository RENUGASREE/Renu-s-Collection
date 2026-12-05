import { useEffect, useMemo, useState } from "react";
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
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage } from "@/lib/queryClient";
import { adminStudioApi, type StudioMaterial, type StudioVariantRecord, type StudioLookups } from "@/lib/studioApi";
import { Search, Plus, Pencil, Package, Loader2 } from "lucide-react";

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
  isActive: true,
};

const EMPTY_VARIANT = {
  variantSku: "",
  variantName: "",
  variantAttributes: "",
  sellingRateModifier: 0,
  lowStockThreshold: "",
  isActive: true,
};

export default function AdminStudioMaterials() {
  const { toast } = useToast();
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [materialDialog, setMaterialDialog] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<StudioMaterial | null>(null);
  const [materialForm, setMaterialForm] = useState<any>(EMPTY_MATERIAL);
  const [savingMaterial, setSavingMaterial] = useState(false);

  const [variantDialog, setVariantDialog] = useState(false);
  const [editingVariant, setEditingVariant] = useState<StudioVariantRecord | null>(null);
  const [variantMaterialId, setVariantMaterialId] = useState<string>("");
  const [variantForm, setVariantForm] = useState<any>(EMPTY_VARIANT);
  const [savingVariant, setSavingVariant] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailVariants, setDetailVariants] = useState<Record<string, StudioVariantRecord[]>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);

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
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.materialName?.toLowerCase().includes(q) ||
        m.materialCode?.toLowerCase().includes(q)
    );
  }, [materials, search]);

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
      } catch {
        setDetailVariants((prev) => ({ ...prev, [m.id]: [] }));
      } finally {
        setDetailLoading(null);
      }
    }
  };

  const openCreateVariant = (materialId: string) => {
    setVariantMaterialId(materialId);
    setEditingVariant(null);
    setVariantForm(EMPTY_VARIANT);
    setVariantDialog(true);
  };

  const openEditVariant = (v: StudioVariantRecord) => {
    setVariantMaterialId(v.materialId);
    setEditingVariant(v);
    setVariantForm({
      variantSku: v.variantSku ?? "",
      variantName: v.variantName ?? "",
      variantAttributes: v.variantAttributes ? JSON.stringify(v.variantAttributes, null, 2) : "",
      sellingRateModifier: v.sellingRateModifier ?? 0,
      lowStockThreshold: v.lowStockThreshold != null ? String(v.lowStockThreshold) : "",
      isActive: v.isActive,
    });
    setVariantDialog(true);
  };

  const saveVariant = async () => {
    setSavingVariant(true);
    try {
      let attrs: Record<string, any> = {};
      if (variantForm.variantAttributes?.trim()) {
        attrs = JSON.parse(variantForm.variantAttributes);
      }
      const body = {
        variantSku: variantForm.variantSku,
        variantName: variantForm.variantName,
        variantAttributes: attrs,
        sellingRateModifier: Number(variantForm.sellingRateModifier) || 0,
        lowStockThreshold: variantForm.lowStockThreshold === "" ? null : Number(variantForm.lowStockThreshold),
        isActive: variantForm.isActive,
      };
      if (editingVariant) {
        await adminStudioApi.updateVariant(editingVariant.id, body);
      } else {
        await adminStudioApi.createVariant({ ...body, materialId: variantMaterialId });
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
        description: err instanceof SyntaxError ? "Invalid JSON in variant attributes" : formatApiErrorMessage(err),
        variant: "destructive",
      });
    } finally {
      setSavingVariant(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Materials | Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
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
                    </div>
                  </div>

                  {expandedId === m.id && (
                    <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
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
                                <Button variant="ghost" size="sm" onClick={() => openEditVariant(v)}>
                                  <Pencil className="w-3.5 h-3.5" />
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
        <DialogContent className="max-w-lg">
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
            <div>
              <Label>Selling rate modifier (₹)</Label>
              <Input type="number" value={variantForm.sellingRateModifier} onChange={(e) => setVariantForm({ ...variantForm, sellingRateModifier: e.target.value })} />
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
            <div>
              <Label>Variant attributes (JSON)</Label>
              <Textarea
                value={variantForm.variantAttributes}
                onChange={(e) => setVariantForm({ ...variantForm, variantAttributes: e.target.value })}
                rows={4}
                placeholder='{"size":"6mm","color":"gold"}'
                className="font-mono text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={variantForm.isActive} onCheckedChange={(v) => setVariantForm({ ...variantForm, isActive: v })} />
              <Label>Active</Label>
            </div>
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

      <Footer />
    </div>
  );
}
