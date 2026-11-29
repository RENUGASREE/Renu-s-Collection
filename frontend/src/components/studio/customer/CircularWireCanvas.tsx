import React, { useMemo } from "react";
import type { PublicVariant, PublicMaterial } from "@/lib/studio/studioApi";
import { getVariantColorHex } from "@/lib/studio/customerMaterials";
import { ZoomIn, ZoomOut, Maximize2, Sparkles, Trash2 } from "lucide-react";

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
  materialId: string;
  variantSku: string;
  name: string;
  color?: string;
  finish?: string;
  price: number;
}

export interface CircularWireCanvasProps {
  slots: CustomerBeadSlot[];
  charm: CustomerCharmSelection | null;
  metalFinish: "silver" | "gold";
  closureConfig: "double_chain" | "single_chain";
  focusedSlotIndex: number | null;
  onSlotClick: (index: number) => void;
  onCharmClick: () => void;
  onRemoveSlotBead?: (index: number) => void;
  onRemoveCharm?: () => void;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
}

const TOTAL_BEAD_SLOTS = 18;
const CENTER_X = 250;
const CENTER_Y = 232;
const WIRE_RADIUS = 152;

export const CircularWireCanvas: React.FC<CircularWireCanvasProps> = ({
  slots,
  charm,
  metalFinish,
  closureConfig,
  focusedSlotIndex,
  onSlotClick,
  onCharmClick,
  onRemoveSlotBead,
  onRemoveCharm,
  zoomLevel,
  setZoomLevel,
}) => {
  // Precompute polar positions for all 18 bead slots along the Memory Wire circular arc
  // Memory Wire arc sweeps clockwise from Endpoint A (bottom-left, ~114 deg) to Endpoint B (bottom-right, ~66 deg)
  const slotPositions = useMemo(() => {
    const startDeg = 120; // Just clockwise from Endpoint A
    const totalSpan = 300; // Clockwise arc span leaving bottom opening
    const step = totalSpan / (TOTAL_BEAD_SLOTS - 1);

    return Array.from({ length: TOTAL_BEAD_SLOTS }, (_, i) => {
      const angleDeg = (startDeg + i * step) % 360;
      const angleRad = (angleDeg * Math.PI) / 180;
      const x = CENTER_X + WIRE_RADIUS * Math.cos(angleRad);
      const y = CENTER_Y + WIRE_RADIUS * Math.sin(angleRad);
      return { index: i, angleDeg, x, y };
    });
  }, []);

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

  // Render parametric chain for closures
  const renderChain = (startX: number, startY: number, lengthMm: number, curvature: number) => {
    const p0 = { x: startX, y: startY };
    const hangLen = Math.max(28, lengthMm * 1.15);
    const p2 = { x: startX + curvature * 0.4, y: startY + hangLen };
    const p1 = { x: (p0.x + p2.x) / 2 + curvature * 0.4, y: (p0.y + p2.y) / 2 + 10 };

    const linkCount = 7;
    const links = [];
    for (let i = 0; i <= linkCount; i++) {
      const t = i / linkCount;
      const lx = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
      const ly = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
      const isAlt = i % 2 === 0;

      links.push(
        <ellipse
          key={`chain-${i}`}
          cx={lx}
          cy={ly}
          rx={isAlt ? 3.2 : 1.8}
          ry={isAlt ? 5.2 : 3.8}
          fill="none"
          stroke={metalPalette.chainLink}
          strokeWidth="1.4"
        />
      );
    }

    return (
      <g>
        <path
          d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`}
          fill="none"
          stroke={metalPalette.chainLine}
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {links}
      </g>
    );
  };

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center select-none">
      {/* Studio Radial Vignette Background */}
      <div className="w-full max-w-[540px] aspect-square rounded-3xl bg-gradient-to-b from-[#FCFBF9] to-[#F5EFEB] dark:from-[#1E1917] dark:to-[#161211] border border-[#E8DFD8] dark:border-border shadow-md relative overflow-hidden flex items-center justify-center p-4">
        {/* Soft studio floor shadow underneath the bracelet */}
        <div
          className="absolute w-[360px] h-[360px] rounded-full pointer-events-none opacity-40 blur-2xl"
          style={{
            background:
              "radial-gradient(circle, rgba(140, 120, 110, 0.25) 0%, rgba(0, 0, 0, 0) 70%)",
            transform: "translateY(20px)",
          }}
        />

        {/* SVG Bracelet Viewport */}
        <svg
          viewBox="0 0 500 500"
          className="w-full h-full max-w-[500px] max-h-[500px] transition-transform duration-200 ease-out"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          <defs>
            {/* Metallic wire linear gradient */}
            <linearGradient id={`wire-grad-${metalFinish}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={metalPalette.wireGradStart} />
              <stop offset="35%" stopColor={metalPalette.wireGradMid} />
              <stop offset="70%" stopColor={metalPalette.wireGradEnd} />
              <stop offset="100%" stopColor={metalPalette.wireGradStart} />
            </linearGradient>

            {/* Specular bead highlight */}
            <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* 1. BASE MEMORY WIRE STRAND */}
          <g>
            {/* Ambient drop shadow */}
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke="rgba(0, 0, 0, 0.15)"
              strokeWidth="5"
              strokeLinecap="round"
              transform="translate(0, 3)"
            />
            {/* Dark core */}
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={metalPalette.wireShadow}
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Metallic stroke */}
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={`url(#wire-grad-${metalFinish})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            {/* Top highlight sheen */}
            <path
              d="M 185 386 A 155 155 0 1 1 315 386"
              fill="none"
              stroke={metalPalette.highlight}
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.8"
            />
          </g>

          {/* 2. WIRE ENDPOINT LOOPS (Downward Facing Eyelets) */}
          {/* Endpoint A (185, 396) */}
          <g transform="translate(185, 396)">
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={metalPalette.wireShadow} strokeWidth="3" />
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={`url(#wire-grad-${metalFinish})`} strokeWidth="2.2" />
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={metalPalette.highlight} strokeWidth="0.8" opacity="0.9" />
          </g>

          {/* Endpoint B (315, 396) */}
          <g transform="translate(315, 396)">
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={metalPalette.wireShadow} strokeWidth="3" />
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={`url(#wire-grad-${metalFinish})`} strokeWidth="2.2" />
            <circle cx="0" cy="0" r="6.5" fill="none" stroke={metalPalette.highlight} strokeWidth="0.8" opacity="0.9" />
          </g>

          {/* 3. CLOSURE HARDWARE AT ENDPOINTS */}
          {/* Left Endpoint A: Jump Ring + 30mm Extension Chain */}
          <g>
            {/* Jump Ring A */}
            <ellipse cx="185" cy="406" rx="4" ry="4" fill="none" stroke={metalPalette.stroke} strokeWidth="2" />
            {/* Extension Chain Left */}
            {renderChain(185, 412, 32, -12)}
          </g>

          {/* Right Endpoint B: Based on closureConfig */}
          {closureConfig === "double_chain" ? (
            <g>
              {/* Jump Ring B */}
              <ellipse cx="315" cy="406" rx="4" ry="4" fill="none" stroke={metalPalette.stroke} strokeWidth="2" />
              {/* Extension Chain Right */}
              {renderChain(315, 412, 32, 12)}
              {/* Lobster Clasp connected to chain bottom */}
              <g transform="translate(322, 452) rotate(15)">
                <path
                  d="M -4 5 C -6 2, -6 -3, 3 -5 C 7 -2, 7 3, 5 5 C 3 7, -2 7, -4 5 Z"
                  fill={metalPalette.hardwareFill}
                  stroke={metalPalette.hardwareStroke}
                  strokeWidth="1.2"
                />
                <circle cx="-1" cy="4" r="1.5" fill="#FFFFFF" opacity="0.8" />
              </g>
            </g>
          ) : (
            <g>
              {/* Single Chain: Direct Jump Ring + Lobster Clasp at Endpoint B */}
              <ellipse cx="315" cy="406" rx="4" ry="4" fill="none" stroke={metalPalette.stroke} strokeWidth="2" />
              <g transform="translate(315, 418) rotate(10)">
                <path
                  d="M -4 5 C -6 2, -6 -3, 3 -5 C 7 -2, 7 3, 5 5 C 3 7, -2 7, -4 5 Z"
                  fill={metalPalette.hardwareFill}
                  stroke={metalPalette.hardwareStroke}
                  strokeWidth="1.2"
                />
                <circle cx="-1" cy="4" r="1.5" fill="#FFFFFF" opacity="0.8" />
              </g>
            </g>
          )}

          {/* 4. BEAD SPACERS (Delicate metallic rings sitting on wire) */}
          {slotPositions.map((pos, idx) => {
            if (idx === TOTAL_BEAD_SLOTS - 1) return null;
            const nextPos = slotPositions[idx + 1];
            const midX = (pos.x + nextPos.x) / 2;
            const midY = (pos.y + nextPos.y) / 2;
            return (
              <circle
                key={`spacer-${idx}`}
                cx={midX}
                cy={midY}
                r="3"
                fill={metalPalette.stroke}
                stroke={metalPalette.highlight}
                strokeWidth="0.8"
                opacity="0.8"
              />
            );
          })}

          {/* 5. 18 BEAD SLOTS (Empty or Filled) */}
          {slotPositions.map((pos) => {
            const slot = slots.find((s) => s.index === pos.index);
            const isFilled = Boolean(slot && slot.variantSku);
            const isFocused = focusedSlotIndex === pos.index;
            const colorHex = slot?.colorHex || getVariantColorHex(slot?.color, slot?.finish);

            return (
              <g
                key={`slot-${pos.index}`}
                transform={`translate(${pos.x}, ${pos.y})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSlotClick(pos.index);
                }}
                className="cursor-pointer group"
              >
                {/* Focused Slot Halo Ring */}
                {isFocused && (
                  <circle
                    cx="0"
                    cy="0"
                    r="19"
                    fill="none"
                    stroke="#B66F72"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    className="animate-spin-slow origin-center"
                  />
                )}

                {/* Empty Slot Placeholder */}
                {!isFilled && (
                  <g>
                    <circle
                      cx="0"
                      cy="0"
                      r="12"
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
                      fontSize="9"
                      fontWeight="bold"
                      fill="#A0938D"
                      className="group-hover:fill-[#B66F72] select-none"
                    >
                      {pos.index + 1}
                    </text>
                  </g>
                )}

                {/* Filled Photorealistic Gemstone Bead */}
                {isFilled && (
                  <g>
                    {/* Bead Drop Shadow */}
                    <ellipse cx="1" cy="4" rx="12" ry="10" fill="rgba(0, 0, 0, 0.22)" filter="url(#soft-glow)" />

                    {/* Bead Radial Gradient Definition */}
                    <defs>
                      <radialGradient id={`bead-grad-${pos.index}`} cx="35%" cy="35%" r="65%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                        <stop offset="25%" stopColor={colorHex} />
                        <stop offset="85%" stopColor={adjustColorBrightness(colorHex, -35)} />
                        <stop offset="100%" stopColor={adjustColorBrightness(colorHex, -55)} />
                      </radialGradient>
                    </defs>

                    {/* Spherical Bead Body */}
                    <circle
                      cx="0"
                      cy="0"
                      r="13"
                      fill={`url(#bead-grad-${pos.index})`}
                      stroke="rgba(255, 255, 255, 0.4)"
                      strokeWidth="0.8"
                    />

                    {/* Crackle glass veining texture if Crackle bead */}
                    {slot?.isCrackle && (
                      <g opacity="0.4" stroke="#FFFFFF" strokeWidth="0.75" fill="none">
                        <path d="M -5 -6 L 0 0 L -3 6 M 0 0 L 6 -2 L 8 4 M 2 -7 L 0 0" />
                      </g>
                    )}

                    {/* Specular Key Light Reflection */}
                    <ellipse cx="-4" cy="-4" rx="3.5" ry="2" fill="#FFFFFF" opacity="0.85" />
                    {/* Rim Ambient Highlight */}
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

          {/* 6. CHARM BAIL & CHARM AT BOTTOM CENTER (Around wire opening or hanging bail) */}
          <g
            transform={`translate(${CENTER_X}, ${CENTER_Y + WIRE_RADIUS + 10})`}
            onClick={(e) => {
              e.stopPropagation();
              onCharmClick();
            }}
            className="cursor-pointer group"
          >
            {charm ? (
              <g>
                {/* Metallic Bail Ring connecting to wire */}
                <ellipse cx="0" cy="-6" rx="5" ry="6" fill="none" stroke={metalPalette.stroke} strokeWidth="2.2" />
                {/* Drop shadow */}
                <ellipse cx="1" cy="18" rx="14" ry="6" fill="rgba(0, 0, 0, 0.2)" filter="url(#soft-glow)" />

                {/* Artisan Motif: Crescent Moon / Star Motif */}
                <g transform="translate(0, 10)">
                  {/* Crescent Moon Silhouette with Gold/Silver metallic shading */}
                  <path
                    d="M 0 -12 C 7 -12, 12 -7, 12 0 C 12 7, 7 12, 0 12 C 5 9, 7 5, 7 0 C 7 -5, 5 -9, 0 -12 Z"
                    fill={metalPalette.hardwareFill}
                    stroke={metalPalette.hardwareStroke}
                    strokeWidth="1.2"
                  />
                  {/* Embedded pavé crystal highlights on charm */}
                  <circle cx="5" cy="-4" r="1" fill="#FFFFFF" />
                  <circle cx="7" cy="0" r="1" fill="#FFFFFF" />
                  <circle cx="5" cy="4" r="1" fill="#FFFFFF" />
                </g>

                {/* Charm Name Tag on Hover */}
                <text
                  x="0"
                  y="32"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#756861"
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-white px-1"
                >
                  {charm.name}
                </text>
              </g>
            ) : (
              <g>
                {/* Subtle Charm Attachment Invitation */}
                <ellipse cx="0" cy="-6" rx="4" ry="5" fill="none" stroke="#D8C8BF" strokeWidth="1.5" strokeDasharray="2 2" />
                <circle
                  cx="0"
                  cy="10"
                  r="12"
                  fill="rgba(255, 255, 255, 0.8)"
                  stroke="#D8C8BF"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  className="group-hover:stroke-[#B66F72] group-hover:fill-white transition-colors"
                />
                <Sparkles className="w-3.5 h-3.5 text-[#A0938D] group-hover:text-[#B66F72] transition-colors" x="-7" y="3" />
                <text
                  x="0"
                  y="28"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="500"
                  fill="#A0938D"
                  className="group-hover:fill-[#B66F72] transition-colors"
                >
                  + Add Charm
                </text>
              </g>
            )}
          </g>
        </svg>

        {/* Floating Viewport Controls (Zoom - 100% + Recenter) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white/90 dark:bg-card/90 backdrop-blur-md px-3 py-1.5 rounded-full border border-[#E8DFD8] dark:border-border shadow-sm flex items-center gap-2 text-xs text-[#756861]">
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
