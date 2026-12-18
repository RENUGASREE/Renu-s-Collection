import { useEffect, useMemo, useState } from "react";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import { apiRequest, formatApiErrorMessage, getAssetUrl } from "@/lib/queryClient";
import { adminStudioApi, studioApi, type StudioDesignPayload } from "@/lib/studioApi";
import { Loader2, ShoppingBag, PackageCheck, Eye } from "lucide-react";

interface StudioOrderItem {
  order: any;
  studioItems: Array<{ item: any; payload: StudioDesignPayload; quantity: number }>;
}

export default function AdminStudioOrders() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<StudioOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<StudioOrderItem | null>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [fulfilling, setFulfilling] = useState(false);
  const [assortmentChoices, setAssortmentChoices] = useState<Record<string, Record<string, string>>>({});

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await apiRequest("GET", "/api/v1/orders/admin/all?limit=100");
      const json = await res.json();
      const all = Array.isArray(json.data) ? json.data : [];
      const studioOrders: StudioOrderItem[] = [];
      for (const order of all) {
        const items = order.items ?? [];
        const studioItems = items
          .map((item: any) => {
            const payload = item.studioDesign ?? item.studio_design;
            if (!payload || payload.version !== 2) return null;
            return { item, payload, quantity: Number(item.quantity ?? 1) };
          })
          .filter(Boolean);
        if (studioItems.length > 0) studioOrders.push({ order, studioItems });
      }
      setOrders(studioOrders);
    } catch (err: any) {
      toast({ title: "Failed to load orders", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openOrder = async (o: StudioOrderItem) => {
    setSelected(o);
    setSnapshots([]);
    setAssortmentChoices({});
    try {
      const snaps = await adminStudioApi.getOrderSnapshots(o.order._id || o.order.id);
      setSnapshots(Array.isArray(snaps) ? snaps : []);
    } catch {
      setSnapshots([]);
    }
  };

  // For assortment components we need eligible variant labels; fetch material
  // variants lazily for display names.
  const [variantNames, setVariantNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const needed = new Set<string>();
    for (const { payload } of selected.studioItems) {
      for (const comp of payload.components ?? []) {
        for (const vid of comp.eligibleVariantIds ?? []) needed.add(vid);
      }
    }
    if (needed.size === 0) {
      setVariantNames({});
      return;
    }
    adminStudioApi
      .listMaterials({ includeVariants: true })
      .then((mats) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const m of mats ?? []) {
          for (const v of m.variants ?? []) {
            if (needed.has(v.id)) {
              map[v.id] = v.variantName
                ? `${v.variantName}${v.variantSku ? ` (${v.variantSku})` : ""}`
                : v.variantSku || v.id.slice(0, 8);
            }
          }
        }
        setVariantNames(map);
      })
      .catch(() => {
        if (!cancelled) setVariantNames({});
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const fulfill = async () => {
    if (!selected || fulfilling) return;
    // Ensure every assortment component has a choice.
    for (const { payload } of selected.studioItems) {
      for (let i = 0; i < (payload.components ?? []).length; i++) {
        const comp: any = payload.components[i];
        if (comp.assortment) {
          const key = `${payload.baseDesignId}:${i}`;
          const choice = assortmentChoices[key];
          const flat = assortmentChoices[`${selected.order._id || selected.order.id}`]?.[String(i)];
          if (!choice?.[String(i)] && !flat) {
            toast({ title: "Assortment required", description: "Select a variant for every assortment component before fulfilling.", variant: "destructive" });
            return;
          }
        }
      }
    }
    setFulfilling(true);
    try {
      const orderId = selected.order._id || selected.order.id;
      const studioItems = selected.studioItems.map(({ payload, quantity, item }) => {
        const choices: Record<string, string> = {};
        const perDesign = assortmentChoices[`${orderId}:${payload.baseDesignId}`] ?? {};
        (payload.components ?? []).forEach((comp: any, idx: number) => {
          if (comp.assortment && perDesign[String(idx)]) choices[String(idx)] = perDesign[String(idx)];
        });
        return {
          payload,
          quantity,
          reservationId: item.reservationId ?? (payload as any).reservationId ?? null,
          customerDesignId: item.customerDesignId ?? (payload as any).customerDesignId ?? null,
          ...(Object.keys(choices).length ? { assortmentChoices: choices } : {}),
        };
      });
      const result = await adminStudioApi.fulfillOrder({ orderId, studioItems });
      toast({ title: "Order fulfilled", description: `Consumed ${result.consumed} item(s), skipped ${result.skipped}, released ${result.releasedAlternatives} alternative(s).` });
      setSelected(null);
      fetchOrders();
    } catch (err: any) {
      toast({ title: "Fulfillment failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setFulfilling(false);
    }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      delivered: "bg-emerald-50 text-emerald-800 border-emerald-200",
      shipped: "bg-purple-50 text-purple-800 border-purple-200",
      processing: "bg-[#F1E6DF] text-[#95565A] border-[#E6D8D0]",
      cancelled: "bg-rose-50 text-rose-800 border-rose-200",
      refunded: "bg-stone-100 text-stone-800 border-stone-200",
    };
    return map[status] ?? "bg-amber-50 text-amber-800 border-amber-200";
  };

  const assortmentKey = (orderId: string, designId: string) => `${orderId}:${designId}`;

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Orders | Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-6">
          <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Studio Orders</h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Orders containing Design Your Own items — snapshots, reservations and fulfillment.
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
        ) : orders.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No orders with Studio designs yet.</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {orders.map(({ order }) => {
              const orderId = order._id || order.id;
              return (
                <Card key={orderId} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <ShoppingBag className="w-4 h-4 text-[#B66F72]" />
                        <span className="font-medium text-[#3E2F2A] dark:text-foreground">#{String(orderId).slice(0, 8)}</span>
                        <Badge className={`text-[10px] border ${statusBadge(order.status)}`}>{order.status}</Badge>
                        {order.paymentMethod === "cod" && <Badge variant="secondary" className="text-[10px]">COD</Badge>}
                      </div>
                      <p className="text-xs text-[#756861] mt-0.5">
                        {order.customerName || order.customerEmail || "Customer"} · {new Date(order.createdAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openOrder(orders.find((o) => (o.order._id || o.order.id) === orderId)!)}>
                      <Eye className="w-3.5 h-3.5 mr-1" /> View
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Order detail dialog */}
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>Studio Order #{String(selected.order._id || selected.order.id).slice(0, 8)}</DialogTitle>
              </DialogHeader>

              {selected.studioItems.map(({ item, payload, quantity }, idx) => {
                const orderId = selected.order._id || selected.order.id;
                const aKey = assortmentKey(orderId, payload.baseDesignId);
                return (
                  <div key={idx} className="rounded-xl border border-[#E6D8D0] dark:border-border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-[#3E2F2A] dark:text-foreground">{payload.designName || item.name}</p>
                        <p className="text-xs text-[#756861]">Qty {quantity} · ₹{Number(payload.unitPrice).toLocaleString("en-IN")} each</p>
                      </div>
                      {payload.previewImageUrl && (
                        <img src={getAssetUrl(payload.previewImageUrl)} alt="" className="w-14 h-14 rounded-lg object-cover border border-[#E6D8D0]" />
                      )}
                    </div>

                    <div className="space-y-1">
                      {(payload.components ?? []).map((comp: any, ci: number) => (
                        <div key={ci} className="flex items-center justify-between text-xs rounded-lg bg-[#FBF7F3] dark:bg-muted/30 px-3 py-2">
                          <span className="text-[#342824] dark:text-foreground">
                            {comp.materialName || "Material"}{comp.variantName ? ` — ${comp.variantName}` : ""}
                            {comp.variantSku ? ` (${comp.variantSku})` : ""}
                            <span className="text-[#756861]"> × {comp.quantity} {comp.unitId ? "" : ""}</span>
                          </span>
                          {comp.assortment && (
                            <Badge className="text-[10px] bg-amber-100 text-amber-800 border-0">Assortment</Badge>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Assortment variant selection */}
                    {(payload.components ?? []).some((c: any) => c.assortment) && (
                      <div className="space-y-2 pt-2 border-t border-[#F1E6DF] dark:border-border">
                        <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Select actual variants (seller assortment)</p>
                        {(payload.components ?? []).map((comp: any, ci: number) => {
                          if (!comp.assortment) return null;
                          const choices = assortmentChoices[aKey] ?? {};
                          return (
                            <div key={ci} className="flex items-center gap-2">
                              <span className="text-xs text-[#342824] dark:text-foreground flex-1 min-w-0 truncate">
                                {comp.materialName || `Component ${ci + 1}`}
                              </span>
                              <Select
                                value={choices[String(ci)] ?? ""}
                                onValueChange={(v) =>
                                  setAssortmentChoices((prev) => ({
                                    ...prev,
                                    [aKey]: { ...(prev[aKey] ?? {}), [String(ci)]: v },
                                  }))
                                }
                              >
                                <SelectTrigger className="w-56"><SelectValue placeholder="Choose variant…" /></SelectTrigger>
                                <SelectContent>
                                  {(comp.eligibleVariantIds ?? []).map((vid: string) => (
                                    <SelectItem key={vid} value={vid}>
                                      {variantNames[vid] || `Variant ${vid.slice(0, 8)}`}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {snapshots.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[#756861] uppercase tracking-wide mb-2">Immutable snapshots</p>
                  <div className="space-y-1">
                    {snapshots.map((s: any, i: number) => (
                      <div key={i} className="text-xs rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-2 text-[#756861]">
                        Snapshot #{i + 1} · captured {s.capturedAt ? new Date(s.capturedAt).toLocaleString("en-IN") : "—"}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
                <Button
                  onClick={fulfill}
                  disabled={fulfilling || ["delivered", "cancelled", "refunded"].includes(selected.order.status)}
                  className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
                >
                  {fulfilling ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <PackageCheck className="w-4 h-4 mr-2" />}
                  Fulfill Studio items
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
