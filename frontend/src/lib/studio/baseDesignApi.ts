import { apiRequest } from "@/lib/queryClient";
import type {
  IBaseDesign,
  IBaseDesignNode,
  IBaseDesignConnection,
  IBaseDesignVariant,
  IBaseDesignComplete,
} from "@/types/baseDesign.types";

/**
 * Base Design API
 * All API calls for the new base design system
 */

export async function fetchBaseDesigns(): Promise<IBaseDesign[]> {
  const response = await apiRequest("GET", "/api/v1/base-designs");
  const json = await response.json();
  return json.data;
}

export async function fetchBaseDesign(id: string): Promise<IBaseDesignComplete | null> {
  try {
    const response = await apiRequest("GET", `/api/v1/base-designs/${id}`);
    const json = await response.json();
    return json.data;
  } catch (error) {
    console.error("Error fetching base design:", error);
    return null;
  }
}

export async function fetchBaseDesignsByCategory(categoryId: string): Promise<IBaseDesign[]> {
  const response = await apiRequest("GET", `/api/v1/base-designs/category/${categoryId}`);
  const json = await response.json();
  return json.data;
}

export async function fetchBaseDesignVariant(
  baseDesignId: string,
  closureConfig: string,
  metalFinish: string
): Promise<IBaseDesignVariant | null> {
  try {
    const response = await apiRequest(
      "GET",
      `/api/v1/base-designs/${baseDesignId}/variant/${closureConfig}/${metalFinish}`
    );
    const json = await response.json();
    return json.data;
  } catch (error) {
    console.error("Error fetching variant:", error);
    return null;
  }
}

export async function createBaseDesign(data: Partial<IBaseDesign>): Promise<IBaseDesign> {
  const response = await apiRequest("POST", "/api/v1/base-designs", data);
  const json = await response.json();
  return json.data;
}

export async function updateBaseDesign(id: string, data: Partial<IBaseDesign>): Promise<IBaseDesign> {
  const response = await apiRequest("PUT", `/api/v1/base-designs/${id}`, data);
  const json = await response.json();
  return json.data;
}

export async function deleteBaseDesign(id: string): Promise<void> {
  await apiRequest("DELETE", `/api/v1/base-designs/${id}`);
}

export async function createNode(
  baseDesignId: string,
  data: Partial<IBaseDesignNode>
): Promise<IBaseDesignNode> {
  const response = await apiRequest("POST", `/api/v1/base-designs/${baseDesignId}/nodes`, data);
  const json = await response.json();
  return json.data;
}

export async function updateNode(nodeId: string, data: Partial<IBaseDesignNode>): Promise<IBaseDesignNode> {
  const response = await apiRequest("PUT", `/api/v1/base-designs/nodes/${nodeId}`, data);
  const json = await response.json();
  return json.data;
}

export async function deleteNode(nodeId: string): Promise<void> {
  await apiRequest("DELETE", `/api/v1/base-designs/nodes/${nodeId}`);
}

export async function createConnection(
  baseDesignId: string,
  data: Partial<IBaseDesignConnection>
): Promise<IBaseDesignConnection> {
  const response = await apiRequest("POST", `/api/v1/base-designs/${baseDesignId}/connections`, data);
  const json = await response.json();
  return json.data;
}

export async function updateConnection(
  connectionId: string,
  data: Partial<IBaseDesignConnection>
): Promise<IBaseDesignConnection> {
  const response = await apiRequest("PUT", `/api/v1/base-designs/connections/${connectionId}`, data);
  const json = await response.json();
  return json.data;
}

export async function deleteConnection(connectionId: string): Promise<void> {
  await apiRequest("DELETE", `/api/v1/base-designs/connections/${connectionId}`);
}

export async function createVariant(
  baseDesignId: string,
  data: Partial<IBaseDesignVariant>
): Promise<IBaseDesignVariant> {
  const response = await apiRequest("POST", `/api/v1/base-designs/${baseDesignId}/variants`, data);
  const json = await response.json();
  return json.data;
}

export async function updateVariant(
  variantId: string,
  data: Partial<IBaseDesignVariant>
): Promise<IBaseDesignVariant> {
  const response = await apiRequest("PUT", `/api/v1/base-designs/variants/${variantId}`, data);
  const json = await response.json();
  return json.data;
}

export async function deleteVariant(variantId: string): Promise<void> {
  await apiRequest("DELETE", `/api/v1/base-designs/variants/${variantId}`);
}
