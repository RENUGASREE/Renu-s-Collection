import React, { useMemo, useState, useRef, useCallback } from "react";
import type { PublicVariant, PublicMaterial } from "@/lib/studio/studioApi";
import type { IStudioAssemblyStructure } from "@/types/studio.types";
import { getAssetUrl } from "@/lib/queryClient";
import { getVariantColorHex } from "@/lib/studio/customerMaterials";
import { resolveCustomerAssemblyHardware } from "@/lib/studio/assemblyResolution";
import { ZoomIn, ZoomOut, Maximize2, Sparkles, Trash2, MoveHorizontal, X } from "lucide-react";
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
  color?: string;
  finish?: string;
  price: number;
  slotIndex?: number | null;
  betweenIndex?: number | null;
  imageUrl?: string;
}

export interface CircularWireCanvasProps {
  slots: CustomerBeadSlot[];
  charms: CustomerCharmSelection[];
  maxCharmsAllowed: number;
  metalFinish: "silver" | "gold";
  closureConfig: "double_hanging" | "single_hanging" | "no_hanging";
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
  isElasticThread?: boolean;
}

const CENTER_X = 250;
const CENTER_Y = 232;
const BEAD_TARGET_RADIUS = 14; // px — desired visual bead radius for touching beads

export const CircularWireCanvas: React.FC<CircularWireCanvasProps> = ({
  slots,
  charms,
  maxCharmsAllowed,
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
  isElasticThread = false,
}) => {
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
  // For Elastic Thread: full 360° circle, for Memory Wire: 288° arc
  const totalSpan = isElasticThread ? 360 : 288;
  const halfStepRad = totalSlots > 1
    ? (Math.PI * totalSpan) / (360 * (totalSlots - 1))
    : Math.PI / 6;
  const fittingWireRadius = totalSlots > 1
    ? BEAD_TARGET_RADIUS / Math.sin(halfStepRad)
    : 125;
  const WIRE_RADIUS = Math.max(120, Math.min(175, fittingWireRadius));

  // Bead radius: fills the arc spacing so beads touch seamlessly without gaps
  const beadRadius = useMemo(() => {
    return WIRE_RADIUS * Math.sin(halfStepRad) * 0.97;
  }, [WIRE_RADIUS, halfStepRad]);

  // Wire arc endpoints: 108° (left) and 72° (right) on the circle for Memory Wire.
  // The beads span from 126° clockwise to 54°.
  // The 18° gap between the end beads and wire terminal loops leaves a clean ~45px bare wire segment,
  // ensuring the wire loops and connector jump rings are completely unobstructed and 100% visible!
  // For Elastic Thread: full 360° circle with no gaps.
  const arcEndpointLeft = useMemo(() => ({
    x: CENTER_X + WIRE_RADIUS * Math.cos((108 * Math.PI) / 180),
    y: CENTER_Y + WIRE_RADIUS * Math.sin((108 * Math.PI) / 180),
  }), [WIRE_RADIUS]);
  const arcEndpointRight = useMemo(() => ({
    x: CENTER_X + WIRE_RADIUS * Math.cos((72 * Math.PI) / 180),
    y: CENTER_Y + WIRE_RADIUS * Math.sin((72 * Math.PI) / 180),
  }), [WIRE_RADIUS]);

  // Wire arc SVG path
  // Memory Wire: spans 108° clockwise to 72° (with gap for closures)
  // Elastic Thread: full 360° circle (continuous loop, no gaps, transparent)
  const wireArcPath = useMemo(() => {
    const r = Math.round(WIRE_RADIUS);
    if (isElasticThread) {
      // Full circle for Elastic Thread - continuous loop with no gaps
      return `M ${CENTER_X + r} ${CENTER_Y} A ${r} ${r} 0 1 1 ${CENTER_X - r} ${CENTER_Y} A ${r} ${r} 0 1 1 ${CENTER_X + r} ${CENTER_Y}`;
    } else {
      // Memory Wire with gap for closures
      const lx = Math.round(arcEndpointLeft.x);
      const ly = Math.round(arcEndpointLeft.y);
      const rx = Math.round(arcEndpointRight.x);
      const ry = Math.round(arcEndpointRight.y);
      return `M ${lx} ${ly} A ${r} ${r} 0 1 1 ${rx} ${ry}`;
    }
  }, [WIRE_RADIUS, arcEndpointLeft, arcEndpointRight, isElasticThread]);

  // Precompute polar positions dynamically for all bead slots
  // Memory Wire: Clockwise sweep from 126 deg (bottom-left) to 54 deg (bottom-right) leaving bottom opening
  // Elastic Thread: Full 360° circle - beads distributed evenly around entire circumference
  const slotPositions = useMemo(() => {
    if (isElasticThread) {
      // Full circle for Elastic Thread - beads distributed evenly around 360°
      const step = totalSlots > 1 ? 360 / totalSlots : 0;
      return Array.from({ length: totalSlots }, (_, i) => {
        const angleDeg = (i * step) % 360;
        const angleRad = (angleDeg * Math.PI) / 180;
        const x = CENTER_X + WIRE_RADIUS * Math.cos(angleRad);
        const y = CENTER_Y + WIRE_RADIUS * Math.sin(angleRad);
        return { index: i, angleDeg, x, y };
      });
    } else {
      // Memory Wire with gap for closures
      const startDeg = 126;
      const step = totalSlots > 1 ? totalSpan / (totalSlots - 1) : 0;
      return Array.from({ length: totalSlots }, (_, i) => {
        const angleDeg = (startDeg + i * step) % 360;
        const angleRad = (angleDeg * Math.PI) / 180;
        const x = CENTER_X + WIRE_RADIUS * Math.cos(angleRad);
        const y = CENTER_Y + WIRE_RADIUS * Math.sin(angleRad);
        return { index: i, angleDeg, x, y };
      });
    }
  }, [totalSlots, WIRE_RADIUS, isElasticThread, totalSpan]);

  // Precompute between-bead midpoint spaces along the wire for optional charms
  const betweenBeadSpaces = useMemo(() => {
    if (slotPositions.length < 2) return [];
    return Array.from({ length: slotPositions.length - 1 }, (_, i) => {
      const posA = slotPositions[i];
      const posB = slotPositions[i + 1];
      let degA = posA.angleDeg;
      let degB = posB.angleDeg;
      if (degB < degA) degB += 360;
      const midDeg = ((degA + degB) / 2) % 360;
      const midRad = (midDeg * Math.PI) / 180;
      const wireX = CENTER_X + WIRE_RADIUS * Math.cos(midRad);
      const wireY = CENTER_Y + WIRE_RADIUS * Math.sin(midRad);

      // Radial outward vector from bracelet center
      const normX = Math.cos(midRad);
      const normY = Math.sin(midRad);

      // Hangs outward past the bead outer boundary so charm never overlaps beads
      const hangDist = beadRadius + 18;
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
  }, [slotPositions, beadRadius, WIRE_RADIUS]);

  // Metallic styling palettes
  const metalPalette = useMemo(() => {
    if (metalFinish === "gold") {
      return {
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
      };
    }
    return {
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
    };
  }, [metalFinish]);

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

    // Linearize angle from 126 deg (slot 0) along 288 deg arc
    let normalized = alpha - 126;
    if (normalized < 0) normalized += 360;

    // Clamping if pointer enters the bottom closure gap (288..360 deg)
    if (normalized > 288) {
      normalized = normalized < 324 ? 288 : 0;
    }

    const clampedDeg = (126 + normalized) % 360;
    const clampedRad = (clampedDeg * Math.PI) / 180;
    const clampedX = CENTER_X + WIRE_RADIUS * Math.cos(clampedRad);
    const clampedY = CENTER_Y + WIRE_RADIUS * Math.sin(clampedRad);

    const totalSlots = Math.max(1, slots.length);
    const nearestSlot = Math.max(0, Math.min(totalSlots - 1, Math.round((normalized * (totalSlots - 1)) / 288)));

    return {
      angleDeg: clampedDeg,
      x: clampedX,
      y: clampedY,
      nearestSlot,
    };
  }, [WIRE_RADIUS, slots.length]);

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
    (e.target as Element).setPointerCapture(e.pointerId);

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
    (e.target as Element).setPointerCapture(e.pointerId);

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
      isElasticThread
    );
  }, [assemblyStructure, closureConfig, metalFinish, arcEndpointLeft, arcEndpointRight, isElasticThread]);

  // Multi-charm layout positions:
  // - Double chain: Charm 0 at Left Chain End, Charm 1 at Right Chain End, Charm 2 (optional) between beads
  // - Single chain: Charm 0 at Left Chain End, Charm 1 & 2 (optional) between beads
  // - No hanging: All charms (up to 3) between beads
  const charmLayouts = useMemo(() => {
    const count = charms.length;
    if (count === 0) return [];

    if (!resolvedHardware) return [];

    const chains = resolvedHardware.extensionChains;
    const isDouble = closureConfig === "double_hanging" && chains.length >= 2;
    const isSingle = closureConfig === "single_hanging" && chains.length >= 1;

    // Chain end positions (where chain charms attach)
    const leftChainEnd = chains.length > 0
      ? { x: chains[0].endX, y: chains[0].endY }
      : { x: Math.round(arcEndpointLeft.x) - 16, y: Math.round(arcEndpointLeft.y) + 85 };
    const rightChainEnd = chains.length > 1
      ? { x: chains[1].endX, y: chains[1].endY }
      : { x: Math.round(arcEndpointRight.x) + 16, y: Math.round(arcEndpointRight.y) + 85 };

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

    if (isDouble) {
      // 1. Primary Left Chain Charm
      if (count >= 1 && resolvedHardware.charmSlotA?.id) {
        layouts.push({
          charm: charms[0],
          slotId: resolvedHardware.charmSlotA.id,
          slotName: "Left Chain Charm",
          bailX: leftChainEnd.x,
          bailY: leftChainEnd.y + 4,
          charmX: leftChainEnd.x,
          charmY: leftChainEnd.y + 22,
          isTiered: false,
          isOptional: false,
        });
      }
      // 2. Primary Right Chain Charm
      if (count >= 2 && resolvedHardware.charmSlotB?.id) {
        layouts.push({
          charm: charms[1],
          slotId: resolvedHardware.charmSlotB.id,
          slotName: "Right Chain Charm",
          bailX: rightChainEnd.x,
          bailY: rightChainEnd.y + 4,
          charmX: rightChainEnd.x,
          charmY: rightChainEnd.y + 22,
          isTiered: false,
          isOptional: false,
        });
      }
      // 3. Optional 3rd Charm: Between beads (default center space)
      if (count >= 3) {
        const opt = getOptionalCharmPos(charms[2], Math.floor(betweenBeadSpaces.length / 2));
        layouts.push({
          charm: charms[2],
          slotId: "node-charm-optional-3",
          slotName: opt.slotName,
          bailX: opt.bailX,
          bailY: opt.bailY,
          charmX: opt.charmX,
          charmY: opt.charmY,
          isTiered: false,
          isOptional: true,
        });
      }
    } else if (isSingle) {
      // Single Chain Configuration:
      // 1. Primary Left Chain Charm
      if (count >= 1 && resolvedHardware.charmSlotA?.id) {
        layouts.push({
          charm: charms[0],
          slotId: resolvedHardware.charmSlotA.id,
          slotName: "Left Chain Charm",
          bailX: leftChainEnd.x,
          bailY: leftChainEnd.y + 4,
          charmX: leftChainEnd.x,
          charmY: leftChainEnd.y + 22,
          isTiered: false,
          isOptional: false,
        });
      }
      // 2. Optional 2nd Charm: Between beads
      if (count >= 2) {
        const opt = getOptionalCharmPos(charms[1], Math.floor(betweenBeadSpaces.length * 0.4));
        layouts.push({
          charm: charms[1],
          slotId: "node-charm-optional-2",
          slotName: opt.slotName,
          bailX: opt.bailX,
          bailY: opt.bailY,
          charmX: opt.charmX,
          charmY: opt.charmY,
          isTiered: false,
          isOptional: true,
        });
      }
      // 3. Optional 3rd Charm: Between beads
      if (count >= 3) {
        const opt = getOptionalCharmPos(charms[2], Math.floor(betweenBeadSpaces.length * 0.6));
        layouts.push({
          charm: charms[2],
          slotId: "node-charm-optional-3",
          slotName: opt.slotName,
          bailX: opt.bailX,
          bailY: opt.bailY,
          charmX: opt.charmX,
          charmY: opt.charmY,
          isTiered: false,
          isOptional: true,
        });
      }
    } else {
      // Direct Clasp / No Hanging: All charms (up to 3) hang between beads!
      charms.slice(0, 3).forEach((ch, idx) => {
        const defaultSpace =
          idx === 0
            ? Math.floor(betweenBeadSpaces.length / 2)
            : idx === 1
            ? Math.floor(betweenBeadSpaces.length * 0.35)
            : Math.floor(betweenBeadSpaces.length * 0.65);
        const opt = getOptionalCharmPos(ch, defaultSpace);
        layouts.push({
          charm: ch,
          slotId: `node-charm-optional-${idx + 1}`,
          slotName: opt.slotName,
          bailX: opt.bailX,
          bailY: opt.bailY,
          charmX: opt.charmX,
          charmY: opt.charmY,
          isTiered: false,
          isOptional: true,
        });
      });
    }

    return layouts;
  }, [charms, resolvedHardware, closureConfig, arcEndpointLeft, arcEndpointRight, betweenBeadSpaces, WIRE_RADIUS]);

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
            <linearGradient id={`wire-grad-${metalFinish}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={metalPalette.wireGradStart} />
              <stop offset="35%" stopColor={metalPalette.wireGradMid} />
              <stop offset="70%" stopColor={metalPalette.wireGradEnd} />
              <stop offset="100%" stopColor={metalPalette.wireGradStart} />
            </linearGradient>

            <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>

            {/* Realistic Hardware shaders for Silver & Gold */}
            <RealisticHardwareDefs />
          </defs>

          {/* 1. BASE STRAND (Dynamic radius driven by bead count) */}
          <g>
            {/* Elastic Thread: Transparent/Invisible continuous loop */}
            {/* Memory Wire: Visible metallic arc */}
            {!isElasticThread && (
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
                  stroke={metalPalette.wireShadow}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke={`url(#wire-grad-${metalFinish})`}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d={wireArcPath}
                  fill="none"
                  stroke={metalPalette.highlight}
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.8"
                />
              </>
            )}
          </g>

          {/* 2. REALISTIC MEMORY WIRE ENDPOINT LOOPS (Positioned at dynamic arc endpoints) */}
          {/* Only render for Memory Wire - Elastic Thread has no endpoints */}
          {!isElasticThread && (
            <>
              <RealisticWireTerminalLoop
                x={resolvedHardware.connectorA.x}
                y={resolvedHardware.connectorA.y}
                finish={metalFinish}
                curlDirection="left"
                rotation={resolvedHardware.connectorA.rotationDeg}
              />
              <RealisticWireTerminalLoop
                x={resolvedHardware.connectorB.x}
                y={resolvedHardware.connectorB.y}
                finish={metalFinish}
                curlDirection="right"
                rotation={resolvedHardware.connectorB.rotationDeg}
              />
            </>
          )}

          {/* 3. REALISTIC CLOSURE HARDWARE (Driven by Admin Assembly Jump Rings, Chains & Clasp) */}
          {/* Only render jump rings for Memory Wire - Elastic Thread has no jump rings */}
          {!isElasticThread && (
            <>
              <RealisticJumpRing
                x={resolvedHardware.jumpRingA.x}
                y={resolvedHardware.jumpRingA.y}
                finish={metalFinish}
                outerRadius={5.8}
                innerRadius={3.6}
                rotation={resolvedHardware.jumpRingA.rotationDeg}
                hasSeam={true}
              />
              <RealisticJumpRing
                x={resolvedHardware.jumpRingB.x}
                y={resolvedHardware.jumpRingB.y}
                finish={metalFinish}
                outerRadius={5.8}
                innerRadius={3.6}
                rotation={resolvedHardware.jumpRingB.rotationDeg}
                hasSeam={true}
              />
            </>
          )}

          {/* Extension Chains derived from Assembly Structure */}
          {resolvedHardware.extensionChains.map((chain, chainIdx) => (
            <RealisticExtensionChain
              key={chain.id}
              startX={chain.startX}
              startY={chain.startY}
              finish={metalFinish}
              curveDirection={chain.curveDirection}
              lengthMm={chain.lengthMm}
              endWithClasp={chain.endWithClasp}
              hasEndCharm={
                closureConfig === "double_hanging"
                  ? chainIdx < 2  // Both chains have charm attachment points
                  : chainIdx === 0  // Only left chain has charm attachment
              }
            />
          ))}

          {/* Direct Lobster Clasp (rendered when single closure is derived from Assembly Structure) */}
          {resolvedHardware.directClasp && (
            <RealisticLobsterClasp
              x={resolvedHardware.directClasp.x}
              y={resolvedHardware.directClasp.y}
              finish={metalFinish}
              scale={1.1}
              rotation={resolvedHardware.directClasp.rotationDeg}
            />
          )}

          {/* 4. BEAD SPACERS REMOVED — Clean wire between beads per admin request */}

          {/* 5. DYNAMIC BEAD SLOTS WITH INTERACTIVE DRAG-AND-DROP */}
          {slotPositions.map((pos) => {
            const slot = slots.find((s) => s.index === pos.index);
            const isFilled = Boolean(slot && slot.variantSku);
            const isFocused = focusedSlotIndex === pos.index;
            const isDragging = draggingSlotIndex === pos.index;
            const isTargetSnap = targetSnapIndex === pos.index && draggingSlotIndex !== null;
            const colorHex = slot?.colorHex || getVariantColorHex(slot?.color, slot?.finish);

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
                    r={beadRadius + 6}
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
                    r={beadRadius + 5}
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
                      r={Math.max(8, beadRadius - 1)}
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
                      fontSize={beadRadius < 11 ? "7.5" : "9"}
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
                    <ellipse cx="1" cy="4" rx={beadRadius - 1} ry={beadRadius - 3} fill="rgba(0, 0, 0, 0.22)" filter="url(#soft-glow)" />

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
                        <circle cx="0" cy="0" r={beadRadius} />
                      </clipPath>
                    </defs>

                    {slot?.imageUrl ? (
                      // Authentic photographed bead image with circular extraction & 3D sphere depth
                      <g>
                        <image
                          href={getAssetUrl(slot.imageUrl)}
                          x={-beadRadius}
                          y={-beadRadius}
                          width={beadRadius * 2}
                          height={beadRadius * 2}
                          preserveAspectRatio="xMidYMid slice"
                          clipPath={`url(#bead-clip-${pos.index})`}
                        />
                        {/* 3D Sphere Spherical Depth Shader */}
                        <circle
                          cx="0"
                          cy="0"
                          r={beadRadius}
                          fill={`url(#bead-shade-${pos.index})`}
                          pointerEvents="none"
                        />
                        {/* Glassy Specular Surface Reflection */}
                        <ellipse cx="-3.5" cy="-3.5" rx="3" ry="1.8" fill="#FFFFFF" opacity="0.8" pointerEvents="none" />
                        {/* Crisp Bezel Edge Highlight */}
                        <circle
                          cx="0"
                          cy="0"
                          r={beadRadius}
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
                          r={beadRadius}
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
          {draggingSlotIndex !== null && dragPointerAngle !== null && (
            <g
              transform={`translate(${
                CENTER_X + WIRE_RADIUS * Math.cos((dragPointerAngle * Math.PI) / 180)
              }, ${
                CENTER_Y + WIRE_RADIUS * Math.sin((dragPointerAngle * Math.PI) / 180)
              }) scale(1.15)`}
              pointerEvents="none"
            >
              <ellipse cx="2" cy="7" rx="14" ry="11" fill="rgba(0, 0, 0, 0.35)" filter="url(#soft-glow)" />
              {slots[draggingSlotIndex]?.imageUrl ? (
                <g>
                  <defs>
                    <clipPath id="dragged-bead-clip">
                      <circle cx="0" cy="0" r="14" />
                    </clipPath>
                  </defs>
                  <image
                    href={getAssetUrl(slots[draggingSlotIndex].imageUrl)}
                    x="-14"
                    y="-14"
                    width="28"
                    height="28"
                    preserveAspectRatio="xMidYMid slice"
                    clipPath="url(#dragged-bead-clip)"
                  />
                  <circle cx="0" cy="0" r="14" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
                  <ellipse cx="-4" cy="-4" rx="4" ry="2.5" fill="#FFFFFF" opacity="0.85" />
                </g>
              ) : (
                <g>
                  <circle
                    cx="0"
                    cy="0"
                    r="14"
                    fill={
                      slots[draggingSlotIndex]?.colorHex ||
                      getVariantColorHex(slots[draggingSlotIndex]?.color, slots[draggingSlotIndex]?.finish)
                    }
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <ellipse cx="-4" cy="-4" rx="4" ry="2.5" fill="#FFFFFF" opacity="0.9" />
                </g>
              )}
            </g>
          )}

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
          {(draggingCharmId !== null || (focusedCharmId && charms.findIndex(c => c.id === focusedCharmId) >= (closureConfig === "double_hanging" ? 2 : closureConfig === "single_hanging" ? 1 : 0))) &&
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
            if (!layout.charm?.id) return null;
            const isCharmFocused = focusedCharmId === layout.charm.id;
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
                {/* Realistic Slider Bail & 4mm Jump Ring Connector */}
                <RealisticCharmConnectorBail
                  wireX={layout.bailX}
                  wireY={layout.bailY}
                  charmX={layout.charmX}
                  charmY={layout.charmY}
                  finish={metalFinish}
                  isTiered={layout.isTiered}
                />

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
                  ) : layout.charm.name.toLowerCase().includes("star") ? (
                    <polygon
                      points="0,-10 3,-3 10,-3 4,2 6,9 0,5 -6,9 -4,2 -10,-3 -3,-3"
                      fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : layout.charm.name.toLowerCase().includes("sparkle") ? (
                    <path
                      d="M 0,-11 L 2.5,-3.5 L 10,0 L 2.5,3.5 L 0,11 L -2.5,3.5 L -10,0 L -2.5,-3.5 Z"
                      fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : layout.charm.name.toLowerCase().includes("snowflake") ? (
                    <g filter="url(#hardware-shadow)">
                      <line x1="0" y1="-10" x2="0" y2="10" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="-8.66" y1="-5" x2="8.66" y2="5" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="-8.66" y1="5" x2="8.66" y2="-5" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="1.2" strokeLinecap="round" />
                      <path d="M -3,-6 L 0,-8 L 3,-6 M -3,6 L 0,8 L 3,6" fill="none" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                      <path d="M -7,-1 L -7,-4 L -4,-3 M 7,1 L 7,4 L 4,3" fill="none" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                      <path d="M -7,1 L -7,4 L -4,3 M 7,-1 L 7,-4 L 4,-3" fill="none" stroke={metalFinish === "gold" ? "#F7E4A8" : "#FFFFFF"} strokeWidth="0.8" strokeLinecap="round" />
                    </g>
                  ) : layout.charm.name.toLowerCase().includes("heart") ? (
                    <path
                      d="M 0 -3 C -5 -9, -10 -3, -10 2 C -10 7, 0 12, 0 12 C 0 12, 10 7, 10 2 C 10 -3, 5 -9, 0 -3 Z"
                      fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  ) : layout.charm.name.toLowerCase().includes("panda") ? (
                    <g filter="url(#hardware-shadow)">
                      <circle cx="0" cy="0" r="9" fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"} stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"} strokeWidth="0.8" />
                      <circle cx="-6" cy="-7" r="3" fill="#3A3F47" />
                      <circle cx="6" cy="-7" r="3" fill="#3A3F47" />
                      <ellipse cx="-3.5" cy="-1.5" rx="2" ry="2.5" fill="#3A3F47" />
                      <ellipse cx="3.5" cy="-1.5" rx="2" ry="2.5" fill="#3A3F47" />
                      <ellipse cx="0" cy="3" rx="1.8" ry="1.2" fill="#3A3F47" />
                    </g>
                  ) : layout.charm.name.toLowerCase().includes("unicorn") ? (
                    <g filter="url(#hardware-shadow)">
                      <polygon points="0,-12 3,-4 -3,-4" fill={metalFinish === "gold" ? "#F9E8A2" : "#FFFFFF"} stroke={metalFinish === "gold" ? "#C59B3F" : "#A8B2C0"} strokeWidth="0.5" />
                      <circle cx="0" cy="1" r="8.5" fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"} stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"} strokeWidth="0.8" />
                      <circle cx="-3" cy="0" r="1.2" fill="#3A3F47" />
                      <path d="M 4 -3 C 8 0, 7 5, 3 8" fill="none" stroke={metalFinish === "gold" ? "#E5BE5E" : "#CBD3DE"} strokeWidth="1" />
                    </g>
                  ) : (
                    // Default Crescent Moon
                    <path
                      d="M 0 -10 C 6 -10, 10 -5, 10 0 C 10 5, 6 10, 0 10 C 4 7, 6 4, 6 0 C 6 -4, 4 -7, 0 -10 Z"
                      fill={metalFinish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)"}
                      stroke={metalFinish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)"}
                      strokeWidth="0.8"
                      filter="url(#hardware-shadow)"
                    />
                  )}

                  {/* Pavé crystal highlights: along crescent curve for moon, or centered brilliant stone for stars/snowflakes */}
                  {!layout.charm.imageUrl && (
                    !layout.charm.name.toLowerCase().includes("star") &&
                    !layout.charm.name.toLowerCase().includes("sparkle") &&
                    !layout.charm.name.toLowerCase().includes("snowflake") &&
                    !layout.charm.name.toLowerCase().includes("panda") &&
                    !layout.charm.name.toLowerCase().includes("unicorn") ? (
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

          {/* 7. AVAILABLE CHARM PLACEMENT SLOTS (Positioned at chain terminal ends only) */}
          {charms.length < maxCharmsAllowed && (() => {
            if (closureConfig === "no_hanging") {
              return null; // Direct clasp has no chains
            }

            const chains = resolvedHardware.extensionChains;
            const isDouble = closureConfig === "double_hanging" && chains.length >= 2;
            const leftEnd = chains.length > 0
              ? { x: chains[0].endX, y: chains[0].endY + 10 }
              : null;
            const rightEnd = chains.length > 1
              ? { x: chains[1].endX, y: chains[1].endY + 10 }
              : null;

            const CharmSlotButton: React.FC<{ tx: number; ty: number; label: string }> = ({ tx, ty, label }) => (
              <g
                transform={`translate(${tx}, ${ty})`}
                onClick={(e) => { e.stopPropagation(); onCharmClick(); }}
                className="cursor-pointer group"
              >
                <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                <circle cx="0" cy="8" r="11"
                  fill="rgba(255, 255, 255, 0.85)" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="3 3"
                  className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                />
                <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                <text x="0" y="24" textAnchor="middle" fontSize="8" fontWeight="500" fill="#A0938D"
                  className="group-hover:fill-[#B66F72] transition-colors"
                >{label}</text>
              </g>
            );

            if (isDouble && leftEnd && rightEnd) {
              return (
                <>
                  {charms.length === 0 && (
                    <>
                      <CharmSlotButton tx={leftEnd.x} ty={leftEnd.y} label="+ Charm (Left Chain)" />
                      <CharmSlotButton tx={rightEnd.x} ty={rightEnd.y} label="+ Charm (Right Chain)" />
                    </>
                  )}
                  {charms.length === 1 && (
                    <CharmSlotButton tx={rightEnd.x} ty={rightEnd.y} label="+ Charm (Right Chain)" />
                  )}
                </>
              );
            } else if (leftEnd) {
              return (
                <>
                  {charms.length === 0 && (
                    <CharmSlotButton tx={leftEnd.x} ty={leftEnd.y} label="+ Charm (Left Chain)" />
                  )}
                </>
              );
            }
            return null;
          })()}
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
