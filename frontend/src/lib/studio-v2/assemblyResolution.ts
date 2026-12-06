import type { IStudioAssemblyStructure } from "./types";

export interface ResolvedHardwareNode {
  id: string;
  role: string;
  displayName: string;
  x: number;
  y: number;
  rotationDeg: number;
  variantSku?: string | null;
  materialId?: string | null;
  /** Finish resolved from the actual BOM variant ("silver" | "gold" | other token). */
  finish?: string | null;
  /** Logical anchor (charm attachment point) — consumes no inventory. */
  isAnchor?: boolean;
  chainConfig?: {
    lengthMm: number;
    curvature: number;
    color?: string;
  };
  /** end_loop only: px the loop centre sits beyond the wire tip. */
  loopOffsetPx?: number;
  /** end_loop only: degrees the offset direction tilts from the wire tangent. */
  loopTiltDeg?: number;
}

export interface ResolvedExtensionChain {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  lengthMm: number;
  curveDirection: "left" | "right";
  endWithClasp: boolean;
  nodeId: string;
  finish?: string | null;
}

export interface IHardwareFinishes {
  wire?: string | null;
  connector?: string | null;
  jumpRing?: string | null;
  clasp?: string | null;
  chain?: string | null;
}

export interface ResolvedCustomerHardware {
  endpointA: { x: number; y: number };
  endpointB: { x: number; y: number };
  connectorA: ResolvedHardwareNode;
  connectorB: ResolvedHardwareNode;
  charmSlotA: ResolvedHardwareNode;
  charmSlotB: ResolvedHardwareNode;
  jumpRingA: ResolvedHardwareNode;
  jumpRingB: ResolvedHardwareNode;
  extensionChains: ResolvedExtensionChain[];
  directClasp: {
    id: string;
    x: number;
    y: number;
    rotationDeg: number;
    side: "left" | "right";
    finish?: string | null;
  } | null;
  /**
   * Full spec-exact physical node list (STUDIO_V2_CONSTRUCTION_SPEC.md).
   * Every inventory-consuming component is a node; charm attachment points are
   * logical anchors (isAnchor) and consume no inventory.
   */
  assemblyNodes: ResolvedHardwareNode[];
  connections: Array<{
    id: string;
    fromNodeId: string;
    toNodeId: string;
    type?: string;
  }>;
  isDerivedFromAdmin: boolean;
  adminCharmPositionsCount: number;
  hasAdminCharmSlotA: boolean;
  hasAdminCharmSlotB: boolean;
}

/**
 * Resolves the saved assembly structure into spec-exact physical node
 * sequences (STUDIO_V2_CONSTRUCTION_SPEC.md):
 *  - Memory Wire Single Hanging:  End1 loop→conn→chain→conn→charm · End2 loop→conn→clasp
 *  - Memory Wire Double Hanging: End1 same · End2 loop→conn→clasp→chain→conn→charm
 *  - Memory Wire No Hanging:     End1 loop→conn→charm(direct) · End2 loop→conn→clasp
 *  - Elastic Single Hanging:     thread→bottom conn→chain→charm
 *  - Elastic No Hanging:         thread→bottom conn→charm(direct)
 * Admin-authored nodes (when present) override default positions/variants.
 */
export function resolveCustomerAssemblyHardware(
  assembly: IStudioAssemblyStructure | null,
  closureConfig: "double_chain" | "single_chain" | "no_hanging",
  metalFinish: "silver" | "gold",
  arcEndpoints?: { left: { x: number; y: number }; right: { x: number; y: number } },
  finishes?: IHardwareFinishes,
  layout?: "memory_wire" | "closed_loop",
  bottomHardware?: { clasp: number; jumpRings: number; chains: number }
): ResolvedCustomerHardware {
  const isDerivedFromAdmin = Boolean(assembly && Array.isArray(assembly.nodes) && assembly.nodes.length > 0);
  const isClosedLoop = layout === "closed_loop";

  // 1. Admin CAD Baseline Endpoints (Default CAD wire ends at 185, 395 and 315, 395)
  const adminEpA = { x: assembly?.endpointA?.x ?? 185, y: assembly?.endpointA?.y ?? 395 };
  const adminEpB = { x: assembly?.endpointB?.x ?? 315, y: assembly?.endpointB?.y ?? 395 };

  // 2. Customer Canvas Live Arc Endpoints
  const arcLeft = arcEndpoints?.left;
  const arcRight = arcEndpoints?.right;
  const epA = arcLeft ? { x: Math.round(arcLeft.x), y: Math.round(arcLeft.y) } : adminEpA;
  const epB = arcRight ? { x: Math.round(arcRight.x), y: Math.round(arcRight.y) } : adminEpB;

  const mapLeft = (adminX: number, adminY: number) => ({
    x: Math.round(epA.x + (adminX - adminEpA.x)),
    y: Math.round(epA.y + (adminY - adminEpA.y)),
  });
  const mapRight = (adminX: number, adminY: number) => ({
    x: Math.round(epB.x + (adminX - adminEpB.x)),
    y: Math.round(epB.y + (adminY - adminEpB.y)),
  });

  // Admin-authored node lookup by role + side, consumed IN ARRAY ORDER so
  // repeated roles on one side (e.g. two connectors on a Single Hanging
  // memory-wire end) each resolve to their own saved node instead of every
  // spec element collapsing onto the first match. Positions, variants and
  // chain configs saved by the visual editor are honoured per node.
  const consumedAdmin = new Set<string>();
  const ROLE_MATCH: Record<string, RegExp[]> = {
    connector: [/^connector$/, /^jump_ring$/],
    jump_ring: [/^jump_ring$/],
    extension_chain: [/^extension_chain$/],
    lobster_clasp: [/^lobster_clasp$/],
    charm: [/^charm_attachment$/, /^charm$/],
  };
  const takeAdminNode = (role: string, side?: "left" | "right" | "bottom") => {
    const res = ROLE_MATCH[role];
    if (!res) return undefined;
    const nodes = assembly?.nodes ?? [];
    // Two passes: exact primary role first, then fallback roles — so a saved
    // "connector" node is never stolen by a "jump_ring" spec element.
    for (const pass of [0, 1]) {
      for (const n of nodes) {
        if (consumedAdmin.has(n.id) || n.visible === false) continue;
        if (!res[pass === 0 ? 0 : res.length - 1].test(n.role)) continue;
        if (side === "bottom") {
          if (!(n.x > 200 && n.x < 300)) continue;
        } else if (side) {
          if (side === "left" ? n.x >= 250 : n.x < 250) continue;
        }
        consumedAdmin.add(n.id);
        return n;
      }
      if (res.length === 1) break;
    }
    return undefined;
  };

  const mk = (
    id: string,
    role: string,
    displayName: string,
    pos: { x: number; y: number },
    opts: Partial<ResolvedHardwareNode> = {}
  ): ResolvedHardwareNode => ({
    id,
    role,
    displayName,
    x: pos.x,
    y: pos.y,
    rotationDeg: opts.rotationDeg ?? 0,
    variantSku: opts.variantSku ?? null,
    materialId: opts.materialId ?? null,
    finish: opts.finish ?? null,
    isAnchor: opts.isAnchor,
    chainConfig: opts.chainConfig,
    loopOffsetPx: opts.loopOffsetPx,
    loopTiltDeg: opts.loopTiltDeg,
  });

  const assemblyNodes: ResolvedHardwareNode[] = [];
  const extensionChains: ResolvedExtensionChain[] = [];
  const connections: ResolvedCustomerHardware["connections"] = [];
  const conn = (id: string, from: string, to: string, type: string) =>
    connections.push({ id, fromNodeId: from, toNodeId: to, type });

  const connFinish = finishes?.connector ?? finishes?.jumpRing ?? null;
  const claspFinish = finishes?.clasp ?? null;
  const chainFinish = finishes?.chain ?? null;
  const loopFinish = finishes?.wire ?? finishes?.connector ?? null;

  // Memory-wire side fan offsets (canvas coords, y grows downward).
  const MW_CONN_DY = 12;
  const MW_CHAIN_HANG = 64;
  const MW_CLASP_DY = 22;
  const MW_ANCHOR_DY = 10;
  const sideSign = (side: "left" | "right") => (side === "left" ? -1 : 1);

  // Build one memory-wire side from an element spec; inventory elements become
  // nodes, "charm" becomes a logical attachment anchor (no inventory).
  const buildMwSide = (
    side: "left" | "right",
    spec: Array<"connector" | "extension_chain" | "lobster_clasp" | "charm">
  ) => {
    const ep = side === "left" ? epA : epB;
    const s = sideSign(side);
    const map = side === "left" ? mapLeft : mapRight;
    // Saved end_loop nodes carry per-design ids (e.g. "mw-...-la-loop"), so
    // match by role + side (admin coords: left = x < 250) rather than id.
    const savedLoop = assembly?.nodes?.find(
      (n) => n.role === "end_loop" && n.visible !== false &&
        (side === "left" ? n.x < 250 : n.x >= 250)
    );
    const endLoop = mk(
      `node-endloop-${side}`, "end_loop",
      `Wire End Loop ${side === "left" ? "A" : "B"}`,
      { x: ep.x, y: ep.y },
      {
        rotationDeg: side === "left" ? -8 : 8,
        finish: loopFinish,
        loopOffsetPx: savedLoop?.loopOffsetPx,
        loopTiltDeg: savedLoop?.loopTiltDeg,
      }
    );
    assemblyNodes.push(endLoop);

    let cursor = { x: ep.x, y: ep.y };
    let prevId = endLoop.id;
    let seq = 0;
    for (const el of spec) {
      seq += 1;
      const id = `node-${side}-${seq}`;
      if (el === "connector") {
        const adminN = takeAdminNode("connector", side);
        // First connector after an end loop sits INSIDE the loop eyelet —
        // the jump ring nests within the curled wire end, not below it.
        const isFirstAfterLoop = prevId.startsWith("node-endloop-");
        const pos = adminN ? map(adminN.x, adminN.y)
          : isFirstAfterLoop
            ? { x: cursor.x + s * 2, y: cursor.y - 4 }
            : { x: cursor.x + s * 2, y: cursor.y + MW_CONN_DY };
        const node = mk(id, "connector", `Connector ${side === "left" ? "A" : "B"}-${seq}`, pos, {
          rotationDeg: s * -10,
          finish: connFinish,
          variantSku: adminN?.variantSku ?? null,
          materialId: adminN?.materialId ?? null,
        });
        assemblyNodes.push(node);
        conn(`conn-${prevId}-to-${id}`, prevId, id, "connector");
        cursor = { x: node.x, y: node.y };
        prevId = id;
      } else if (el === "extension_chain") {
        const adminN = takeAdminNode("extension_chain", side);
        const start = adminN ? map(adminN.x, adminN.y) : { x: cursor.x + s * 4, y: cursor.y + 4 };
        const lenMm = adminN?.chainConfig?.lengthMm || 30;
        const hang = Math.max(MW_CHAIN_HANG, lenMm * 2.1);
        const node = mk(id, "extension_chain", `Extension Chain ${side === "left" ? "A" : "B"}`, start, {
          finish: chainFinish,
          variantSku: adminN?.variantSku ?? null,
          materialId: adminN?.materialId ?? null,
          chainConfig: { lengthMm: lenMm, curvature: 0.4 },
        });
        assemblyNodes.push(node);
        conn(`conn-${prevId}-to-${id}`, prevId, id, "chain");
        extensionChains.push({
          id, nodeId: id, startX: start.x, startY: start.y,
          endX: start.x + s * 14, endY: start.y + hang,
          lengthMm: lenMm,
          curveDirection: side === "left" ? "left" : "right",
          endWithClasp: false,
          finish: chainFinish,
        });
        cursor = { x: node.x, y: node.y + hang };
        prevId = id;
      } else if (el === "lobster_clasp") {
        const adminN = takeAdminNode("lobster_clasp", side);
        const pos = adminN ? map(adminN.x, adminN.y) : { x: cursor.x + s * 3, y: cursor.y + MW_CLASP_DY };
        const node = mk(id, "lobster_clasp", `Lobster Clasp ${side === "left" ? "A" : "B"}`, pos, {
          rotationDeg: s * 18,
          finish: claspFinish,
          variantSku: adminN?.variantSku ?? null,
          materialId: adminN?.materialId ?? null,
        });
        assemblyNodes.push(node);
        conn(`conn-${prevId}-to-${id}`, prevId, id, "clasp");
        cursor = { x: node.x, y: node.y + 20 };
        prevId = id;
      } else {
        // charm attachment point — logical anchor, consumes no inventory.
        // A saved admin node (role charm_attachment/charm) overrides the
        // derived position so the visual editor can move attachment points.
        const adminN = takeAdminNode("charm", side);
        const node = mk(id, "charm_attachment", `Charm Attachment ${side === "left" ? "A" : "B"}`,
          adminN ? map(adminN.x, adminN.y) : { x: cursor.x + s * 2, y: cursor.y + MW_ANCHOR_DY },
          { isAnchor: true, variantSku: adminN?.variantSku ?? null, materialId: adminN?.materialId ?? null });
        assemblyNodes.push(node);
        conn(`conn-${prevId}-to-${id}`, prevId, id, "charm_anchor");
        cursor = { x: node.x, y: node.y };
        prevId = id;
      }
    }
  };

  // Elastic bottom-middle assembly anchored at bottom-center of the loop.
  // Every physical BOM component is emitted as a node: connector(s), jump
  // rings, lobster clasp (finishing component — never breaks the transparent
  // strand), extension chain and the charm anchor, all stacked downward.
  const buildBottomAssembly = () => {
    const bh = bottomHardware ?? { clasp: 0, jumpRings: 0, chains: 0 };
    const bottomX = assembly?.endpointA?.x ?? 250;
    const bottomY = (assembly?.endpointA?.y ?? 372) + 6;
    let cursor = { x: bottomX, y: bottomY };
    let prevId = "node-thread-loop";
    assemblyNodes.push(mk("node-thread-loop", "strand_loop", "Elastic Thread Loop",
      { x: bottomX, y: bottomY - 46 }));
    let seq = 0;
    const pushNode = (
      role: "connector" | "jump_ring" | "lobster_clasp" | "extension_chain" | "charm_attachment",
      name: string,
      pos: { x: number; y: number },
      opts: Partial<ResolvedHardwareNode> = {},
      connType = "connector"
    ) => {
      seq += 1;
      const id = `node-bottom-${seq}`;
      const node = mk(id, role, name, pos, opts);
      assemblyNodes.push(node);
      conn(`conn-${prevId}-to-${id}`, prevId, id, connType);
      prevId = id;
      cursor = { x: node.x, y: node.y };
      return node;
    };

    // 1. Bottom-middle connector (joins the thread ends).
    const adminConn = takeAdminNode("connector", "bottom");
    pushNode("connector", "Bottom Connector",
      adminConn ? { x: adminConn.x, y: adminConn.y } : { x: cursor.x, y: cursor.y + 6 },
      {
        rotationDeg: 90, finish: connFinish,
        variantSku: adminConn?.variantSku ?? null, materialId: adminConn?.materialId ?? null,
      });

    // 2. Jump rings from the BOM (stacked findings below the connector).
    const ringCount = Math.min(Math.max(bh.jumpRings, 0), 4);
    for (let i = 0; i < ringCount; i++) {
      const adminRing = takeAdminNode("jump_ring", "bottom");
      pushNode("jump_ring", `Bottom Jump Ring ${i + 1}`,
        adminRing ? { x: adminRing.x, y: adminRing.y } : { x: cursor.x + (i - (ringCount - 1) / 2) * 9, y: cursor.y + 10 },
        {
          rotationDeg: adminRing?.rotationDeg ?? 90, finish: connFinish,
          variantSku: adminRing?.variantSku ?? null, materialId: adminRing?.materialId ?? null,
        }, "finding");
    }
    if (ringCount > 0) cursor = { x: bottomX, y: cursor.y + 10 };

    // 3. Lobster clasp — finishing component attached to the bottom assembly.
    if (bh.clasp > 0) {
      const adminClasp = takeAdminNode("lobster_clasp", "bottom");
      pushNode("lobster_clasp", "Bottom Lobster Clasp",
        adminClasp ? { x: adminClasp.x, y: adminClasp.y } : { x: cursor.x, y: cursor.y + 8 },
        {
          rotationDeg: 0, finish: claspFinish,
          variantSku: adminClasp?.variantSku ?? null, materialId: adminClasp?.materialId ?? null,
        }, "clasp");
      cursor = { x: cursor.x, y: cursor.y + 20 };
    }

    // 4. Extension chain only for hanging constructions.
    if (closureConfig !== "no_hanging" || bh.chains > 0) {
      const adminChain = takeAdminNode("extension_chain", "bottom");
      const start = adminChain ? { x: adminChain.x, y: adminChain.y } : { x: cursor.x, y: cursor.y + 4 };
      const lenMm = adminChain?.chainConfig?.lengthMm || 25;
      const hang = Math.max(60, lenMm * 2.2);
      const node = pushNode("extension_chain", "Bottom Extension Chain", start, {
        finish: chainFinish,
        variantSku: adminChain?.variantSku ?? null,
        materialId: adminChain?.materialId ?? null,
        chainConfig: { lengthMm: lenMm, curvature: 0.4 },
      }, "chain");
      extensionChains.push({
        id: node.id, nodeId: node.id, startX: start.x, startY: start.y,
        endX: start.x - 12, endY: start.y + hang,
        lengthMm: lenMm, curveDirection: "left", endWithClasp: false,
        finish: chainFinish,
      });
      cursor = { x: node.x, y: node.y + hang };
    }

    // 5. Charm attachment anchor — logical, no inventory. A saved admin node
    // overrides the derived hanging position.
    const adminAnchor = takeAdminNode("charm", "bottom");
    pushNode("charm_attachment", "Bottom Charm Attachment",
      adminAnchor ? { x: adminAnchor.x, y: adminAnchor.y } : { x: cursor.x, y: cursor.y + 8 },
      {
        isAnchor: true,
        rotationDeg: adminAnchor?.rotationDeg ?? 0,
        variantSku: adminAnchor?.variantSku ?? null, materialId: adminAnchor?.materialId ?? null,
      }, "charm_anchor");
  };

  // ---- Build the spec sequence ------------------------------------------
  let charmSlotA: ResolvedHardwareNode;
  let charmSlotB: ResolvedHardwareNode;
  let directClasp: ResolvedCustomerHardware["directClasp"] = null;
  const claspNodeOf = () =>
    assemblyNodes.find((n) => n.role === "lobster_clasp") ?? null;
  const anchorNodes = () => assemblyNodes.filter((n) => n.role === "charm_attachment");

  if (isClosedLoop) {
    // Elastic spec: Single Hanging gets connector→findings→clasp→chain→charm;
    // No Hanging gets connector→findings→clasp→charm (no chain).
    buildBottomAssembly();
    const anchor = anchorNodes()[0];
    const base = anchor ? { x: anchor.x, y: anchor.y + 16 } : { x: 250, y: 420 };
    charmSlotA = mk("node-charm-slot-a", "charm", "Charm Slot A", base);
    charmSlotB = mk("node-charm-slot-b", "charm", "Charm Slot B", { x: base.x + 24, y: base.y });
  } else if (closureConfig === "double_chain") {
    // MW Double Hanging — End2 carries clasp IN SERIES before its chain.
    buildMwSide("left", ["connector", "extension_chain", "connector", "charm"]);
    buildMwSide("right", ["connector", "lobster_clasp", "extension_chain", "connector", "charm"]);
    const cn = claspNodeOf();
    directClasp = cn
      ? { id: cn.id, x: cn.x, y: cn.y, rotationDeg: cn.rotationDeg, side: "right", finish: cn.finish }
      : null;
    const anchors = anchorNodes();
    charmSlotA = mk("node-charm-slot-a", "charm", "Left Chain Charm Slot",
      anchors[0] ? { x: anchors[0].x, y: anchors[0].y + 14 } : { x: epA.x - 16, y: epA.y + 120 });
    charmSlotB = mk("node-charm-slot-b", "charm", "Right Chain Charm Slot",
      anchors[1] ? { x: anchors[1].x, y: anchors[1].y + 14 } : { x: epB.x + 16, y: epB.y + 140 });
  } else if (closureConfig === "single_chain") {
    // MW Single Hanging.
    buildMwSide("left", ["connector", "extension_chain", "connector", "charm"]);
    buildMwSide("right", ["connector", "lobster_clasp"]);
    const cn = claspNodeOf();
    directClasp = cn
      ? { id: cn.id, x: cn.x, y: cn.y, rotationDeg: cn.rotationDeg, side: "right", finish: cn.finish }
      : null;
    const anchor = anchorNodes()[0];
    charmSlotA = mk("node-charm-slot-a", "charm", "Left Chain Charm Slot",
      anchor ? { x: anchor.x, y: anchor.y + 14 } : { x: epA.x - 16, y: epA.y + 120 });
    charmSlotB = mk("node-charm-slot-b", "charm", "Right Charm Slot",
      { x: epB.x + 16, y: epB.y + 60 });
  } else {
    // MW No Hanging — End1 direct charm anchor, no chains anywhere.
    buildMwSide("left", ["connector", "charm"]);
    buildMwSide("right", ["connector", "lobster_clasp"]);
    const cn = claspNodeOf();
    directClasp = cn
      ? { id: cn.id, x: cn.x, y: cn.y, rotationDeg: cn.rotationDeg, side: "right", finish: cn.finish }
      : null;
    const anchor = anchorNodes()[0];
    charmSlotA = mk("node-charm-slot-a", "charm", "Left Charm Slot",
      anchor ? { x: anchor.x, y: anchor.y + 14 } : { x: epA.x - 16, y: epA.y + 40 });
    charmSlotB = mk("node-charm-slot-b", "charm", "Right Charm Slot",
      { x: epB.x + 16, y: epB.y + 60 });
  }

  // ---- Legacy convenience fields derived from the node graph -------------
  const endLoopA = assemblyNodes.find((n) => n.id === "node-endloop-left");
  const endLoopB = assemblyNodes.find((n) => n.id === "node-endloop-right");
  const connectors = assemblyNodes.filter((n) => n.role === "connector");
  const mkLegacy = (id: string, role: string, name: string, pos: { x: number; y: number }, finish: string | null) =>
    mk(id, role, name, pos, { finish });
  const jumpRingA = endLoopA
    ? mkLegacy("node-jr-a", "jump_ring", "Jump Ring A", { x: endLoopA.x, y: endLoopA.y + MW_CONN_DY }, connFinish)
    : mkLegacy("node-jr-a", "jump_ring", "Jump Ring A", { x: epA.x, y: epA.y + 10 }, connFinish);
  const jumpRingB = endLoopB
    ? mkLegacy("node-jr-b", "jump_ring", "Jump Ring B", { x: endLoopB.x, y: endLoopB.y + MW_CONN_DY }, connFinish)
    : mkLegacy("node-jr-b", "jump_ring", "Jump Ring B", { x: epB.x, y: epB.y + 10 }, connFinish);
  // connectorA/B drive legacy consumers — they are the wire end loops.
  const connectorA: ResolvedHardwareNode = endLoopA ?? connectors[0] ?? jumpRingA;
  const connectorB: ResolvedHardwareNode = endLoopB ?? connectors[connectors.length - 1] ?? jumpRingB;

  // Every spec construction has at least one charm attachment anchor; the
  // decorative charm itself remains customer-optional.
  const anchorCount = anchorNodes().length;

  return {
    endpointA: epA,
    endpointB: epB,
    connectorA,
    connectorB,
    charmSlotA,
    charmSlotB,
    jumpRingA,
    jumpRingB,
    extensionChains,
    directClasp,
    assemblyNodes,
    connections,
    isDerivedFromAdmin,
    adminCharmPositionsCount: anchorCount,
    hasAdminCharmSlotA: anchorCount > 0,
    hasAdminCharmSlotB: closureConfig === "double_chain" && !isClosedLoop,
  };
}
