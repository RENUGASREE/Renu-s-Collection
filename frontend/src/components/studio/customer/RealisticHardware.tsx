import React from "react";

export interface HardwareTheme {
  bodyGradId: string;
  strokeGradId: string;
  highlightGradId: string;
  shadowColor: string;
  baseColor: string;
  highlightColor: string;
  darkColor: string;
}

export const HARDWARE_THEMES: Record<"silver" | "gold", HardwareTheme> = {
  gold: {
    bodyGradId: "hardware-gold-body",
    strokeGradId: "hardware-gold-stroke",
    highlightGradId: "hardware-gold-highlight",
    shadowColor: "rgba(70, 48, 12, 0.45)",
    baseColor: "#E2BA56",
    highlightColor: "#FFF6D6",
    darkColor: "#845F1B",
  },
  silver: {
    bodyGradId: "hardware-silver-body",
    strokeGradId: "hardware-silver-stroke",
    highlightGradId: "hardware-silver-highlight",
    shadowColor: "rgba(25, 30, 40, 0.4)",
    baseColor: "#D6DCE5",
    highlightColor: "#FFFFFF",
    darkColor: "#5E6774",
  },
};

/**
 * Reusable SVG Defs defining realistic metallic shaders and gradients
 * for both Silver (Platinum/Chrome) and Gold (18k Warm Gold).
 */
export const RealisticHardwareDefs: React.FC = () => {
  return (
    <defs>
      {/* 1. GOLD GRADIENTS */}
      {/* Volumetric body gradient with metallic specularity */}
      <linearGradient id="hardware-gold-body" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#C59B3F" />
        <stop offset="22%" stopColor="#F9E8A2" />
        <stop offset="45%" stopColor="#E5BE5E" />
        <stop offset="70%" stopColor="#FFF2C8" />
        <stop offset="88%" stopColor="#C89D3E" />
        <stop offset="100%" stopColor="#8C6618" />
      </linearGradient>

      {/* Gold linear stroke gradient */}
      <linearGradient id="hardware-gold-stroke" x1="0%" y1="0%" x2="100%" y2="80%">
        <stop offset="0%" stopColor="#966F22" />
        <stop offset="40%" stopColor="#FFF1B8" />
        <stop offset="75%" stopColor="#B3892F" />
        <stop offset="100%" stopColor="#67470E" />
      </linearGradient>

      {/* Gold radial highlight for rounded rings and beads */}
      <radialGradient id="hardware-gold-radial" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="30%" stopColor="#FFF4CD" />
        <stop offset="65%" stopColor="#E5BD58" />
        <stop offset="85%" stopColor="#B2872A" />
        <stop offset="100%" stopColor="#6C4D11" />
      </radialGradient>

      {/* 2. SILVER GRADIENTS */}
      {/* Volumetric silver body gradient with bright specular peaks */}
      <linearGradient id="hardware-silver-body" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#9CA5B4" />
        <stop offset="25%" stopColor="#FFFFFF" />
        <stop offset="48%" stopColor="#CBD3DE" />
        <stop offset="72%" stopColor="#FFFFFF" />
        <stop offset="88%" stopColor="#A8B2C0" />
        <stop offset="100%" stopColor="#5E6776" />
      </linearGradient>

      {/* Silver linear stroke gradient */}
      <linearGradient id="hardware-silver-stroke" x1="0%" y1="0%" x2="100%" y2="80%">
        <stop offset="0%" stopColor="#646D7D" />
        <stop offset="40%" stopColor="#FFFFFF" />
        <stop offset="75%" stopColor="#9AA3B2" />
        <stop offset="100%" stopColor="#434954" />
      </linearGradient>

      {/* Silver radial highlight */}
      <radialGradient id="hardware-silver-radial" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="35%" stopColor="#EFF2F6" />
        <stop offset="65%" stopColor="#CBD3DF" />
        <stop offset="85%" stopColor="#8C97A8" />
        <stop offset="100%" stopColor="#4F5765" />
      </radialGradient>

      {/* 3. CHAIN LINK GRADIENTS (Angled for elliptical loops) */}
      <linearGradient id="chain-link-gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFF3C4" />
        <stop offset="35%" stopColor="#D9AC46" />
        <stop offset="70%" stopColor="#8C6618" />
        <stop offset="100%" stopColor="#F9E8A2" />
      </linearGradient>

      <linearGradient id="chain-link-silver" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="35%" stopColor="#B4BDCB" />
        <stop offset="70%" stopColor="#646E7E" />
        <stop offset="100%" stopColor="#E2E7EE" />
      </linearGradient>

      {/* Drop shadow filter for hardware depth */}
      <filter id="hardware-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0.8" dy="1.4" stdDeviation="1" floodColor="#1A1510" floodOpacity="0.28" />
      </filter>
    </defs>
  );
};

// ---------------------------------------------------------------------------
// 1. REALISTIC JUMP RING
// ---------------------------------------------------------------------------
export interface JumpRingProps {
  x: number;
  y: number;
  outerRadius?: number; // Default: ~6px (~4mm proportion)
  innerRadius?: number; // Default: ~3.8px (wire gauge ~2.2px)
  finish: "silver" | "gold";
  rotation?: number; // Angle in degrees
  hasSeam?: boolean; // Real jewelry slit/cut seam
  className?: string;
}

/**
 * Realistic Jump Ring component.
 * Features an authentic closed donut geometry with visible inner aperture,
 * subtle jeweler's cut seam, specular light catch, and 3D metallic volume.
 */
export const RealisticJumpRing: React.FC<JumpRingProps> = ({
  x,
  y,
  outerRadius = 6.2,
  innerRadius = 3.8,
  finish,
  rotation = 0,
  hasSeam = true,
  className = "",
}) => {
  const theme = HARDWARE_THEMES[finish];
  const radialGrad = finish === "gold" ? "url(#hardware-gold-radial)" : "url(#hardware-silver-radial)";
  const strokeGrad = finish === "gold" ? "url(#hardware-gold-stroke)" : "url(#hardware-silver-stroke)";

  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${rotation})`}
      className={className}
      filter="url(#hardware-shadow)"
    >
      {/* Main Ring Body (Toroid: Outer circle with Inner cutout using EvenOdd rule) */}
      <path
        d={`
          M 0, -${outerRadius}
          A ${outerRadius}, ${outerRadius} 0 1, 0 0, ${outerRadius}
          A ${outerRadius}, ${outerRadius} 0 1, 0 0, -${outerRadius}
          Z
          M 0, -${innerRadius}
          A ${innerRadius}, ${innerRadius} 0 1, 1 0, ${innerRadius}
          A ${innerRadius}, ${innerRadius} 0 1, 1 0, -${innerRadius}
          Z
        `}
        fillRule="evenodd"
        fill={radialGrad}
        stroke={strokeGrad}
        strokeWidth="0.6"
      />

      {/* Top Specular Arc Highlight */}
      <path
        d={`
          M -${outerRadius * 0.7}, -${outerRadius * 0.7}
          A ${outerRadius * 0.88}, ${outerRadius * 0.88} 0 0, 1 ${outerRadius * 0.7}, -${outerRadius * 0.7}
        `}
        fill="none"
        stroke={theme.highlightColor}
        strokeWidth="0.75"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* Inner Rim Light reflection */}
      <path
        d={`
          M -${innerRadius * 0.6}, ${innerRadius * 0.6}
          A ${innerRadius * 1.05}, ${innerRadius * 1.05} 0 0, 0 ${innerRadius * 0.6}, ${innerRadius * 0.6}
        `}
        fill="none"
        stroke={theme.highlightColor}
        strokeWidth="0.5"
        strokeLinecap="round"
        opacity="0.65"
      />

      {/* Jeweler's Cut Seam (the microscopic slit where the jump ring opens/closes) */}
      {hasSeam && (
        <g transform="rotate(45)">
          {/* Dark seam slit */}
          <line
            x1={innerRadius - 0.2}
            y1="0"
            x2={outerRadius + 0.3}
            y2="0"
            stroke={theme.darkColor}
            strokeWidth="0.8"
            strokeLinecap="butt"
            opacity="0.85"
          />
          {/* Bright catch edge on one side of the cut */}
          <line
            x1={innerRadius}
            y1="-0.6"
            x2={outerRadius}
            y2="-0.6"
            stroke={theme.highlightColor}
            strokeWidth="0.4"
            opacity="0.8"
          />
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------------------
// 2. REALISTIC LOBSTER CLASP
// ---------------------------------------------------------------------------
export interface LobsterClaspProps {
  x: number;
  y: number;
  finish: "silver" | "gold";
  scale?: number; // Default 1.0 (~12-14px length)
  rotation?: number; // Angle in degrees
  className?: string;
}

/**
 * Realistic Lobster Claw Clasp component.
 * Includes:
 * 1. Contoured ergonomic casing body.
 * 2. Curved hooked beak/jaw.
 * 3. Opening thumb trigger/lever extending from the side with grip notches.
 * 4. Attachment swivel/loop at the base to link to chains/jump rings.
 * 5. Mechanical spring seam line and specular chrome/gold reflections.
 */
export const RealisticLobsterClasp: React.FC<LobsterClaspProps> = ({
  x,
  y,
  finish,
  scale = 1.0,
  rotation = 0,
  className = "",
}) => {
  const theme = HARDWARE_THEMES[finish];
  const bodyGrad = `url(#${theme.bodyGradId})`;
  const strokeGrad = `url(#${theme.strokeGradId})`;

  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${rotation}) scale(${scale})`}
      className={className}
      filter="url(#hardware-shadow)"
    >
      {/* A. Bottom Attachment Loop (Ring connecting to chain/wire) */}
      <g transform="translate(0, 11)">
        {/* Outer Loop */}
        <ellipse
          cx="0"
          cy="0"
          rx="3.2"
          ry="3.2"
          fill="none"
          stroke={bodyGrad}
          strokeWidth="1.8"
        />
        <ellipse
          cx="0"
          cy="0"
          rx="3.2"
          ry="3.2"
          fill="none"
          stroke={strokeGrad}
          strokeWidth="0.5"
        />
        <ellipse
          cx="0"
          cy="0.8"
          rx="2.6"
          ry="1.8"
          fill="none"
          stroke={theme.highlightColor}
          strokeWidth="0.5"
          opacity="0.75"
        />
      </g>

      {/* B. Swivel Collar (where bottom ring meets the clasp body) */}
      <rect
        x="-3"
        y="8.2"
        width="6"
        height="2.2"
        rx="1"
        fill={bodyGrad}
        stroke={theme.darkColor}
        strokeWidth="0.5"
      />
      <line
        x1="-2.5"
        y1="9.1"
        x2="2.5"
        y2="9.1"
        stroke={theme.highlightColor}
        strokeWidth="0.5"
        opacity="0.8"
      />

      {/* C. Clasp Main Body & Hooked Claw Beak */}
      {/*
        Clasp silhouette:
        Starts at swivel neck (0, 8.2), swells out along the smooth outer body spine to the left,
        curves up and over the top beak (-2, -8 -> 4, -9), hooks sharply back inward and down
        forming the claw opening, then meets the spring-gate seam.
      */}
      <path
        d={`
          M -1.8, 8.2
          C -4.2, 5.5, -5.8, 1.2, -5.6, -3.2
          C -5.4, -7.5, -3.0, -10.8, 0.5, -11.2
          C 3.8, -11.5, 6.2, -9.2, 6.0, -6.5
          C 5.8, -4.5, 4.2, -3.5, 2.5, -3.8
          C 1.5, -4.0, 1.8, -5.5, 2.8, -5.5
          C 3.6, -5.5, 4.2, -6.8, 3.8, -8.0
          C 3.2, -9.5, 0.8, -9.8, -1.2, -8.2
          C -3.2, -6.4, -3.5, -2.5, -2.5, 2.2
          C -1.8, 5.2, 1.2, 5.8, 1.8, 8.2
          Z
        `}
        fill={bodyGrad}
        stroke={strokeGrad}
        strokeWidth="0.7"
        strokeLinejoin="round"
      />

      {/* D. Retractable Spring Trigger Lever (Thumb latch) */}
      <g>
        {/* Lever tab protruding outward from body */}
        <path
          d={`
            M 1.5, -1.0
            L 4.6, -0.6
            C 5.5, -0.5, 5.8, 1.4, 4.8, 1.8
            L 1.2, 2.5
            Z
          `}
          fill={bodyGrad}
          stroke={theme.darkColor}
          strokeWidth="0.5"
        />
        {/* Grip ridges on the lever tab */}
        <line x1="3.2" y1="-0.2" x2="3.0" y2="1.8" stroke={theme.highlightColor} strokeWidth="0.45" />
        <line x1="4.2" y1="0.1" x2="4.0" y2="1.5" stroke={theme.highlightColor} strokeWidth="0.45" />
      </g>

      {/* E. Mechanical Spring Gate Seam (Separates moving arm from fixed claw) */}
      <path
        d="M 1.6, -3.8 C 1.2, -0.8, 0.6, 2.2, 0.4, 5.2"
        fill="none"
        stroke={theme.darkColor}
        strokeWidth="0.6"
        strokeLinecap="round"
      />

      {/* F. Specular Metallic Highlights */}
      {/* Outer spine highlight curve */}
      <path
        d="M -4.5, 5.5 C -5.0, 1.5, -4.6, -4.5, -2.2, -8.5 C -0.8, -10.0, 1.5, -10.5, 3.5, -9.5"
        fill="none"
        stroke={theme.highlightColor}
        strokeWidth="0.75"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Claw beak tip highlight */}
      <circle cx="4.8" cy="-6.2" r="0.6" fill={theme.highlightColor} opacity="0.9" />
    </g>
  );
};

// ---------------------------------------------------------------------------
// 3. REALISTIC EXTENSION CHAIN
// ---------------------------------------------------------------------------
export interface ExtensionChainProps {
  startX: number;
  startY: number;
  finish: "silver" | "gold";
  curveDirection?: "left" | "right";
  lengthMm?: number; // Standard 30mm jewelry extension chain
  className?: string;
  endWithClasp?: boolean; // Fasten a lobster clasp at the end of the chain
  hasEndCharm?: boolean; // Charm attached at terminal link via jump ring
}

/**
 * Realistic Extension Chain component.
 * Renders individual linked oval curb/cable loops that visibly interlock.
 * Follows an authentic catenary hanging curve and ends with a classic jewelry
 * droplet tag / pull charm.
 */
export const RealisticExtensionChain: React.FC<ExtensionChainProps> = ({
  startX,
  startY,
  finish,
  curveDirection = "left",
  lengthMm = 30,
  className = "",
  endWithClasp = false,
  hasEndCharm = false,
}) => {
  const theme = HARDWARE_THEMES[finish];
  const chainGrad = finish === "gold" ? "url(#chain-link-gold)" : "url(#chain-link-silver)";
  const strokeGrad = `url(#${theme.strokeGradId})`;

  // Calculate 10-12 discrete interlocking link coordinates along a natural hanging gravity curve
  const curveSign = curveDirection === "left" ? -1 : 1;
  const totalHangPx = Math.max(68, lengthMm * 2.3); // ~70px visual length for 30mm scale

  // Control points for a graceful gravity catenary curve
  const p0 = { x: startX, y: startY };
  const p2 = { x: startX + curveSign * 16, y: startY + totalHangPx };
  const p1 = { x: startX + curveSign * 24, y: startY + totalHangPx * 0.48 };

  const linkCount = 9;
  const links = [];

  for (let i = 0; i < linkCount; i++) {
    const t = (i + 0.5) / linkCount;
    // Quadratic Bezier interpolation
    const lx = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
    const ly = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;

    // Approximate tangent angle for realistic chain link orientation
    const dt = 0.05;
    const tNext = Math.min(1, t + dt);
    const nx = (1 - tNext) * (1 - tNext) * p0.x + 2 * (1 - tNext) * tNext * p1.x + tNext * tNext * p2.x;
    const ny = (1 - tNext) * (1 - tNext) * p0.y + 2 * (1 - tNext) * tNext * p1.y + tNext * tNext * p2.y;
    const angleRad = Math.atan2(ny - ly, nx - lx);
    const angleDeg = (angleRad * 180) / Math.PI;

    // Alternate links: Even = frontal broad view (rx 3.5, ry 5.2), Odd = angled profile view (rx 1.8, ry 5.4)
    const isFrontal = i % 2 === 0;

    links.push(
      <g
        key={`chain-link-${i}`}
        transform={`translate(${lx}, ${ly}) rotate(${angleDeg + 90})`}
        filter="url(#hardware-shadow)"
      >
        {isFrontal ? (
          // Frontal Broad Oval Link
          <g>
            {/* Outer Oval */}
            <path
              d="
                M 0, -5.2
                A 3.6, 5.2 0 1, 0 0, 5.2
                A 3.6, 5.2 0 1, 0 0, -5.2
                Z
                M 0, -3.2
                A 1.8, 3.2 0 1, 1 0, 3.2
                A 1.8, 3.2 0 1, 1 0, -3.2
                Z
              "
              fillRule="evenodd"
              fill={chainGrad}
              stroke={strokeGrad}
              strokeWidth="0.45"
            />
            {/* Specular link catch */}
            <path
              d="M -2.4, -3.5 A 3.2, 4.6 0 0, 1 2.2, -3.8"
              fill="none"
              stroke={theme.highlightColor}
              strokeWidth="0.65"
              strokeLinecap="round"
              opacity="0.85"
            />
          </g>
        ) : (
          // Angled Interlocking Profile Link
          <g>
            <ellipse
              cx="0"
              cy="0"
              rx="1.9"
              ry="5.4"
              fill="none"
              stroke={chainGrad}
              strokeWidth="1.6"
            />
            <ellipse
              cx="0"
              cy="0"
              rx="1.9"
              ry="5.4"
              fill="none"
              stroke={strokeGrad}
              strokeWidth="0.4"
            />
            {/* Side reflection */}
            <line
              x1="-0.8"
              y1="-3.5"
              x2="-0.8"
              y2="3.5"
              stroke={theme.highlightColor}
              strokeWidth="0.5"
              opacity="0.8"
            />
          </g>
        )}
      </g>
    );
  }

  // Terminal component at the bottom of the 30mm chain
  const endX = p2.x;
  const endY = p2.y;

  return (
    <g className={className}>
      {/* Background connecting guide shadow for chain continuity */}
      <path
        d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`}
        fill="none"
        stroke={theme.shadowColor}
        strokeWidth="1.8"
        opacity="0.3"
      />

      {/* Render all interlocking links */}
      {links}

      {/* Chain Terminal: If endWithClasp, attach lobster clasp; if hasEndCharm, attach jump ring connector; otherwise teardrop pull */}
      {endWithClasp ? (
        <RealisticLobsterClasp
          x={endX + curveSign * 2}
          y={endY + 6}
          finish={finish}
          scale={0.95}
          rotation={curveDirection === "left" ? -15 : 20}
        />
      ) : hasEndCharm ? (
        // Jump ring connector at chain terminal for charm attachment
        <g transform={`translate(${endX}, ${endY + 2})`} filter="url(#hardware-shadow)">
          {/* Small connecting link ring */}
          <ellipse
            cx="0"
            cy="0"
            rx="3.5"
            ry="3.5"
            fill="none"
            stroke={chainGrad}
            strokeWidth="1.6"
          />
          <ellipse
            cx="0"
            cy="0"
            rx="3.5"
            ry="3.5"
            fill="none"
            stroke={strokeGrad}
            strokeWidth="0.4"
          />
          {/* Specular highlight */}
          <path
            d={`M -2.5, -2.5 A 3.2, 3.2 0 0, 1 2.5, -2.5`}
            fill="none"
            stroke={theme.highlightColor}
            strokeWidth="0.6"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>
      ) : (
        // Authentic Pear/Teardrop Extension Pull Tag
        <g transform={`translate(${endX}, ${endY + 4})`} filter="url(#hardware-shadow)">
          {/* Small connecting link ring */}
          <ellipse
            cx="0"
            cy="-1.5"
            rx="2.0"
            ry="2.5"
            fill="none"
            stroke={chainGrad}
            strokeWidth="1.2"
          />
          {/* Teardrop droplet */}
          <path
            d="
              M 0, 0
              C -2.4, 3.2, -3.2, 6.2, 0, 9.5
              C 3.2, 6.2, 2.4, 3.2, 0, 0
              Z
            "
            fill={`url(#${theme.bodyGradId})`}
            stroke={strokeGrad}
            strokeWidth="0.5"
          />
          {/* Specular highlight */}
          <circle cx="-0.8" cy="5.2" r="0.75" fill={theme.highlightColor} opacity="0.9" />
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------------------
// 4. REALISTIC CHARM CONNECTOR BAIL
// ---------------------------------------------------------------------------
export interface CharmConnectorBailProps {
  wireX: number;
  wireY: number;
  charmX: number;
  charmY: number;
  finish: "silver" | "gold";
  isTiered?: boolean;
  className?: string;
}

/**
 * Realistic Charm Bail component.
 * Bridges the bracelet Memory Wire to the hanging charm.
 * Features:
 * - Tubular slider bail around the Memory Wire with metallic fluting/pavé accents.
 * - Suspension loop.
 * - 4mm closed jump ring connecting the bail to the charm's top loop.
 */
export const RealisticCharmConnectorBail: React.FC<CharmConnectorBailProps> = ({
  wireX,
  wireY,
  charmX,
  charmY,
  finish,
  isTiered = false,
  className = "",
}) => {
  const theme = HARDWARE_THEMES[finish];
  const bodyGrad = `url(#${theme.bodyGradId})`;
  const strokeGrad = `url(#${theme.strokeGradId})`;

  // Bail tube positioned at wireX, wireY
  // Jump ring positioned between bail tube and charm
  const jumpRingY = wireY + 7.5;
  const tierRingY = isTiered ? wireY + 14.5 : null;

  return (
    <g className={className}>
      {/* 1. Wire Slider Bail Tube (Contoured cylindrical collar around the wire) */}
      <g transform={`translate(${wireX}, ${wireY})`} filter="url(#hardware-shadow)">
        {/* Tubular collar */}
        <rect
          x="-5.5"
          y="-3.5"
          width="11"
          height="6.5"
          rx="2"
          fill={bodyGrad}
          stroke={strokeGrad}
          strokeWidth="0.6"
        />
        {/* Collar decorative flutes / pavé stones */}
        <circle cx="-3" cy="-0.2" r="0.8" fill={theme.highlightColor} opacity="0.95" />
        <circle cx="0" cy="-0.2" r="0.8" fill={theme.highlightColor} opacity="0.95" />
        <circle cx="3" cy="-0.2" r="0.8" fill={theme.highlightColor} opacity="0.95" />

        {/* Bottom suspension loop attached to bail tube */}
        <ellipse
          cx="0"
          cy="4.0"
          rx="2.4"
          ry="2.2"
          fill="none"
          stroke={bodyGrad}
          strokeWidth="1.4"
        />
        <ellipse
          cx="0"
          cy="4.0"
          rx="2.4"
          ry="2.2"
          fill="none"
          stroke={strokeGrad}
          strokeWidth="0.4"
        />
      </g>

      {/* 2. Primary 4mm Jump Ring linking bail to charm loop */}
      <RealisticJumpRing
        x={wireX}
        y={jumpRingY}
        outerRadius={4.2}
        innerRadius={2.4}
        finish={finish}
        rotation={0}
        hasSeam={true}
      />

      {/* 3. If Tiered (lower middle charm): Second intermediary jump ring for length */}
      {isTiered && tierRingY !== null && (
        <RealisticJumpRing
          x={charmX}
          y={tierRingY}
          outerRadius={3.8}
          innerRadius={2.2}
          finish={finish}
          rotation={90}
          hasSeam={true}
        />
      )}

      {/* 3b. Drop suspension link chain when charm hangs lower from bail (eliminates air gaps) */}
      {!isTiered && charmY - jumpRingY > 18 && (
        <g filter="url(#hardware-shadow)">
          {Array.from({ length: Math.max(1, Math.floor((charmY - 10.5 - jumpRingY) / 11)) }).map((_, idx, arr) => {
            const fraction = (idx + 1) / (arr.length + 1);
            const linkX = wireX + (charmX - wireX) * fraction;
            const linkY = jumpRingY + 4 + (charmY - 14.5 - jumpRingY) * fraction;
            const isFrontal = idx % 2 === 0;
            return (
              <g key={`drop-link-${idx}`} transform={`translate(${linkX}, ${linkY})`}>
                <ellipse
                  cx="0"
                  cy="0"
                  rx={isFrontal ? 2.0 : 3.2}
                  ry={isFrontal ? 4.2 : 2.0}
                  fill="none"
                  stroke={bodyGrad}
                  strokeWidth="1.2"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx={isFrontal ? 2.0 : 3.2}
                  ry={isFrontal ? 4.2 : 2.0}
                  fill="none"
                  stroke={strokeGrad}
                  strokeWidth="0.35"
                />
              </g>
            );
          })}
        </g>
      )}

      {/* 4. Top Eyelet Loop of the Charm Pendant itself */}
      <g transform={`translate(${charmX}, ${charmY - 10.5})`} filter="url(#hardware-shadow)">
        <circle
          cx="0"
          cy="0"
          r="2.2"
          fill="none"
          stroke={bodyGrad}
          strokeWidth="1.3"
        />
        <circle
          cx="0"
          cy="0"
          r="2.2"
          fill="none"
          stroke={strokeGrad}
          strokeWidth="0.35"
        />
        <circle cx="-0.6" cy="-0.6" r="0.5" fill={theme.highlightColor} opacity="0.8" />
      </g>
    </g>
  );
};

// ---------------------------------------------------------------------------
// 5. REALISTIC MEMORY WIRE TERMINAL LOOP
// ---------------------------------------------------------------------------
export interface WireTerminalLoopProps {
  x: number;
  y: number;
  finish: "silver" | "gold";
  curlDirection?: "left" | "right";
  rotation?: number;
  className?: string;
}

/**
 * Realistic Memory Wire End Loop.
 * Accurately models the round-nose plier curl where the artisan bends the wire
 * into a secure eyelet loop to hold the end beads and connect the jump ring.
 */
export const RealisticWireTerminalLoop: React.FC<WireTerminalLoopProps> = ({
  x,
  y,
  finish,
  curlDirection = "left",
  rotation = 0,
  className = "",
}) => {
  const theme = HARDWARE_THEMES[finish];
  const bodyGrad = `url(#${theme.bodyGradId})`;
  const strokeGrad = `url(#${theme.strokeGradId})`;
  const sign = curlDirection === "left" ? -1 : 1;

  return (
    <g transform={`translate(${x}, ${y}) rotate(${rotation})`} className={className} filter="url(#hardware-shadow)">
      {/* Outer Eyelet Loop */}
      <ellipse
        cx={sign * 1.5}
        cy="0"
        rx="6.0"
        ry="6.0"
        fill="none"
        stroke={bodyGrad}
        strokeWidth="2.8"
      />
      <ellipse
        cx={sign * 1.5}
        cy="0"
        rx="6.0"
        ry="6.0"
        fill="none"
        stroke={strokeGrad}
        strokeWidth="0.6"
      />

      {/* Inner hole highlight */}
      <ellipse
        cx={sign * 1.5}
        cy="0"
        rx="4.2"
        ry="4.2"
        fill="none"
        stroke={theme.highlightColor}
        strokeWidth="0.5"
        opacity="0.75"
      />

      {/* Artisan plier curl stop highlight */}
      <circle
        cx={sign * 5.0}
        cy="-2.2"
        r="1.2"
        fill={theme.highlightColor}
        opacity="0.8"
      />
    </g>
  );
};
