import React, { useMemo, useState, useRef, useCallback } from "react";
import type { PublicVariant, PublicMaterial } from "@/lib/studio/studioApi";
import type { IStudioAssemblyStructure } from "@/types/studio.types";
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
}

export interface CustomerCharmSelection {
  id: string;
  materialId: string;
  variantSku: string;
  name: string;
  color?: string;
  finish?: string;
  price: number;
}

export interface CircularWireCanvasProps {
  slots: CustomerBeadSlot[];
  charms: CustomerCharmSelection[];
  maxCharmsAllowed: number;
  metalFinish: "silver" | "gold";
  closureConfig: "double_chain" | "single_chain";
  focusedSlotIndex: number | null;
  focusedCharmId: string | null;
  onSlotClick: (index: number) => void;
  onCharmClick: (charmId?: string) => void;
  onRemoveSlotBead?: (index: number) => void;
  onRemoveCharm?: (charmId: string) => void;
  onReorderSlots: (fromIndex: number, toIndex: number) => void;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  assemblyStructure?: IStudioAssemblyStructure | null;
}

const CENTER_X = 250;
const CENTER_Y = 232;
const WIRE_RADIUS = 152;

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
  zoomLevel,
  setZoomLevel,
  assemblyStructure,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Dragging state for beads
  const [draggingSlotIndex, setDraggingSlotIndex] = useState<number | null>(null);
  const [dragPointerAngle, setDragPointerAngle] = useState<number | null>(null);
  const [targetSnapIndex, setTargetSnapIndex] = useState<number | null>(null);

  // Precompute polar positions dynamically for all bead slots along the Memory Wire circular arc
  // Clockwise sweep from ~120 deg (bottom-left) to ~60 deg (bottom-right) leaving bottom opening
  const slotPositions = useMemo(() => {
    const totalSlots = Math.max(1, slots.length);
    const startDeg = 120;
    const totalSpan = 300;
    const step = totalSlots > 1 ? totalSpan / (totalSlots - 1) : 0;

    return Array.from({ length: totalSlots }, (_, i) => {
      const angleDeg = (startDeg + i * step) % 360;
      const angleRad = (angleDeg * Math.PI) / 180;
      const x = CENTER_X + WIRE_RADIUS * Math.cos(angleRad);
      const y = CENTER_Y + WIRE_RADIUS * Math.sin(angleRad);
      return { index: i, angleDeg, x, y };
    });
  }, [slots.length]);

  // Scaled bead radius: from 9.5px (for 30 beads) to 13.5px (for 15 beads)
  const beadRadius = useMemo(() => {
    const count = Math.max(1, slots.length);
    return Math.max(9.5, Math.min(13.5, 230 / count));
  }, [slots.length]);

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

    // Linearize angle from 120 deg (slot 0) along 300 deg arc
    let normalized = alpha - 120;
    if (normalized < 0) normalized += 360;

    // Clamping if pointer enters the bottom closure gap (300..360 deg)
    if (normalized > 300) {
      normalized = normalized < 330 ? 300 : 0;
    }

    const clampedDeg = (120 + normalized) % 360;
    const clampedRad = (clampedDeg * Math.PI) / 180;
    const clampedX = CENTER_X + WIRE_RADIUS * Math.cos(clampedRad);
    const clampedY = CENTER_Y + WIRE_RADIUS * Math.sin(clampedRad);

    const totalSlots = Math.max(1, slots.length);
    const nearestSlot = Math.max(0, Math.min(totalSlots - 1, Math.round((normalized * (totalSlots - 1)) / 300)));

    return {
      angleDeg: clampedDeg,
      x: clampedX,
      y: clampedY,
      nearestSlot,
    };
  }, []);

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

  // Pointer movement during drag
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingSlotIndex === null) return;
    const coords = getSvgCoordinates(e);
    if (!coords) return;

    const arc = mapCoordsToArc(coords.x, coords.y);
    setDragPointerAngle(arc.angleDeg);
    setTargetSnapIndex(arc.nearestSlot);
  };

  // Pointer release: perform reorder
  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingSlotIndex === null) return;

    if (targetSnapIndex !== null && targetSnapIndex !== draggingSlotIndex) {
      onReorderSlots(draggingSlotIndex, targetSnapIndex);
    }

    setDraggingSlotIndex(null);
    setDragPointerAngle(null);
    setTargetSnapIndex(null);
  };



  // Resolve physical jewelry hardware nodes & connections from Admin Assembly Structure
  const resolvedHardware = useMemo(() => {
    return resolveCustomerAssemblyHardware(assemblyStructure || null, closureConfig, metalFinish);
  }, [assemblyStructure, closureConfig, metalFinish]);

  // Multi-charm layout positions anchored to Admin Assembly Charm Placement Slots
  const charmLayouts = useMemo(() => {
    const count = charms.length;
    if (count === 0) return [];

    const slotA = resolvedHardware.charmSlotA;
    const slotB = resolvedHardware.charmSlotB;
    const connA = resolvedHardware.connectorA;
    const connB = resolvedHardware.connectorB;
    const isSingleChain = closureConfig === "single_chain" || resolvedHardware.adminCharmPositionsCount === 1;

    // Single Extension Assembly Layout: Primary Admin Charm Position is Endpoint B
    if (isSingleChain) {
      if (count === 1) {
        return [
          {
            charm: charms[0],
            slotId: slotB.id,
            slotName: "Endpoint B Charm",
            bailX: connB.x,
            bailY: connB.y + 4,
            charmX: slotB.x,
            charmY: slotB.y,
            isTiered: false,
          },
        ];
      }
      if (count === 2) {
        return [
          {
            charm: charms[0],
            slotId: slotB.id,
            slotName: "Endpoint B Charm",
            bailX: connB.x,
            bailY: connB.y + 4,
            charmX: slotB.x,
            charmY: slotB.y,
            isTiered: false,
          },
          {
            charm: charms[1],
            slotId: "node-charm-center",
            slotName: "Center Accent Charm",
            bailX: CENTER_X,
            bailY: CENTER_Y + WIRE_RADIUS + 8,
            charmX: CENTER_X,
            charmY: CENTER_Y + WIRE_RADIUS + 26,
            isTiered: true,
          },
        ];
      }
      return [
        {
          charm: charms[0],
          slotId: slotB.id,
          slotName: "Endpoint B Charm",
          bailX: connB.x,
          bailY: connB.y + 4,
          charmX: slotB.x,
          charmY: slotB.y,
          isTiered: false,
        },
        {
          charm: charms[1],
          slotId: "node-charm-center",
          slotName: "Center Accent Charm",
          bailX: CENTER_X,
          bailY: CENTER_Y + WIRE_RADIUS + 8,
          charmX: CENTER_X,
          charmY: CENTER_Y + WIRE_RADIUS + 26,
          isTiered: true,
        },
        {
          charm: charms[2],
          slotId: "node-charm-accent-left",
          slotName: "Side Accent Charm",
          bailX: CENTER_X - 44,
          bailY: CENTER_Y + WIRE_RADIUS + 2,
          charmX: CENTER_X - 44,
          charmY: CENTER_Y + WIRE_RADIUS + 24,
          isTiered: true,
        },
      ];
    }

    // Double Extension Assembly Layout: Primary Admin Charm Positions are Endpoint A & Endpoint B
    if (count === 1) {
      return [
        {
          charm: charms[0],
          slotId: slotA.id,
          slotName: "Endpoint A Charm",
          bailX: connA.x,
          bailY: connA.y + 4,
          charmX: slotA.x,
          charmY: slotA.y,
          isTiered: false,
        },
      ];
    }

    if (count === 2) {
      return [
        {
          charm: charms[0],
          slotId: slotA.id,
          slotName: "Endpoint A Charm",
          bailX: connA.x,
          bailY: connA.y + 4,
          charmX: slotA.x,
          charmY: slotA.y,
          isTiered: false,
        },
        {
          charm: charms[1],
          slotId: slotB.id,
          slotName: "Endpoint B Charm",
          bailX: connB.x,
          bailY: connB.y + 4,
          charmX: slotB.x,
          charmY: slotB.y,
          isTiered: false,
        },
      ];
    }

    // 3 Charms: Slot A + Slot B + Tiered Center Accent
    return [
      {
        charm: charms[0],
        slotId: slotA.id,
        slotName: "Endpoint A Charm",
        bailX: connA.x,
        bailY: connA.y + 4,
        charmX: slotA.x,
        charmY: slotA.y,
        isTiered: false,
      },
      {
        charm: charms[1],
        slotId: slotB.id,
        slotName: "Endpoint B Charm",
        bailX: connB.x,
        bailY: connB.y + 4,
        charmX: slotB.x,
        charmY: slotB.y,
        isTiered: false,
      },
      {
        charm: charms[2],
        slotId: "node-charm-center",
        slotName: "Center Accent Charm",
        bailX: CENTER_X,
        bailY: CENTER_Y + WIRE_RADIUS + 8,
        charmX: CENTER_X,
        charmY: CENTER_Y + WIRE_RADIUS + 26,
        isTiered: true,
      },
    ];
  }, [charms, resolvedHardware, closureConfig]);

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

          {/* 1. BASE MEMORY WIRE STRAND */}
          <g>
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke="rgba(0, 0, 0, 0.15)"
              strokeWidth="5"
              strokeLinecap="round"
              transform="translate(0, 3)"
            />
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={metalPalette.wireShadow}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={`url(#wire-grad-${metalFinish})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={metalPalette.highlight}
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.8"
            />
          </g>

          {/* 2. REALISTIC MEMORY WIRE ENDPOINT LOOPS (Driven by Admin Assembly Connectors) */}
          <RealisticWireTerminalLoop
            x={resolvedHardware.connectorA.x}
            y={resolvedHardware.connectorA.y}
            finish={metalFinish}
            curlDirection="left"
          />
          <RealisticWireTerminalLoop
            x={resolvedHardware.connectorB.x}
            y={resolvedHardware.connectorB.y}
            finish={metalFinish}
            curlDirection="right"
          />

          {/* 3. REALISTIC CLOSURE HARDWARE (Driven by Admin Assembly Jump Rings, Chains & Clasp) */}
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

          {/* Extension Chains derived from Assembly Structure */}
          {resolvedHardware.extensionChains.map((chain) => (
            <RealisticExtensionChain
              key={chain.id}
              startX={chain.startX}
              startY={chain.startY}
              finish={metalFinish}
              curveDirection={chain.curveDirection}
              lengthMm={chain.lengthMm}
              endWithClasp={chain.endWithClasp}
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
                    </defs>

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

          {/* 6. MULTI-CHARM BALANCED HANGING ARRANGEMENT (UP TO 3 CHARMS) */}
          {charmLayouts.map((layout, cIdx) => {
            const isCharmFocused = focusedCharmId === layout.charm.id;
            return (
              <g
                key={layout.charm.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onCharmClick(layout.charm.id);
                }}
                className="cursor-pointer group"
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

                  {/* Distinct Artisan Motifs based on charm material with rich metallic shader */}
                  {layout.charm.name.toLowerCase().includes("star") ? (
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
                  {!layout.charm.name.toLowerCase().includes("star") &&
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

          {/* 7. AVAILABLE CHARM PLACEMENT SLOTS (Driven by Admin Charm Placement Slots) */}
          {charms.length < maxCharmsAllowed && (
            <>
              {/* Single Extension: 1 Admin Charm slot on Endpoint B */}
              {(closureConfig === "single_chain" || resolvedHardware.adminCharmPositionsCount === 1) ? (
                <>
                  {charms.length === 0 && (
                    <g
                      transform={`translate(${resolvedHardware.charmSlotB.x}, ${resolvedHardware.charmSlotB.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCharmClick();
                      }}
                      className="cursor-pointer group"
                    >
                      <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                      <circle
                        cx="0"
                        cy="8"
                        r="11"
                        fill="rgba(255, 255, 255, 0.85)"
                        stroke="#D8C8BF"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                      />
                      <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="500"
                        fill="#A0938D"
                        className="group-hover:fill-[#B66F72] transition-colors"
                      >
                        + Charm (Endpoint B)
                      </text>
                    </g>
                  )}

                  {charms.length === 1 && maxCharmsAllowed > 1 && (
                    <g
                      transform={`translate(${CENTER_X}, ${CENTER_Y + WIRE_RADIUS + 10})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCharmClick();
                      }}
                      className="cursor-pointer group"
                    >
                      <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                      <circle
                        cx="0"
                        cy="8"
                        r="11"
                        fill="rgba(255, 255, 255, 0.85)"
                        stroke="#D8C8BF"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                      />
                      <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="500"
                        fill="#A0938D"
                        className="group-hover:fill-[#B66F72] transition-colors"
                      >
                        + Optional Accent Charm (2/{maxCharmsAllowed})
                      </text>
                    </g>
                  )}

                  {charms.length === 2 && maxCharmsAllowed > 2 && (
                    <g
                      transform={`translate(${CENTER_X - 44}, ${CENTER_Y + WIRE_RADIUS + 10})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCharmClick();
                      }}
                      className="cursor-pointer group"
                    >
                      <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                      <circle
                        cx="0"
                        cy="8"
                        r="11"
                        fill="rgba(255, 255, 255, 0.85)"
                        stroke="#D8C8BF"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                      />
                      <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="500"
                        fill="#A0938D"
                        className="group-hover:fill-[#B66F72] transition-colors"
                      >
                        + Optional Accent Charm (3/{maxCharmsAllowed})
                      </text>
                    </g>
                  )}
                </>
              ) : (
                <>
                  {/* Double Extension: 2 Admin Charm Slots (A & B) */}
                  {charms.length === 0 && (
                    <>
                      <g
                        transform={`translate(${resolvedHardware.charmSlotA.x}, ${resolvedHardware.charmSlotA.y})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCharmClick();
                        }}
                        className="cursor-pointer group"
                      >
                        <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                        <circle
                          cx="0"
                          cy="8"
                          r="11"
                          fill="rgba(255, 255, 255, 0.85)"
                          stroke="#D8C8BF"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                          className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                        />
                        <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                        <text
                          x="0"
                          y="24"
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="500"
                          fill="#A0938D"
                          className="group-hover:fill-[#B66F72] transition-colors"
                        >
                          + Charm (Endpoint A)
                        </text>
                      </g>
                      <g
                        transform={`translate(${resolvedHardware.charmSlotB.x}, ${resolvedHardware.charmSlotB.y})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCharmClick();
                        }}
                        className="cursor-pointer group"
                      >
                        <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                        <circle
                          cx="0"
                          cy="8"
                          r="11"
                          fill="rgba(255, 255, 255, 0.85)"
                          stroke="#D8C8BF"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                          className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                        />
                        <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                        <text
                          x="0"
                          y="24"
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="500"
                          fill="#A0938D"
                          className="group-hover:fill-[#B66F72] transition-colors"
                        >
                          + Charm (Endpoint B)
                        </text>
                      </g>
                    </>
                  )}

                  {charms.length === 1 && (
                    <g
                      transform={`translate(${resolvedHardware.charmSlotB.x}, ${resolvedHardware.charmSlotB.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCharmClick();
                      }}
                      className="cursor-pointer group"
                    >
                      <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                      <circle
                        cx="0"
                        cy="8"
                        r="11"
                        fill="rgba(255, 255, 255, 0.85)"
                        stroke="#D8C8BF"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                      />
                      <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="500"
                        fill="#A0938D"
                        className="group-hover:fill-[#B66F72] transition-colors"
                      >
                        + Charm (Endpoint B, 2/{maxCharmsAllowed})
                      </text>
                    </g>
                  )}

                  {charms.length === 2 && maxCharmsAllowed > 2 && (
                    <g
                      transform={`translate(${CENTER_X}, ${CENTER_Y + WIRE_RADIUS + 10})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCharmClick();
                      }}
                      className="cursor-pointer group"
                    >
                      <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                      <circle
                        cx="0"
                        cy="8"
                        r="11"
                        fill="rgba(255, 255, 255, 0.85)"
                        stroke="#D8C8BF"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                      />
                      <Sparkles className="w-3 h-3 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-6" y="2" />
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="500"
                        fill="#A0938D"
                        className="group-hover:fill-[#B66F72] transition-colors"
                      >
                        + Accent Charm (3/{maxCharmsAllowed})
                      </text>
                    </g>
                  )}
                </>
              )}
            </>
          )}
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
