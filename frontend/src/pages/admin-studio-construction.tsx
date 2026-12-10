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
import {
  CircularWireCanvas,
  type CustomerBeadSlot,
  type CustomerCharmSelection,
} from "@/components/studio-v2/CircularWireCanvas";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage } from "@/lib/queryClient";
import {
  adminStudioApi,
  type StudioConstructionMethod,
  type StudioConstructionMaterial,
  type StudioMaterial,
  type StudioLookups,
} from "@/lib/studioApi";
import { Plus, Pencil, Loader2, Wrench, Trash2, Power } from "lucide-react";

const EMPTY_METHOD = {
  methodCode: "",
  methodName: "",
  componentRoleId: "",
  internalLabourCost: "",
  description: "",
  isActive: true,
};

const EMPTY_REQ = {
  componentRoleId: "",
  materialId: "",
  requiredQuantity: 1,
  unitId: "",
  isOptional: false,
  selectionPolicy: "customer_selects",
};

const EMPTY_LAYOUT = {
  layoutType: "memory_wire",
  closureConfig: "no_hanging",
  defaultMetalFinish: "silver",
  allowedMetalFinishes: ["silver", "gold"],
  endLoopsInsideCoil: true,
  leftExtensionEnabled: false,
  leftExtensionLengthMm: 30,
  rightExtensionEnabled: false,
  rightExtensionLengthMm: 30,
};

const DEMO_BEAD_COLORS = [
  "#E63988", "#85C7DE", "#99D5A3", "#F4B8C7",
  "#8B62A4", "#E5A65E", "#17A2B8", "#D81B60",
];

function layoutFormFromConfig(cfg: any) {
  return {
    layoutType: cfg?.layoutType === "closed_loop" ? "closed_loop" : "memory_wire",
    closureConfig:
      cfg?.closureConfig === "single_chain" || cfg?.closureConfig === "double_chain"
        ? cfg.closureConfig
        : "no_hanging",
    defaultMetalFinish: cfg?.defaultMetalFinish === "gold" ? "gold" : "silver",
    allowedMetalFinishes: Array.isArray(cfg?.allowedMetalFinishes) && cfg.allowedMetalFinishes.length
      ? cfg.allowedMetalFinishes
      : ["silver", "gold"],
    endLoopsInsideCoil: cfg?.endLoopsInsideCoil !== false,
    leftExtensionEnabled: Boolean(cfg?.leftExtension?.enabled),
    leftExtensionLengthMm: Number(cfg?.leftExtension?.lengthMm) || 30,
    rightExtensionEnabled: Boolean(cfg?.rightExtension?.enabled),
    rightExtensionLengthMm: Number(cfg?.rightExtension?.lengthMm) || 30,
  };
}

export default function AdminStudioConstruction() {
  const { toast } = useToast();
  const [methods, setMethods] = useState<StudioConstructionMethod[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [loading, setLoading] = useState(true);

  const [methodDialog, setMethodDialog] = useSessionState("studio-construction:methodDialog", false);
  const [editingMethod, setEditingMethod] = useSessionState<StudioConstructionMethod | null>("studio-construction:editingMethod", null);
  const [methodForm, setMethodForm] = useSessionState<any>("studio-construction:methodForm", EMPTY_METHOD);
  const [savingMethod, setSavingMethod] = useState(false);

  const [requirements, setRequirements] = useState<StudioConstructionMaterial[]>([]);
  const [expandedId, setExpandedId] = useSessionState<string | null>("studio-construction:expandedId", null);
  const [reqsLoading, setReqsLoading] = useState<string | null>(null);

  const [reqDialog, setReqDialog] = useSessionState("studio-construction:reqDialog", false);
  const [editingReq, setEditingReq] = useSessionState<StudioConstructionMaterial | null>("studio-construction:editingReq", null);
  const [reqMethodId, setReqMethodId] = useSessionState("studio-construction:reqMethodId", "");
  const [reqForm, setReqForm] = useSessionState<any>("studio-construction:reqForm", EMPTY_REQ);
  const [savingReq, setSavingReq] = useState(false);

  const [layoutForm, setLayoutForm] = useState<any>(EMPTY_LAYOUT);
  const [savingLayout, setSavingLayout] = useState(false);
  const [adminZoom, setAdminZoom] = useSessionState("studio-construction:adminZoom", 1);

  const load = async () => {
    try {
      setLoading(true);
      const [methodsData, l, mats] = await Promise.all([
        adminStudioApi.listConstructionMethods(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
      ]);
      setMethods(Array.isArray(methodsData) ? methodsData : []);
      setLookups(l);
      setMaterials(Array.isArray(mats) ? mats : []);
    } catch (err: any) {
      toast({ title: "Failed to load", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const roleName = (id: string) =>
    lookups?.componentRoles.find((r: any) => r.id === id)?.roleName ??
    lookups?.componentRoles.find((r: any) => r.id === id)?.roleCode ??
    "—";
  const unitName = (id: string) =>
    lookups?.units.find((u: any) => u.id === id)?.unitName ??
    lookups?.units.find((u: any) => u.id === id)?.unitCode ??
    "—";
  const materialName = (id: string) =>
    materials.find((m) => m.id === id)?.materialName ?? "—";

  const saveMethod = async () => {
    setSavingMethod(true);
    try {
      const body = {
        methodCode: methodForm.methodCode,
        methodName: methodForm.methodName,
        componentRoleId: methodForm.componentRoleId,
        internalLabourCost: methodForm.internalLabourCost === "" ? null : Number(methodForm.internalLabourCost),
        description: methodForm.description || null,
        isActive: methodForm.isActive,
      };
      if (editingMethod) {
        await adminStudioApi.updateConstructionMethod(editingMethod.id, body);
      } else {
        await adminStudioApi.createConstructionMethod(body);
      }
      toast({ title: editingMethod ? "Method updated" : "Method created" });
      setMethodDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingMethod(false);
    }
  };

  // expandedId persists across navigation (session state) but `requirements`
  // does not — re-fetch it on return or the expanded panel shows stale empty data.
  useEffect(() => {
    if (!expandedId || requirements.length > 0 || reqsLoading !== null) return;
    let cancelled = false;
    setReqsLoading(expandedId);
    adminStudioApi
      .getConstructionMethod(expandedId)
      .then((detail) => {
        if (!cancelled) {
          setRequirements(detail.materials ?? []);
          setLayoutForm(layoutFormFromConfig((detail as any).assemblyConfig));
        }
      })
      .catch(() => {
        if (!cancelled) setRequirements([]);
      })
      .finally(() => {
        if (!cancelled) setReqsLoading(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId]);

  const toggleExpand = async (m: StudioConstructionMethod) => {
    if (expandedId === m.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(m.id);
    // requirements fetch is now handled by the useEffect on expandedId
  };

  const openCreateReq = (methodId: string) => {
    setReqMethodId(methodId);
    setEditingReq(null);
    setReqForm(EMPTY_REQ);
    setReqDialog(true);
  };

  const openEditReq = (r: StudioConstructionMaterial) => {
    setReqMethodId(r.constructionMethodId);
    setEditingReq(r);
    setReqForm({
      componentRoleId: r.componentRoleId,
      materialId: r.materialId,
      requiredQuantity: r.requiredQuantity,
      unitId: r.unitId,
      isOptional: r.isOptional ?? false,
      selectionPolicy: r.selectionPolicy ?? "customer_selects",
    });
    setReqDialog(true);
  };

  const saveReq = async () => {
    setSavingReq(true);
    try {
      const body = {
        constructionMethodId: reqMethodId,
        componentRoleId: reqForm.componentRoleId,
        materialId: reqForm.materialId,
        requiredQuantity: Number(reqForm.requiredQuantity) || 1,
        unitId: reqForm.unitId || null,
        isOptional: reqForm.isOptional,
        selectionPolicy: reqForm.selectionPolicy,
      };
      if (editingReq) {
        const { constructionMethodId: _omit, ...rest } = body;
        await adminStudioApi.updateConstructionMaterial(editingReq.id, rest);
      } else {
        const { constructionMethodId: _omit2, ...rest } = body;
        await adminStudioApi.createConstructionMaterial(reqMethodId, rest);
      }
      toast({ title: editingReq ? "Requirement updated" : "Requirement added" });
      setReqDialog(false);
      if (expandedId) {
        const detail = await adminStudioApi.getConstructionMethod(expandedId);
        setRequirements(detail.materials ?? []);
      }
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingReq(false);
    }
  };

  const deleteReq = async (r: StudioConstructionMaterial) => {
    try {
      await adminStudioApi.deleteConstructionMaterial(r.id);
      if (expandedId) {
        const detail = await adminStudioApi.getConstructionMethod(expandedId);
        setRequirements(detail.materials ?? []);
      }
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  // Activate/deactivate keeps the record for order history; hard delete
  // only succeeds when nothing references it (API returns 409 otherwise).
  const toggleMethodActive = async (m: StudioConstructionMethod) => {
    try {
      await adminStudioApi.updateConstructionMethod(m.id, { isActive: !m.isActive });
      toast({ title: m.isActive ? "Method deactivated" : "Method activated" });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteMethod = async (m: StudioConstructionMethod) => {
    if (!window.confirm(`Permanently delete "${m.methodName}"? Only works if no designs or recipes use it. To hide it instead, deactivate it.`)) return;
    try {
      await adminStudioApi.deleteConstructionMethod(m.id);
      toast({ title: "Method deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const saveLayout = async (methodId: string) => {
    setSavingLayout(true);
    try {
      await adminStudioApi.updateConstructionMethod(methodId, {
        assemblyConfig: {
          layoutType: layoutForm.layoutType,
          closureConfig: layoutForm.closureConfig,
          defaultMetalFinish: layoutForm.defaultMetalFinish,
          allowedMetalFinishes: layoutForm.allowedMetalFinishes,
          endLoopsInsideCoil: layoutForm.endLoopsInsideCoil,
          leftExtension: {
            enabled: layoutForm.leftExtensionEnabled,
            lengthMm: Number(layoutForm.leftExtensionLengthMm) || 30,
          },
          rightExtension: {
            enabled: layoutForm.rightExtensionEnabled,
            lengthMm: Number(layoutForm.rightExtensionLengthMm) || 30,
          },
        },
      });
      toast({ title: "Construction layout saved" });
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingLayout(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Construction Methods | Studio Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Construction Methods</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Build methods and their permitted material requirements.
            </p>
          </div>
          <Button onClick={() => { setEditingMethod(null); setMethodForm(EMPTY_METHOD); setMethodDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white self-start">
            <Plus className="w-4 h-4 mr-2" /> New Method
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" />
          </div>
        ) : methods.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border">
            <CardContent className="p-10 text-center text-sm text-[#756861]">
              No construction methods yet. Create one to define permitted materials.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {methods.map((m) => (
              <Card key={m.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <button className="flex items-center gap-3 text-left flex-1 min-w-0" onClick={() => toggleExpand(m)}>
                      <Wrench className="w-5 h-5 text-[#B66F72] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-[#3E2F2A] dark:text-foreground">{m.methodName}</span>
                          <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{m.methodCode}</Badge>
                          {!m.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                        </div>
                        {m.description && <p className="text-xs text-[#756861] mt-0.5 truncate">{m.description}</p>}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => { setEditingMethod(m); setMethodForm({ methodCode: m.methodCode, methodName: m.methodName, componentRoleId: (m as any).componentRoleId ?? "", internalLabourCost: (m as any).internalLabourCost ?? "", description: m.description ?? "", isActive: m.isActive }); setMethodDialog(true); }}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title={m.isActive ? "Deactivate method" : "Activate method"}
                        onClick={() => toggleMethodActive(m)}
                      >
                        <Power className={`w-3.5 h-3.5 ${m.isActive ? "text-green-600" : "text-[#756861]"}`} />
                      </Button>
                      <Button variant="ghost" size="sm" title="Delete method permanently" onClick={() => deleteMethod(m)}>
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  </div>

                  {expandedId === m.id && (
                    <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Material requirements</p>
                        <Button variant="outline" size="sm" onClick={() => openCreateReq(m.id)}>
                          <Plus className="w-3.5 h-3.5 mr-1" /> Add requirement
                        </Button>
                      </div>
                      {reqsLoading === m.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#B66F72]" />
                      ) : requirements.length === 0 ? (
                        <p className="text-xs text-[#756861]">No requirements configured.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {requirements.map((r) => (
                            <div key={r.id} className="flex items-center justify-between rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-2">
                              <div className="min-w-0">
                                <span className="text-sm text-[#3E2F2A] dark:text-foreground">
                                  {roleName(r.componentRoleId)} — {materialName(r.materialId)}
                                </span>
                                <span className="text-xs text-[#756861] ml-2">
                                  {r.requiredQuantity} {unitName(r.unitId)}{r.isOptional ? " · optional" : ""}
                                  {r.selectionPolicy === "seller_random" ? " · seller chooses variant" : ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Button variant="ghost" size="sm" onClick={() => openEditReq(r)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => deleteReq(r)}>
                                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Construction layout / visual assembly config */}
                      <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">
                            Construction layout &amp; preview
                          </p>
                          <Button
                            size="sm"
                            onClick={() => saveLayout(m.id)}
                            disabled={savingLayout}
                            className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
                          >
                            {savingLayout && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}
                            Save layout
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Live structural preview (demo beads) */}
                          <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F4] dark:bg-muted/30 p-2">
                            <div className="h-64">
                              <CircularWireCanvas
                                slots={Array.from({ length: 24 }, (_, i) => ({
                                  index: i,
                                  variantSku: `demo-${i}`,
                                  materialName: "Demo Bead",
                                  colorHex: DEMO_BEAD_COLORS[i % DEMO_BEAD_COLORS.length],
                                }))}
                                charms={
                                  layoutForm.closureConfig !== "no_hanging"
                                    ? [{
                                        id: "demo-charm",
                                        materialId: "demo",
                                        variantSku: "demo",
                                        name: "Demo Charm",
                                        price: 0,
                                      }]
                                    : []
                                }
                                maxCharmsAllowed={1}
                                metalFinish={layoutForm.defaultMetalFinish}
                                closureConfig={layoutForm.closureConfig}
                                layout={layoutForm.layoutType === "closed_loop" ? "closed_loop" : "memory_wire"}
                                focusedSlotIndex={null}
                                focusedCharmId={null}
                                onSlotClick={() => {}}
                                onCharmClick={() => {}}
                                onReorderSlots={() => {}}
                                zoomLevel={adminZoom}
                                setZoomLevel={setAdminZoom}
                              />
                            </div>
                            <p className="text-[10px] text-[#756861]/70 text-center mt-1">
                              Preview uses placeholder beads — the saved layout applies to every design using this method.
                            </p>
                          </div>

                          {/* Layout controls */}
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <Label className="text-xs">Physical layout</Label>
                                <Select
                                  value={layoutForm.layoutType}
                                  onValueChange={(v) => setLayoutForm({ ...layoutForm, layoutType: v })}
                                >
                                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="memory_wire">Memory wire (open arc)</SelectItem>
                                    <SelectItem value="closed_loop">Closed loop (elastic/thread)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label className="text-xs">Closure</Label>
                                <Select
                                  value={layoutForm.closureConfig}
                                  onValueChange={(v) => setLayoutForm({ ...layoutForm, closureConfig: v })}
                                >
                                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="no_hanging">None / no hanging</SelectItem>
                                    <SelectItem value="single_chain">Single chain + clasp</SelectItem>
                                    <SelectItem value="double_chain">Double chains</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <Label className="text-xs">Default metal finish</Label>
                                <Select
                                  value={layoutForm.defaultMetalFinish}
                                  onValueChange={(v) => setLayoutForm({ ...layoutForm, defaultMetalFinish: v })}
                                >
                                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="silver">Silver</SelectItem>
                                    <SelectItem value="gold">Gold</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label className="text-xs">Customer finishes</Label>
                                <div className="flex gap-3 pt-1.5">
                                  {["silver", "gold"].map((f) => (
                                    <label key={f} className="flex items-center gap-1.5 text-xs capitalize">
                                      <input
                                        type="checkbox"
                                        className="rounded"
                                        checked={layoutForm.allowedMetalFinishes.includes(f)}
                                        onChange={(e) =>
                                          setLayoutForm({
                                            ...layoutForm,
                                            allowedMetalFinishes: e.target.checked
                                              ? [...layoutForm.allowedMetalFinishes, f]
                                              : layoutForm.allowedMetalFinishes.filter((x: string) => x !== f),
                                          })
                                        }
                                      />
                                      {f}
                                    </label>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {layoutForm.layoutType === "memory_wire" && (
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={layoutForm.endLoopsInsideCoil}
                                  onCheckedChange={(v) => setLayoutForm({ ...layoutForm, endLoopsInsideCoil: v })}
                                />
                                <Label className="text-xs">End loops integrated inside coil</Label>
                              </div>
                            )}

                            {layoutForm.closureConfig !== "no_hanging" && (
                              <div className="grid grid-cols-2 gap-3">
                                <div className="flex items-center gap-2">
                                  <Switch
                                    checked={layoutForm.leftExtensionEnabled}
                                    onCheckedChange={(v) => setLayoutForm({ ...layoutForm, leftExtensionEnabled: v })}
                                  />
                                  <Label className="text-xs">Left extension</Label>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Switch
                                    checked={layoutForm.rightExtensionEnabled}
                                    onCheckedChange={(v) => setLayoutForm({ ...layoutForm, rightExtensionEnabled: v })}
                                  />
                                  <Label className="text-xs">Right extension</Label>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Method dialog */}
      <Dialog open={methodDialog} onOpenChange={setMethodDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingMethod ? "Edit Construction Method" : "New Construction Method"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Method code *</Label>
                <Input value={methodForm.methodCode} onChange={(e) => setMethodForm({ ...methodForm, methodCode: e.target.value })} />
              </div>
              <div>
                <Label>Method name *</Label>
                <Input value={methodForm.methodName} onChange={(e) => setMethodForm({ ...methodForm, methodName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Component role *</Label>
                <Select value={methodForm.componentRoleId} onValueChange={(v) => setMethodForm({ ...methodForm, componentRoleId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select role" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.componentRoles ?? []).filter((r: any) => r.isActive !== false).map((r: any) => (
                      <SelectItem key={r.id} value={r.id}>{r.roleName || r.roleCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Internal labour cost</Label>
                <Input type="number" min={0} value={methodForm.internalLabourCost} onChange={(e) => setMethodForm({ ...methodForm, internalLabourCost: e.target.value })} placeholder="Internal" />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={methodForm.description} onChange={(e) => setMethodForm({ ...methodForm, description: e.target.value })} rows={2} />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={methodForm.isActive} onCheckedChange={(v) => setMethodForm({ ...methodForm, isActive: v })} />
              <Label>Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMethodDialog(false)}>Cancel</Button>
            <Button onClick={saveMethod} disabled={savingMethod || !methodForm.methodCode || !methodForm.methodName || !methodForm.componentRoleId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingMethod && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingMethod ? "Save changes" : "Create method"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Requirement dialog */}
      <Dialog open={reqDialog} onOpenChange={setReqDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingReq ? "Edit Requirement" : "Add Material Requirement"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Component role *</Label>
              <Select value={reqForm.componentRoleId} onValueChange={(v) => setReqForm({ ...reqForm, componentRoleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select role" /></SelectTrigger>
                <SelectContent>
                  {(lookups?.componentRoles ?? []).filter((r: any) => r.isActive !== false).map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>{r.roleName || r.roleCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Material *</Label>
              <Select value={reqForm.materialId} onValueChange={(v) => setReqForm({ ...reqForm, materialId: v })}>
                <SelectTrigger><SelectValue placeholder="Select material" /></SelectTrigger>
                <SelectContent>
                  {materials.filter((m) => m.isActive).map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.materialName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Required quantity *</Label>
                <Input type="number" min={0} step="any" value={reqForm.requiredQuantity} onChange={(e) => setReqForm({ ...reqForm, requiredQuantity: e.target.value })} />
              </div>
              <div>
                <Label>Unit</Label>
                <Select value={reqForm.unitId} onValueChange={(v) => setReqForm({ ...reqForm, unitId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select unit" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.units ?? []).filter((u: any) => u.isActive !== false).map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>{u.unitName || u.unitCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Customer selection</Label>
              <Select value={reqForm.selectionPolicy} onValueChange={(v) => setReqForm({ ...reqForm, selectionPolicy: v })}>
                <SelectTrigger><SelectValue placeholder="Customer selects" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="customer_selects">Customer selects variant</SelectItem>
                  <SelectItem value="seller_random">Seller chooses variant (random assortment)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-[#756861] mt-1">
                Seller-random hides individual variants from the customer; the actual SKU is allocated at fulfillment.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={reqForm.isOptional} onCheckedChange={(v) => setReqForm({ ...reqForm, isOptional: v })} />
              <Label>Optional component</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReqDialog(false)}>Cancel</Button>
            <Button onClick={saveReq} disabled={savingReq || !reqForm.componentRoleId || !reqForm.materialId || !reqForm.unitId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingReq && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingReq ? "Save changes" : "Add requirement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
