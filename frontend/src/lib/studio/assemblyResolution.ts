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
 * Both canvases share the 500x500 ViewBox. This function safely maps the CAD component
 * coordinates into the visual customer canvas hierarchy, ensuring seamless alignment
 * with the circular wire strand and zero clipping.
 */
export function resolveCustomerAssemblyHardware(
  assembly: IStudioAssemblyStructure | null,
  closureConfig: "double_chain" | "single_chain",
  metalFinish: "silver" | "gold",
  arcEndpoints?: { left: { x: number; y: number }; right: { x: number; y: number } }
): ResolvedCustomerHardware {
  const isDerivedFromAdmin = Boolean(assembly && Array.isArray(assembly.nodes) && assembly.nodes.length > 0);

  // 1. Endpoints: Use dynamic arc endpoints if provided, else Admin Assembly or defaults
  const arcLeft = arcEndpoints?.left;
  const arcRight = arcEndpoints?.right;
  const epA = arcLeft ? { x: Math.round(arcLeft.x), y: Math.round(arcLeft.y) } :
    assembly?.endpointA?.x ? { x: assembly.endpointA.x, y: Math.min(404, assembly.endpointA.y) } : { x: 185, y: 392 };
  const epB = arcRight ? { x: Math.round(arcRight.x), y: Math.round(arcRight.y) } :
    assembly?.endpointB?.x ? { x: assembly.endpointB.x, y: Math.min(404, assembly.endpointB.y) } : { x: 315, y: 392 };

  // Derived positions relative to arc endpoints
  const connectorY = epA.y;        // Connector loop is at the arc endpoint
  const jumpRingY = epA.y + 11;    // Jump ring hangs ~11px below endpoint
  const chainStartY = epA.y + 17;  // Chain starts ~17px below endpoint

  // 2. Connectors from Admin Assembly
  const rawConnA = assembly?.nodes.find((n) => n.id === "node-mx0nw2ig-2qjp" || (n.role === "connector" && n.x < 250));
  const rawConnB = assembly?.nodes.find((n) => n.id === "node-mx0nx0og-0or0" || (n.role === "connector" && n.x > 250));

  const connectorA: ResolvedHardwareNode = {
    id: rawConnA?.id || "node-conn-a",
    role: "connector",
    displayName: rawConnA?.displayName || "Connector Placement Slot A",
    x: epA.x,
    y: connectorY,
    rotationDeg: rawConnA?.rotationDeg || 0,
    variantSku: rawConnA?.variantSku,
  };

  const connectorB: ResolvedHardwareNode = {
    id: rawConnB?.id || "node-conn-b",
    role: "connector",
    displayName: rawConnB?.displayName || "Connector Placement Slot B",
    x: epB.x,
    y: connectorY,
    rotationDeg: rawConnB?.rotationDeg || 0,
    variantSku: rawConnB?.variantSku,
  };

  // 3. Charm Slots from Admin Assembly
  const rawCharmA = assembly?.nodes.find(
    (n) => n.id === "node-charm-slot-a" || n.id === "node-mx1osft6-vvk1" || (n.role === "charm" && n.x < 250)
  );
  const rawCharmB = assembly?.nodes.find(
    (n) => n.id === "node-charm-slot-b" || n.id === "node-mx0nxi2x-65ev" || (n.role === "charm" && n.x > 250)
  );

  const hasAdminCharmSlotA = Boolean(rawCharmA);
  const hasAdminCharmSlotB = closureConfig === "single_chain" ? false : Boolean(rawCharmB);
  const adminCharmPositionsCount = (hasAdminCharmSlotA ? 1 : 0) + (hasAdminCharmSlotB ? 1 : 0);

  // Charm slots hang at extension chain terminal ends
  // Compute chain end Y first (approximated from chain startY + hang)
  const chainAEndY = chainStartY + Math.max(68, 30 * 2.3);
  const charmSlotA: ResolvedHardwareNode = {
    id: rawCharmA?.id || "node-charm-slot-a",
    role: "charm",
    displayName: rawCharmA?.displayName || "Left Chain Charm Slot",
    x: epA.x - 16,  // Chain curves left by 16px
    y: chainAEndY + 8,
    rotationDeg: rawCharmA?.rotationDeg || 0,
    variantSku: rawCharmA?.variantSku,
  };

  const charmSlotB: ResolvedHardwareNode = {
    id: rawCharmB?.id || "node-mx0nxi2x-65ev",
    role: "charm",
    displayName: rawCharmB?.displayName || "Right Chain Charm Slot",
    x: epB.x + 16,  // Chain curves right by 16px
    y: chainAEndY + 8,
    rotationDeg: rawCharmB?.rotationDeg || 0,
    variantSku: rawCharmB?.variantSku,
  };

  // 4. Jump Rings from Admin Assembly
  const rawJrA = assembly?.nodes.find((n) => n.id === "node-jr-a" || (n.role === "jump_ring" && n.x < 250));
  const rawJrB = assembly?.nodes.find((n) => n.id === "node-jr-b" || (n.role === "jump_ring" && n.x > 250));

  const jumpRingA: ResolvedHardwareNode = {
    id: rawJrA?.id || "node-jr-a",
    role: "jump_ring",
    displayName: rawJrA?.displayName || "Jump Ring A",
    x: epA.x,
    y: jumpRingY,
    rotationDeg: rawJrA?.rotationDeg || -12,
    variantSku: rawJrA?.variantSku,
  };

  const jumpRingB: ResolvedHardwareNode = {
    id: rawJrB?.id || "node-jr-b",
    role: "jump_ring",
    displayName: rawJrB?.displayName || "Jump Ring B",
    x: epB.x,
    y: jumpRingY,
    rotationDeg: rawJrB?.rotationDeg || 12,
    variantSku: rawJrB?.variantSku,
  };

  // 5. Closure-Specific Extension Chains and Lobster Clasps
  const extensionChains: ResolvedExtensionChain[] = [];
  let directClasp: { id: string; x: number; y: number; rotationDeg: number } | null = null;

  // Find lobster clasp at Left Endpoint A
  const rawClaspA = assembly?.nodes.find(
    (n) => n.id === "node-clasp-a" || n.id === "node-clasp" || (n.role === "lobster_clasp" && n.x < 250)
  );

  // Lobster hook is placed at the left side endpoint with a connector for BOTH double and single configurations
  directClasp = {
    id: rawClaspA?.id || "node-clasp-a",
    x: epA.x - 5,
    y: epA.y + 40,
    rotationDeg: rawClaspA?.rotationDeg || 125,
  };

  if (closureConfig === "double_chain") {
    // Double Extension Chain: Both endpoints have a 30mm chain; Charms hang at the end of each chain
    const rawChainA = assembly?.nodes.find((n) => n.id === "node-chain-a" || (n.role === "extension_chain" && n.x < 250));
    const rawChainB = assembly?.nodes.find((n) => n.id === "node-chain-b" || (n.role === "extension_chain" && n.x > 250));

    const chainAStartX = epA.x;
    const chainALenMm = rawChainA?.chainConfig?.lengthMm || 30;
    const chainAHang = Math.max(68, chainALenMm * 2.3);

    extensionChains.push({
      id: rawChainA?.id || "node-chain-a",
      nodeId: rawChainA?.id || "node-chain-a",
      startX: chainAStartX,
      startY: chainStartY,
      endX: chainAStartX + (-1) * 16,
      endY: chainStartY + chainAHang,
      lengthMm: chainALenMm,
      curveDirection: "left",
      endWithClasp: false,
    });

    const chainBStartX = epB.x;
    const chainBLenMm = rawChainB?.chainConfig?.lengthMm || 30;
    const chainBHang = Math.max(68, chainBLenMm * 2.3);

    extensionChains.push({
      id: rawChainB?.id || "node-chain-b",
      nodeId: rawChainB?.id || "node-chain-b",
      startX: chainBStartX,
      startY: chainStartY,
      endX: chainBStartX + 1 * 16,
      endY: chainStartY + chainBHang,
      lengthMm: chainBLenMm,
      curveDirection: "right",
      endWithClasp: false,
    });
  } else {
    // Single Extension Chain: Left endpoint has 30mm chain; Right endpoint is catch jump ring
    const rawChainA = assembly?.nodes.find((n) => n.id === "node-chain-a" || (n.role === "extension_chain" && n.x < 250));

    const chainAStartX = epA.x;
    const chainALenMm = rawChainA?.chainConfig?.lengthMm || 30;
    const chainAHang = Math.max(68, chainALenMm * 2.3);

    extensionChains.push({
      id: rawChainA?.id || "node-chain-a",
      nodeId: rawChainA?.id || "node-chain-a",
      startX: chainAStartX,
      startY: chainStartY,
      endX: chainAStartX + (-1) * 16,
      endY: chainStartY + chainAHang,
      lengthMm: chainALenMm,
      curveDirection: "left",
      endWithClasp: false,
    });
  }

  // Structural Connections: Derived from Admin Assembly or canonically resolved for selected closure
  let connections: Array<{
    id: string;
    fromNodeId: string;
    toNodeId: string;
    type?: string;
  }> = [];

  if (closureConfig === "double_chain") {
    connections = [
      { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
      { id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" },
      { id: "conn-jr-a-to-clasp-a", fromNodeId: jumpRingA.id, toNodeId: directClasp!.id, type: "jumpring_to_clasp" },
      { id: "conn-jr-a-to-chain-a", fromNodeId: jumpRingA.id, toNodeId: "node-chain-a", type: "jumpring_to_chain" },
      { id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmSlotA.id, type: "chain_to_charm" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
      { id: "conn-jr-b-to-chain-b", fromNodeId: jumpRingB.id, toNodeId: "node-chain-b", type: "jumpring_to_chain" },
      { id: "conn-chain-b-to-charm-b", fromNodeId: "node-chain-b", toNodeId: charmSlotB.id, type: "chain_to_charm" },
    ];
  } else {
    connections = [
      { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
      { id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" },
      { id: "conn-jr-a-to-clasp-a", fromNodeId: jumpRingA.id, toNodeId: directClasp!.id, type: "jumpring_to_clasp" },
      { id: "conn-jr-a-to-chain-a", fromNodeId: jumpRingA.id, toNodeId: "node-chain-a", type: "jumpring_to_chain" },
      { id: "conn-chain-a-to-charm-a", fromNodeId: "node-chain-a", toNodeId: charmSlotA.id, type: "chain_to_charm" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
    ];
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
    adminCharmPositionsCount: adminCharmPositionsCount > 0 ? adminCharmPositionsCount : (closureConfig === "single_chain" ? 1 : 2),
    hasAdminCharmSlotA,
    hasAdminCharmSlotB,
  };
}
