import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, Trash2, Eye, Save, Wand2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage } from "@/lib/queryClient";
import { adminStudioApi, type StudioBaseDesign, type StudioBaseDesignComponent, type StudioMaterial } from "@/lib/studioApi";
import { resolveCustomerAssemblyHardware } from "@/lib/studio-v2/assemblyResolution";
import type { IStudioAssemblyStructure } from "@/lib/studio-v2/types";
import { CircularWireCanvas } from "@/components/studio-v2/CircularWireCanvas";

// Roles that consume physical inventory and therefore require a BOM variant.
const INVENTORY_ROLES = new Set(["connector", "jump_ring", "extension_chain", "lobster_clasp"]);
const ALL_ROLES = [
  "end_loop", "connector", "jump_ring", "extension_chain",
  "lobster_clasp", "charm_attachment", "strand_loop",
];

interface EditorNode {
  id: string;
  role: string;
  displayName: string;
  /** FK to the actual studio_base_design_components row this node consumes. */
  bomComponentId?: string | null;
  materialId?: string | null;
  variantId?: string | null;
  variantSku?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg: number;
  zIndex: number;
  visible: boolean;
  chainConfig?: { lengthMm: number; curvature: number };
}
interface EditorConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  connectionType?: string;
}

let uid = 0;
const nextId = (p: string) => `${p}-${Date.now().toString(36)}-${uid++}`;

export function AssemblyGraphEditor({
  design, materials, onSaved,
}: {
  design: StudioBaseDesign;
  materials: StudioMaterial[];
  onSaved?: () => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nodes, setNodes] = useState<EditorNode[]>([]);
  const [connections, setConnections] = useState<EditorConnection[]>([]);
  const [closureConfig, setClosureConfig] = useState<"double_chain" | "single_chain" | "no_hanging">("single_chain");
  const [layoutType, setLayoutType] = useState<"memory_wire" | "closed_loop">("memory_wire");
  const [metalFinish, setMetalFinish] = useState<"silver" | "gold">("silver");
  const [existingConfig, setExistingConfig] = useState<Record<string, any>>({});
  const [bomComponents, setBomComponents] = useState<StudioBaseDesignComponent[]>([]);
  const [previewZoom, setPreviewZoom] = useState(1);

  // Node variant pickers are sourced from THIS design's saved BOM components
  // (studio_base_design_components rows) — never from the global catalogue.
  // Each option maps 1:1 to a BOM line; multiple nodes may share one line when
  // its requiredQuantity demands repeated hardware (e.g. jump rings).
  const variantOptions = useMemo(() => {
    const out: Array<{
      bomComponentId: string; variantId: string; sku: string;
      label: string; materialId: string; requiredQuantity: number;
    }> = [];
    for (const c of bomComponents) {
      for (const m of materials) {
        const v = (m.variants ?? []).find((vv) => vv.id === c.variantId);
        if (v) {
          out.push({
            bomComponentId: c.id,
            variantId: c.variantId,
            sku: v.variantSku ?? v.id,
            label: `${m.materialName} — ${v.variantName || v.variantSku || v.id.slice(0, 8)} (BOM ×${c.requiredQuantity})`,
            materialId: m.id,
            requiredQuantity: c.requiredQuantity,
          });
          break;
        }
      }
    }
    return out;
  }, [bomComponents, materials]);

  const bomById = useMemo(() => {
    const map = new Map(variantOptions.map((o) => [o.bomComponentId, o]));
    return map;
  }, [variantOptions]);

  useEffect(() => {
    (async () => {
      try {
        const data = await adminStudioApi.getBaseDesign(design.id);
        const d = (data as any).design ?? design;
        const comps = (data as any).components ?? [];
        setBomComponents(comps);
        const cfg = (d.assemblyConfig ?? {}) as Record<string, any>;
        setExistingConfig(cfg);
        const struct = (cfg.assemblyStructure ?? (cfg.nodes ? cfg : null)) as IStudioAssemblyStructure | null;
        if (struct?.nodes?.length) {
          setNodes(struct.nodes.map((n: any) => ({
            id: n.id, role: n.role, displayName: n.displayName,
            bomComponentId: n.bomComponentId ?? null,
            materialId: n.materialId ?? null, variantId: n.variantId ?? null,
            variantSku: n.variantSku ?? null,
            x: n.x, y: n.y, width: n.width ?? 0, height: n.height ?? 0,
            rotationDeg: n.rotationDeg ?? 0, zIndex: n.zIndex ?? 0,
            visible: n.visible !== false,
            chainConfig: n.chainConfig ? { lengthMm: n.chainConfig.lengthMm, curvature: n.chainConfig.curvature ?? 0.4 } : undefined,
          })));
          setConnections((struct.connections ?? []).map((c: any) => ({
            id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId,
            connectionType: c.connectionType ?? c.type,
          })));
        }
        const cc = String(cfg.closureConfig ?? "");
        if (cc === "double_chain" || cc === "single_chain" || cc === "no_hanging") setClosureConfig(cc);
        const lt = String(cfg.layoutType ?? "").toLowerCase();
        if (lt === "closed_loop" || lt === "elastic" || lt === "loop") setLayoutType("closed_loop");
        else if (lt === "memory_wire" || lt === "memory-wire" || lt === "arc") setLayoutType("memory_wire");
        else {
          // No saved layout — infer bracelet type from BOM material names so
          // Elastic designs don't offer Memory-Wire-only constructions.
          // BOM lines carry variantId (not materialId) — resolve the material
          // through each material's variants, then inspect names/SKUs.
          const names = comps
            .map((c: any) => {
              for (const m of materials) {
                const v = (m.variants ?? []).find((vv) => vv.id === c.variantId);
                if (v) return `${m.materialName} ${m.materialCode ?? ""} ${v.variantName ?? ""} ${v.variantSku ?? ""}`;
              }
              return "";
            })
            .join(" ")
            .toLowerCase();
          if (/elastic|cord|thread|stretch|knit/.test(names)) setLayoutType("closed_loop");
        }
        if (cfg.metalFinish === "gold" || cfg.metalFinish === "silver") setMetalFinish(cfg.metalFinish);
      } catch {
        // leave defaults
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id]);

  // Build the structure object consumed by BOTH admin preview and customer canvas.
  const structure: IStudioAssemblyStructure = useMemo(() => ({
    id: `asm-${design.id}`,
    name: `${design.designName} Assembly`,
    constructionMethodId: "",
    canvasConfig: {
      width: 500, height: 500, viewBox: "0 0 500 500",
      closureConfig, metalFinish, layoutType,
    },
    nodes: nodes.map((n) => ({
      id: n.id, role: n.role, displayName: n.displayName,
      bomComponentId: n.bomComponentId ?? null,
      materialId: n.materialId ?? null, variantId: n.variantId ?? null,
      variantSku: n.variantSku ?? null,
      customAssetUrl: null,
      x: n.x, y: n.y, width: n.width, height: n.height,
      rotationDeg: n.rotationDeg, zIndex: n.zIndex, visible: n.visible,
      chainConfig: n.chainConfig,
    })),
    connections: connections.map((c) => ({
      id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId,
      connectionType: c.connectionType,
    })),
    isPublished: true, isActive: true,
  }), [design.id, design.designName, nodes, connections, closureConfig, metalFinish, layoutType]);

  // Generate the spec-exact default graph via the same resolver the customer
  // canvas uses — admin preview and customer preview share one source.
  const generateDefaults = () => {
    const resolved = resolveCustomerAssemblyHardware(
      null, closureConfig, metalFinish,
      layoutType === "memory_wire" ? { left: { x: 185, y: 395 }, right: { x: 315, y: 395 } } : undefined,
      undefined, layoutType
    );
    setNodes(resolved.assemblyNodes.map((n) => ({
      id: n.id, role: n.role, displayName: n.displayName,
      materialId: null, variantSku: null,
      x: Math.round(n.x), y: Math.round(n.y), width: 0, height: 0,
      rotationDeg: Math.round(n.rotationDeg), zIndex: 0, visible: true,
      chainConfig: n.chainConfig ? { lengthMm: n.chainConfig.lengthMm, curvature: n.chainConfig.curvature } : undefined,
    })));
    setConnections(resolved.connections.map((c) => ({
      id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId,
      connectionType: c.type,
    })));
    toast({ title: "Spec default graph generated", description: "Review positions and assign BOM variants before saving." });
  };

  const addNode = () => {
    setNodes((prev) => [...prev, {
      id: nextId("node"), role: "connector", displayName: "New Node",
      materialId: null, variantSku: null,
      x: layoutType === "closed_loop" ? 250 : 250, y: layoutType === "closed_loop" ? 390 : 420,
      width: 0, height: 0, rotationDeg: 0, zIndex: prev.length, visible: true,
    }]);
  };
  const updateNode = (id: string, patch: Partial<EditorNode>) =>
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  const removeNode = (id: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setConnections((prev) => prev.filter((c) => c.fromNodeId !== id && c.toNodeId !== id));
  };
  const addConnection = () => {
    if (nodes.length < 2) return;
    setConnections((prev) => [...prev, {
      id: nextId("conn"), fromNodeId: nodes[0].id, toNodeId: nodes[1].id, connectionType: "connector",
    }]);
  };
  const updateConnection = (id: string, patch: Partial<EditorConnection>) =>
    setConnections((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const removeConnection = (id: string) =>
    setConnections((prev) => prev.filter((c) => c.id !== id));

  const nodeLabel = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n ? `${n.displayName || n.role} (${n.role})` : id;
  };
  const sideOf = (n: EditorNode) => (n.x < 240 ? "L" : n.x > 260 ? "R" : "B");

  // BOM reconciliation: count physical instances per BOM component line and
  // compare against requiredQuantity. Repeated hardware (e.g. 2 jump rings
  // from one BOM line of qty 2) is legitimate; exceeding quantity warns.
  const bomUsage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of nodes) {
      if (INVENTORY_ROLES.has(n.role) && n.bomComponentId)
        counts.set(n.bomComponentId, (counts.get(n.bomComponentId) ?? 0) + 1);
    }
    return [...counts.entries()].map(([id, used]) => {
      const opt = bomById.get(id);
      return { id, used, required: opt?.requiredQuantity ?? 0, label: opt?.label ?? id };
    });
  }, [nodes, bomById]);

  const overusedBom = bomUsage.filter((u) => u.required > 0 && u.used > u.required);
  const unassignedNodes = nodes.filter((n) => INVENTORY_ROLES.has(n.role) && !n.bomComponentId);

  const save = async () => {
    setSaving(true);
    try {
      const assemblyStructure = structure;
      await adminStudioApi.updateBaseDesign(design.id, {
        assemblyConfig: {
          ...existingConfig,
          assemblyStructure,
          closureConfig,
          layoutType,
          metalFinish,
        },
      });
      toast({ title: "Assembly graph saved", description: "Customer preview now uses this saved structure." });
      onSaved?.();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-[#B66F72]" /></div>;
  }

  return (
    <div className="mt-4 pt-4 border-t border-[#F1E6DF] dark:border-border">
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Physical assembly graph</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={generateDefaults}>
            <Wand2 className="w-3.5 h-3.5 mr-1" /> Spec defaults
          </Button>
          <Button size="sm" onClick={save} disabled={saving} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Save className="w-3.5 h-3.5 mr-1" />} Save graph
          </Button>
        </div>
      </div>

      {/* Construction selectors */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        <div>
          <Label className="text-[10px] text-[#756861]">Construction</Label>
          <Select
            value={closureConfig}
            onValueChange={(v) => {
              const cc = v as "double_chain" | "single_chain" | "no_hanging";
              // Elastic Thread has no Double Hanging category (spec §3).
              if (layoutType === "closed_loop" && cc === "double_chain") {
                setClosureConfig("single_chain");
              } else {
                setClosureConfig(cc);
              }
            }}
          >
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="single_chain">Single Hanging</SelectItem>
              {layoutType === "memory_wire" && (
                <SelectItem value="double_chain">Double Hanging</SelectItem>
              )}
              <SelectItem value="no_hanging">No Hanging</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-[10px] text-[#756861]">Layout</Label>
          <Select
            value={layoutType}
            onValueChange={(v) => {
              const lt = v as "memory_wire" | "closed_loop";
              setLayoutType(lt);
              if (lt === "closed_loop" && closureConfig === "double_chain") setClosureConfig("single_chain");
            }}
          >
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="memory_wire">Memory Wire</SelectItem>
              <SelectItem value="closed_loop">Elastic Thread</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-[10px] text-[#756861]">Finish</Label>
          <Select value={metalFinish} onValueChange={(v) => setMetalFinish(v as any)}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="silver">Silver</SelectItem>
              <SelectItem value="gold">Gold</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2 pb-1">
          <Label className="text-[10px] text-[#756861] flex items-center gap-1">
            <Eye className="w-3 h-3" /> Preview
          </Label>
        </div>
      </div>

      {(overusedBom.length > 0 || unassignedNodes.length > 0) && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 space-y-0.5">
          {overusedBom.map((u) => (
            <div key={u.id}>⚠ <b>{u.label}</b>: {u.used} physical node(s) but BOM quantity is {u.required}.</div>
          ))}
          {unassignedNodes.length > 0 && (
            <div>⚠ {unassignedNodes.length} inventory node(s) have no BOM component assigned.</div>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Node editor */}
        <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-[#756861]">Nodes ({nodes.length})</p>
            <Button variant="outline" size="sm" onClick={addNode}><Plus className="w-3 h-3 mr-1" /> Node</Button>
          </div>
          {nodes.map((n) => (
            <div key={n.id} className="rounded-lg border border-[#F1E6DF] dark:border-border px-2 py-1.5 space-y-1">
              <div className="flex items-center gap-1.5">
                <Select value={n.role} onValueChange={(v) => updateNode(n.id, { role: v })}>
                  <SelectTrigger className="h-7 text-[11px] w-32"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ALL_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input className="h-7 text-[11px] w-24" placeholder="Name" value={n.displayName}
                  onChange={(e) => updateNode(n.id, { displayName: e.target.value })} />
                <Badge variant="secondary" className="text-[9px]">{sideOf(n)}</Badge>
                <label className="flex items-center gap-1 text-[10px] text-[#756861] ml-auto">
                  <Switch checked={n.visible} onCheckedChange={(v) => updateNode(n.id, { visible: v })} className="scale-75" /> vis
                </label>
                <Button variant="ghost" size="sm" onClick={() => removeNode(n.id)}>
                  <Trash2 className="w-3 h-3 text-red-500" />
                </Button>
              </div>
              <div className="flex items-center gap-1.5">
                <Input className="h-7 text-[11px] w-16" type="number" value={n.x}
                  onChange={(e) => updateNode(n.id, { x: Number(e.target.value) })} placeholder="x" />
                <Input className="h-7 text-[11px] w-16" type="number" value={n.y}
                  onChange={(e) => updateNode(n.id, { y: Number(e.target.value) })} placeholder="y" />
                <Input className="h-7 text-[11px] w-16" type="number" value={n.rotationDeg}
                  onChange={(e) => updateNode(n.id, { rotationDeg: Number(e.target.value) })} placeholder="rot" />
                {n.role === "extension_chain" && (
                  <Input className="h-7 text-[11px] w-20" type="number" value={n.chainConfig?.lengthMm ?? 30}
                    onChange={(e) => updateNode(n.id, { chainConfig: { lengthMm: Number(e.target.value), curvature: 0.4 } })} placeholder="mm" />
                )}
                {INVENTORY_ROLES.has(n.role) ? (
                  <Select
                    value={n.bomComponentId ?? ""}
                    onValueChange={(bomId) => {
                      const opt = bomById.get(bomId);
                      updateNode(n.id, {
                        bomComponentId: bomId || null,
                        variantId: opt?.variantId ?? null,
                        variantSku: opt?.sku ?? null,
                        materialId: opt?.materialId ?? null,
                      });
                    }}
                  >
                    <SelectTrigger className="h-7 text-[11px] flex-1"><SelectValue placeholder="BOM component…" /></SelectTrigger>
                    <SelectContent>
                      {variantOptions.map((o) => (
                        <SelectItem key={o.bomComponentId} value={o.bomComponentId}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-[10px] text-[#B0A69C] italic flex-1">
                    {n.role === "charm_attachment" ? "anchor — no inventory" : "no variant"}
                  </span>
                )}
              </div>
            </div>
          ))}

          {/* Connections */}
          <div className="flex items-center justify-between pt-2">
            <p className="text-[11px] font-medium text-[#756861]">Connections ({connections.length})</p>
            <Button variant="outline" size="sm" onClick={addConnection} disabled={nodes.length < 2}>
              <Plus className="w-3 h-3 mr-1" /> Connection
            </Button>
          </div>
          {connections.map((c) => (
            <div key={c.id} className="flex items-center gap-1.5 rounded-lg border border-[#F1E6DF] px-2 py-1">
              <Select value={c.fromNodeId} onValueChange={(v) => updateConnection(c.id, { fromNodeId: v })}>
                <SelectTrigger className="h-7 text-[11px] flex-1"><SelectValue>{nodeLabel(c.fromNodeId)}</SelectValue></SelectTrigger>
                <SelectContent>{nodes.map((n) => <SelectItem key={n.id} value={n.id}>{nodeLabel(n.id)}</SelectItem>)}</SelectContent>
              </Select>
              <span className="text-[10px] text-[#B0A69C]">→</span>
              <Select value={c.toNodeId} onValueChange={(v) => updateConnection(c.id, { toNodeId: v })}>
                <SelectTrigger className="h-7 text-[11px] flex-1"><SelectValue>{nodeLabel(c.toNodeId)}</SelectValue></SelectTrigger>
                <SelectContent>{nodes.map((n) => <SelectItem key={n.id} value={n.id}>{nodeLabel(n.id)}</SelectItem>)}</SelectContent>
              </Select>
              <Input className="h-7 text-[11px] w-24" value={c.connectionType ?? ""}
                onChange={(e) => updateConnection(c.id, { connectionType: e.target.value })} placeholder="type" />
              <Button variant="ghost" size="sm" onClick={() => removeConnection(c.id)}>
                <Trash2 className="w-3 h-3 text-red-500" />
              </Button>
            </div>
          ))}
        </div>

        {/* Live preview — same resolver + canvas as the customer page */}
        <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-[#F6EFEA] p-2">
          <p className="text-[10px] text-[#756861] mb-1 text-center">Admin preview — same assembly source as customer</p>
          <CircularWireCanvas
            slots={[]}
            charms={[]}
            maxCharmsAllowed={0}
            metalFinish={metalFinish}
            closureConfig={closureConfig}
            focusedSlotIndex={null}
            focusedCharmId={null}
            onSlotClick={() => {}}
            onCharmClick={() => {}}
            onReorderSlots={() => {}}
            zoomLevel={previewZoom}
            setZoomLevel={setPreviewZoom}
            assemblyStructure={structure}
            layout={layoutType}
            hardwareFinishes={{}}
          />
        </div>
      </div>
    </div>
  );
}
