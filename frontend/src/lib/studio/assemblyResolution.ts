import type { IStudioAssemblyStructure } from "@/types/studio.types";

export interface ResolvedHardwareNode {
  id: string;
  role: string;
  displayName: string;
  x: number;
  y: number;
  rotationDeg: number;
  variantSku?: string | null;
  chainConfig?: {
    lengthMm: number;
    curvature: number;
    color?: string;
  };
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
  } | null;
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
 * Coordinate mapping from Admin Assembly (500x500 CAD) to Customer Preview Canvas (500x500).
 * Preserves the Admin's node coordinates, rotations, and configurations by mapping the Admin CAD
 * offsets relative to Admin endpoints onto the live Customer canvas arc endpoints.
 */
export function resolveCustomerAssemblyHardware(
  assembly: IStudioAssemblyStructure | null,
  closureConfig: "double_hanging" | "single_hanging" | "no_hanging",
  metalFinish: "silver" | "gold",
  arcEndpoints?: { left: { x: number; y: number }; right: { x: number; y: number } },
  isElasticThread: boolean = false
): ResolvedCustomerHardware {
  const isDerivedFromAdmin = Boolean(assembly && Array.isArray(assembly.nodes) && assembly.nodes.length > 0);

  // 1. Admin CAD Baseline Endpoints (Default CAD wire ends at 185, 395 and 315, 395)
  const adminEpA = {
    x: assembly?.endpointA?.x ?? 185,
    y: assembly?.endpointA?.y ?? 395,
  };
  const adminEpB = {
    x: assembly?.endpointB?.x ?? 315,
    y: assembly?.endpointB?.y ?? 395,
  };

  // 2. Customer Canvas Live Arc Endpoints
  const arcLeft = arcEndpoints?.left;
  const arcRight = arcEndpoints?.right;
  const epA = arcLeft ? { x: Math.round(arcLeft.x), y: Math.round(arcLeft.y) } : adminEpA;
  const epB = arcRight ? { x: Math.round(arcRight.x), y: Math.round(arcRight.y) } : adminEpB;

  // Helpers to map Admin CAD coordinates onto Customer Canvas relative to active endpoints
  const mapLeft = (adminX: number, adminY: number) => ({
    x: Math.round(epA.x + (adminX - adminEpA.x)),
    y: Math.round(epA.y + (adminY - adminEpA.y)),
  });

  const mapRight = (adminX: number, adminY: number) => ({
    x: Math.round(epB.x + (adminX - adminEpB.x)),
    y: Math.round(epB.y + (adminY - adminEpB.y)),
  });

  // 3. Connectors (Loops on the wire tips)
  // For Elastic Thread: use bottom connector
  // For Memory Wire: use left/right connectors
  let rawConnA, rawConnB;
  if (isElasticThread) {
    rawConnA = assembly?.nodes.find((n) => n.role === "connector");
    rawConnB = rawConnA; // Elastic Thread has single bottom connector
  } else {
    rawConnA = assembly?.nodes.find((n) => n.id === "node-mx0nw2ig-2qjp" || (n.role === "connector" && n.x < 250));
    rawConnB = assembly?.nodes.find((n) => n.id === "node-mx0nx0og-0or0" || (n.role === "connector" && n.x >= 250));
  }

  const connAPos = rawConnA ? mapLeft(rawConnA.x, rawConnA.y) : { x: epA.x, y: epA.y };
  const connBPos = rawConnB ? mapRight(rawConnB.x, rawConnB.y) : { x: epB.x, y: epB.y };

  const connectorA: ResolvedHardwareNode = {
    id: rawConnA?.id || "node-conn-a",
    role: "connector",
    displayName: rawConnA?.displayName || "Connector Placement Slot A",
    x: connAPos.x,
    y: connAPos.y,
    rotationDeg: rawConnA?.rotationDeg || 0,
    variantSku: rawConnA?.variantSku,
  };

  const connectorB: ResolvedHardwareNode = {
    id: rawConnB?.id || "node-conn-b",
    role: "connector",
    displayName: rawConnB?.displayName || "Connector Placement Slot B",
    x: connBPos.x,
    y: connBPos.y,
    rotationDeg: rawConnB?.rotationDeg || 0,
    variantSku: rawConnB?.variantSku,
  };

  // 4. Jump Rings (Attached to the connector loops)
  // Elastic Thread has no jump rings
  // Memory Wire has jump rings on both sides
  let rawJrA, rawJrB;
  if (!isElasticThread) {
    rawJrA = assembly?.nodes.find((n) => n.id === "node-jr-a" || (n.role === "jump_ring" && n.x < 250));
    rawJrB = assembly?.nodes.find((n) => n.id === "node-jr-b" || (n.role === "jump_ring" && n.x >= 250));
  }

  const jrAPos = rawJrA ? mapLeft(rawJrA.x, rawJrA.y) : { x: epA.x, y: epA.y + 10 };
  const jrBPos = rawJrB ? mapRight(rawJrB.x, rawJrB.y) : { x: epB.x, y: epB.y + 10 };

  const jumpRingA: ResolvedHardwareNode = {
    id: rawJrA?.id || (isElasticThread ? "node-jr-elastic" : "node-jr-a"),
    role: "jump_ring",
    displayName: rawJrA?.displayName || "Jump Ring A",
    x: jrAPos.x,
    y: jrAPos.y,
    rotationDeg: rawJrA?.rotationDeg ?? -12,
    variantSku: rawJrA?.variantSku,
  };

  const jumpRingB: ResolvedHardwareNode = {
    id: rawJrB?.id || (isElasticThread ? "node-jr-elastic" : "node-jr-b"),
    role: "jump_ring",
    displayName: rawJrB?.displayName || "Jump Ring B",
    x: jrBPos.x,
    y: jrBPos.y,
    rotationDeg: rawJrB?.rotationDeg ?? 12,
    variantSku: rawJrB?.variantSku,
  };

  // 5. Extension Chains and Lobster Clasps
  const extensionChains: ResolvedExtensionChain[] = [];
  let directClasp: { id: string; x: number; y: number; rotationDeg: number; side: "left" | "right" } | null = null;

  if (closureConfig === "double_hanging") {
    // DOUBLE EXTENSION CONFIGURATION:
    // Lobster Clasp on LEFT side attached to Jump Ring A by its circular eyelet
    const rawClaspA = assembly?.nodes.find(
      (n) => n.id === "node-clasp-a" || n.id === "node-clasp" || (n.role === "lobster_clasp" && n.x < 250)
    ) || assembly?.nodes.find((n) => n.role === "lobster_clasp");

    const claspPos = rawClaspA
      ? mapLeft(rawClaspA.x, rawClaspA.y)
      : { x: jumpRingA.x - 4, y: jumpRingA.y + 4 };

    directClasp = {
      id: rawClaspA?.id || "node-clasp-a",
      x: claspPos.x,
      y: claspPos.y,
      rotationDeg: rawClaspA?.rotationDeg ?? -15,
      side: "left",
    };

    // Extension Chain A (Left side)
    const rawChainA = assembly?.nodes.find((n) => n.id === "node-chain-a" || (n.role === "extension_chain" && n.x < 250));
    const chainAPos = rawChainA ? mapLeft(rawChainA.x, rawChainA.y) : { x: jumpRingA.x, y: jumpRingA.y + 6 };
    const chainALenMm = rawChainA?.chainConfig?.lengthMm || 30;
    const chainAHang = Math.max(68, chainALenMm * 2.3);

    extensionChains.push({
      id: rawChainA?.id || "node-chain-a",
      nodeId: rawChainA?.id || "node-chain-a",
      startX: chainAPos.x,
      startY: chainAPos.y,
      endX: chainAPos.x - 16,
      endY: chainAPos.y + chainAHang,
      lengthMm: chainALenMm,
      curveDirection: "left",
      endWithClasp: false,
    });

    // Extension Chain B (Right side)
    const rawChainB = assembly?.nodes.find((n) => n.id === "node-chain-b" || (n.role === "extension_chain" && n.x >= 250));
    const chainBPos = rawChainB ? mapRight(rawChainB.x, rawChainB.y) : { x: jumpRingB.x, y: jumpRingB.y + 6 };
    const chainBLenMm = rawChainB?.chainConfig?.lengthMm || 30;
    const chainBHang = Math.max(68, chainBLenMm * 2.3);

    extensionChains.push({
      id: rawChainB?.id || "node-chain-b",
      nodeId: rawChainB?.id || "node-chain-b",
      startX: chainBPos.x,
      startY: chainBPos.y,
      endX: chainBPos.x + 16,
      endY: chainBPos.y + chainBHang,
      lengthMm: chainBLenMm,
      curveDirection: "right",
      endWithClasp: false,
    });
  } else if (closureConfig === "single_hanging") {
    // SINGLE EXTENSION CONFIGURATION:
    // Left side: Extension Chain A with charm at the end
    // Right side: Lobster Clasp attached directly to Jump Ring B by its circular eyelet (Memory Wire only)
    // Elastic Thread: No lobster clasp, just extension chain with charm
    const rawChainA = assembly?.nodes.find((n) => n.id === "node-chain-a" || (n.role === "extension_chain" && n.x < 250));
    const chainAPos = rawChainA ? mapLeft(rawChainA.x, rawChainA.y) : { x: jumpRingA.x, y: jumpRingA.y + 6 };
    const chainALenMm = rawChainA?.chainConfig?.lengthMm || 30;
    const chainAHang = Math.max(68, chainALenMm * 2.3);

    extensionChains.push({
      id: rawChainA?.id || "node-chain-a",
      nodeId: rawChainA?.id || "node-chain-a",
      startX: chainAPos.x,
      startY: chainAPos.y,
      endX: chainAPos.x - 16,
      endY: chainAPos.y + chainAHang,
      lengthMm: chainALenMm,
      curveDirection: "left",
      endWithClasp: false,
    });

    // Lobster Clasp on RIGHT side at Jump Ring B (Memory Wire only)
    if (!isElasticThread) {
      const rawClaspB = assembly?.nodes.find(
        (n) => n.id === "node-clasp-b" || n.id === "node-clasp" || (n.role === "lobster_clasp" && n.x >= 250)
      ) || assembly?.nodes.find((n) => n.role === "lobster_clasp");

      const claspPos = rawClaspB
        ? mapRight(rawClaspB.x, rawClaspB.y)
        : { x: jumpRingB.x + 4, y: jumpRingB.y + 4 };

      directClasp = {
        id: rawClaspB?.id || "node-clasp-b",
        x: claspPos.x,
        y: claspPos.y,
        rotationDeg: rawClaspB?.rotationDeg ?? 15,
        side: "right",
      };
    }
  } else {
    // DIRECT CLASP / NO HANGING CONFIGURATION:
    // Memory Wire: Left side: Wire Loop A -> Jump Ring A (Catch ring)
    // Memory Wire: Right side: Wire Loop B -> Jump Ring B -> Lobster Clasp (attached by circular eyelet)
    // Elastic Thread: No lobster clasp, just connector with charm
    // Zero extension chains!
    if (!isElasticThread) {
      const rawClaspB = assembly?.nodes.find(
        (n) => n.id === "node-clasp-b" || n.id === "node-clasp" || (n.role === "lobster_clasp" && n.x >= 250)
      ) || assembly?.nodes.find((n) => n.role === "lobster_clasp");

      const claspPos = rawClaspB
        ? mapRight(rawClaspB.x, rawClaspB.y)
        : { x: jumpRingB.x + 2, y: jumpRingB.y + 4 };

      directClasp = {
        id: rawClaspB?.id || "node-clasp-b",
        x: claspPos.x,
        y: claspPos.y,
        rotationDeg: rawClaspB?.rotationDeg ?? 25,
        side: "right",
      };
    }
  }

  // 6. Charm Slots (Positioned at chain terminal ends or connector for no_hanging)
  const rawCharmA = assembly?.nodes.find(
    (n) => n.id === "node-charm-slot-a" || n.id === "node-mx1osft6-vvk1" || (n.role === "charm" && n.x < 250)
  );
  const rawCharmB = assembly?.nodes.find(
    (n) => n.id === "node-charm-slot-b" || n.id === "node-mx0nxi2x-65ev" || (n.role === "charm" && n.x >= 250)
  );

  const leftChain = extensionChains[0];
  const rightChain = closureConfig === "double_hanging" ? extensionChains[1] : undefined;

  // For no_hanging: attach charm to connector instead of chain end
  const charmSlotA: ResolvedHardwareNode = {
    id: rawCharmA?.id || "node-charm-slot-a",
    role: "charm",
    displayName: rawCharmA?.displayName || "Charm Slot",
    x: (closureConfig === "no_hanging" || isElasticThread) ? (connectorA?.x ?? epA.x) : (leftChain ? leftChain.endX : epA.x - 16),
    y: (closureConfig === "no_hanging" || isElasticThread) ? (connectorA?.y ?? epA.y) + 80 : (leftChain ? leftChain.endY + 6 : epA.y + 88),
    rotationDeg: rawCharmA?.rotationDeg || 0,
    variantSku: rawCharmA?.variantSku,
  };

  const charmSlotB: ResolvedHardwareNode = {
    id: rawCharmB?.id || "node-mx0nxi2x-65ev",
    role: "charm",
    displayName: rawCharmB?.displayName || "Charm Slot",
    x: (closureConfig === "no_hanging" && !isElasticThread) ? (connectorB?.x ?? epB.x) : (rightChain ? rightChain.endX : epB.x + 16),
    y: (closureConfig === "no_hanging" && !isElasticThread) ? (connectorB?.y ?? epB.y) + 80 : (rightChain ? rightChain.endY + 6 : epB.y + 88),
    rotationDeg: rawCharmB?.rotationDeg || 0,
    variantSku: rawCharmB?.variantSku,
  };

  const hasAdminCharmSlotA = closureConfig !== "no_hanging";
  const hasAdminCharmSlotB = closureConfig === "double_hanging";
  const adminCharmPositionsCount = closureConfig === "double_hanging" ? 2 : closureConfig === "single_hanging" ? 1 : 0;

  // 7. Physical Connections
  let connections: Array<{
    id: string;
    fromNodeId: string;
    toNodeId: string;
    type?: string;
  }> = [];

  if (closureConfig === "double_hanging") {
    connections = [
      { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
      { id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" },
      ...(directClasp ? [{ id: "conn-jr-a-to-clasp-a", fromNodeId: jumpRingA.id, toNodeId: directClasp.id, type: "jumpring_to_clasp" }] : []),
      { id: "conn-jr-a-to-chain-a", fromNodeId: jumpRingA.id, toNodeId: "node-chain-a", type: "jumpring_to_chain" },
      { id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmSlotA.id, type: "chain_to_charm" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
      { id: "conn-jr-b-to-chain-b", fromNodeId: jumpRingB.id, toNodeId: "node-chain-b", type: "jumpring_to_chain" },
      { id: "conn-chain-b-to-charm-b", fromNodeId: "node-chain-b", toNodeId: charmSlotB.id, type: "chain_to_charm" },
    ];
  } else if (closureConfig === "single_hanging") {
    connections = [
      { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
      { id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" },
      { id: "conn-jr-a-to-chain-a", fromNodeId: jumpRingA.id, toNodeId: "node-chain-a", type: "jumpring_to_chain" },
      { id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmSlotA.id, type: "chain_to_charm" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
      ...(directClasp ? [{ id: "conn-jr-b-to-clasp-b", fromNodeId: jumpRingB.id, toNodeId: directClasp.id, type: "jumpring_to_clasp" }] : []),
    ];
  } else {
    // No hanging connections
    // Memory Wire: Left side has clasp, Right side has charm
    // Elastic Thread: Bottom connector with charm, no clasp
    if (isElasticThread) {
      connections = [
        { id: "conn-base-to-connector", fromNodeId: "node-elastic-base", toNodeId: connectorA.id, type: "endpoint_to_connector" },
        { id: "conn-connector-to-charm", fromNodeId: connectorA.id, toNodeId: charmSlotA.id, type: "interlocking" },
      ];
    } else {
      connections = [
        { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
        ...(directClasp ? [{ id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" }] : []),
        ...(directClasp ? [{ id: "conn-jr-a-to-clasp", fromNodeId: jumpRingA.id, toNodeId: directClasp.id, type: "jumpring_to_clasp" }] : []),
        { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
        { id: "conn-conn-b-to-charm", fromNodeId: connectorB.id, toNodeId: charmSlotB.id, type: "interlocking" },
      ];
    }
  }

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
    connections,
    isDerivedFromAdmin,
    adminCharmPositionsCount,
    hasAdminCharmSlotA,
    hasAdminCharmSlotB,
  };
}
