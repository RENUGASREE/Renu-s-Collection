import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Save, Eye, Undo2, RotateCcw, Magnet } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useSessionState } from "@/hooks/useSessionState";
import { formatApiErrorMessage } from "@/lib/queryClient";
import {
  adminStudioApi,
  type StudioBaseDesign,
  type StudioBaseDesignComponent,
  type StudioMaterial,
} from "@/lib/studioApi";
import { resolveCustomerAssemblyHardware } from "@/lib/studio-v2/assemblyResolution";
import type { IStudioAssemblyStructure } from "@/lib/studio-v2/types";
import { CircularWireCanvas } from "@/components/studio-v2/CircularWireCanvas";

// ---------------------------------------------------------------------------
// Visual Assembly Editor
//
// Edits the SAME assemblyConfig.assemblyStructure JSON the customer renderer
// consumes — positions, rotation and chain length only. Node identity
// (stable semantic ids), BOM links (bomComponentId), variant assignments and
// connection topology are preserved, so inventory consumption, pricing and
// add-to-cart are unaffected by moving a node.
// ---------------------------------------------------------------------------

const VIEW = 500;
const MIN = 12;
const MAX = VIEW - 12;

// Roles the customer resolver honours from saved admin nodes. Everything else
// (end_loop, strand_loop) is derived from the live bracelet arc and is shown
// read-only so the editor stays truthful about what is actually editable.
const DRAGGABLE_ROLES = new Set([
  "connector", "jump_ring", "extension_chain", "lobster_clasp", "charm_attachment", "charm",
]);
const LOCKED_HINT: Record<string, string> = {
  end_loop: "Wire end — follows the bracelet arc automatically",
  strand_loop: "Thread loop — part of the continuous band",
};

const ROLE_LABELS: Record<string, string> = {
  end_loop: "Wire End Loop",
  strand_loop: "Thread Loop",
  connector: "Connector",
  jump_ring: "Jump Ring",
  extension_chain: "Extension Chain",
  lobster_clasp: "Lobster Clasp",
  charm_attachment: "Charm Point",
  charm: "Charm",
};

type Closure = "double_chain" | "single_chain" | "no_hanging";
type Layout = "memory_wire" | "closed_loop";

interface Props {
  design: StudioBaseDesign;
  materials: StudioMaterial[];
  onSaved?: () => void;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function sideOfNode(x: number): "left" | "right" | "bottom" {
  if (x > 200 && x < 300) return "bottom";
  return x < 250 ? "left" : "right";
}

export function VisualAssemblyEditor({ design, materials, onSaved }: Props) {
  const { toast } = useToast();
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [structure, setStructure] = useState<IStudioAssemblyStructure | null>(null);
  const [existingConfig, setExistingConfig] = useState<Record<string, any>>({});
  const [bomComponents, setBomComponents] = useState<StudioBaseDesignComponent[]>([]);
  const [snapshot, setSnapshot] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [preview, setPreview] = useSessionState("studio-designs:vae-preview", false);
  const [previewZoom, setPreviewZoom] = useSessionState("studio-designs:vae-previewZoom", 1);
  const dragRef = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);

  const closureConfig = (structure?.canvasConfig?.closureConfig ?? "single_chain") as Closure;
  const layoutType = ((structure?.canvasConfig?.layoutType ?? "memory_wire") as string).includes("loop") ||
    (structure?.canvasConfig?.layoutType as string) === "closed_loop"
    ? "closed_loop" as Layout
    : "memory_wire" as Layout;
  const metalFinish = (structure?.canvasConfig?.metalFinish ?? "silver") as "silver" | "gold";
  const isClosedLoop = layoutType === "closed_loop";

  // ---- Load design detail + assembly structure ---------------------------
  useEffect(() => {
    (async () => {
      try {
        const data = await adminStudioApi.getBaseDesign(design.id);
        const d = (data as any).design ?? design;
        const comps: StudioBaseDesignComponent[] = (data as any).components ?? [];
        setBomComponents(comps);
        const cfg = (d.assemblyConfig ?? {}) as Record<string, any>;
        setExistingConfig(cfg);
        let struct = (cfg.assemblyStructure ?? (cfg.nodes ? cfg : null)) as IStudioAssemblyStructure | null;
        if (!struct?.nodes?.length) {
          // No saved structure — materialise the spec template so the editor
          // always starts from the verified construction, never a blank canvas.
          const cfgClosure = String(cfg.closureConfig ?? cfg.canvasConfig?.closureConfig ?? "");
          const tplClosure =
            cfgClosure === "double_chain" || cfgClosure === "single_chain" || cfgClosure === "no_hanging"
              ? cfgClosure
              : /double/i.test(design.designCode ?? "")
                ? "double_chain"
                : /no-?hang/i.test(design.designCode ?? "")
                  ? "no_hanging"
                  : "single_chain";
          const tplFinish =
            String(cfg.canvasConfig?.metalFinish ?? "") === "gold" ? "gold" : "silver";
          const tpl = resolveCustomerAssemblyHardware(
            null, tplClosure as any, tplFinish as any, undefined, undefined,
            /elastic|EL-/i.test(design.designCode ?? "") ? "closed_loop" : "memory_wire",
          );
          struct = {
            id: `asm-${design.id}`,
            name: `${design.designName} Assembly`,
            constructionMethodId: "",
            canvasConfig: {
              width: VIEW, height: VIEW, viewBox: `0 0 ${VIEW} ${VIEW}`,
              layoutType: /elastic|EL-/i.test(design.designCode ?? "") ? "closed_loop" : "memory_wire",
              closureConfig: tplClosure, metalFinish: tplFinish,
            },
            nodes: tpl.assemblyNodes.map((n) => ({
              id: n.id, role: n.role, displayName: n.displayName,
              materialId: n.materialId ?? null, variantId: null, variantSku: n.variantSku ?? null,
              bomComponentId: null, customAssetUrl: null,
              x: Math.round(n.x), y: Math.round(n.y), width: 0, height: 0,
              rotationDeg: Math.round(n.rotationDeg ?? 0), zIndex: 0, visible: true,
              loopOffsetPx: n.loopOffsetPx, loopTiltDeg: n.loopTiltDeg,
              chainConfig: n.chainConfig ? { lengthMm: n.chainConfig.lengthMm, curvature: n.chainConfig.curvature ?? 0.4 } : undefined,
            })),
            connections: tpl.connections.map((c) => ({
              id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId, connectionType: c.type,
            })),
            isPublished: true, isActive: true,
          };
        }
        setStructure(struct);
        setSnapshot(JSON.stringify(struct));
      } catch (err: any) {
        toast({ title: "Failed to load design", description: formatApiErrorMessage(err), variant: "destructive" });
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id]);

  // ---- BOM / material label resolution ------------------------------------
  const bomLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of bomComponents) {
      for (const m of materials) {
        const v = (m.variants ?? []).find((vv) => vv.id === c.variantId);
        if (v) {
          map.set(c.id, `${m.materialName} — ${v.variantName || v.variantSku || v.id.slice(0, 8)} (×${c.requiredQuantity})`);
          break;
        }
      }
      if (!map.has(c.id)) map.set(c.id, `BOM ${c.id.slice(0, 8)}`);
    }
    return map;
  }, [bomComponents, materials]);

  const nodeBomLabel = (n: any) =>
    n.bomComponentId ? bomLabel.get(n.bomComponentId) ?? n.bomComponentId.slice(0, 8) : null;

  // Name shown for a node — BOM material name when linked, else its label.
  const nodeTitle = (n: any) =>
    nodeBomLabel(n) ?? n.displayName ?? ROLE_LABELS[n.role] ?? n.role;

  // ---- Recipe-driven bottom-hardware counts for the live preview ---------
  const bottomHardware = useMemo(() => {
    const counts = { clasp: 0, jumpRings: 0, chains: 0 };
    for (const c of bomComponents) {
      for (const m of materials) {
        const v = (m.variants ?? []).find((vv) => vv.id === c.variantId);
        if (!v) continue;
        const text = `${m.materialName} ${v.variantName ?? ""} ${v.variantSku ?? ""}`.toLowerCase();
        if (/clasp/.test(text)) counts.clasp += c.requiredQuantity;
        else if (/jump.?ring/.test(text)) counts.jumpRings += c.requiredQuantity;
        else if (/chain/.test(text)) counts.chains += c.requiredQuantity;
        break;
      }
    }
    return counts;
  }, [bomComponents, materials]);

  // ---- Node mutations (structure object is the single source of truth) ---
  const mutate = (fn: (nodes: any[]) => any[]) => {
    setStructure((s) => (s ? { ...s, nodes: fn(s.nodes) } : s));
    setDirty(true);
  };
  const updateNode = (id: string, patch: Record<string, any>) =>
    mutate((nodes) => nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  const resetNode = (id: string) => {
    try {
      const snap = JSON.parse(snapshot) as IStudioAssemblyStructure;
      const orig = snap.nodes.find((n) => n.id === id);
      if (orig) updateNode(id, { x: orig.x, y: orig.y, rotationDeg: orig.rotationDeg, chainConfig: orig.chainConfig });
    } catch { /* noop */ }
  };

  // ---- Drag handling -------------------------------------------------------
  const toSvgPoint = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW,
      y: ((e.clientY - rect.top) / rect.height) * VIEW,
    };
  };

  const onNodePointerDown = (e: React.PointerEvent, node: any) => {
    if (preview) return;
    e.preventDefault();
    e.stopPropagation();
    // Locked (auto-positioned) nodes can't be dragged, but clicking one still
    // selects it so inspector options like loop offset/tilt stay reachable.
    if (!DRAGGABLE_ROLES.has(node.role)) {
      setSelectedId(node.id);
      return;
    }
    const p = toSvgPoint(e);
    dragRef.current = { id: node.id, dx: p.x - node.x, dy: p.y - node.y, moved: false };
    setSelectedId(node.id);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onNodePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toSvgPoint(e);
    const x = Math.min(MAX, Math.max(MIN, Math.round(p.x - d.dx)));
    const y = Math.min(MAX, Math.max(MIN, Math.round(p.y - d.dy)));
    if (!d.moved) d.moved = true;
    updateNode(d.id, { x, y });
  };
  const onNodePointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (d && !d.moved) setSelectedId(d.id);
    dragRef.current = null;
    try { (e.target as Element).releasePointerCapture?.(e.pointerId); } catch { /* noop */ }
  };

  // ---- Reset to template ----------------------------------------------------
  // Regenerates canonical spec positions via the same resolver the customer
  // canvas uses, then copies x/y/rotation/chainConfig onto saved nodes matched
  // by role + side + occurrence order. Node ids, BOM links, variants and
  // connections are never touched.
  const resetToTemplate = () => {
    if (!structure) return;
    const tpl = resolveCustomerAssemblyHardware(
      null, closureConfig, metalFinish, undefined, undefined, layoutType, bottomHardware,
    ).assemblyNodes;
    const tplByKey = new Map<string, any[]>();
    for (const n of tpl) {
      if (!["connector", "jump_ring", "extension_chain", "lobster_clasp", "charm_attachment"].includes(n.role)) continue;
      const key = `${n.role}|${sideOfNode(n.x)}`;
      const arr = tplByKey.get(key) ?? [];
      arr.push(n);
      tplByKey.set(key, arr);
    }
    const used = new Map<string, number>();
    mutate((nodes) =>
      nodes.map((n) => {
        if (!["connector", "jump_ring", "extension_chain", "lobster_clasp", "charm_attachment", "charm"].includes(n.role)) return n;
        const key = `${n.role}|${sideOfNode(n.x)}`;
        const arr = tplByKey.get(key);
        if (!arr?.length) return n;
        const idx = used.get(key) ?? 0;
        used.set(key, idx + 1);
        const t = arr[Math.min(idx, arr.length - 1)];
        return {
          ...n,
          x: Math.round(t.x), y: Math.round(t.y),
          rotationDeg: Math.round(t.rotationDeg ?? 0),
          chainConfig: t.chainConfig
            ? { ...(n.chainConfig ?? {}), lengthMm: t.chainConfig.lengthMm, curvature: t.chainConfig.curvature ?? 0.4 }
            : n.chainConfig,
        };
      })
    );
    toast({ title: "Reset to template", description: "Positions restored to the canonical construction spec." });
  };

  const revert = () => {
    try {
      setStructure(JSON.parse(snapshot));
      setDirty(false);
      setSelectedId(null);
    } catch { /* noop */ }
  };

  // ---- Save ------------------------------------------------------------------
  const save = async () => {
    if (!structure) return;
    setSaving(true);
    try {
      const s = clone(structure);
      s.canvasConfig = {
        ...(s.canvasConfig ?? {}),
        width: VIEW, height: VIEW, viewBox: `0 0 ${VIEW} ${VIEW}`,
        closureConfig, layoutType, metalFinish,
      };
      await adminStudioApi.updateBaseDesign(design.id, {
        assemblyConfig: {
          ...existingConfig,
          assemblyStructure: s,
          closureConfig,
          layoutType,
          metalFinish,
        },
      });
      setSnapshot(JSON.stringify(s));
      setDirty(false);
      toast({ title: "Visual structure saved", description: "The customer preview now uses these positions." });
      onSaved?.();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  // ---- Derived render data ---------------------------------------------------
  const nodes = structure?.nodes ?? [];
  const connections = structure?.connections ?? [];
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const selected = selectedId ? nodeById.get(selectedId) ?? null : null;

  const bomUsage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of nodes) {
      if (n.bomComponentId && ["connector", "jump_ring", "extension_chain", "lobster_clasp"].includes(n.role))
        counts.set(n.bomComponentId, (counts.get(n.bomComponentId) ?? 0) + 1);
    }
    return [...counts.entries()].map(([id, used]) => {
      const c = bomComponents.find((b) => b.id === id);
      return { id, used, required: c?.requiredQuantity ?? 0, label: bomLabel.get(id) ?? id };
    });
  }, [nodes, bomComponents, bomLabel]);
  const overusedBom = bomUsage.filter((u) => u.required > 0 && u.used > u.required);
  const unassigned = nodes.filter(
    (n) => ["connector", "jump_ring", "extension_chain", "lobster_clasp"].includes(n.role) && !n.bomComponentId
  );

  // ---------------------------------------------------------------------------
  if (loading) {
    return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>;
  }
  if (!structure) return null;

  const editable = (n: any) => !preview && DRAGGABLE_ROLES.has(n.role) && n.visible !== false;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="bg-[#F1E6DF] text-[#756861] border-0">
            {isClosedLoop ? "Elastic Thread · closed loop" : "Memory Wire · open arc"}
          </Badge>
          <Badge variant="secondary" className="bg-[#F1E6DF] text-[#756861] border-0 capitalize">
            {closureConfig.replace(/_/g, " ")}
          </Badge>
          <Badge variant="secondary" className="bg-[#F1E6DF] text-[#756861] border-0 capitalize">
            {metalFinish}
          </Badge>
          {dirty && <Badge className="bg-amber-100 text-amber-700 border-0">Unsaved changes</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant={preview ? "default" : "outline"} size="sm" onClick={() => setPreview((p) => !p)}>
            <Eye className="w-3.5 h-3.5 mr-1" /> {preview ? "Back to editor" : "Preview"}
          </Button>
          <Button variant="outline" size="sm" onClick={revert} disabled={!dirty}>
            <Undo2 className="w-3.5 h-3.5 mr-1" /> Revert
          </Button>
          <Button variant="outline" size="sm" onClick={resetToTemplate}>
            <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset to template
          </Button>
          <Button size="sm" onClick={save} disabled={saving || !dirty} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Save className="w-3.5 h-3.5 mr-1" />} Save structure
          </Button>
        </div>
      </div>

      {(overusedBom.length > 0 || unassigned.length > 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 space-y-0.5">
          {overusedBom.map((u) => (
            <div key={u.id}>BOM quantity exceeded: {u.label} — {u.used} node(s) vs required {u.required}.</div>
          ))}
          {unassigned.length > 0 && (
            <div>{unassigned.length} hardware node(s) have no BOM component assigned — they will not consume inventory.</div>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-[1fr_320px] gap-4">
        {/* ---------------- Canvas ---------------- */}
        <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-[#F6EFEA] p-2">
          {preview ? (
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
              bottomHardware={bottomHardware}
            />
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW} ${VIEW}`}
              className="w-full h-auto select-none touch-none"
              onPointerMove={onNodePointerMove}
              onPointerUp={onNodePointerUp}
            >
              {/* Bracelet band — same coordinate space as saved node positions */}
              {isClosedLoop ? (
                <>
                  <ellipse cx="250" cy="250" rx="115" ry="140" fill="none" stroke="#D8C4BC" strokeWidth="10" opacity="0.5" />
                  <ellipse cx="250" cy="250" rx="115" ry="140" fill="none" stroke="#B66F72" strokeWidth="2" strokeDasharray="6 6" opacity="0.6" />
                  <text x="250" y="60" textAnchor="middle" fontSize="11" fill="#756861">continuous thread — beads wrap full circle</text>
                </>
              ) : (
                <>
                  {/* Open arc: ends at the two wire loops, band over the top */}
                  <path d="M 185 395 A 130 175 0 1 1 315 395" fill="none" stroke="#D8C4BC" strokeWidth="10" opacity="0.5" />
                  <path d="M 185 395 A 130 175 0 1 1 315 395" fill="none" stroke="#B66F72" strokeWidth="2" strokeDasharray="6 6" opacity="0.6" />
                  <text x="250" y="52" textAnchor="middle" fontSize="11" fill="#756861">bead zone — open space between end loops</text>
                </>
              )}

              {/* Saved connections */}
              {connections.map((c) => {
                const a = nodeById.get(c.fromNodeId);
                const b = nodeById.get(c.toNodeId);
                if (!a || !b || a.visible === false || b.visible === false) return null;
                const dash =
                  c.connectionType === "charm_anchor" ? "5 4" :
                  c.connectionType === "chain" || c.connectionType === "finding" ? "3 3" : undefined;
                return (
                  <line
                    key={c.id}
                    x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke={c.connectionType === "charm_anchor" ? "#B66F72" : "#A0938D"}
                    strokeWidth="1.5" strokeDasharray={dash} opacity="0.7"
                  />
                );
              })}

              {/* Nodes */}
              {nodes.filter((n) => n.visible !== false).map((n) => {
                // end_loop glyphs render at the same offset position the
                // customer canvas uses so edits are WYSIWYG.
                let gx = n.x;
                let gy = n.y;
                if (n.role === "end_loop") {
                  const theta = Math.atan2(n.y - 232, n.x - 250);
                  const sideSign = n.x < 250 ? 1 : -1;
                  let tx = -Math.sin(theta) * sideSign;
                  let ty = Math.cos(theta) * sideSign;
                  const tilt = (((n.loopTiltDeg ?? 72) * sideSign) * Math.PI) / 180;
                  if (tilt !== 0) {
                    const c = Math.cos(tilt);
                    const s = Math.sin(tilt);
                    const rx = tx * c - ty * s;
                    ty = tx * s + ty * c;
                    tx = rx;
                  }
                  const off = n.loopOffsetPx ?? 5.8;
                  gx += tx * off;
                  gy += ty * off;
                }
                return (
                <g
                  key={n.id}
                  transform={`translate(${gx} ${gy}) rotate(${n.rotationDeg ?? 0})`}
                  onPointerDown={(e) => onNodePointerDown(e, n)}
                  onPointerMove={onNodePointerMove}
                  onPointerUp={onNodePointerUp}
                  onPointerEnter={() => setHoveredId(n.id)}
                  onPointerLeave={() => setHoveredId((h) => (h === n.id ? null : h))}
                  style={{ cursor: editable(n) ? "grab" : "default" }}
                >
                  <NodeGlyph role={n.role} selected={selectedId === n.id} locked={!editable(n)} />
                  <text
                    y="22" textAnchor="middle" fontSize="9"
                    fill={selectedId === n.id ? "#B66F72" : "#756861"}
                    style={{ pointerEvents: "none", paintOrder: "stroke", stroke: "#F6EFEA", strokeWidth: 3 }}
                  >
                    {n.displayName || n.role}
                  </text>
                  {n.bomComponentId && (
                    <text y="-13" textAnchor="middle" fontSize="8" fill="#B66F72" style={{ pointerEvents: "none" }}>
                      BOM
                    </text>
                  )}
                </g>
                );
              })}

              {/* Hover tooltip — material/BOM name + role, follows the node */}
              {!preview && hoveredId && (() => {
                const hn = nodeById.get(hoveredId);
                if (!hn || hn.visible === false) return null;
                const title = nodeTitle(hn);
                const subtitle = `${ROLE_LABELS[hn.role] ?? hn.role}${DRAGGABLE_ROLES.has(hn.role) ? "" : " · auto-positioned"}`;
                const w = Math.max(title.length, subtitle.length) * 5.4 + 16;
                const below = hn.y < 70;
                return (
                  <g transform={`translate(${hn.x} ${below ? hn.y + 30 : hn.y - 26})`} style={{ pointerEvents: "none" }}>
                    <rect x={-w / 2} y={below ? 0 : -30} width={w} height="40" rx="6" fill="#3E2F2A" opacity="0.94" />
                    <text y={below ? 15 : -15} textAnchor="middle" fontSize="10" fontWeight="600" fill="#FBF7F4">
                      {title.length > 34 ? `${title.slice(0, 33)}…` : title}
                    </text>
                    <text y={below ? 30 : 0} textAnchor="middle" fontSize="8.5" fill="#D8C4BC">
                      {subtitle}
                    </text>
                  </g>
                );
              })()}
            </svg>
          )}
          {!preview && (
            <p className="text-[10px] text-[#756861]/80 text-center mt-1">
              <Magnet className="w-3 h-3 inline -mt-0.5 mr-1" />
              Drag hardware nodes to reposition · hover a node to see its material · click to inspect · grey nodes are derived automatically
            </p>
          )}
        </div>

        {/* ---------------- Inspector ---------------- */}
        <div className="space-y-3">
          {selected ? (
            <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card p-3 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#3E2F2A] dark:text-foreground">{selected.displayName || selected.role}</p>
                <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{selected.role}</Badge>
              </div>
              <p className="text-[10px] text-[#756861]">Side: {sideOfNode(selected.x)} · id: {selected.id}</p>
              {LOCKED_HINT[selected.role] && (
                <p className="text-[10px] text-[#A0938D] italic">{LOCKED_HINT[selected.role]}</p>
              )}

              {selected.role === "end_loop" && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px] text-[#756861]">Loop offset (px)</Label>
                    <Input className="h-8 text-xs" type="number"
                      value={selected.loopOffsetPx ?? 5.8}
                      onChange={(e) => updateNode(selected.id, { loopOffsetPx: Number(e.target.value) })} />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#756861]">Loop tilt (°)</Label>
                    <Input className="h-8 text-xs" type="number"
                      value={selected.loopTiltDeg ?? 72}
                      onChange={(e) => updateNode(selected.id, { loopTiltDeg: Number(e.target.value) })} />
                  </div>
                  <p className="col-span-2 text-[10px] text-[#756861]/70">
                    Distance the loop sits beyond the wire tip and its tilt from the wire direction. Positive tilt rotates the loop toward the bracelet exterior.
                  </p>
                </div>
              )}

              {DRAGGABLE_ROLES.has(selected.role) && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-[10px] text-[#756861]">X</Label>
                      <Input className="h-8 text-xs" type="number" value={selected.x}
                        onChange={(e) => updateNode(selected.id, { x: Number(e.target.value) })} />
                    </div>
                    <div>
                      <Label className="text-[10px] text-[#756861]">Y</Label>
                      <Input className="h-8 text-xs" type="number" value={selected.y}
                        onChange={(e) => updateNode(selected.id, { y: Number(e.target.value) })} />
                    </div>
                    <div>
                      <Label className="text-[10px] text-[#756861]">Rot°</Label>
                      <Input className="h-8 text-xs" type="number" value={selected.rotationDeg ?? 0}
                        onChange={(e) => updateNode(selected.id, { rotationDeg: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#756861]">Name</Label>
                    <Input className="h-8 text-xs" value={selected.displayName ?? ""}
                      onChange={(e) => updateNode(selected.id, { displayName: e.target.value })} />
                  </div>
                  {selected.role === "extension_chain" && (
                    <div>
                      <Label className="text-[10px] text-[#756861]">Chain length (mm)</Label>
                      <Input className="h-8 text-xs" type="number"
                        value={selected.chainConfig?.lengthMm ?? 30}
                        onChange={(e) => updateNode(selected.id, {
                          chainConfig: { ...(selected.chainConfig ?? {}), lengthMm: Number(e.target.value), curvature: selected.chainConfig?.curvature ?? 0.4 },
                        })} />
                    </div>
                  )}
                  {["connector", "jump_ring", "extension_chain", "lobster_clasp"].includes(selected.role) && (
                    <div>
                      <Label className="text-[10px] text-[#756861]">BOM component (inventory source)</Label>
                      <Select
                        value={selected.bomComponentId ?? ""}
                        onValueChange={(v) => {
                          const c = bomComponents.find((b) => b.id === v);
                          updateNode(selected.id, {
                            bomComponentId: v || null,
                            variantId: c?.variantId ?? null,
                            variantSku: c ? variantSkuOf(c) : null,
                            materialId: c ? materialIdOf(c) : null,
                          });
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Assign BOM line…" /></SelectTrigger>
                        <SelectContent>
                          {bomComponents.map((c) => (
                            <SelectItem key={c.id} value={c.id}>{bomLabel.get(c.id)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-[#756861]/70 mt-1">
                        Moving this node never changes its SKU, quantity or stock usage.
                      </p>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#756861]">
                      <Switch checked={selected.visible !== false}
                        onCheckedChange={(v) => updateNode(selected.id, { visible: v })} className="scale-75" /> Visible
                    </label>
                    <Button variant="ghost" size="sm" className="text-[11px] h-7"
                      onClick={() => resetNode(selected.id)}>Reset position</Button>
                  </div>
                </>
              )}

              {selected.variantSku && (
                <p className="text-[10px] text-[#756861]">Variant SKU: <span className="font-mono">{selected.variantSku}</span></p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#D8C4BC] p-4 text-center">
              <p className="text-xs text-[#756861]">Click a node on the canvas to inspect and edit it.</p>
              <p className="text-[10px] text-[#A0938D] mt-1">Drag the coloured hardware nodes — grey nodes follow the bracelet automatically.</p>
            </div>
          )}

          <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card p-3">
            <p className="text-[11px] font-medium text-[#756861] mb-2">Nodes ({nodes.length}) · Connections ({connections.length})</p>
            <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
              {nodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full flex items-center justify-between rounded-lg px-2 py-1 text-left text-[11px] border transition-colors ${
                    selectedId === n.id
                      ? "border-[#B66F72] bg-[#B66F72]/5 text-[#B66F72]"
                      : "border-transparent hover:bg-[#F6EFEA] text-[#3E2F2A] dark:text-foreground"
                  }`}
                >
                  <span className="truncate">{n.displayName || n.id}</span>
                  <span className="text-[9px] text-[#A0938D] shrink-0 ml-2">{n.role}{DRAGGABLE_ROLES.has(n.role) ? "" : " · auto"}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Helpers resolved against the loaded BOM/material lists (declared after
  // early returns is fine — they are only called during render above).
  function variantSkuOf(c: StudioBaseDesignComponent): string | null {
    for (const m of materials) {
      const v = (m.variants ?? []).find((vv) => vv.id === c.variantId);
      if (v) return v.variantSku ?? v.id;
    }
    return null;
  }
  function materialIdOf(c: StudioBaseDesignComponent): string | null {
    for (const m of materials) {
      if ((m.variants ?? []).some((vv) => vv.id === c.variantId)) return m.id;
    }
    return null;
  }
}

// ---------------------------------------------------------------------------
// Role glyphs — schematic hardware icons, not photorealistic.
// ---------------------------------------------------------------------------
function NodeGlyph({ role, selected, locked }: { role: string; selected: boolean; locked: boolean }) {
  const stroke = selected ? "#B66F72" : locked ? "#A0938D" : "#756861";
  const fill = selected ? "#B66F72" : locked ? "#EDE4DC" : "#FBF7F4";
  const common = { fill, stroke, strokeWidth: selected ? 2.4 : 1.6 };
  switch (role) {
    case "end_loop":
      return (
        <g>
          <circle r="11" {...common} />
          <circle r="5" fill="none" stroke={stroke} strokeWidth="1.2" />
        </g>
      );
    case "strand_loop":
      return <ellipse rx="16" ry="9" {...common} strokeDasharray="3 2" />;
    case "connector":
    case "jump_ring":
      return (
        <g>
          <circle r="8" {...common} />
          <circle r="3" fill="none" stroke={stroke} strokeWidth="1.2" />
        </g>
      );
    case "extension_chain":
      return (
        <g>
          <rect x="-15" y="-6" width="30" height="12" rx="6" {...common} />
          <line x1="-8" y1="-3" x2="8" y2="-3" stroke={stroke} strokeWidth="1" />
          <line x1="-8" y1="3" x2="8" y2="3" stroke={stroke} strokeWidth="1" />
        </g>
      );
    case "lobster_clasp":
      return (
        <g>
          <rect x="-11" y="-7" width="22" height="14" rx="4" {...common} />
          <line x1="4" y1="-7" x2="4" y2="7" stroke={stroke} strokeWidth="1.4" />
          <line x1="9" y1="-7" x2="9" y2="7" stroke={stroke} strokeWidth="1.4" />
        </g>
      );
    case "charm_attachment":
    case "charm":
      return (
        <g>
          <circle r="9" {...common} strokeDasharray="3 2" />
          <line x1="0" y1="-13" x2="0" y2="-5" stroke={stroke} strokeWidth="1.2" />
          <line x1="-4" y1="-9" x2="4" y2="-9" stroke={stroke} strokeWidth="1.2" />
        </g>
      );
    default:
      return <rect x="-8" y="-8" width="16" height="16" rx="3" {...common} />;
  }
}
