import type { IBaseDesignNode, IBaseDesignConnection, IBaseDesignVariant } from "../types/baseDesign.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { env } from "../config/env.js";

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface BaseDesignAIPromptInput {
  prompt: string;
  category?: string;
  baseType?: 'circular_360' | 'linear' | 'custom' | 'elastic_loop' | 'memory_wire_loop';
  canvasWidth?: number;
  canvasHeight?: number;
  closureConfigs?: ('no_hanging' | 'single_hanging' | 'double_hanging')[];
  metalFinishes?: ('silver' | 'gold' | 'none')[];
}

export interface AIBaseDesignSuggestion {
  name: string;
  description: string;
  baseType: 'circular_360' | 'linear' | 'custom' | 'elastic_loop' | 'memory_wire_loop';
  canvasWidth: number;
  canvasHeight: number;
  viewBox: string;
  baseShapeData?: Record<string, any>;
  nodes: Partial<IBaseDesignNode>[];
  connections: Partial<IBaseDesignConnection>[];
  variants: Partial<IBaseDesignVariant>[];
}

// ============================================================================
// AI-POWERED BASE DESIGN GENERATION
// ============================================================================

export async function generateBaseDesignSuggestions(
  input: BaseDesignAIPromptInput
): Promise<AIBaseDesignSuggestion[]> {
  const geminiApiKey = env.GEMINI_API_KEY;
  const geminiModel = env.GEMINI_MODEL || "gemini-2.5-flash";

  if (!geminiApiKey) {
    throw new AppError("AI service is not configured. Please set GEMINI_API_KEY.", 500);
  }

  try {
    const suggestions = await queryGeminiForBaseDesigns({
      apiKey: geminiApiKey,
      model: geminiModel,
      prompt: input.prompt,
      category: input.category,
      baseType: input.baseType,
      canvasWidth: input.canvasWidth,
      canvasHeight: input.canvasHeight,
      closureConfigs: input.closureConfigs,
      metalFinishes: input.metalFinishes,
    });

    return suggestions;
  } catch (err: any) {
    console.error("[Base Design AI] Failed to generate suggestions:", err);
    throw new AppError("Failed to generate AI base design suggestions", 500);
  }
}

// ============================================================================
// GEMINI PROVIDER INTEGRATION FOR BASE DESIGNS
// ============================================================================

async function queryGeminiForBaseDesigns(params: {
  apiKey: string;
  model?: string;
  prompt: string;
  category?: string;
  baseType?: string;
  canvasWidth?: number;
  canvasHeight?: number;
  closureConfigs?: string[];
  metalFinishes?: string[];
}): Promise<AIBaseDesignSuggestion[]> {
  const model = params.model || "gemini-2.5-flash";

  const systemInstruction = `You are an expert jewelry designer at Renu's Collections boutique studio.
Your goal is to suggest 1 to 2 base bracelet designs based on the customer's request.

BASE DESIGN STRUCTURE RULES:
1. Base designs define the canvas shape and hardware layout for bracelets.
2. 'baseType' must be one of: circular_360, linear, custom, elastic_loop, memory_wire_loop.
3. 'nodes' represent hardware elements: connectors, attachment points, charm slots, clasps, jump rings, extension chains.
4. 'connections' define relationships between nodes: structural, interlocking, chain_to_charm, connector_to_clasp, etc.
5. 'variants' allow different configurations for closure (no_hanging, single_hanging, double_hanging) and metal finish (silver, gold, none).
6. Canvas dimensions should be appropriate for jewelry design (typically 300-600px range).
7. Node positions (x, y) must be within canvas bounds.
8. Return STRICTLY valid JSON conforming to the requested schema. No markdown code fences.`;

  const userQuery = `Customer Request: "${params.prompt}"
Category: ${params.category || "Bracelet"}
Base Type: ${params.baseType || "auto-suggest"}
Canvas Size: ${params.canvasWidth || 500}x${params.canvasHeight || 500}px
Closure Configs: ${params.closureConfigs?.join(", ") || "no_hanging, single_hanging, double_hanging"}
Metal Finishes: ${params.metalFinishes?.join(", ") || "silver, gold"}

JSON Schema:
{
  "suggestions": [
    {
      "name": "Design Name",
      "description": "Brief description of the design",
      "baseType": "circular_360 | linear | custom | elastic_loop | memory_wire_loop",
      "canvasWidth": 500,
      "canvasHeight": 500,
      "viewBox": "0 0 500 500",
      "baseShapeData": { "radius": 200, "center_x": 250, "center_y": 250 },
      "nodes": [
        {
          "node_key": "unique_key",
          "role": "connector | attachment_point | charm_slot | lobster_clasp | jump_ring | extension_chain",
          "display_name": "Display Name",
          "x": 250,
          "y": 250,
          "width": 40,
          "height": 40,
          "rotation_deg": 0,
          "z_index": 1,
          "visible": true,
          "is_customer_selectable": false,
          "is_required": true,
          "closure_applicability": ["no_hanging", "single_hanging", "double_hanging"],
          "finish_applicability": ["silver", "gold"],
          "config_data": {}
        }
      ],
      "connections": [
        {
          "connection_key": "unique_key",
          "from_node_key": "node1",
          "to_node_key": "node2",
          "connection_type": "structural | interlocking | chain_to_charm | connector_to_clasp",
          "closure_applicability": ["no_hanging", "single_hanging", "double_hanging"],
          "finish_applicability": ["silver", "gold"],
          "config_data": {}
        }
      ],
      "variants": [
        {
          "variant_name": "Silver No Hanging",
          "closure_config": "no_hanging",
          "metal_finish": "silver"
        }
      ]
    }
  ]
}`;

  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": params.apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemInstruction}\n\n${userQuery}` }] }],
          generationConfig: {
            temperature: 0.5,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(10000), // 10-second timeout
      }
    );
  } catch (fetchErr: any) {
    const isTimeout = fetchErr?.name === "TimeoutError" || fetchErr?.name === "AbortError";
    throw new Error(isTimeout ? "timeout" : "network_error");
  }

  if (!response.ok) {
    throw new Error(`http_${response.status}`);
  }

  let parsed: any;
  try {
    const result = (await response.json()) as any;
    const textContent = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textContent) return [];
    parsed = JSON.parse(textContent);
  } catch {
    throw new Error("malformed_response");
  }

  return Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
}

// ============================================================================
// CATALOGUE-GROUNDED FALLBACK (Simple Template-Based)
// ============================================================================

export async function generateTemplateBaseDesign(
  _category: string,
  baseType: string
): Promise<AIBaseDesignSuggestion> {
  const canvasSize = 500;
  
  // Simple template based on base type
  const templates: Record<string, Partial<AIBaseDesignSuggestion>> = {
    memory_wire_loop: {
      name: "Memory Wire Loop Template",
      description: "Standard memory wire bracelet with gap for closure",
      baseType: "memory_wire_loop",
      canvasWidth: canvasSize,
      canvasHeight: canvasSize,
      viewBox: "0 0 500 500",
      baseShapeData: {
        radius: 180,
        center_x: 250,
        center_y: 250,
        arc_start_deg: 108,
        arc_end_deg: 72,
      },
      nodes: [
        {
          node_key: "left_connector",
          role: "connector",
          display_name: "Left Connector",
          x: 100,
          y: 250,
          width: 30,
          height: 30,
          rotation_deg: 0,
          z_index: 2,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          closure_applicability: ["no_hanging", "single_hanging", "double_hanging"],
          finish_applicability: ["silver", "gold"],
          config_data: {},
        },
        {
          node_key: "right_connector",
          role: "connector",
          display_name: "Right Connector",
          x: 400,
          y: 250,
          width: 30,
          height: 30,
          rotation_deg: 0,
          z_index: 2,
          visible: true,
          is_customer_selectable: false,
          is_required: true,
          closure_applicability: ["no_hanging", "single_hanging", "double_hanging"],
          finish_applicability: ["silver", "gold"],
          config_data: {},
        },
      ],
      connections: [],
      variants: [
        {
          variant_name: "Silver No Hanging",
          closure_config: "no_hanging",
          metal_finish: "silver",
        },
        {
          variant_name: "Gold No Hanging",
          closure_config: "no_hanging",
          metal_finish: "gold",
        },
      ],
    },
    elastic_loop: {
      name: "Elastic Loop Template",
      description: "Continuous elastic loop bracelet",
      baseType: "elastic_loop",
      canvasWidth: canvasSize,
      canvasHeight: canvasSize,
      viewBox: "0 0 500 500",
      baseShapeData: {
        radius: 180,
        center_x: 250,
        center_y: 250,
      },
      nodes: [],
      connections: [],
      variants: [
        {
          variant_name: "Silver Elastic",
          closure_config: "no_hanging",
          metal_finish: "silver",
        },
      ],
    },
  };

  const template = templates[baseType] || templates.memory_wire_loop;
  
  return {
    name: template.name || "Base Design Template",
    description: template.description || "Template-generated base design",
    baseType: (template.baseType as any) || "memory_wire_loop",
    canvasWidth: template.canvasWidth || 500,
    canvasHeight: template.canvasHeight || 500,
    viewBox: template.viewBox || "0 0 500 500",
    baseShapeData: template.baseShapeData,
    nodes: template.nodes || [],
    connections: template.connections || [],
    variants: template.variants || [],
  };
}
