/**
 * ============================================================================
 * Studio Order Snapshot Service (Phase 2D)
 * ============================================================================
 *
 * Creates immutable Studio order snapshots inside the SAME transaction as
 * order creation. Snapshots preserve the purchased design (name, price,
 * per-component variant snapshots) even if the catalogue changes later.
 */

import { PostgresStudioOrderSnapshotsRepository } from "../repositories/postgres-studio-order-snapshots.repository.js";
import { PostgresStudioMaterialsRepository } from "../repositories/postgres-studio-materials.repository.js";
import { PostgresStudioBaseDesignsRepository } from "../repositories/postgres-studio-base-designs.repository.js";
import { PostgresDatabase } from "../db/postgres.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import type {
  IStudioV2OrderSnapshotRecord,
  IStudioV2OrderSnapshotMaterialRecord,
  IDbClient,
  IDbPool,
} from "../types/database.types.js";
import type { IStudioV2DesignPayload } from "../types/studio-v2.types.js";

let activePool: IDbPool | null = null;
let activeRepo: PostgresStudioOrderSnapshotsRepository | null = null;
let activeMaterialsRepo: PostgresStudioMaterialsRepository | null = null;
let activeBaseDesignsRepo: PostgresStudioBaseDesignsRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}

function getRepo(): PostgresStudioOrderSnapshotsRepository {
  if (!activeRepo) activeRepo = new PostgresStudioOrderSnapshotsRepository(getPool());
  return activeRepo;
}

function getMaterialsRepo(): PostgresStudioMaterialsRepository {
  if (!activeMaterialsRepo) activeMaterialsRepo = new PostgresStudioMaterialsRepository(getPool());
  return activeMaterialsRepo;
}

function getBaseDesignsRepo(): PostgresStudioBaseDesignsRepository {
  if (!activeBaseDesignsRepo) activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(getPool());
  return activeBaseDesignsRepo;
}

export function setStudioOrderSnapshotDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeRepo = new PostgresStudioOrderSnapshotsRepository(pool);
  activeMaterialsRepo = new PostgresStudioMaterialsRepository(pool);
  activeBaseDesignsRepo = new PostgresStudioBaseDesignsRepository(pool);
}

// ---------------------------------------------------------------------------
// Variant snapshot builder
// ---------------------------------------------------------------------------

/**
 * Builds the immutable JSONB snapshot for one material line. Captures the
 * variant + material attributes at purchase time so later catalogue edits do
 * not rewrite history.
 */
async function buildVariantSnapshot(
  component: IStudioV2DesignPayload["components"][number],
  quantity: number,
  client?: IDbClient
): Promise<any> {
  const snapshot: any = {
    materialId: component.materialId,
    materialName: component.materialName ?? null,
    variantId: component.variantId ?? null,
    variantName: component.variantName ?? null,
    variantSku: component.variantSku ?? null,
    assortment: Boolean(component.assortment),
    eligibleVariantIds: component.eligibleVariantIds ?? null,
    quantity,
    unitId: component.unitId,
    unitRate: component.unitRate,
    lineTotal: component.lineTotal,
    isIncluded: component.isIncluded ?? false,
    source: component.source,
    categoryId: component.categoryId ?? component.constructionMethodId ?? null,
    constructionMethodId: component.categoryId ?? component.constructionMethodId ?? null,
    componentRoleId: component.componentRoleId ?? null,
    capturedAt: new Date().toISOString(),
  };

  if (component.variantId && isValidEntityId(component.variantId)) {
    const variant = await getMaterialsRepo().findVariantById(component.variantId, client);
    if (variant) {
      snapshot.variantAttributes = variant.variantAttributes ?? null;
      snapshot.sellingRateModifier = variant.sellingRateModifier;
      snapshot.materialBaseSellingRate = null;
      const material = await getMaterialsRepo().findMaterialById(variant.materialId, client);
      if (material) {
        snapshot.materialBaseSellingRate = material.baseSellingRate;
        snapshot.materialTypeId = material.materialTypeId;
      }
    }
  } else if (component.assortment && component.eligibleVariantIds?.length) {
    // Capture eligible variant details for assortment lines.
    snapshot.eligibleVariants = [];
    for (const vid of component.eligibleVariantIds) {
      if (!isValidEntityId(vid)) continue;
      const v = await getMaterialsRepo().findVariantById(vid, client);
      if (v) {
        snapshot.eligibleVariants.push({
          variantId: v.id,
          variantName: v.variantName,
          variantSku: v.variantSku,
          sellingRateModifier: v.sellingRateModifier,
          variantAttributes: v.variantAttributes ?? null,
        });
      }
    }
  }

  return snapshot;
}

// ---------------------------------------------------------------------------
// Snapshot creation
// ---------------------------------------------------------------------------

export interface ICreateOrderSnapshotForDesignInput {
  orderId: string;
  payload: IStudioV2DesignPayload;
  /** Cart quantity — scales component quantities in the snapshot. */
  quantity?: number;
  /** customer_design id when the design was persisted during checkout. */
  customerDesignId?: string | null;
  /** Unit price charged for this order line. */
  lineUnitPrice?: number;
}

/**
 * Creates one immutable order snapshot (+ material rows) for a studio order
 * item. MUST be called inside the order-creation transaction (client).
 */
export async function createOrderSnapshotForDesign(
  input: ICreateOrderSnapshotForDesignInput,
  client: IDbClient
): Promise<{ snapshot: IStudioV2OrderSnapshotRecord; materials: IStudioV2OrderSnapshotMaterialRecord[] }> {
  if (!input.orderId) throw new AppError("orderId is required", 400);
  if (!input.payload?.baseDesignId) throw new AppError("Design payload is required", 400);

  const quantity = input.quantity && input.quantity > 0 ? Math.floor(input.quantity) : 1;
  const unitPrice = input.lineUnitPrice ?? input.payload.unitPrice;

  const baseDesign = await getBaseDesignsRepo().findBaseDesignById(input.payload.baseDesignId, client);
  const designName = input.payload.designName || baseDesign?.designName || "Custom Design";
  const designDescription = baseDesign?.description ?? null;

  const snapshot = await getRepo().createOrderSnapshot(
    {
      orderId: String(input.orderId),
      customerDesignId: input.customerDesignId ?? null,
      designName,
      designDescription,
      calculatedPrice: unitPrice,
      // Immutable full design record — preserves the individual bead
      // arrangement (beadSequence), components and pricing exactly as
      // purchased, independent of later catalogue changes.
      designPayload: input.payload,
    },
    client
  );

  const materials: IStudioV2OrderSnapshotMaterialRecord[] = [];
  const components = input.payload.components ?? [];

  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    const compQty = comp.quantity * quantity;
    const variantSnapshot = await buildVariantSnapshot(comp, compQty, client);

    // Resolve unit price for this line (per-unit rate × quantity for the line).
    const unitPriceForLine = comp.isIncluded ? 0 : comp.unitRate;

    const materialRow = await getRepo().addSnapshotMaterial(
      {
        orderSnapshotId: snapshot.id,
        categoryId: comp.categoryId ?? comp.constructionMethodId ?? null,
        variantId: comp.variantId ?? null,
        variantSnapshot,
        quantity: compQty,
        unitId: comp.unitId ?? null,
        unitPrice: unitPriceForLine,
        positionOrder: comp.positionOrder ?? i,
      },
      client
    );
    materials.push(materialRow);
  }

  return { snapshot, materials };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getSnapshotsByOrder(orderId: string): Promise<IStudioV2OrderSnapshotRecord[]> {
  return getRepo().findSnapshotsByOrderId(String(orderId));
}

export async function getSnapshotWithMaterials(snapshotId: string) {
  if (!isValidEntityId(snapshotId)) throw new AppError("Invalid snapshot id", 400);
  const snapshot = await getRepo().findOrderSnapshotById(snapshotId);
  if (!snapshot) throw new AppError("Order snapshot not found", 404);
  const materials = await getRepo().findSnapshotMaterials(snapshotId);
  return { snapshot, materials };
}

export async function getSnapshotMaterials(snapshotId: string) {
  if (!isValidEntityId(snapshotId)) throw new AppError("Invalid snapshot id", 400);
  return getRepo().findSnapshotMaterials(snapshotId);
}
