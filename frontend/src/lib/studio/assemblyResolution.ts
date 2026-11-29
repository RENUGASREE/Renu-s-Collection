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
  metalFinish: "silver" | "gold"
): ResolvedCustomerHardware {
  const isDerivedFromAdmin = Boolean(assembly && Array.isArray(assembly.nodes) && assembly.nodes.length > 0);

  // 1. Endpoints from Admin Assembly
  const epA = assembly?.endpointA?.x ? { x: assembly.endpointA.x, y: Math.min(404, assembly.endpointA.y) } : { x: 185, y: 392 };
  const epB = assembly?.endpointB?.x ? { x: assembly.endpointB.x, y: Math.min(404, assembly.endpointB.y) } : { x: 315, y: 392 };

  // 2. Connectors from Admin Assembly
  const rawConnA = assembly?.nodes.find((n) => n.id === "node-mx0nw2ig-2qjp" || (n.role === "connector" && n.x < 250));
  const rawConnB = assembly?.nodes.find((n) => n.id === "node-mx0nx0og-0or0" || (n.role === "connector" && n.x > 250));

  const connectorA: ResolvedHardwareNode = {
    id: rawConnA?.id || "node-conn-a",
    role: "connector",
    displayName: rawConnA?.displayName || "Connector Placement Slot A",
    x: rawConnA?.x || 184,
    y: 392, // Aligned with wire endpoint loop in customer canvas
    rotationDeg: rawConnA?.rotationDeg || 0,
    variantSku: rawConnA?.variantSku,
  };

  const connectorB: ResolvedHardwareNode = {
    id: rawConnB?.id || "node-conn-b",
    role: "connector",
    displayName: rawConnB?.displayName || "Connector Placement Slot B",
    x: rawConnB?.x || 312,
    y: 392,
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

  const hasAdminCharmSlotA = closureConfig === "single_chain" ? false : Boolean(rawCharmA);
  const hasAdminCharmSlotB = Boolean(rawCharmB);
  const adminCharmPositionsCount = (hasAdminCharmSlotA ? 1 : 0) + (hasAdminCharmSlotB ? 1 : 0);

  // Charm slots hang gracefully below connectors within the 500x500 box (465px center)
  const charmSlotA: ResolvedHardwareNode = {
    id: rawCharmA?.id || "node-charm-slot-a",
    role: "charm",
    displayName: rawCharmA?.displayName || "Endpoint A Charm Slot",
    x: rawCharmA?.x || 194,
    y: rawCharmA?.y ? Math.min(468, rawCharmA.y) : 465,
    rotationDeg: rawCharmA?.rotationDeg || 0,
    variantSku: rawCharmA?.variantSku,
  };

  const charmSlotB: ResolvedHardwareNode = {
    id: rawCharmB?.id || "node-mx0nxi2x-65ev",
    role: "charm",
    displayName: rawCharmB?.displayName || "Endpoint B Charm Slot",
    x: rawCharmB?.x || 306,
    y: rawCharmB?.y ? Math.min(468, rawCharmB.y) : 465,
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
    x: rawJrA?.x || 185,
    y: 403,
    rotationDeg: rawJrA?.rotationDeg || -12,
    variantSku: rawJrA?.variantSku,
  };

  const jumpRingB: ResolvedHardwareNode = {
    id: rawJrB?.id || "node-jr-b",
    role: "jump_ring",
    displayName: rawJrB?.displayName || "Jump Ring B",
    x: rawJrB?.x || 315,
    y: 403,
    rotationDeg: rawJrB?.rotationDeg || 12,
    variantSku: rawJrB?.variantSku,
  };

  // 5. Closure-Specific Extension Chains and Lobster Clasps
  const extensionChains: ResolvedExtensionChain[] = [];
  let directClasp: { id: string; x: number; y: number; rotationDeg: number } | null = null;

  if (closureConfig === "double_chain") {
    // Double Extension Chain: Both endpoints have a 30mm chain; Chain B has the connecting lobster clasp
    const rawChainA = assembly?.nodes.find((n) => n.id === "node-chain-a" || (n.role === "extension_chain" && n.x < 250));
    const rawChainB = assembly?.nodes.find((n) => n.id === "node-chain-b" || (n.role === "extension_chain" && n.x > 250));

    extensionChains.push({
      id: rawChainA?.id || "node-chain-a",
      nodeId: rawChainA?.id || "node-chain-a",
      startX: rawChainA?.x || 185,
      startY: 409,
      lengthMm: rawChainA?.chainConfig?.lengthMm || 30,
      curveDirection: "left",
      endWithClasp: false,
    });

    extensionChains.push({
      id: rawChainB?.id || "node-chain-b",
      nodeId: rawChainB?.id || "node-chain-b",
      startX: rawChainB?.x || 315,
      startY: 409,
      lengthMm: rawChainB?.chainConfig?.lengthMm || 30,
      curveDirection: "right",
      endWithClasp: true, // Connecting clasp attached to chain B
    });
  } else {
    // Single Extension Chain: Right endpoint has 30mm chain; Left endpoint has attached lobster clasp
    const rawChainB = assembly?.nodes.find((n) => n.id === "node-chain-b" || (n.role === "extension_chain" && n.x > 250));
    const rawClaspA = assembly?.nodes.find((n) => n.id === "node-clasp-a" || (n.role === "lobster_clasp" && n.x < 250));

    extensionChains.push({
      id: rawChainB?.id || "node-chain-b",
      nodeId: rawChainB?.id || "node-chain-b",
      startX: rawChainB?.x || 315,
      startY: 409,
      lengthMm: rawChainB?.chainConfig?.lengthMm || 30,
      curveDirection: "right",
      endWithClasp: false,
    });

    directClasp = {
      id: rawClaspA?.id || "node-clasp-a",
      x: rawClaspA?.x || 195,
      y: rawClaspA?.y || 440,
      rotationDeg: rawClaspA?.rotationDeg || 125,
    };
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
      { id: "conn-jr-a-to-chain-a", fromNodeId: jumpRingA.id, toNodeId: "node-chain-a", type: "jumpring_to_chain" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
      { id: "conn-jr-b-to-chain-b", fromNodeId: jumpRingB.id, toNodeId: "node-chain-b", type: "jumpring_to_chain" },
      { id: "conn-chain-b-to-clasp", fromNodeId: "node-chain-b", toNodeId: "node-clasp", type: "chain_to_clasp" },
      { id: "conn-clasp-to-chain-a", fromNodeId: "node-clasp", toNodeId: "node-chain-a", type: "clasp_to_opposite_chain" },
      { id: "conn-conn-a-to-charm-a", fromNodeId: connectorA.id, toNodeId: charmSlotA.id, type: "connector_to_charm" },
      { id: "conn-conn-b-to-charm-b", fromNodeId: connectorB.id, toNodeId: charmSlotB.id, type: "connector_to_charm" },
    ];
  } else {
    connections = [
      { id: "conn-mw-to-conn-a", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorA.id, type: "endpoint_to_connector" },
      { id: "conn-conn-a-to-jr-a", fromNodeId: connectorA.id, toNodeId: jumpRingA.id, type: "connector_to_jumpring" },
      { id: "conn-jr-a-to-clasp-a", fromNodeId: jumpRingA.id, toNodeId: "node-clasp-a", type: "jumpring_to_clasp" },
      { id: "conn-mw-to-conn-b", fromNodeId: "node-mx0nv47u-k75e", toNodeId: connectorB.id, type: "endpoint_to_connector" },
      { id: "conn-conn-b-to-jr-b", fromNodeId: connectorB.id, toNodeId: jumpRingB.id, type: "connector_to_jumpring" },
      { id: "conn-jr-b-to-chain-b", fromNodeId: jumpRingB.id, toNodeId: "node-chain-b", type: "jumpring_to_chain" },
      { id: "conn-clasp-to-chain-b", fromNodeId: "node-clasp-a", toNodeId: "node-chain-b", type: "clasp_to_chain" },
      { id: "conn-conn-a-to-charm-a", fromNodeId: connectorA.id, toNodeId: charmSlotA.id, type: "connector_to_charm" },
      { id: "conn-conn-b-to-charm-b", fromNodeId: connectorB.id, toNodeId: charmSlotB.id, type: "connector_to_charm" },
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
