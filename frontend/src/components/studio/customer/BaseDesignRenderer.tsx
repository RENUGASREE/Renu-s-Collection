import React, { useMemo } from "react";
import type {
  IBaseDesign,
  IBaseDesignNode,
  IBaseDesignConnection,
  IBaseDesignVariant,
  IResolvedBaseDesign,
} from "@/types/baseDesign.types";

interface BaseDesignRendererProps {
  baseDesign: IBaseDesign;
  nodes: IBaseDesignNode[];
  connections: IBaseDesignConnection[];
  variant?: IBaseDesignVariant;
  closureConfig?: "no_hanging" | "single_hanging" | "double_hanging";
  metalFinish?: "silver" | "gold" | "none";
  width?: number;
  height?: number;
  className?: string;
}

/**
 * Pure Data-Driven Base Design Renderer
 * Renders bracelet base designs exactly as configured in admin panel
 * No hardcoding - all positions, nodes, and connections come from database
 */
export function BaseDesignRenderer({
  baseDesign,
  nodes,
  connections,
  variant,
  closureConfig = "no_hanging",
  metalFinish = "silver",
  width = 500,
  height = 500,
  className = "",
}: BaseDesignRendererProps) {
  // Resolve the final design by applying variant overrides
  const resolvedDesign = useMemo((): IResolvedBaseDesign => {
    let finalNodes = [...nodes];
    let finalConnections = [...connections];

    // Apply variant overrides if provided
    if (variant) {
      // Apply node overrides
      if (variant.override_nodes) {
        finalNodes = finalNodes.map((node) => {
          const override = variant.override_nodes[node.node_key];
          if (override) {
            return { ...node, ...override };
          }
          return node;
        });
      }

      // Apply connection overrides
      if (variant.override_connections) {
        finalConnections = finalConnections.map((conn) => {
          const override = variant.override_connections[conn.connection_key];
          if (override) {
            return { ...conn, ...override };
          }
          return conn;
        });
      }

      // Add additional nodes
      if (variant.additional_nodes && variant.additional_nodes.length > 0) {
        finalNodes = [...finalNodes, ...variant.additional_nodes as IBaseDesignNode[]];
      }

      // Add additional connections
      if (variant.additional_connections && variant.additional_connections.length > 0) {
        finalConnections = [...finalConnections, ...variant.additional_connections as IBaseDesignConnection[]];
      }
    }

    // Filter by closure config and metal finish applicability
    finalNodes = finalNodes.filter((node) => {
      const closureApplicable = node.closure_applicability.includes(closureConfig);
      const finishApplicable = node.finish_applicability.includes(metalFinish) || node.finish_applicability.includes("none");
      return closureApplicable && finishApplicable;
    });

    finalConnections = finalConnections.filter((conn) => {
      const closureApplicable = conn.closure_applicability.includes(closureConfig);
      const finishApplicable = conn.finish_applicability.includes(metalFinish) || conn.finish_applicability.includes("none");
      return closureApplicable && finishApplicable;
    });

    return {
      base: baseDesign,
      nodes: finalNodes,
      connections: finalConnections,
      variant,
    };
  }, [baseDesign, nodes, connections, variant, closureConfig, metalFinish]);

  // Get node color based on role
  const getNodeColor = (role: string, metalFinish: string) => {
    const colors: Record<string, { silver: string; gold: string }> = {
      connector: { silver: "#3b82f6", gold: "#d4af37" },
      attachment_point: { silver: "#10b981", gold: "#c5a059" },
      charm_slot: { silver: "#f59e0b", gold: "#ffd700" },
      lobster_clasp: { silver: "#ef4444", gold: "#b8860b" },
      jump_ring: { silver: "#8b5cf6", gold: "#daa520" },
      extension_chain: { silver: "#06b6d4", gold: "#cd7f32" },
      bracelet_base: { silver: "#6b7280", gold: "#8b7355" },
    };
    return colors[role]?.[metalFinish] || colors[role]?.silver || "#6b7280";
  };

  // Render node
  const renderNode = (node: IBaseDesignNode) => {
    const color = getNodeColor(node.role, metalFinish);
    const isVisible = node.visible;

    if (!isVisible) return null;

    return (
      <div
        key={node.id}
        className="absolute transition-all"
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          height: node.height,
          transform: `rotate(${node.rotation_deg}deg)`,
          zIndex: node.z_index,
        }}
      >
        {/* Node visual based on role */}
        {node.role === "connector" && (
          <div
            className="w-full h-full rounded-full border-2 border-white/30"
            style={{ backgroundColor: color }}
          />
        )}
        {node.role === "charm_slot" && (
          <div
            className="w-full h-full rounded border-2 border-white/30 flex items-center justify-center"
            style={{ backgroundColor: color }}
          >
            <div className="w-1/2 h-1/2 rounded-full bg-white/50" />
          </div>
        )}
        {node.role === "lobster_clasp" && (
          <div
            className="w-full h-full rounded border-2 border-white/30"
            style={{ backgroundColor: color }}
          >
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1/3 h-1/2 bg-white/50 rounded-full" />
          </div>
        )}
        {node.role === "jump_ring" && (
          <div
            className="w-full h-full rounded-full border-4 border-white/50"
            style={{ backgroundColor: "transparent", borderColor: color }}
          />
        )}
        {node.role === "extension_chain" && (
          <div
            className="w-full h-full border-2 border-white/30"
            style={{
              backgroundColor: "transparent",
              borderColor: color,
              backgroundImage: `linear-gradient(${color} 2px, transparent 2px)`,
              backgroundSize: `100% ${node.config_data?.chain_config?.link_spacing_px || 7}px`,
            }}
          />
        )}
        {node.role === "bracelet_base" && (
          <div
            className="w-full h-full rounded-full border-4 border-dashed"
            style={{ borderColor: color }}
          />
        )}
        {node.role === "attachment_point" && (
          <div
            className="w-full h-full rounded-full border-2 border-dashed"
            style={{ borderColor: color }}
          />
        )}
      </div>
    );
  };

  // Render connection line
  const renderConnection = (connection: IBaseDesignConnection) => {
    const fromNode = resolvedDesign.nodes.find((n) => n.node_key === connection.from_node_key);
    const toNode = resolvedDesign.nodes.find((n) => n.node_key === connection.to_node_key);

    if (!fromNode || !toNode) return null;

    const x1 = fromNode.x + fromNode.width / 2;
    const y1 = fromNode.y + fromNode.height / 2;
    const x2 = toNode.x + toNode.width / 2;
    const y2 = toNode.y + toNode.height / 2;

    const isDashed = connection.connection_type === "interlocking";
    const lineColor = metalFinish === "gold" ? "#d4af37" : "#6b7280";

    return (
      <svg
        key={connection.id}
        className="absolute top-0 left-0 w-full h-full pointer-events-none"
        style={{ zIndex: 5 }}
      >
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={lineColor}
          strokeWidth={2}
          strokeDasharray={isDashed ? "5,5" : "0"}
        />
      </svg>
    );
  };

  // Render base shape (circular, linear, etc.)
  const renderBaseShape = () => {
    const { base_type, base_shape_data } = baseDesign;

    if (base_type === "circular_360" || base_type === "memory_wire_loop") {
      const radius = base_shape_data?.radius || 150;
      const centerX = base_shape_data?.center_x || 250;
      const centerY = base_shape_data?.center_y || 250;
      const color = metalFinish === "gold" ? "#d4af37" : "#6b7280";

      return (
        <svg className="absolute top-0 left-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
          <circle
            cx={centerX}
            cy={centerY}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={4}
            strokeDasharray="10,5"
          />
        </svg>
      );
    }

    if (base_type === "elastic_loop") {
      const radius = base_shape_data?.radius || 150;
      const centerX = base_shape_data?.center_x || 250;
      const centerY = base_shape_data?.center_y || 250;
      const color = "#8b5cf6"; // Elastic thread is typically purple

      return (
        <svg className="absolute top-0 left-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
          <circle
            cx={centerX}
            cy={centerY}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={3}
          />
        </svg>
      );
    }

    if (base_type === "linear") {
      const color = metalFinish === "gold" ? "#d4af37" : "#6b7280";
      return (
        <svg className="absolute top-0 left-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
          <line
            x1={50}
            y1={250}
            x2={450}
            y2={250}
            stroke={color}
            strokeWidth={4}
            strokeDasharray="10,5"
          />
        </svg>
      );
    }

    return null;
  };

  return (
    <div
      className={`relative ${className}`}
      style={{ width, height }}
    >
      {/* Canvas background */}
      <div
        className="absolute inset-0 bg-gray-100 rounded-lg"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(0,0,0,0.05) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(0,0,0,0.05) 1px, transparent 1px)
          `,
          backgroundSize: "20px 20px",
        }}
      />

      {/* Base shape */}
      {renderBaseShape()}

      {/* Connections */}
      {resolvedDesign.connections.map(renderConnection)}

      {/* Nodes */}
      {resolvedDesign.nodes.map(renderNode)}

      {/* Info overlay */}
      <div className="absolute top-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded">
        {baseDesign.name}
      </div>
    </div>
  );
}
