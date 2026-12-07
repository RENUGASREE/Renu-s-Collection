import React, { useMemo, useState, useRef, useCallback } from "react";
import type { IStudioAssemblyStructure } from "@/lib/studio-v2/types";
import { getAssetUrl } from "@/lib/queryClient";
import { getVariantColorHex } from "@/lib/studio-v2/customerMaterials";
import { resolveCustomerAssemblyHardware } from "@/lib/studio-v2/assemblyResolution";
import { ZoomIn, ZoomOut, Maximize2, Trash2, MoveHorizontal, X } from "lucide-react";
import {
  RealisticHardwareDefs,
  RealisticJumpRing,
  RealisticLobsterClasp,
  RealisticExtensionChain,
  RealisticCharmConnectorBail,
  RealisticWireTerminalLoop,
  HARDWARE_THEMES,
} from "./RealisticHardware";

export interface CustomerBeadSlot {
  index: number;
  variantSku?: string;
  materialName?: string;
  color?: string;
  finish?: string;
  sizeLabel?: string;
  colorHex?: string;
  isCrackle?: boolean;
  imageUrl?: string;
}

export interface CustomerCharmSelection {
  id: string;
  materialId: string;
  variantSku: string;
  name: string;
  /** Parent material name (e.g. "Bow Charm – Design 3") — variant names are
   *  usually just colours, so motif matching needs both. */
  materialName?: string;
  color?: string;
  finish?: string;
  price: number;
  slotIndex?: number | null;
  betweenIndex?: number | null;
  imageUrl?: string;
  /** Customer-added optional charm — renders its own jump-ring bail.
   *  Recipe/base charms get their connectors from the admin-constructed
   *  assembly hardware instead. */
  addOn?: boolean;
}

// Charm motif keywords — matched against `name + materialName` so colour-only
// variant names ("Red", "Blue") still resolve to the right artisan icon.
const FIGURAL_CHARM_KEYS = [
  "star", "sparkle", "snowflake", "heart", "panda", "unicorn",
  "letter", "alphabet", "bow", "butterfly", "cloud", "swan",
  "maple", "leaf", "shell", "stone", "teardrop", "frame",
  "flower", "crown", "pumpkin", "cat", "rabbit",
];

export interface CircularWireCanvasProps {
  slots: CustomerBeadSlot[];
  charms: CustomerCharmSelection[];
  maxCharmsAllowed: number;
  metalFinish: "silver" | "gold";
  closureConfig: "double_chain" | "single_chain" | "no_hanging";
  focusedSlotIndex: number | null;
  focusedCharmId: string | null;
  onSlotClick: (index: number) => void;
  onCharmClick: (charmId?: string) => void;
  onRemoveSlotBead?: (index: number) => void;
  onRemoveCharm?: (charmId: string) => void;
  onReorderSlots: (fromIndex: number, toIndex: number) => void;
  onMoveCharmToBetweenIndex?: (charmId: string, betweenIndex: number) => void;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  assemblyStructure?: IStudioAssemblyStructure | null;
  /**
   * Physical layout driven by the admin assembly config:
   * - "memory_wire": open arc with end loops, optional chains/clasp (default)
   * - "closed_loop": continuous 360° band (elastic thread, etc.) — no memory
   *   wire end loops, extension chains or clasp unless the admin config adds
   *   them back through `assemblyStructure` nodes.
   */
  layout?: "memory_wire" | "closed_loop";
  /**
   * Recipe-driven finishing-hardware counts (from the base BOM) used for the
   * bottom-middle assembly on closed-loop (elastic) constructions.
   */
  bottomHardware?: { clasp: number; jumpRings: number; chains: number };
  /**
   * Per-role finish resolved from the actual BOM variant attributes
   * ("silver" | "gold" | "transparent" | other token). Roles without an
   * explicit variant finish fall back to the design-level `metalFinish`.
   */
  hardwareFinishes?: {
    wire?: string | null;
    connector?: string | null;
    jumpRing?: string | null;
    clasp?: string | null;
    chain?: string | null;
  };
}

const CENTER_X = 250;
const CENTER_Y = 232;
const BEAD_TARGET_RADIUS = 14; // px — desired visual bead radius for touching beads

export const CircularWireCanvas: React.FC<CircularWireCanvasProps> = ({
  slots,
  charms,
  metalFinish,
  closureConfig,
  focusedSlotIndex,
  focusedCharmId,
  onSlotClick,
  onCharmClick,
  onRemoveSlotBead,
  onRemoveCharm,
  onReorderSlots,
  onMoveCharmToBetweenIndex,
  zoomLevel,
  setZoomLevel,
  assemblyStructure,
  layout = "memory_wire",
  bottomHardware,
  hardwareFinishes,
}) => {
  const isClosedLoop = layout === "closed_loop";
  // Bead arc geometry: memory wire spans 288° leaving a bottom opening for the
  // closure; a closed loop spans the full 360°.
  const ARC_START_DEG = isClosedLoop ? 270 : 126;
  const ARC_SPAN_DEG = isClosedLoop ? 360 : 288;
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Dragging state for beads
  const [draggingSlotIndex, setDraggingSlotIndex] = useState<number | null>(null);
  const [dragPointerAngle, setDragPointerAngle] = useState<number | null>(null);
  const [targetSnapIndex, setTargetSnapIndex] = useState<number | null>(null);

  // Dragging state for optional charms
  const [draggingCharmId, setDraggingCharmId] = useState<string | null>(null);
  const [dragCharmCoords, setDragCharmCoords] = useState<{ x: number; y: number } | null>(null);
  const [targetBetweenIndex, setTargetBetweenIndex] = useState<number | null>(null);

  // Dynamic wire radius: grows with bead count so beads nearly touch without gaps
  const totalSlots = Math.max(1, slots.length);
  const halfStepRad = isClosedLoop
    ? Math.PI / totalSlots
    : totalSlots > 1
      ? (Math.PI * 288) / (360 * (totalSlots - 1))
      : Math.PI / 6;
  const fittingWireRadius = totalSlots > 1
    ? BEAD_TARGET_RADIUS / Math.sin(halfStepRad)
    : 125;
  const WIRE_RADIUS = Math.max(120, Math.min(175, fittingWireRadius));

  // Bead radius: smaller than the arc spacing so the wire stays visible
  // between beads and the strand looks elegant rather than crowded.
  const beadRadius = useMemo(() => {
    return WIRE_RADIUS * Math.sin(halfStepRad) * 0.68;
  }, [WIRE_RADIUS, halfStepRad]);

  // Per-slot visual radius: real variant size attributes (e.g. "6mm", "8mm")
  // set relative proportions; spacers default smaller when no mm is known.
  // 6mm is the reference size → scale 1.0. The base is capped so bracelets
  // with only a few beads don't render comically large spheres.
  const MAX_BEAD_RADIUS = 15;
  const slotRadii = useMemo(() => {
    const base = Math.min(beadRadius, MAX_BEAD_RADIUS);
    return slots.map((slot) => {
      const text = `${slot?.sizeLabel ?? ""} ${slot?.materialName ?? ""}`;
      const mmMatch = text.match(/(\d+(?:\.\d+)?)\s*mm/i);
      const isSpacer = /spacer/i.test(text);
      let scale = 1;
      if (mmMatch) {
        scale = Math.min(1.6, Math.max(0.55, parseFloat(mmMatch[1]) / 6));
      } else if (isSpacer) {
        scale = 0.72;
      }
      return base * scale;
    });
  }, [slots, beadRadius]);
  /**
   * Touch-fit bead layout: neighbouring beads must touch — no visible wire
   * gaps between consecutive surfaces, no excessive overlap.
   *
   * All bead radii are scaled by ONE uniform factor (mm proportions preserved)
   * so the sum of centre-to-centre distances equals the available arc length:
   * - closed_loop: beads wrap the full 360° band
   * - memory_wire: beads fill the 288° strand arc, centred within it
   * Positions are then cumulative arc lengths → consecutive beads always touch.
   */
  const beadLayout = useMemo(() => {
    const n = slots.length;
    const spanRad = isClosedLoop ? Math.PI * 2 : (ARC_SPAN_DEG * Math.PI) / 180;
    const availLen = WIRE_RADIUS * spanRad;
    const startRad = (ARC_START_DEG * Math.PI) / 180;
    type Pos = { index: number; angleDeg: number; sweepDeg: number; x: number; y: number };
    if (n === 0) return { radii: [] as number[], positions: [] as Pos[] };

    const pairCount = isClosedLoop ? n : n - 1;

    // Centre-to-centre distance uses the CHORD between adjacent slots, so
    // bead surfaces touch exactly in screen space (no gap, no overlap).
    const stepSum = (radii: number[]) => {
      let s = 0;
      for (let i = 0; i < pairCount; i++)
        s += 2 * Math.asin(Math.min(1, (radii[i] + radii[(i + 1) % n]) / (2 * WIRE_RADIUS)));
      return s;
    };

    // Solve the uniform scale factor so the sum of chord steps equals the
    // available arc (full 360° for closed loops, 288° for memory wire).
    // Iterated because chord length is nonlinear in radius; clamped so
    // extreme bead counts can't produce absurd sizes.
    // Cap the growth factor so a bracelet with only a few beads doesn't
    // render comically large spheres — bead size stays proportional to mm.
    // The cap is generous enough that a normal 18–30 bead strand always
    // reaches the fill factor, so beads touch with no gaps.
    const maxSlot = Math.max(...slotRadii, 1);
    const fCap = Math.min(6, 26 / maxSlot);
    let f = 1;
    {
      let neededLen = 0;
      for (let i = 0; i < pairCount; i++) neededLen += slotRadii[i] + slotRadii[(i + 1) % n];
      f = neededLen > 0 ? availLen / neededLen : 1;
      f = Math.min(fCap, Math.max(0.4, f));
    }
    let radii = slotRadii.map((r) => r * f);
    for (let k = 0; k < 4; k++) {
      const ts = stepSum(radii);
      if (ts <= 0) break;
      const adj = spanRad / ts;
      const f2 = Math.min(fCap, Math.max(0.4, f * adj));
      if (Math.abs(f2 - f) < 0.0005) break;
      f = f2;
      radii = slotRadii.map((r) => r * f);
    }

    const positions: Pos[] = [];
    if (n === 1) {
      const sweepDeg = ARC_START_DEG + ARC_SPAN_DEG / 2;
      const rad = (sweepDeg * Math.PI) / 180;
      positions.push({
        index: 0,
        angleDeg: ((sweepDeg % 360) + 360) % 360,
        sweepDeg,
        x: CENTER_X + WIRE_RADIUS * Math.cos(rad),
        y: CENTER_Y + WIRE_RADIUS * Math.sin(rad),
      });
      return { radii, positions };
    }

    const stepRad = (i: number) =>
      2 * Math.asin(Math.min(1, (radii[i] + radii[(i + 1) % n]) / (2 * WIRE_RADIUS)));
    const totalStep = stepSum(radii);
    // Beads always touch: positions are cumulative chord steps. Any leftover
    // arc is centred (open arc) or left as a single seam gap (closed loop) —
    // never stretched between beads.
    const leftover = Math.max(0, spanRad - totalStep);
    const offsetRad = isClosedLoop ? 0 : leftover / 2;

    let cursor = offsetRad;
    for (let i = 0; i < n; i++) {
      const theta = startRad + cursor;
      const sweepDeg = (theta * 180) / Math.PI;
      positions.push({
        index: i,
        angleDeg: ((sweepDeg % 360) + 360) % 360,
        sweepDeg,
        x: CENTER_X + WIRE_RADIUS * Math.cos(theta),
        y: CENTER_Y + WIRE_RADIUS * Math.sin(theta),
      });
      if (i < pairCount) cursor += stepRad(i);
    }
    return { radii, positions };
  }, [slots.length, slotRadii, WIRE_RADIUS, isClosedLoop]);

  const slotPositions = beadLayout.positions;

  // Wire arc endpoints: 108° (left) and 72° (right) on the circle.
  // The beads span from 126° clockwise to 54°.
  // The 18° gap between the end beads and wire terminal loops leaves a clean ~45px bare wire segment,
  // ensuring the wire loops and connector jump rings are completely unobstructed and 100% visible!
  const arcEndpointLeft = useMemo(() => ({
    x: CENTER_X + WIRE_RADIUS * Math.cos((108 * Math.PI) / 180),
    y: CENTER_Y + WIRE_RADIUS * Math.sin((108 * Math.PI) / 180),
  }), [WIRE_RADIUS]);
  const arcEndpointRight = useMemo(() => ({
    x: CENTER_X + WIRE_RADIUS * Math.cos((72 * Math.PI) / 180),
    y: CENTER_Y + WIRE_RADIUS * Math.sin((72 * Math.PI) / 180),
  }), [WIRE_RADIUS]);

  // Wire arc SVG path (dynamic radius spanning 108° clockwise to 72°).
  // Ends exactly at the terminal-loop nodes; each loop centre is offset a
  // few px beyond its tip so the wire end hides under the loop ring.
  const wireArcPath = useMemo(() => {
    if (isClosedLoop) {
      const r = Math.round(WIRE_RADIUS);
      const lx = CENTER_X - r;
      const ly = CENTER_Y;
      const rx = CENTER_X + r;
      const ry = CENTER_Y;
      return `M ${lx} ${ly} A ${r} ${r} 0 1 1 ${rx} ${ry} A ${r} ${r} 0 1 1 ${lx} ${ly}`;
    }
    const lx = Math.round(arcEndpointLeft.x);
    const ly = Math.round(arcEndpointLeft.y);
    const rx = Math.round(arcEndpointRight.x);
    const ry = Math.round(arcEndpointRight.y);
    const r = Math.round(WIRE_RADIUS);
    return `M ${lx} ${ly} A ${r} ${r} 0 1 1 ${rx} ${ry}`;
  }, [WIRE_RADIUS, isClosedLoop, arcEndpointLeft, arcEndpointRight]);

  // Precompute between-bead midpoint spaces along the wire for optional charms
  const betweenBeadSpaces = useMemo(() => {
    const pos = beadLayout.positions;
    if (pos.length < 2) return [];
    const maxR = beadLayout.radii.length ? Math.max(...beadLayout.radii) : beadRadius;
    // Closed loops also expose the wrap-around space between the last and
    // first bead so charms can hang anywhere on the band.
    const spaceCount = isClosedLoop ? pos.length : pos.length - 1;
    return Array.from({ length: spaceCount }, (_, i) => {
      const posA = pos[i];
      const posB = pos[(i + 1) % pos.length];
      // sweepDeg is unwrapped so consecutive beads always compare correctly,
      // including the last→first wrap on a closed loop.
      let sweepA = posA.sweepDeg;
      let sweepB = posB.sweepDeg;
      if (sweepB <= sweepA) sweepB += 360;
      const midSweep = (sweepA + sweepB) / 2;
      const midDeg = ((midSweep % 360) + 360) % 360;
      const midRad = (midDeg * Math.PI) / 180;
      const wireX = CENTER_X + WIRE_RADIUS * Math.cos(midRad);
      const wireY = CENTER_Y + WIRE_RADIUS * Math.sin(midRad);

      // Radial outward vector from bracelet center
      const normX = Math.cos(midRad);
      const normY = Math.sin(midRad);

      // Hangs outward past the bead outer boundary so charm never overlaps beads
      const hangDist = maxR + 18;
      const charmX = wireX + normX * hangDist;
      const charmY = wireY + normY * hangDist;

      return {
        index: i,
        midDeg,
        wireX,
        wireY,
        charmX,
        charmY,
        label: `Between Beads ${i + 1} & ${i + 2}`,
      };
    });
  }, [beadLayout, beadRadius, WIRE_RADIUS, isClosedLoop]);

  // Metallic styling palettes — one per supported metal finish. Each hardware
  // node resolves its own finish from its BOM variant; `metalFinish` remains
  // only as the fallback when a variant carries no finish attribute.
  const PALETTES = useMemo(() => ({
    gold: {
      id: "gold",
      wireGradStart: "#9A783E",
      wireGradMid: "#F7E4A8",
      wireGradEnd: "#C5A059",
      wireShadow: "#544018",
      stroke: "#D4AF37",
      highlight: "#FFF4D0",
      chainLink: "#C5A059",
      chainLine: "rgba(197, 160, 89, 0.4)",
      hardwareFill: "#E6C665",
      hardwareStroke: "#9A783E",
    },
    silver: {
      id: "silver",
      wireGradStart: "#8892A0",
      wireGradMid: "#FFFFFF",
      wireGradEnd: "#B0B7C3",
      wireShadow: "#3A3F47",
      stroke: "#C0C0C0",
      highlight: "#FFFFFF",
      chainLink: "#B0B7C3",
      chainLine: "rgba(176, 183, 195, 0.4)",
      hardwareFill: "#D9DEE5",
      hardwareStroke: "#727B88",
    },
  }), []);

  /** Normalize any finish token ("Silver", "gold-plated", "transparent"…) to a supported metal finish. */
  const normMetalFinish = useCallback(
    (f?: string | null): "silver" | "gold" => {
      const s = (f ?? "").toLowerCase();
      if (/gold|brass/.test(s)) return "gold";
      if (/silver|white|platinum/.test(s)) return "silver";
      return metalFinish;
    },
    [metalFinish]
  );

  const finishFor = useCallback(
    (role?: string | null) => normMetalFinish(role),
    [normMetalFinish]
  );

  // Strand (wire/thread) appearance comes from the strand material variant —
  // e.g. Memory Wire silver/gold, or transparent elastic cord in BOTH finishes.
  const wireFinishRaw = hardwareFinishes?.wire;
  const strandTransparent = /transparent|clear|elastic|cord|thread|nylon/i.test(wireFinishRaw ?? "");
  const wirePalette = PALETTES[normMetalFinish(strandTransparent ? null : wireFinishRaw)];

  // Handle zoom in/out
  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(1.5, Math.max(0.7, Math.round((prev + delta) * 10) / 10)));
  };

  const resetZoom = () => setZoomLevel(1.0);

  // Convert client pointer event into SVG viewBox coordinates (0..500)
  const getSvgCoordinates = useCallback((e: { clientX: number; clientY: number }) => {
    if (!svgRef.current) return null;
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return null;
    const svgP = pt.matrixTransform(ctm.inverse());
    return { x: svgP.x, y: svgP.y };
  }, []);

  // Map SVG coordinates to nearest valid position on open Memory Wire circular arc
  const mapCoordsToArc = useCallback((x: number, y: number) => {
    let alpha = (Math.atan2(y - CENTER_Y, x - CENTER_X) * 180) / Math.PI;
    if (alpha < 0) alpha += 360;

    // Linearize angle from the arc start along its span
    let normalized = alpha - ARC_START_DEG;
    if (normalized < 0) normalized += 360;

    if (!isClosedLoop) {
      // Clamping if pointer enters the bottom closure gap
      if (normalized > ARC_SPAN_DEG) {
        normalized = normalized < ARC_SPAN_DEG + 36 ? ARC_SPAN_DEG : 0;
      }
    } else {
      normalized = normalized % 360;
    }

    const clampedDeg = (ARC_START_DEG + normalized) % 360;
    const clampedRad = (clampedDeg * Math.PI) / 180;
    const clampedX = CENTER_X + WIRE_RADIUS * Math.cos(clampedRad);
    const clampedY = CENTER_Y + WIRE_RADIUS * Math.sin(clampedRad);

    // Beads are no longer uniformly spaced — snap to the position whose
    // angle is closest to the pointer.
    let nearestSlot = 0;
    let bestDiff = Infinity;
    for (const p of beadLayout.positions) {
      let d = Math.abs(p.angleDeg - clampedDeg);
      if (d > 180) d = 360 - d;
      if (d < bestDiff) {
        bestDiff = d;
        nearestSlot = p.index;
      }
    }

    return {
      angleDeg: clampedDeg,
      x: clampedX,
      y: clampedY,
      nearestSlot,
    };
  }, [WIRE_RADIUS, beadLayout.positions, isClosedLoop]);

  // Find nearest between-bead space given pointer coordinates
  const findNearestBetweenSpace = useCallback((x: number, y: number) => {
    if (betweenBeadSpaces.length === 0) return 0;
    let alpha = (Math.atan2(y - CENTER_Y, x - CENTER_X) * 180) / Math.PI;
    if (alpha < 0) alpha += 360;

    let bestIdx = 0;
    let minDiff = 999;
    for (let i = 0; i < betweenBeadSpaces.length; i++) {
      let diff = Math.abs(betweenBeadSpaces[i].midDeg - alpha);
      if (diff > 180) diff = 360 - diff;
      if (diff < minDiff) {
        minDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [betweenBeadSpaces]);

  // Pointer drag initiation on bead slot
  const handlePointerDownBead = (e: React.PointerEvent, slotIndex: number) => {
    const slot = slots.find((s) => s.index === slotIndex);
    if (!slot || !slot.variantSku) return; // Only drag filled slots

    e.preventDefault();
    e.stopPropagation();
    try {
      (e.target as Element).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic/programmatic pointers may not be capturable — drag still works.
    }

    setDraggingSlotIndex(slotIndex);
    const coords = getSvgCoordinates(e);
    if (coords) {
      const arc = mapCoordsToArc(coords.x, coords.y);
      setDragPointerAngle(arc.angleDeg);
      setTargetSnapIndex(arc.nearestSlot);
    }
  };

  // Pointer drag initiation on optional charm
  const handlePointerDownCharm = (e: React.PointerEvent, charmId: string, isOptional: boolean) => {
    if (!isOptional) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.target as Element).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic/programmatic pointers may not be capturable — drag still works.
    }

    setDraggingCharmId(charmId);
    const coords = getSvgCoordinates(e);
    if (coords) {
      setDragCharmCoords(coords);
      const nearest = findNearestBetweenSpace(coords.x, coords.y);
      setTargetBetweenIndex(nearest);
    }
  };

  // Pointer movement during drag
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const coords = getSvgCoordinates(e);
    if (!coords) return;

    if (draggingSlotIndex !== null) {
      const arc = mapCoordsToArc(coords.x, coords.y);
      setDragPointerAngle(arc.angleDeg);
      setTargetSnapIndex(arc.nearestSlot);
      return;
    }

    if (draggingCharmId !== null) {
      setDragCharmCoords(coords);
      const nearest = findNearestBetweenSpace(coords.x, coords.y);
      setTargetBetweenIndex(nearest);
      return;
    }
  };

  // Pointer release: perform reorder or charm move
  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingSlotIndex !== null) {
      if (targetSnapIndex !== null && targetSnapIndex !== draggingSlotIndex) {
        onReorderSlots(draggingSlotIndex, targetSnapIndex);
      }
      setDraggingSlotIndex(null);
      setDragPointerAngle(null);
      setTargetSnapIndex(null);
    }

    if (draggingCharmId !== null) {
      if (targetBetweenIndex !== null) {
        onMoveCharmToBetweenIndex?.(draggingCharmId, targetBetweenIndex);
      }
      setDraggingCharmId(null);
      setDragCharmCoords(null);
      setTargetBetweenIndex(null);
    }
  };

  // Resolve physical jewelry hardware nodes & connections from Admin Assembly Structure
  const resolvedHardware = useMemo(() => {
    return resolveCustomerAssemblyHardware(
      assemblyStructure || null,
      closureConfig,
      metalFinish,
      { left: arcEndpointLeft, right: arcEndpointRight },
      hardwareFinishes ?? undefined,
      layout,
      bottomHardware ?? undefined
    );
  }, [assemblyStructure, closureConfig, metalFinish, arcEndpointLeft, arcEndpointRight, hardwareFinishes, layout, bottomHardware]);

  // Charm layout positions:
  // - Base charms (addOn === false) occupy the admin-built attachment slots
  //   (charmSlotA / charmSlotB) in order — fixed by the base design, not
  //   draggable, no jump-ring bail (the assembly hardware connects them).
  // - Optional add-on charms (addOn === true) hang between beads at their
  //   chosen gap (`betweenIndex`), each with its own jump-ring bail, and
  //   are freely draggable to any bead gap.
  const charmLayouts = useMemo(() => {
    if (charms.length === 0) return [];

    const layouts: Array<{
      charm: CustomerCharmSelection;
      slotId: string;
      slotName: string;
      bailX: number;
      bailY: number;
      charmX: number;
      charmY: number;
      isTiered: boolean;
      isOptional: boolean;
    }> = [];

    const baseCharms = charms.filter((c) => !c.addOn);
    const optCharms = charms.filter((c) => c.addOn);

    // ---- Base charms → admin attachment slots --------------------------
    const slotNodes = [resolvedHardware.charmSlotA, resolvedHardware.charmSlotB];
    const slotLabels = ["Charm Slot A", "Charm Slot B"];
    baseCharms.slice(0, 2).forEach((ch, i) => {
      const node = slotNodes[i];
      layouts.push({
        charm: ch,
        slotId: node.id,
        slotName: slotLabels[i],
        // The attachment anchor is the bail point; the charm hangs below it.
        bailX: node.x,
        bailY: node.y - 14,
        charmX: node.x,
        charmY: node.y + 8,
        isTiered: false,
        isOptional: false,
      });
    });
    // Base charms beyond the two admin slots (shouldn't happen — the model
    // caps base slots at 2) fall back to between-bead placement.
    const overflowBase = baseCharms.slice(2);

    // ---- Optional charms → between-bead spaces -------------------------
    const allOpt = [...overflowBase, ...optCharms];
    const len = betweenBeadSpaces.length;

    // Default gap for an optional charm with no chosen position. Memory
    // wire beads arc over the top, so defaults hug the lower side ends
    // (alternating left/right); closed elastic loops spread around the
    // bottom where the hardware sits.
    const defaultSpaceIdx = (i: number) => {
      if (len === 0) return 0;
      if (isClosedLoop) {
        const mid = Math.floor(len / 2);
        const spread = [0, -1, 1, -2, 2, -3, 3, -4, 4];
        return Math.min(len - 1, Math.max(0, mid + (spread[i % spread.length] ?? 0)));
      }
      const k = Math.floor(i / 2);
      const idx = i % 2 === 0 ? k : len - 1 - k;
      return Math.min(len - 1, Math.max(0, idx));
    };

    const getOptionalCharmPos = (charm: CustomerCharmSelection, fallbackSpaceIdx: number) => {
      const spaceIdx =
        typeof charm.betweenIndex === "number" && charm.betweenIndex >= 0 && charm.betweenIndex < betweenBeadSpaces.length
          ? charm.betweenIndex
          : typeof charm.slotIndex === "number" && charm.slotIndex >= 0 && charm.slotIndex < betweenBeadSpaces.length
          ? charm.slotIndex
          : Math.min(fallbackSpaceIdx, Math.max(0, betweenBeadSpaces.length - 1));
      const space = betweenBeadSpaces[spaceIdx] || betweenBeadSpaces[Math.floor(betweenBeadSpaces.length / 2)] || {
        wireX: CENTER_X,
        wireY: CENTER_Y - WIRE_RADIUS,
        charmX: CENTER_X,
        charmY: CENTER_Y - WIRE_RADIUS - 22,
        label: "Between Beads",
      };
      return {
        bailX: space.wireX,
        bailY: space.wireY,
        charmX: space.charmX,
        charmY: space.charmY,
        spaceIndex: spaceIdx,
        slotName: space.label,
      };
    };

    allOpt.forEach((ch, i) => {
      const opt = getOptionalCharmPos(ch, defaultSpaceIdx(i));
      layouts.push({
        charm: ch,
        slotId: `node-charm-optional-${i + 1}`,
        slotName: opt.slotName,
        bailX: opt.bailX,
        bailY: opt.bailY,
        charmX: opt.charmX,
        charmY: opt.charmY,
        isTiered: false,
        isOptional: true,
      });
    });

    return layouts;
  }, [charms, resolvedHardware, betweenBeadSpaces, isClosedLoop]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center select-none">
      {/* Studio Radial Vignette Background */}
      <div className="w-full max-w-[540px] aspect-square rounded-3xl bg-gradient-to-b from-[#FCFBF9] to-[#F5EFEB] dark:from-[#1E1917] dark:to-[#161211] border border-[#E8DFD8] dark:border-border shadow-md relative overflow-hidden flex items-center justify-center p-4">
        {/* Soft floor shadow */}
        <div
          className="absolute w-[360px] h-[360px] rounded-full pointer-events-none opacity-40 blur-2xl"
          style={{
            background:
              "radial-gradient(circle, rgba(140, 120, 110, 0.25) 0%, rgba(0, 0, 0, 0) 70%)",
            transform: "translateY(20px)",
          }}
        />

        {/* Dragging instruction badge if active */}
        {draggingSlotIndex !== null && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-[#342824] text-white px-3 py-1 rounded-full text-[11px] font-medium shadow-md flex items-center gap-1.5 animate-pulse">
            <MoveHorizontal className="w-3.5 h-3.5" />
            <span>Dragging bead • Release on target slot</span>
          </div>
        )}

        {/* SVG Bracelet Viewport */}
        <svg
          ref={svgRef}
          viewBox="0 0 500 500"
          className="w-full h-full max-w-[500px] max-h-[500px] transition-transform duration-200 ease-out touch-none"
          style={{ transform: `scale(${zoomLevel})` }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <defs>
            <linearGradient id="wire-grad-silver" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={PALETTES.silver.wireGradStart} />
              <stop offset="35%" stopColor={PALETTES.silver.wireGradMid} />
              <stop offset="70%" stopColor={PALETTES.silver.wireGradEnd} />
              <stop offset="100%" stopColor={PALETTES.silver.wireGradStart} />
            </linearGradient>
            <linearGradient id="wire-grad-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={PALETTES.gold.wireGradStart} />
              <stop offset="35%" stopColor={PALETTES.gold.wireGradMid} />
              <stop offset="70%" stopColor={PALETTES.gold.wireGradEnd} />
              <stop offset="100%" stopColor={PALETTES.gold.wireGradStart} />
            </linearGradient>

            <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>

            {/* Realistic Hardware shaders for Silver & Gold */}
            <RealisticHardwareDefs />
          </defs>

          {/* 1. BASE STRAND — appearance comes from the strand material's own
              variant: Memory Wire renders in its variant finish (silver/gold);
              elastic cord/thread always renders as transparent filament. */}
          <g>
            {strandTransparent ? (
              <>
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke="rgba(0, 0, 0, 0.12)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  transform="translate(0, 2)"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke="rgba(196, 201, 212, 0.8)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.7)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  opacity="0.8"
                />
              </>
            ) : (
              <>
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke="rgba(0, 0, 0, 0.15)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  transform="translate(0, 3)"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke={wirePalette.wireShadow}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke={`url(#wire-grad-${normMetalFinish(wireFinishRaw)})`}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke={wirePalette.highlight}
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.8"
                />
              </>
            )}
          </g>

          {/* 2+3. PHYSICAL ASSEMBLY NODES — spec-exact sequences resolved from
              the saved assembly structure (STUDIO_V2_CONSTRUCTION_SPEC.md).
              Memory wire: end loops → connectors → chains/clasp → charm
              anchors per side. Elastic: bottom-middle connector → chain →
              charm anchor. Charm anchors are logical — the decorative charm
              itself stays customer-optional via the charm layer below. */}
          {resolvedHardware.assemblyNodes.map((node) => {
            const f = finishFor(node.finish);
            switch (node.role) {
              case "end_loop": {
                // Memory wire is a single wire whose cut end is rotated with
                // round-nose pliers into a loop that stands on TOP of the tip —
                // the circle sits just past the wire end, wire entering its
                // lower edge. Offset along the wire-end tangent (perpendicular
                // to the radius); distance/tilt are admin-tunable per node.
                const theta = Math.atan2(node.y - CENTER_Y, node.x - CENTER_X);
                const sideSign = node.x < CENTER_X ? 1 : -1;
                let tx = -Math.sin(theta) * sideSign;
                let ty = Math.cos(theta) * sideSign;
                // Tilt is mirrored per side so positive values swing both loops
                // the same visual way (up/outward along the wire end).
                const tilt = (((node.loopTiltDeg ?? 72) * sideSign) * Math.PI) / 180;
                if (tilt !== 0) {
                  const c = Math.cos(tilt);
                  const s = Math.sin(tilt);
                  const rx = tx * c - ty * s;
                  ty = tx * s + ty * c;
                  tx = rx;
                }
                const offset = node.loopOffsetPx ?? 5.8;
                const lx = node.x + tx * offset;
                const ly = node.y + ty * offset;
                // Curl opening faces back along the wire toward the bracelet.
                const inwardDeg =
                  (Math.atan2(CENTER_Y - ly, CENTER_X - lx) * 180) / Math.PI;
                return (
                  <RealisticWireTerminalLoop
                    key={node.id}
                    x={lx}
                    y={ly}
                    finish={f}
                    curlDirection="right"
                    rotation={inwardDeg}
                  />
                );
              }
              case "connector":
              case "jump_ring":
                return (
                  <RealisticJumpRing
                    key={node.id}
                    x={node.x}
                    y={node.y}
                    finish={f}
                    outerRadius={node.role === "connector" ? 4.6 : 5.8}
                    innerRadius={3.2}
                    rotation={node.rotationDeg}
                    hasSeam={true}
                  />
                );
              case "lobster_clasp":
                return (
                  <RealisticLobsterClasp
                    key={node.id}
                    x={node.x}
                    y={node.y}
                    finish={f}
                    scale={0.95}
                    rotation={node.rotationDeg}
                  />
                );
              case "extension_chain": {
                const ch = resolvedHardware.extensionChains.find((c) => c.nodeId === node.id);
                if (!ch) return null;
                return (
                  <RealisticExtensionChain
                    key={node.id}
                    startX={ch.startX}
                    startY={ch.startY}
                    finish={finishFor(ch.finish)}
                    curveDirection={ch.curveDirection}
                    lengthMm={ch.lengthMm}
                    endWithClasp={ch.endWithClasp}
                    hasEndCharm={closureConfig !== "no_hanging"}
                  />
                );
              }
              case "charm_attachment":
                return (
                  <g key={node.id} transform={`translate(${node.x}, ${node.y})`} pointerEvents="none">
                    <circle
                      cx="0" cy="0" r="4.5" fill="none"
                      stroke={f === "gold" ? "#C5A059" : "#9AA3B0"}
                      strokeWidth="1.4" strokeDasharray="2 1.5" opacity="0.9"
                    />
                    <circle cx="0" cy="0" r="1.4" fill={f === "gold" ? "#C5A059" : "#9AA3B0"} opacity="0.9" />
                  </g>
                );
              default:
                return null; // strand_loop and other non-visual roles
            }
          })}

          {/* 4. BEAD SPACERS REMOVED — Clean wire between beads per admin request */}

          {/* 5. DYNAMIC BEAD SLOTS WITH INTERACTIVE DRAG-AND-DROP */}
          {slotPositions.map((pos) => {
            const slot = slots.find((s) => s.index === pos.index);
            const isFilled = Boolean(slot && slot.variantSku);
            const isFocused = focusedSlotIndex === pos.index;
            const isDragging = draggingSlotIndex === pos.index;
            const isTargetSnap = targetSnapIndex === pos.index && draggingSlotIndex !== null;
            const colorHex = slot?.colorHex || getVariantColorHex(slot?.color, slot?.finish);
            const r = beadLayout.radii[pos.index] ?? beadRadius;

            return (
              <g
                key={`slot-${pos.index}`}
                transform={`translate(${pos.x}, ${pos.y})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSlotClick(pos.index);
                }}
                onPointerDown={(e) => handlePointerDownBead(e, pos.index)}
                className="cursor-pointer group"
                style={{ touchAction: "none" }}
              >
                {/* Target Snap Halo during Dragging */}
                {isTargetSnap && (
                  <circle
                    cx="0"
                    cy="0"
                    r={r + 6}
                    fill="rgba(182, 111, 114, 0.25)"
                    stroke="#B66F72"
                    strokeWidth="2.5"
                    strokeDasharray="4 2"
                    className="animate-pulse"
                  />
                )}

                {/* Focused Slot Halo Ring */}
                {isFocused && !isDragging && (
                  <circle
                    cx="0"
                    cy="0"
                    r={r + 5}
                    fill="none"
                    stroke="#B66F72"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    className="origin-center"
                  />
                )}

                {/* Empty Slot Placeholder */}
                {!isFilled && (
                  <g>
                    <circle
                      cx="0"
                      cy="0"
                      r={Math.max(6, r - 1)}
                      fill="rgba(255, 255, 255, 0.7)"
                      stroke="#D8C8BF"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      className="transition-colors group-hover:stroke-[#B66F72] group-hover:fill-white"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize={r < 11 ? "7.5" : "9"}
                      fontWeight="bold"
                      fill="#A0938D"
                      className="group-hover:fill-[#B66F72] select-none"
                    >
                      {pos.index + 1}
                    </text>
                  </g>
                )}

                {/* Filled Bead (Dimmed if currently being dragged) */}
                {isFilled && (
                  <g opacity={isDragging ? 0.35 : 1}>
                    <ellipse cx="1" cy="4" rx={Math.max(2, r - 1)} ry={Math.max(1.5, r - 3)} fill="rgba(0, 0, 0, 0.22)" filter="url(#soft-glow)" />

                    <defs>
                      <radialGradient id={`bead-grad-${pos.index}`} cx="35%" cy="35%" r="65%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                        <stop offset="25%" stopColor={colorHex} />
                        <stop offset="85%" stopColor={adjustColorBrightness(colorHex, -35)} />
                        <stop offset="100%" stopColor={adjustColorBrightness(colorHex, -55)} />
                      </radialGradient>

                      {/* 3D Spherical Depth Shading for Photographed Beads */}
                      <radialGradient id={`bead-shade-${pos.index}`} cx="32%" cy="30%" r="68%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
                        <stop offset="28%" stopColor="#FFFFFF" stopOpacity="0.0" />
                        <stop offset="70%" stopColor="#000000" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0.60" />
                      </radialGradient>

                      {/* Exact Circular Extraction ClipPath */}
                      <clipPath id={`bead-clip-${pos.index}`}>
                        <circle cx="0" cy="0" r={r} />
                      </clipPath>
                    </defs>

                    {slot?.imageUrl ? (
                      // Authentic photographed bead image with circular extraction & 3D sphere depth
                      <g>
                        <image
                          href={getAssetUrl(slot.imageUrl)}
                          x={-r}
                          y={-r}
                          width={r * 2}
                          height={r * 2}
                          preserveAspectRatio="xMidYMid slice"
                          clipPath={`url(#bead-clip-${pos.index})`}
                        />
                        {/* 3D Sphere Spherical Depth Shader */}
                        <circle
                          cx="0"
                          cy="0"
                          r={r}
                          fill={`url(#bead-shade-${pos.index})`}
                          pointerEvents="none"
                        />
                        {/* Glassy Specular Surface Reflection */}
                        <ellipse cx="-3.5" cy="-3.5" rx="3" ry="1.8" fill="#FFFFFF" opacity="0.8" pointerEvents="none" />
                        {/* Crisp Bezel Edge Highlight */}
                        <circle
                          cx="0"
                          cy="0"
                          r={r}
                          fill="none"
                          stroke="rgba(255, 255, 255, 0.45)"
                          strokeWidth="0.8"
                          pointerEvents="none"
                        />
                      </g>
                    ) : (
                      // Procedural realistic radial gradient bead (fallback when no image uploaded yet)
                      <g>
                        <circle
                          cx="0"
                          cy="0"
                          r={r}
                          fill={`url(#bead-grad-${pos.index})`}
                          stroke="rgba(255, 255, 255, 0.4)"
                          strokeWidth="0.8"
                        />

                        {slot?.isCrackle && (
                          <g opacity="0.4" stroke="#FFFFFF" strokeWidth="0.75" fill="none">
                            <path d="M -5 -6 L 0 0 L -3 6 M 0 0 L 6 -2 L 8 4 M 2 -7 L 0 0" />
                          </g>
                        )}

                        <ellipse cx="-4" cy="-4" rx="3.5" ry="2" fill="#FFFFFF" opacity="0.85" />
                        <path
                          d="M -9 6 A 12 12 0 0 0 7 9"
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="0.75"
                          opacity="0.4"
                        />
                      </g>
                    )}
                  </g>
                )}
              </g>
            );
          })}

          {/* Floating Dragged Bead Preview along Polar Path */}
          {draggingSlotIndex !== null && dragPointerAngle !== null && (() => {
            const dragR = beadLayout.radii[draggingSlotIndex] ?? beadRadius;
            return (
            <g
              transform={`translate(${
                CENTER_X + WIRE_RADIUS * Math.cos((dragPointerAngle * Math.PI) / 180)
              }, ${
                CENTER_Y + WIRE_RADIUS * Math.sin((dragPointerAngle * Math.PI) / 180)
              }) scale(1.15)`}
              pointerEvents="none"
            >
              <ellipse cx="2" cy="7" rx={dragR} ry={dragR * 0.8} fill="rgba(0, 0, 0, 0.35)" filter="url(#soft-glow)" />
              {slots[draggingSlotIndex]?.imageUrl ? (
                <g>
                  <defs>
                    <clipPath id="dragged-bead-clip">
                      <circle cx="0" cy="0" r={dragR} />
                    </clipPath>
                  </defs>
                  <image
                    href={getAssetUrl(slots[draggingSlotIndex].imageUrl)}
                    x={-dragR}
                    y={-dragR}
                    width={dragR * 2}
                    height={dragR * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath="url(#dragged-bead-clip)"
                  />
                  <circle cx="0" cy="0" r={dragR} fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
                  <ellipse cx={-dragR * 0.3} cy={-dragR * 0.3} rx={dragR * 0.3} ry={dragR * 0.18} fill="#FFFFFF" opacity="0.85" />
                </g>
              ) : (
                <g>
                  <circle
                    cx="0"
                    cy="0"
                    r={dragR}
                    fill={
                      slots[draggingSlotIndex]?.colorHex ||
                      getVariantColorHex(slots[draggingSlotIndex]?.color, slots[draggingSlotIndex]?.finish)
                    }
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <ellipse cx={-dragR * 0.3} cy={-dragR * 0.3} rx={dragR * 0.3} ry={dragR * 0.18} fill="#FFFFFF" opacity="0.9" />
                </g>
              )}
            </g>
            );
          })()}

          {/* Snap Target Indicator during Charm Dragging */}
          {draggingCharmId !== null && targetBetweenIndex !== null && betweenBeadSpaces[targetBetweenIndex] && (
            <g transform={`translate(${betweenBeadSpaces[targetBetweenIndex].wireX}, ${betweenBeadSpaces[targetBetweenIndex].wireY})`}>
              <circle cx="0" cy="0" r="14" fill="none" stroke="#B66F72" strokeWidth="2" strokeDasharray="3 2" className="animate-spin" />
              <circle cx="0" cy="0" r="5" fill="#B66F72" opacity="0.8" />
              <line
                x1="0"
                y1="0"
                x2={betweenBeadSpaces[targetBetweenIndex].charmX - betweenBeadSpaces[targetBetweenIndex].wireX}
                y2={betweenBeadSpaces[targetBetweenIndex].charmY - betweenBeadSpaces[targetBetweenIndex].wireY}
                stroke="#B66F72"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
            </g>
          )}

          {/* Between-Bead Spaces affordances (rendered when dragging or optional charm is focused) */}
          {(draggingCharmId !== null || (focusedCharmId && charms.findIndex(c => c.id === focusedCharmId) >= (closureConfig === "double_chain" ? 2 : closureConfig === "single_chain" ? 1 : 0))) &&
            betweenBeadSpaces.map((space) => {
              const isTarget = targetBetweenIndex === space.index;
              return (
                <g
                  key={`between-${space.index}`}
                  transform={`translate(${space.wireX}, ${space.wireY})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (focusedCharmId) {
                      onMoveCharmToBetweenIndex?.(focusedCharmId, space.index);
                    }
                  }}
                  className="cursor-pointer group"
                >
                  <circle
                    cx="0"
                    cy="0"
                    r={isTarget ? "7" : "4"}
                    fill={isTarget ? "#B66F72" : "rgba(182, 111, 114, 0.3)"}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    className="transition-all"
                  />
                  {isTarget && (
                    <circle
                      cx="0"
                      cy="0"
                      r="12"
                      fill="none"
                      stroke="#B66F72"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                      className="animate-spin"
                    />
                  )}
                </g>
              );
            })}

          {/* 6. MULTI-CHARM BALANCED HANGING ARRANGEMENT (UP TO 3 CHARMS) */}
          {charmLayouts.map((layout, cIdx) => {
            const isCharmFocused = focusedCharmId === layout.charm.id;
            // Charm findings follow the charm variant's own finish attribute.
            const charmFinish = finishFor(layout.charm.finish);
            const charmText = `${layout.charm.name} ${layout.charm.materialName ?? ""}`.toLowerCase();
            const charmLetter =
              (layout.charm.name.toLowerCase().match(/letter\s+([a-z])/i) ??
                layout.charm.name.toLowerCase().match(/alphabet\s+([a-z])/i) ??
                [])[1]?.toUpperCase() ?? null;
            const isFiguralCharm = FIGURAL_CHARM_KEYS.some((k) => charmText.includes(k));
            const metalFill = charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)";
            const metalStroke = charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)";
            return (
              <g
                key={layout.charm.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onCharmClick(layout.charm.id);
                }}
                onPointerDown={(e) => {
                  if (layout.isOptional) {
                    handlePointerDownCharm(e, layout.charm.id, layout.isOptional);
                  }
                }}
                className={`group ${layout.isOptional ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
                style={{ touchAction: "none" }}
              >
                {/* Slider bail + jump ring — only for customer-added optional
                    charms; base charms are connected by the admin-built
                    assembly hardware (jump_ring/connector nodes). */}
                {layout.charm.addOn && (
                  <RealisticCharmConnectorBail
                    wireX={layout.bailX}
                    wireY={layout.bailY}
                    charmX={layout.charmX}
                    charmY={layout.charmY}
                    finish={charmFinish}
                    isTiered={layout.isTiered}
                  />
                )}

                {/* Drop shadow */}
                <ellipse
                  cx={layout.charmX + 1}
                  cy={layout.charmY + 14}
                  rx="12"
                  ry="5"
                  fill="rgba(0, 0, 0, 0.2)"
                  filter="url(#soft-glow)"
                />

                {/* Charm Motif with Pavé Details */}
                <g transform={`translate(${layout.charmX}, ${layout.charmY})`}>
                  {/* Selection halo if focused */}
                  {isCharmFocused && (
                    <circle
                      cx="0"
                      cy="0"
                      r="16"
                      fill="none"
                      stroke="#B66F72"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                  )}

                  {/* Charm Graphic: Photographed charm asset or distinct artisan procedural motif */}
                  {layout.charm.imageUrl ? (
                    <g filter="url(#hardware-shadow)">
                      <image
                        href={getAssetUrl(layout.charm.imageUrl)}
                        x="-13"
                        y="-3"
                        width="26"
                        height="26"
                        preserveAspectRatio="xMidYMid meet"
                      />
                    </g>
                  ) : charmText.includes("star") ? (
                    <polygon
                      points="0,-10 3,-3 10,-3 4,2 6,9 0,5 -6,9 -4,2 -10,-3 -3,-3"
                      fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : charmText.includes("sparkle") ? (
                    <path
                      d="M 0,-11 L 2.5,-3.5 L 10,0 L 2.5,3.5 L 0,11 L -2.5,3.5 L -10,0 L -2.5,-3.5 Z"
                      fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : charmText.includes("snowflake") ? (
                    <g filter="url(#hardware-shadow)">
                      <line x1="0" y1="-10" x2="0" y2="10" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="-8.66" y1="-5" x2="8.66" y2="5" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="-8.66" y1="5" x2="8.66" y2="-5" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <path d="M -3,-6 L 0,-8 L 3,-6 M -3,6 L 0,8 L 3,6" fill="none" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                      <path d="M -7,-1 L -7,-4 L -4,-3 M 7,1 L 7,4 L 4,3" fill="none" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                      <path d="M -7,1 L -7,4 L -4,3 M 7,-1 L 7,-4 L 4,-3" fill="none" stroke={charmFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                    </g>
                  ) : charmText.includes("heart") ? (
                    <path
                      d="M 0 -3 C -5 -9, -10 -3, -10 2 C -10 7, 0 12, 0 12 C 0 12, 10 7, 10 2 C 10 -3, 5 -9, 0 -3 Z"
                      fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : charmText.includes("panda") ? (
                    <g filter="url(#hardware-shadow)">
                      <circle cx="0" cy="0" r="9" fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"} stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"} strokeWidth="0.8" />
                      <circle cx="-6" cy="-7" r="3" fill="#3A3F47" />
                      <circle cx="6" cy="-7" r="3" fill="#3A3F47" />
                      <ellipse cx="-3.5" cy="-1.5" rx="2" ry="2.5" fill="#3A3F47" />
                      <ellipse cx="3.5" cy="-1.5" rx="2" ry="2.5" fill="#3A3F47" />
                      <ellipse cx="0" cy="3" rx="1.8" ry="1.2" fill="#3A3F47" />
                    </g>
                  ) : charmText.includes("unicorn") ? (
                    <g filter="url(#hardware-shadow)">
                      <polygon points="0,-12 3,-4 -3,-4" fill={charmFinish === "gold" ? "#F9E8A2" : "#FFFFFF"} stroke={charmFinish === "gold" ? "#C59B3F" : "#A8B2C0"} strokeWidth="0.5" />
                      <circle cx="0" cy="1" r="8.5" fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"} stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"} strokeWidth="0.8" />
                      <circle cx="-3" cy="0" r="1.2" fill="#3A3F47" />
                      <path d="M 4 -3 C 8 0, 7 5, 3 8" fill="none" stroke={charmFinish === "gold" ? "#E5BE5E" : "#CBD3DE"} strokeWidth="1" />
                    </g>
                  ) : charmText.includes("alphabet") || charmText.includes("letter") ? (
                    // Alphabet tag — renders the actual letter when the variant
                    // name carries one ("Letter C", "Alphabet N Charm").
                    <g filter="url(#hardware-shadow)">
                      <rect x="-8" y="-10" width="16" height="20" rx="4" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="0" cy="-7.5" r="1.4" fill="none" stroke={metalStroke} strokeWidth="0.9" />
                      <text x="0" y="6.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#3A3F47" fontFamily="system-ui, sans-serif">
                        {charmLetter ?? "A"}
                      </text>
                    </g>
                  ) : charmText.includes("bow") ? (
                    <g filter="url(#hardware-shadow)">
                      <ellipse cx="-5.5" cy="-1.5" rx="6" ry="4.6" transform="rotate(-28 -5.5 -1.5)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="5.5" cy="-1.5" rx="6" ry="4.6" transform="rotate(28 5.5 -1.5)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <path d="M -2.5 1 L -4.5 9 L 0 5.5 L 4.5 9 L 2.5 1 Z" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      <circle cx="0" cy="0" r="2.8" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                    </g>
                  ) : charmText.includes("butterfly") ? (
                    <g filter="url(#hardware-shadow)">
                      <ellipse cx="-5.5" cy="-3.5" rx="5.2" ry="7" transform="rotate(-22 -5.5 -3.5)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="5.5" cy="-3.5" rx="5.2" ry="7" transform="rotate(22 5.5 -3.5)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="-4.2" cy="4" rx="3.8" ry="4.8" transform="rotate(18 -4.2 4)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="4.2" cy="4" rx="3.8" ry="4.8" transform="rotate(-18 4.2 4)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="-5.5" cy="-5" r="1.1" fill="#FFFFFF" opacity="0.85" />
                      <circle cx="5.5" cy="-5" r="1.1" fill="#FFFFFF" opacity="0.85" />
                      <ellipse cx="0" cy="0.5" rx="1.5" ry="6.2" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      <path d="M -1 -5.5 Q -3.5 -9.5 -5.5 -10.5 M 1 -5.5 Q 3.5 -9.5 5.5 -10.5" fill="none" stroke={metalStroke} strokeWidth="0.7" strokeLinecap="round" />
                    </g>
                  ) : charmText.includes("cloud") ? (
                    <g filter="url(#hardware-shadow)">
                      <circle cx="-4.5" cy="2.5" r="4.6" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="0.5" cy="0" r="5.6" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="5.5" cy="3" r="4" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <rect x="-9.5" y="2" width="19" height="5.5" rx="2.75" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                    </g>
                  ) : charmText.includes("swan") ? (
                    <g filter="url(#hardware-shadow)">
                      <ellipse cx="-1.5" cy="4.5" rx="6.2" ry="4" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <path d="M 2.5 4 C 5.5 1.5, 5 -2.5, 2.8 -5.5" fill="none" stroke={metalFill} strokeWidth="2.6" strokeLinecap="round" />
                      <circle cx="2.8" cy="-6" r="2.1" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <path d="M 4.2 -6.4 L 7.6 -5.4 L 4.3 -4.6 Z" fill={metalFill} stroke={metalStroke} strokeWidth="0.6" />
                      <circle cx="3.4" cy="-6.4" r="0.55" fill="#3A3F47" />
                    </g>
                  ) : charmText.includes("maple") || charmText.includes("leaf") ? (
                    <g filter="url(#hardware-shadow)">
                      <path
                        d="M 0 -11 L 2.2 -6 L 6.5 -9.5 L 4 -3.5 L 9.5 -4.5 L 5 -0.5 L 10.5 0.5 L 5 1.5 L 9.5 5 L 4 4.5 L 6.5 10 L 2.2 6.5 L 0 11.5 L -2.2 6.5 L -6.5 10 L -4 4.5 L -9.5 5 L -5 1.5 L -10.5 0.5 L -5 -0.5 L -9.5 -4.5 L -4 -3.5 L -6.5 -9.5 L -2.2 -6 Z"
                        fill={metalFill}
                        stroke={metalStroke}
                        strokeWidth="0.8"
                        strokeLinejoin="round"
                      />
                      <line x1="0" y1="10" x2="0" y2="13" stroke={metalStroke} strokeWidth="1" strokeLinecap="round" />
                    </g>
                  ) : charmText.includes("shell") ? (
                    // Scallop shell fan with hinge at the bottom.
                    <g filter="url(#hardware-shadow)">
                      <path
                        d="M 0 -9 C -9.5 -9, -12.5 1, -10.5 5.5 C -9 9.5, -4.5 11, 0 11 C 4.5 11, 9 9.5, 10.5 5.5 C 12.5 1, 9.5 -9, 0 -9 Z"
                        fill={metalFill}
                        stroke={metalStroke}
                        strokeWidth="0.8"
                      />
                      <path d="M 0 10 L -8 -4 M 0 10 L -4 -8 M 0 10 L 0 -9 M 0 10 L 4 -8 M 0 10 L 8 -4" fill="none" stroke={metalStroke} strokeWidth="0.6" opacity="0.7" />
                      <rect x="-2.5" y="10" width="5" height="3.5" rx="1.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                    </g>
                  ) : charmText.includes("teardrop") ? (
                    <path
                      d="M 0 -10 C 4.5 -4.5, 7.5 0, 7.5 4 A 7.5 7.5 0 1 1 -7.5 4 C -7.5 0, -4.5 -4.5, 0 -10 Z"
                      fill={metalFill}
                      stroke={metalStroke}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : charmText.includes("stone") || charmText.includes("frame") || charmText.includes("gem") ? (
                    // Faceted gem — round/rectangle/iridescent stone charms.
                    <g filter="url(#hardware-shadow)">
                      <polygon points="0,-10 7.5,-3.5 4.5,8 -4.5,8 -7.5,-3.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" strokeLinejoin="round" />
                      <path d="M -7.5 -3.5 L 7.5 -3.5 M -4.5 8 L 4.5 8 M 0 -10 L 0 8 M -4.5 8 L 0 -3.5 L 4.5 8 M -7.5 -3.5 L 0 -3.5 L 7.5 -3.5" fill="none" stroke={metalStroke} strokeWidth="0.55" opacity="0.8" />
                    </g>
                  ) : charmText.includes("flower") ? (
                    <g filter="url(#hardware-shadow)">
                      {[0, 72, 144, 216, 288].map((deg) => (
                        <ellipse key={deg} cx="0" cy="-5" rx="3.1" ry="4.4" transform={`rotate(${deg})`} fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      ))}
                      <circle cx="0" cy="0" r="3.2" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="0" cy="0" r="1.2" fill="#3A3F47" />
                    </g>
                  ) : charmText.includes("crown") ? (
                    <g filter="url(#hardware-shadow)">
                      <path d="M -8 6 L -8 -2 L -4.5 1 L 0 -6.5 L 4.5 1 L 8 -2 L 8 6 Z" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" strokeLinejoin="round" />
                      <circle cx="-8" cy="-3.5" r="1.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      <circle cx="0" cy="-8" r="1.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      <circle cx="8" cy="-3.5" r="1.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                      <rect x="-8" y="7" width="16" height="2.6" rx="1.3" fill={metalFill} stroke={metalStroke} strokeWidth="0.7" />
                    </g>
                  ) : charmText.includes("pumpkin") ? (
                    <g filter="url(#hardware-shadow)">
                      <ellipse cx="0" cy="1.5" rx="9" ry="7.6" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <path d="M -4.5 -4 C -5.5 0.5, -5.5 4, -4.5 8 M 0 -6 C 0 0, 0 3, 0 9.5 M 4.5 -4 C 5.5 0.5, 5.5 4, 4.5 8" fill="none" stroke={metalStroke} strokeWidth="0.65" opacity="0.7" />
                      <path d="M -0.5 -7.5 Q 1 -10.5 3.5 -9.5 Q 1.5 -8 0.5 -7 Z" fill={metalFill} stroke={metalStroke} strokeWidth="0.6" />
                    </g>
                  ) : charmText.includes("cat") ? (
                    <g filter="url(#hardware-shadow)">
                      <polygon points="-8,-4 -10.5,-11 -3,-7.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" strokeLinejoin="round" />
                      <polygon points="8,-4 10.5,-11 3,-7.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" strokeLinejoin="round" />
                      <circle cx="0" cy="0.5" r="8" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="-3" cy="0" rx="1.1" ry="1.5" fill="#3A3F47" />
                      <ellipse cx="3" cy="0" rx="1.1" ry="1.5" fill="#3A3F47" />
                      <path d="M 0 3 L 0 4.5 M -1.5 5.5 Q 0 6.8 1.5 5.5" fill="none" stroke="#3A3F47" strokeWidth="0.7" strokeLinecap="round" />
                    </g>
                  ) : charmText.includes("rabbit") ? (
                    <g filter="url(#hardware-shadow)">
                      <ellipse cx="-3.5" cy="-8" rx="2.2" ry="5.5" transform="rotate(-8 -3.5 -8)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="3.5" cy="-8" rx="2.2" ry="5.5" transform="rotate(8 3.5 -8)" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <circle cx="0" cy="1" r="7.5" fill={metalFill} stroke={metalStroke} strokeWidth="0.8" />
                      <ellipse cx="-3" cy="0.5" rx="1.1" ry="1.5" fill="#3A3F47" />
                      <ellipse cx="3" cy="0.5" rx="1.1" ry="1.5" fill="#3A3F47" />
                      <path d="M 0 3.5 L 0 5 M -1.3 5.8 Q 0 7 1.3 5.8" fill="none" stroke="#3A3F47" strokeWidth="0.65" strokeLinecap="round" />
                    </g>
                  ) : (
                    // Default Crescent Moon
                    <path
                      d="M 0 -10 C 6 -10, 10 -5, 10 0 C 10 5, 6 10, 0 10 C 4 7, 6 4, 6 0 C 6 -4, 4 -7, 0 -10 Z"
                      fill={charmFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={charmFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  )}

                  {/* Pavé crystal highlights: along crescent curve for moon, or centered brilliant stone for stars/snowflakes */}
                  {!layout.charm.imageUrl && (
                    !isFiguralCharm ? (
                      <>
                        <circle cx="4" cy="-3" r="0.9" fill="#FFFFFF" />
                        <circle cx="6" cy="0" r="0.9" fill="#FFFFFF" />
                        <circle cx="4" cy="3" r="0.9" fill="#FFFFFF" />
                      </>
                    ) : (
                      <circle cx="0" cy="0" r="1.3" fill="#FFFFFF" opacity="0.95" />
                    )
                  )}
                </g>

                {/* Charm Name Label on Hover */}
                <text
                  x={layout.charmX}
                  y={layout.charmY + 22}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="600"
                  fill="#756861"
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-white px-1"
                >
                  {layout.charm.name}
                </text>
              </g>
            );
          })}

        </svg>

        {/* Floating Viewport Controls (Positioned top-right to avoid overlapping bottom charms and hardware) */}
        <div className="absolute top-3 right-3 bg-white/95 dark:bg-card/95 backdrop-blur-md px-3 py-1.5 rounded-full border border-[#E8DFD8] dark:border-border shadow-md flex items-center gap-2 text-xs text-[#756861] z-10">
          <button
            type="button"
            onClick={() => handleZoom(-0.1)}
            disabled={zoomLevel <= 0.7}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#F5EFEB] dark:hover:bg-muted disabled:opacity-40"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] font-medium w-10 text-center">
            {Math.round(zoomLevel * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoom(0.1)}
            disabled={zoomLevel >= 1.5}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#F5EFEB] dark:hover:bg-muted disabled:opacity-40"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <div className="w-[1px] h-3 bg-[#E8DFD8] mx-0.5" />
          <button
            type="button"
            onClick={resetZoom}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#F5EFEB] dark:hover:bg-muted"
            title="Reset View"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Utility to shade/lighten hex colors for 3D sphere gradient lighting
 */
function adjustColorBrightness(hex: string, percent: number): string {
  let num = parseInt(hex.replace("#", ""), 16);
  if (isNaN(num)) return hex;
  let amt = Math.round(2.55 * percent);
  let R = (num >> 16) + amt;
  let G = ((num >> 8) & 0x00ff) + amt;
  let B = (num & 0x0000ff) + amt;
  return (
    "#" +
    (
      0x1000000 +
      (R < 255 ? (R < 1 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 1 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 1 ? 0 : B) : 255)
    )
      .toString(16)
      .slice(1)
  );
}
