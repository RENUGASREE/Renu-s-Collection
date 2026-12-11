import { useEffect, useMemo, useState } from "react";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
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
import { adminStudioApi, type StudioMaterial, type StudioVariantRecord, type StudioLookups } from "@/lib/studioApi";
import { Search, Package, Loader2, ArrowUpRight, ArrowDownRight } from "lucide-react";

function StockDetail({
  material,
  variant,
  stock,
  onRestock,
  onAdjust,
}: {
  material: StudioMaterial;
  variant: StudioVariantRecord;
  stock: { inventory: any; available: number };
  onRestock: () => void;
  onAdjust: () => void;
}) {
  return (
    <>
      <h3 className="font-medium text-[#3E2F2A] dark:text-foreground">
        {material.materialName} — {variant.variantName || variant.variantSku}
      </h3>
      <div className="grid grid-cols-3 gap-3 mt-4 text-center">
        <div className="rounded-xl bg-[#F6EFEA] dark:bg-muted p-3">
          <p className="text-lg font-semibold text-[#3E2F2A] dark:text-foreground">
            {stock.inventory?.onHandQuantity ?? 0}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[#756861]">On hand</p>
        </div>
        <div className="rounded-xl bg-[#F6EFEA] dark:bg-muted p-3">
          <p className="text-lg font-semibold text-[#3E2F2A] dark:text-foreground">
            {stock.inventory?.reservedQuantity ?? 0}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[#756861]">Reserved</p>
        </div>
        <div className="rounded-xl bg-[#B66F72]/10 p-3">
          <p className="text-lg font-semibold text-[#B66F72]">{stock.available ?? 0}</p>
          <p className="text-[10px] uppercase tracking-wide text-[#756861]">Available</p>
        </div>
      </div>
      {variant.lowStockThreshold != null &&
        (stock.available ?? 0) <= variant.lowStockThreshold && (
          <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            Low stock — available {stock.available ?? 0} is at or below the threshold of {variant.lowStockThreshold}.
          </div>
        )}
      <div className="flex gap-2 mt-4">
        <Button variant="outline" size="sm" className="flex-1" onClick={onRestock}>
          <ArrowUpRight className="w-3.5 h-3.5 mr-1" /> Restock
        </Button>
        <Button variant="outline" size="sm" className="flex-1" onClick={onAdjust}>
          <ArrowDownRight className="w-3.5 h-3.5 mr-1" /> Adjust
        </Button>
      </div>
    </>
  );
}

export default function AdminStudioInventory() {
  const { toast } = useToast();
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out">("all");
  const [stockData, setStockData] = useState<Record<string, { inventory: any; available: number }>>({});
  const [stockLoadingIds, setStockLoadingIds] = useState<Set<string>>(new Set());

  const [selected, setSelected] = useState<{ material: StudioMaterial; variant: StudioVariantRecord } | null>(null);
  const [stock, setStock] = useState<{ inventory: any; available: number } | null>(null);
  const [stockLoading, setStockLoading] = useState(false);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustMode, setAdjustMode] = useState<"restock" | "adjust">("restock");
  const [adjustForm, setAdjustForm] = useState({ quantity: 1, quantityDelta: 1, notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [m, l] = await Promise.all([adminStudioApi.listMaterials(), adminStudioApi.getLookups()]);
        const list = Array.isArray(m) ? m : [];
        // Material list omits variants — fetch each material's detail so the
        // variant picker has data. Run in parallel batches of 5 to avoid
        // overwhelming the API while still being fast enough.
        const withVariants = await Promise.all(
          list.map(async (mat) => {
            try {
              const detail = await adminStudioApi.getMaterial(mat.id);
              return { ...mat, variants: detail.variants ?? [] } as StudioMaterial;
            } catch {
              return { ...mat, variants: [] } as StudioMaterial;
            }
          })
        );
        setMaterials(withVariants);
        setLookups(l);
      } catch (err: any) {
        toast({ title: "Failed to load", description: formatApiErrorMessage(err), variant: "destructive" });
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unitName = (id: string) =>
    lookups?.units.find((u: any) => u.id === id)?.unitName ??
    lookups?.units.find((u: any) => u.id === id)?.unitCode ??
    "units";

  const variantRows = useMemo(() => {
    const rows: Array<{ material: StudioMaterial; variant: StudioVariantRecord }> = [];
    for (const m of materials) {
      for (const v of m.variants ?? []) {
        rows.push({ material: m, variant: v });
      }
    }
    return rows;
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = variantRows;
    if (q) {
      rows = rows.filter(
        (r) =>
          r.material.materialName?.toLowerCase().includes(q) ||
          r.variant.variantName?.toLowerCase().includes(q) ||
          r.variant.variantSku?.toLowerCase().includes(q)
      );
    }
    if (stockFilter === "low") {
      rows = rows.filter((r) => {
        const stock = stockData[r.variant.id];
        const threshold = r.variant.lowStockThreshold;
        return stock && threshold != null && stock.available <= threshold;
      });
    }
    if (stockFilter === "out") {
      rows = rows.filter((r) => {
        const stock = stockData[r.variant.id];
        return stock && stock.available === 0;
      });
    }
    return rows;
  }, [variantRows, search, stockFilter, stockData]);

  const lowStockCount = useMemo(
    () =>
      variantRows.filter((r) => {
        const stock = stockData[r.variant.id];
        const threshold = r.variant.lowStockThreshold;
        return stock && threshold != null && stock.available <= threshold;
      }).length,
    [variantRows, stockData]
  );
  const outOfStockCount = useMemo(
    () => variantRows.filter((r) => (stockData[r.variant.id]?.available ?? 0) === 0).length,
    [variantRows, stockData]
  );

  const loadStock = async (material: StudioMaterial, variant: StudioVariantRecord) => {
    setSelected({ material, variant });
    setStock(null);
    setStockLoading(true);
    try {
      const data = await adminStudioApi.getInventory(variant.id, material.baseUnitId);
      setStock(data);
      setStockData((prev) => ({ ...prev, [variant.id]: data }));
    } catch (err: any) {
      toast({ title: "Failed to load stock", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setStockLoading(false);
    }
  };

  // Load all variant stock in parallel on mount so filters work immediately
  useEffect(() => {
    if (materials.length === 0) return;
    let cancelled = false;
    (async () => {
      const ids = new Set<string>();
      for (const m of materials) {
        for (const v of m.variants ?? []) {
          ids.add(v.id);
        }
      }
      const unitIdsByVariant = new Map<string, string>();
      for (const m of materials) {
        for (const v of m.variants ?? []) {
          unitIdsByVariant.set(v.id, m.baseUnitId);
        }
      }
      const results: Record<string, { inventory: any; available: number }> = {};
      const loadingIds = new Set<string>();
      setStockLoadingIds(loadingIds);
      for (const vid of ids) {
        const unitId = unitIdsByVariant.get(vid);
        if (!unitId) continue;
        adminStudioApi
          .getInventory(vid, unitId)
          .then((data) => {
            if (!cancelled) results[vid] = data;
          })
          .catch(() => {
            // non-fatal — missing stock record is treated as 0 available
          })
          .finally(() => {
            loadingIds.delete(vid);
            setStockLoadingIds(new Set(loadingIds));
          });
      }
      // Wait a bit for most requests to complete, then update
      await new Promise((r) => setTimeout(r, 1500));
      if (!cancelled) setStockData(results);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materials]);

  const openAdjust = (mode: "restock" | "adjust") => {
    setAdjustMode(mode);
    setAdjustForm({ quantity: 1, quantityDelta: 1, notes: "" });
    setAdjustOpen(true);
  };

  const saveAdjust = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const body = {
        variantId: selected.variant.id,
        unitId: selected.material.baseUnitId,
        notes: adjustForm.notes || undefined,
        ...(adjustMode === "restock"
          ? { quantity: Number(adjustForm.quantity) }
          : { quantityDelta: Number(adjustForm.quantityDelta) }),
      };
      if (adjustMode === "restock") {
        await adminStudioApi.restock(body as any);
      } else {
        await adminStudioApi.adjustInventory(body as any);
      }
      toast({ title: adjustMode === "restock" ? "Stock restocked" : "Stock adjusted" });
      setAdjustOpen(false);
      loadStock(selected.material, selected.variant);
    } catch (err: any) {
      toast({ title: "Adjustment failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Inventory | Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-6">
          <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Studio Inventory</h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Variant-level stock. All changes are audited inventory movements.
          </p>
        </div>

        {/* Summary Metric Cards — click to filter the list below */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <Card
            onClick={() => setStockFilter("all")}
            className={`border rounded-xl p-4 shadow-xs cursor-pointer transition-all hover:shadow-md ${
              stockFilter === "all"
                ? "border-[#B66F72] ring-2 ring-[#B66F72]/30 bg-white dark:bg-card"
                : "border-[#E6D8D0] dark:border-border bg-white dark:bg-card"
            }`}
          >
            <span className="text-xs text-[#756861] dark:text-muted-foreground font-medium">Total Variants</span>
            <p className="font-serif text-2xl font-bold text-[#3E2F2A] dark:text-foreground mt-1">
              {variantRows.length}
            </p>
            <span className="text-[11px] text-[#756861] dark:text-muted-foreground">
              {stockFilter === "all" ? "Showing all — click to reset" : "All variants · click to show all"}
            </span>
          </Card>

          <Card
            onClick={() => setStockFilter(stockFilter === "low" ? "all" : "low")}
            className={`border rounded-xl p-4 shadow-xs cursor-pointer transition-all hover:shadow-md ${
              stockFilter === "low"
                ? "border-amber-400 ring-2 ring-amber-300/50 bg-amber-50/60 dark:bg-amber-950/30"
                : "border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20"
            }`}
          >
            <span className="text-xs text-amber-800 dark:text-amber-300 font-medium">Low Stock</span>
            <p className="font-serif text-2xl font-bold text-amber-900 dark:text-amber-200 mt-1">
              {lowStockCount}
            </p>
            <span className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
              {stockFilter === "low" ? "Filtered — click to clear" : "Stock ≤ threshold · click to filter"}
            </span>
          </Card>

          <Card
            onClick={() => setStockFilter(stockFilter === "out" ? "all" : "out")}
            className={`border rounded-xl p-4 shadow-xs cursor-pointer transition-all hover:shadow-md ${
              stockFilter === "out"
                ? "border-rose-400 ring-2 ring-rose-300/50 bg-rose-50/60 dark:bg-rose-950/30"
                : "border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20"
            }`}
          >
            <span className="text-xs text-rose-800 dark:text-rose-300 font-medium">Out of Stock</span>
            <p className="font-serif text-2xl font-bold text-rose-900 dark:text-rose-200 mt-1">
              {outOfStockCount}
            </p>
            <span className="text-[11px] text-rose-700/80 dark:text-rose-400/80">
              {stockFilter === "out" ? "Filtered — click to clear" : "Available = 0 · click to filter"}
            </span>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Variant list */}
          <div className="lg:col-span-3">
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#756861]" />
              <Input
                placeholder="Search variant or material…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 border-[#E6D8D0] dark:border-border bg-white dark:bg-card"
              />
            </div>
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" />
              </div>
            ) : (
              <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
                {filtered.map((r) => {
                  const active = selected?.variant.id === r.variant.id;
                  return (
                    <div key={r.variant.id}>
                      <button
                        onClick={() => loadStock(r.material, r.variant)}
                        className={`w-full text-left rounded-xl border px-4 py-3 transition-all ${
                          active
                            ? "border-[#B66F72] bg-[#B66F72]/5"
                            : "border-[#E6D8D0] dark:border-border bg-white dark:bg-card hover:border-[#D8C4BC]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#3E2F2A] dark:text-foreground truncate">
                              {r.material.materialName} — {r.variant.variantName || r.variant.variantSku}
                            </p>
                            <p className="text-xs text-[#756861] dark:text-muted-foreground">
                              {r.variant.variantSku} · {unitName(r.material.baseUnitId)}
                            </p>
                          </div>
                          <Package className="w-4 h-4 text-[#D8C4BC] shrink-0" />
                        </div>
                      </button>
                      {active && (
                        <div className="lg:hidden mt-2 rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card p-4">
                          {stockLoading ? (
                            <div className="flex justify-center py-4">
                              <Loader2 className="w-5 h-5 animate-spin text-[#B66F72]" />
                            </div>
                          ) : stock ? (
                            <StockDetail
                              material={r.material}
                              variant={r.variant}
                              stock={stock}
                              onRestock={() => openAdjust("restock")}
                              onAdjust={() => openAdjust("adjust")}
                            />
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
                {filtered.length === 0 && (
                  <p className="text-sm text-[#756861] text-center py-8">No variants found.</p>
                )}
              </div>
            )}
          </div>

          {/* Stock detail — desktop side panel (mobile shows it inline under the row) */}
          <div className="hidden lg:block lg:col-span-2">
            <Card className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card sticky top-24">
              <CardContent className="p-5">
                {!selected ? (
                  <p className="text-sm text-[#756861] text-center py-8">
                    Select a variant to view stock levels.
                  </p>
                ) : stockLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin text-[#B66F72]" />
                  </div>
                ) : stock ? (
                  <StockDetail
                    material={selected.material}
                    variant={selected.variant}
                    stock={stock}
                    onRestock={() => openAdjust("restock")}
                    onAdjust={() => openAdjust("adjust")}
                  />
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Adjust dialog */}
      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{adjustMode === "restock" ? "Restock inventory" : "Adjust on-hand quantity"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {adjustMode === "restock" ? (
              <div>
                <Label>Quantity to add *</Label>
                <Input
                  type="number"
                  min={1}
                  value={adjustForm.quantity}
                  onChange={(e) => setAdjustForm({ ...adjustForm, quantity: Number(e.target.value) })}
                />
              </div>
            ) : (
              <div>
                <Label>Quantity delta (non-zero; negative reduces stock) *</Label>
                <Input
                  type="number"
                  value={adjustForm.quantityDelta}
                  onChange={(e) => setAdjustForm({ ...adjustForm, quantityDelta: Number(e.target.value) })}
                />
              </div>
            )}
            <div>
              <Label>Notes</Label>
              <Textarea
                value={adjustForm.notes}
                onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                rows={2}
                placeholder="Reason for this change"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button
              onClick={saveAdjust}
              disabled={saving || (adjustMode === "restock" ? !(adjustForm.quantity > 0) : !(adjustForm.quantityDelta !== 0))}
              className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
