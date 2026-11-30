import React, { useState, useRef, useCallback, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { createNode, updateNode, createConnection, updateConnection } from "@/lib/studio/baseDesignApi";
import type {
  IBaseDesign,
  IBaseDesignComplete,
  IBaseDesignNode,
  IBaseDesignConnection,
  ICanvasEditorState,
} from "@/types/baseDesign.types";
import {
  Plus,
  Trash2,
  Save,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Move,
  Link as LinkIcon,
  Circle,
  Square,
  Settings,
  Eye,
  EyeOff,
} from "lucide-react";

interface BaseDesignCanvasEditorProps {
  baseDesign?: IBaseDesignComplete | null;
  onSave?: (baseDesign: IBaseDesignComplete) => void;
  onCancel?: () => void;
}

export function BaseDesignCanvasEditor({
  baseDesign,
  onSave,
  onCancel,
}: BaseDesignCanvasEditorProps) {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLDivElement>(null);
  
  const [state, setState] = useState<ICanvasEditorState>({
    baseDesign: baseDesign || null,
    nodes: baseDesign?.nodes || [],
    connections: baseDesign?.connections || [],
    selectedNodeId: null,
    selectedConnectionId: null,
    isDragging: false,
    dragOffset: { x: 0, y: 0 },
    zoom: 1,
    pan: { x: 0, y: 0 },
    closureConfig: "no_hanging",
    metalFinish: "silver",
  });

  const [showNodeEditor, setShowNodeEditor] = useState(false);
  const [showConnectionEditor, setShowConnectionEditor] = useState(false);
  const [editingNode, setEditingNode] = useState<IBaseDesignNode | null>(null);
  const [editingConnection, setEditingConnection] = useState<IBaseDesignConnection | null>(null);

  // Handle canvas click to deselect
  const handleCanvasClick = useCallback((e: React.MouseEvent) => {
    if (e.target === canvasRef.current) {
      setState((prev) => ({
        ...prev,
        selectedNodeId: null,
        selectedConnectionId: null,
      }));
    }
  }, []);

  // Handle node selection
  const handleNodeClick = useCallback((e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    setState((prev) => ({
      ...prev,
      selectedNodeId: nodeId,
      selectedConnectionId: null,
    }));
  }, []);

  // Handle connection selection
  const handleConnectionClick = useCallback((e: React.MouseEvent, connectionId: string) => {
    e.stopPropagation();
    setState((prev) => ({
      ...prev,
      selectedConnectionId: connectionId,
      selectedNodeId: null,
    }));
  }, []);

  // Handle node drag start
  const handleNodeDragStart = useCallback((e: React.MouseEvent, node: IBaseDesignNode) => {
    e.stopPropagation();
    setState((prev) => ({
      ...prev,
      isDragging: true,
      dragOffset: {
        x: e.clientX - node.x,
        y: e.clientY - node.y,
      },
    }));
  }, []);

  // Handle node drag
  const handleNodeDrag = useCallback((e: React.MouseEvent) => {
    if (!state.isDragging || !state.selectedNodeId) return;
    
    const newX = e.clientX - state.dragOffset.x;
    const newY = e.clientY - state.dragOffset.y;
    
    setState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((node) =>
        node.id === prev.selectedNodeId
          ? { ...node, x: newX, y: newY }
          : node
      ),
    }));
  }, [state.isDragging, state.selectedNodeId, state.dragOffset]);

  // Handle node drag end
  const handleNodeDragEnd = useCallback(() => {
    setState((prev) => ({
      ...prev,
      isDragging: false,
    }));
  }, []);

  // Add new node
  const addNode = useCallback(() => {
    const newNode: IBaseDesignNode = {
      id: `node-${Date.now()}`,
      base_design_id: state.baseDesign?.id || "",
      node_key: `node-${state.nodes.length + 1}`,
      role: "connector",
      display_name: `Node ${state.nodes.length + 1}`,
      x: 250,
      y: 250,
      width: 16,
      height: 16,
      rotation_deg: 0,
      z_index: 10,
      visible: true,
      is_customer_selectable: false,
      is_required: false,
      default_material_id: null,
      default_variant_sku: null,
      allowed_material_ids: [],
      allowed_variant_skus: [],
      config_data: {},
      closure_applicability: ["no_hanging", "single_hanging", "double_hanging"],
      finish_applicability: ["silver", "gold"],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
      selectedNodeId: newNode.id,
    }));
    setEditingNode(newNode);
    setShowNodeEditor(true);
  }, [state.baseDesign?.id, state.nodes.length]);

  // Delete selected node
  const deleteSelectedNode = useCallback(() => {
    if (!state.selectedNodeId) return;

    setState((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((node) => node.id !== prev.selectedNodeId),
      connections: prev.connections.filter(
        (conn) =>
          conn.from_node_key !== state.selectedNodeId &&
          conn.to_node_key !== state.selectedNodeId
      ),
      selectedNodeId: null,
    }));

    toast({
      title: "Node deleted",
      description: "The node has been removed from the design.",
    });
  }, [state.selectedNodeId, toast]);

  // Add new connection
  const addConnection = useCallback(() => {
    if (state.nodes.length < 2) {
      toast({
        title: "Cannot add connection",
        description: "You need at least 2 nodes to create a connection.",
        variant: "destructive",
      });
      return;
    }

    const newConnection: IBaseDesignConnection = {
      id: `conn-${Date.now()}`,
      base_design_id: state.baseDesign?.id || "",
      connection_key: `conn-${state.connections.length + 1}`,
      from_node_key: state.nodes[0].node_key,
      to_node_key: state.nodes[1].node_key,
      connection_type: "structural",
      config_data: {},
      closure_applicability: ["no_hanging", "single_hanging", "double_hanging"],
      finish_applicability: ["silver", "gold"],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      connections: [...prev.connections, newConnection],
      selectedConnectionId: newConnection.id,
    }));
    setEditingConnection(newConnection);
    setShowConnectionEditor(true);
  }, [state.baseDesign?.id, state.nodes, state.connections.length, toast]);

  // Delete selected connection
  const deleteSelectedConnection = useCallback(() => {
    if (!state.selectedConnectionId) return;

    setState((prev) => ({
      ...prev,
      connections: prev.connections.filter(
        (conn) => conn.id !== prev.selectedConnectionId
      ),
      selectedConnectionId: null,
    }));

    toast({
      title: "Connection deleted",
      description: "The connection has been removed from the design.",
    });
  }, [state.selectedConnectionId, toast]);

  // Save design
  const saveDesign = useCallback(async () => {
    if (!state.baseDesign) {
      toast({
        title: "Cannot save",
        description: "No base design to save.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Save nodes
      for (const node of state.nodes) {
        if (node.id.startsWith("node-")) {
          // New node
          await createNode(state.baseDesign.id, node);
        } else {
          // Existing node
          await updateNode(node.id, node);
        }
      }

      // Save connections
      for (const connection of state.connections) {
        if (connection.id.startsWith("conn-")) {
          // New connection
          await createConnection(state.baseDesign.id, connection);
        } else {
          // Existing connection
          await updateConnection(connection.id, connection);
        }
      }

      toast({
        title: "Design saved",
        description: "Your base design has been saved successfully.",
      });

      // Convert to complete type for callback
      const completeDesign: IBaseDesignComplete = {
        ...state.baseDesign,
        nodes: state.nodes,
        connections: state.connections,
        variants: [],
      };
      onSave?.(completeDesign);
    } catch (error) {
      console.error("Error saving design:", error);
      toast({
        title: "Save failed",
        description: "Failed to save the design. Please try again.",
        variant: "destructive",
      });
    }
  }, [state.baseDesign, state.nodes, state.connections, toast, onSave]);

  // Zoom controls
  const handleZoomIn = useCallback(() => {
    setState((prev) => ({
      ...prev,
      zoom: Math.min(prev.zoom + 0.1, 3),
    }));
  }, []);

  const handleZoomOut = useCallback(() => {
    setState((prev) => ({
      ...prev,
      zoom: Math.max(prev.zoom - 0.1, 0.5),
    }));
  }, []);

  const handleResetZoom = useCallback(() => {
    setState((prev) => ({
      ...prev,
      zoom: 1,
      pan: { x: 0, y: 0 },
    }));
  }, []);

  // Get node color based on role
  const getNodeColor = (role: string) => {
    const colors: Record<string, string> = {
      connector: "#3b82f6",
      attachment_point: "#10b981",
      charm_slot: "#f59e0b",
      lobster_clasp: "#ef4444",
      jump_ring: "#8b5cf6",
      extension_chain: "#06b6d4",
      bracelet_base: "#6b7280",
    };
    return colors[role] || "#6b7280";
  };

  // Render node
  const renderNode = (node: IBaseDesignNode) => {
    const isSelected = state.selectedNodeId === node.id;
    const color = getNodeColor(node.role);

    return (
      <div
        key={node.id}
        className={`absolute cursor-move transition-all ${
          isSelected ? "ring-2 ring-white ring-offset-2 ring-offset-black" : ""
        } ${!node.visible ? "opacity-30" : ""}`}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          height: node.height,
          transform: `rotate(${node.rotation_deg}deg) scale(${state.zoom})`,
          zIndex: node.z_index,
        }}
        onClick={(e) => handleNodeClick(e, node.id)}
        onMouseDown={(e) => handleNodeDragStart(e, node)}
      >
        <div
          className="w-full h-full rounded-full flex items-center justify-center"
          style={{ backgroundColor: color }}
        >
          {node.role === "connector" && <Circle size={12} className="text-white" />}
          {node.role === "charm_slot" && <Square size={12} className="text-white" />}
        </div>
        <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-xs text-white whitespace-nowrap bg-black/50 px-1 rounded">
          {node.display_name}
        </div>
      </div>
    );
  };

  // Render connection line
  const renderConnection = (connection: IBaseDesignConnection) => {
    const fromNode = state.nodes.find((n) => n.node_key === connection.from_node_key);
    const toNode = state.nodes.find((n) => n.node_key === connection.to_node_key);

    if (!fromNode || !toNode) return null;

    const isSelected = state.selectedConnectionId === connection.id;

    const x1 = fromNode.x + fromNode.width / 2;
    const y1 = fromNode.y + fromNode.height / 2;
    const x2 = toNode.x + toNode.width / 2;
    const y2 = toNode.y + toNode.height / 2;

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
          stroke={isSelected ? "#ffffff" : "#6b7280"}
          strokeWidth={isSelected ? 3 : 2}
          strokeDasharray={connection.connection_type === "interlocking" ? "5,5" : "0"}
          onClick={(e) => handleConnectionClick(e, connection.id)}
          className="pointer-events-auto cursor-pointer"
        />
      </svg>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between p-4 border-b bg-muted">
        <div className="flex items-center gap-2">
          <Button onClick={addNode} size="sm">
            <Plus className="w-4 h-4 mr-2" />
            Add Node
          </Button>
          <Button onClick={addConnection} size="sm" variant="outline">
            <LinkIcon className="w-4 h-4 mr-2" />
            Add Connection
          </Button>
          {state.selectedNodeId && (
            <Button
              onClick={deleteSelectedNode}
              size="sm"
              variant="destructive"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete Node
            </Button>
          )}
          {state.selectedConnectionId && (
            <Button
              onClick={deleteSelectedConnection}
              size="sm"
              variant="destructive"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete Connection
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={handleZoomOut} size="sm" variant="outline">
            <ZoomOut className="w-4 h-4" />
          </Button>
          <span className="text-sm font-mono">{Math.round(state.zoom * 100)}%</span>
          <Button onClick={handleZoomIn} size="sm" variant="outline">
            <ZoomIn className="w-4 h-4" />
          </Button>
          <Button onClick={handleResetZoom} size="sm" variant="outline">
            <RotateCcw className="w-4 h-4" />
          </Button>
          <div className="w-px h-6 bg-border mx-2" />
          <Button onClick={saveDesign} size="sm">
            <Save className="w-4 h-4 mr-2" />
            Save
          </Button>
          {onCancel && (
            <Button onClick={onCancel} size="sm" variant="outline">
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className="flex-1 relative bg-gray-900 overflow-hidden"
        onClick={handleCanvasClick}
        onMouseMove={handleNodeDrag}
        onMouseUp={handleNodeDragEnd}
        onMouseLeave={handleNodeDragEnd}
      >
        {/* Grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)
            `,
            backgroundSize: "20px 20px",
          }}
        />

        {/* Connections */}
        {state.connections.map(renderConnection)}

        {/* Nodes */}
        {state.nodes.map(renderNode)}

        {/* Info panel */}
        <div className="absolute bottom-4 left-4 bg-black/80 text-white p-3 rounded-lg text-sm">
          <div className="font-semibold mb-1">Canvas Info</div>
          <div>Nodes: {state.nodes.length}</div>
          <div>Connections: {state.connections.length}</div>
          <div>Zoom: {Math.round(state.zoom * 100)}%</div>
        </div>

        {/* Selected node info */}
        {state.selectedNodeId && (
          <div className="absolute bottom-4 right-4 bg-black/80 text-white p-3 rounded-lg text-sm">
            <div className="font-semibold mb-1">Selected Node</div>
            {state.nodes
              .filter((n) => n.id === state.selectedNodeId)
              .map((node) => (
                <div key={node.id}>
                  <div>Name: {node.display_name}</div>
                  <div>Role: {node.role}</div>
                  <div>Position: ({node.x}, {node.y})</div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Node Editor Dialog */}
      {showNodeEditor && editingNode && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Edit Node</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="node-name">Display Name</Label>
                <Input
                  id="node-name"
                  value={editingNode.display_name}
                  onChange={(e) =>
                    setEditingNode({ ...editingNode, display_name: e.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor="node-role">Role</Label>
                <Select
                  value={editingNode.role}
                  onValueChange={(value) =>
                    setEditingNode({ ...editingNode, role: value as any })
                  }
                >
                  <SelectTrigger id="node-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="connector">Connector</SelectItem>
                    <SelectItem value="attachment_point">Attachment Point</SelectItem>
                    <SelectItem value="charm_slot">Charm Slot</SelectItem>
                    <SelectItem value="lobster_clasp">Lobster Clasp</SelectItem>
                    <SelectItem value="jump_ring">Jump Ring</SelectItem>
                    <SelectItem value="extension_chain">Extension Chain</SelectItem>
                    <SelectItem value="bracelet_base">Bracelet Base</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Label htmlFor="node-x">X Position</Label>
                  <Input
                    id="node-x"
                    type="number"
                    value={editingNode.x}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, x: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="flex-1">
                  <Label htmlFor="node-y">Y Position</Label>
                  <Input
                    id="node-y"
                    type="number"
                    value={editingNode.y}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, y: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Label htmlFor="node-width">Width</Label>
                  <Input
                    id="node-width"
                    type="number"
                    value={editingNode.width}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, width: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="flex-1">
                  <Label htmlFor="node-height">Height</Label>
                  <Input
                    id="node-height"
                    type="number"
                    value={editingNode.height}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, height: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="node-rotation">Rotation (degrees)</Label>
                <Input
                  id="node-rotation"
                  type="number"
                  value={editingNode.rotation_deg}
                  onChange={(e) =>
                    setEditingNode({ ...editingNode, rotation_deg: Number(e.target.value) })
                  }
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="node-visible"
                  checked={editingNode.visible}
                  onChange={(e) =>
                    setEditingNode({ ...editingNode, visible: e.target.checked })
                  }
                />
                <Label htmlFor="node-visible">Visible</Label>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    setState((prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === editingNode.id ? editingNode : n
                      ),
                    }));
                    setShowNodeEditor(false);
                  }}
                  className="flex-1"
                >
                  Save
                </Button>
                <Button
                  onClick={() => setShowNodeEditor(false)}
                  variant="outline"
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Connection Editor Dialog */}
      {showConnectionEditor && editingConnection && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Edit Connection</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="conn-type">Connection Type</Label>
                <Select
                  value={editingConnection.connection_type}
                  onValueChange={(value) =>
                    setEditingConnection({ ...editingConnection, connection_type: value })
                  }
                >
                  <SelectTrigger id="conn-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="structural">Structural</SelectItem>
                    <SelectItem value="interlocking">Interlocking</SelectItem>
                    <SelectItem value="chain_to_charm">Chain to Charm</SelectItem>
                    <SelectItem value="connector_to_clasp">Connector to Clasp</SelectItem>
                    <SelectItem value="connector_to_jumpring">Connector to Jump Ring</SelectItem>
                    <SelectItem value="jumpring_to_clasp">Jump Ring to Clasp</SelectItem>
                    <SelectItem value="jumpring_to_chain">Jump Ring to Chain</SelectItem>
                    <SelectItem value="endpoint_to_connector">Endpoint to Connector</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="conn-from">From Node</Label>
                <Select
                  value={editingConnection.from_node_key}
                  onValueChange={(value) =>
                    setEditingConnection({ ...editingConnection, from_node_key: value })
                  }
                >
                  <SelectTrigger id="conn-from">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {state.nodes.map((node) => (
                      <SelectItem key={node.node_key} value={node.node_key}>
                        {node.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="conn-to">To Node</Label>
                <Select
                  value={editingConnection.to_node_key}
                  onValueChange={(value) =>
                    setEditingConnection({ ...editingConnection, to_node_key: value })
                  }
                >
                  <SelectTrigger id="conn-to">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {state.nodes.map((node) => (
                      <SelectItem key={node.node_key} value={node.node_key}>
                        {node.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    setState((prev) => ({
                      ...prev,
                      connections: prev.connections.map((c) =>
                        c.id === editingConnection.id ? editingConnection : c
                      ),
                    }));
                    setShowConnectionEditor(false);
                  }}
                  className="flex-1"
                >
                  Save
                </Button>
                <Button
                  onClick={() => setShowConnectionEditor(false)}
                  variant="outline"
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
