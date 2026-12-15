/**
 * ============================================================================
 * Product Customization Inventory Service
 * ============================================================================
 *
 * Inventory tracking for ordinary Product Catalogue customization selections
 * (options linked to Studio material variants via variant_sku — e.g. the
 * "Choose Your Charm" multiselect).
 *
 * Design rules:
 * - studio_variant_inventory remains the SINGLE source of truth for stock.
 *   Available = on_hand_quantity - reserved_quantity, always in the owning
 *   material's base_unit_id. No second stock counter exists anywhere.
 * - product_customization_reservations(+_items) store reservation STATE only
 *   (which order/item/variant/how many), mirroring the Studio V2 lifecycle:
 *     reserved  -> order created (COD included)
 *     allocated -> payment captured (qty unchanged)
 *     consumed  -> order shipped/delivered (on_hand AND reserved -qty, once)
 *     released  -> payment failed / cancelled / expired
 * - Every balance change writes studio_inventory_movements rows inside the
 *   same transaction (reservation_item_id stays NULL — the FK targets Studio
 *   V2 items; reference_type/reference_id point at our reservation item).
 */

import crypto from "crypto";
import { withTransaction, PostgresDatabase } from "../db/postgres.js";
import type { IDbClient, IDbPool } from "../types/database.types.js";
import { PostgresStudioInventoryRepository } from "../repositories/postgres-studio-inventory.repository.js";
import { PostgresProductCustomizationInventoryRepository } from "../repositories/postgres-product-customization-inventory.repository.js";
import type {
  IProductCustomizationReservationRecord,
  IProductCustomizationReservationItemRecord,
} from "../repositories/postgres-product-customization-inventory.repository.js";
import { resolveProductCustomization } from "./customization.service.js";
import { writeMovement } from "./studio-inventory.service.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";

// ---------------------------------------------------------------------------
// Dependency injection (mirrors studio-inventory.service.ts)
// ---------------------------------------------------------------------------

let activePool: IDbPool | null = null;
let activeInventoryRepo: PostgresStudioInventoryRepository | null = null;
let activeReservationsRepo: PostgresProductCustomizationInventoryRepository | null = null;

function getPool(): IDbPool {
  if (!activePool) activePool = PostgresDatabase.getPool();
  return activePool;
}
function getInventoryRepo(): PostgresStudioInventoryRepository {
  if (!activeInventoryRepo) activeInventoryRepo = new PostgresStudioInventoryRepository(getPool());
  return activeInventoryRepo;
}
function getReservationsRepo(): PostgresProductCustomizationInventoryRepository {
  if (!activeReservationsRepo) activeReservationsRepo = new PostgresProductCustomizationInventoryRepository(getPool());
  return activeReservationsRepo;
}

export function setProductCustomizationInventoryPool(pool: IDbPool): void {
  activePool = pool;
  activeInventoryRepo = new PostgresStudioInventoryRepository(pool);
  activeReservationsRepo = new PostgresProductCustomizationInventoryRepository(pool);
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface IVariantStockInfo {
  variantId: string;
  variantSku: string;
  unitId: string;
  materialId: string;
  materialName: string;
  variantName: string | null;
  isActive: boolean;
  linkToCustomization: boolean;
  onHand: number;
  reserved: number;
  available: number;
  /** True when a studio_variant_inventory row exists for the base unit. */
  hasInventoryRow: boolean;
  /** studio_material_types.type_code (e.g. 'charm', 'bead', 'finding'). */
  materialTypeCode: string | null;
  /** Selling rate: material base_selling_rate + variant selling_rate_modifier. */
  rate: number;
}

export interface ICustomizationDemandLine {
  variantId: string;
  unitId: string;
  sku: string;
  quantity: number;
  label: string;
  materialName: string;
  variantName: string | null;
  available: number;
  onHand: number;
  reserved: number;
  /** False when the variant is inactive or delinked from customization. */
  purchasable: boolean;
  /** studio_material_types.type_code for the variant's material. */
  materialTypeCode: string | null;
}

export interface IUnmappedSelection {
  fieldKey: string;
  value: string;
  reason: string;
}

export interface ICustomizationDemandResult {
  lines: ICustomizationDemandLine[];
  unmapped: IUnmappedSelection[];
}

interface ICustomizationLike {
  selections?: Record<string, any>;
  unitConfigurations?: Array<{ selections?: Record<string, any> }> | null;
}

// ---------------------------------------------------------------------------
// Variant stock resolution (single source: studio_variant_inventory)
// ---------------------------------------------------------------------------

/**
 * Batch-resolves variant SKUs to their inventory rows. Stock is read from
 * studio_variant_inventory keyed by (variant_id, material.base_unit_id) —
 * the same row Studio V2 reservations mutate.
 */
export async function getVariantStockMap(
  skus: string[],
  client?: IDbClient
): Promise<Map<string, IVariantStockInfo>> {
  const unique = [...new Set(skus.map((s) => String(s ?? "").trim()).filter(Boolean))];
  const map = new Map<string, IVariantStockInfo>();
  if (unique.length === 0) return map;

  const executor = client ?? getPool();
  const result = await executor.query<{
    variant_id: string;
    variant_sku: string | null;
    variant_name: string | null;
    is_active: boolean;
    link_to_customization: boolean;
    material_id: string;
    material_name: string;
    material_type_code: string | null;
    unit_id: string;
    on_hand: string | number | null;
    reserved: string | number | null;
    inventory_variant_id: string | null;
    base_selling_rate: string | number | null;
    selling_rate_modifier: string | number | null;
  }>(
    `SELECT v.id AS variant_id, v.variant_sku, v.variant_name, v.is_active, v.link_to_customization,
            m.id AS material_id, m.material_name, m.base_unit_id AS unit_id,
            mt.type_code AS material_type_code,
            i.on_hand_quantity AS on_hand, i.reserved_quantity AS reserved,
            i.variant_id AS inventory_variant_id,
            m.base_selling_rate, v.selling_rate_modifier
     FROM studio_material_variants v
     JOIN studio_materials m ON m.id = v.material_id
     LEFT JOIN studio_material_types mt ON mt.id = m.material_type_id
     LEFT JOIN studio_variant_inventory i
       ON i.variant_id = v.id AND i.unit_id = m.base_unit_id
     WHERE v.variant_sku = ANY($1::text[]);`,
    [unique]
  );

  for (const row of result.rows) {
    if (!row.variant_sku) continue;
    const onHand = Number(row.on_hand ?? 0);
    const reserved = Number(row.reserved ?? 0);
    map.set(row.variant_sku, {
      variantId: String(row.variant_id),
      variantSku: row.variant_sku,
      unitId: String(row.unit_id),
      materialId: String(row.material_id),
      materialName: row.material_name,
      variantName: row.variant_name,
      isActive: row.is_active !== false,
      linkToCustomization: row.link_to_customization !== false,
      onHand,
      reserved,
      available: Math.max(0, onHand - reserved),
      hasInventoryRow: row.inventory_variant_id !== null && row.inventory_variant_id !== undefined,
      materialTypeCode: row.material_type_code ?? null,
      rate:
        Number(row.base_selling_rate ?? 0) + Number(row.selling_rate_modifier ?? 0),
    });
  }
  return map;
}

// ---------------------------------------------------------------------------
// Finish → jump-ring auto-add
// ---------------------------------------------------------------------------

export type JumpRingFinish = "gold" | "silver";

const FINISH_FIELD_RE = /finish/i;

/**
 * Finds the customer-selected finish for a customized product. Looks for a
 * customization field whose key or label mentions "finish" (e.g. a product-
 * level "Metal Finish" select with Gold/Silver options). Checks the flat
 * selections first, then the first unit configuration. Defaults to 'silver'
 * when no finish field is configured or the value is unrecognized.
 */
export function resolveCustomizationFinish(
  fields: any[],
  customization: ICustomizationLike | null | undefined
): JumpRingFinish {
  const finishField = fields.find(
    (f) => FINISH_FIELD_RE.test(String(f?.key ?? "")) || FINISH_FIELD_RE.test(String(f?.label ?? ""))
  );
  if (!finishField) return "silver";

  const candidates: any[] = [];
  const flat = customization?.selections?.[finishField.key];
  if (flat !== undefined && flat !== null && flat !== "") candidates.push(flat);
  const firstUnit = customization?.unitConfigurations?.find(
    (u) => u?.selections?.[finishField.key] !== undefined && u?.selections?.[finishField.key] !== null && u?.selections?.[finishField.key] !== ""
  )?.selections?.[finishField.key];
  if (firstUnit !== undefined && firstUnit !== null && firstUnit !== "") candidates.push(firstUnit);

  for (const raw of candidates) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const s = norm(value);
    if (!s) continue;
    if (s.includes("gold")) return "gold";
    if (s.includes("silver")) return "silver";
  }
  return "silver";
}

/**
 * Resolves the inventory-backed jump-ring variant for a finish. Matches
 * finding-type materials whose name/SKU contains "jump ring" and the finish
 * token (gold/silver). Returns null when no matching variant exists — callers
 * surface that as an unmapped demand rather than silently skipping stock.
 */
export async function resolveJumpRingVariant(
  finish: JumpRingFinish,
  client?: IDbClient
): Promise<IVariantStockInfo | null> {
  const executor = client ?? getPool();
  const finishPattern = finish === "gold" ? "%gold%" : "%silver%";
  const result = await executor.query<{
    variant_id: string;
    variant_sku: string | null;
    variant_name: string | null;
    is_active: boolean;
    link_to_customization: boolean;
    material_id: string;
    material_name: string;
    material_type_code: string | null;
    unit_id: string;
    on_hand: string | number | null;
    reserved: string | number | null;
    inventory_variant_id: string | null;
    base_selling_rate: string | number | null;
    selling_rate_modifier: string | number | null;
  }>(
    `SELECT v.id AS variant_id, v.variant_sku, v.variant_name, v.is_active, v.link_to_customization,
            m.id AS material_id, m.material_name, m.base_unit_id AS unit_id,
            mt.type_code AS material_type_code,
            i.on_hand_quantity AS on_hand, i.reserved_quantity AS reserved,
            i.variant_id AS inventory_variant_id,
            m.base_selling_rate, v.selling_rate_modifier
     FROM studio_material_variants v
     JOIN studio_materials m ON m.id = v.material_id
     LEFT JOIN studio_material_types mt ON mt.id = m.material_type_id
     LEFT JOIN studio_variant_inventory i
       ON i.variant_id = v.id AND i.unit_id = m.base_unit_id
     WHERE mt.type_code = 'finding'
       AND v.is_active
       AND (m.material_name ILIKE '%jump%ring%' OR v.variant_name ILIKE '%jump%ring%' OR v.variant_sku ILIKE '%jump%ring%')
       AND (v.variant_name ILIKE $1 OR v.variant_sku ILIKE $1 OR m.material_name ILIKE $1)
     ORDER BY v.variant_sku
     LIMIT 1;`,
    [finishPattern]
  );
  const row = result.rows[0];
  if (!row || !row.variant_sku) return null;
  const onHand = Number(row.on_hand ?? 0);
  const reserved = Number(row.reserved ?? 0);
  return {
    variantId: String(row.variant_id),
    variantSku: row.variant_sku,
    unitId: String(row.unit_id),
    materialId: String(row.material_id),
    materialName: row.material_name,
    variantName: row.variant_name,
    isActive: row.is_active !== false,
    linkToCustomization: row.link_to_customization !== false,
    onHand,
    reserved,
    available: Math.max(0, onHand - reserved),
    hasInventoryRow: row.inventory_variant_id !== null && row.inventory_variant_id !== undefined,
    materialTypeCode: row.material_type_code ?? null,
    rate: Number(row.base_selling_rate ?? 0) + Number(row.selling_rate_modifier ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Demand computation
// ---------------------------------------------------------------------------

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/**
 * Counts inventory-backed option occurrences inside one selections object.
 * Returns Map<variantSku, count>. Only options carrying variantSku count —
 * colours, sizes, text/number fields are ignored by design.
 */
function countSkuSelections(
  selections: Record<string, any>,
  fields: any[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const field of fields) {
    const raw = selections?.[field.key];
    if (raw === undefined || raw === null || raw === "") continue;
    const values = Array.isArray(raw) ? raw : [raw];
    const options = Array.isArray(field.options) ? field.options : [];
    for (const v of values) {
      if (v === undefined || v === null || v === "") continue;
      const opt = options.find(
        (o: any) => norm(o.value) === norm(v) || norm(o.label) === norm(v)
      );
      const sku = typeof opt?.variantSku === "string" ? opt.variantSku.trim() : "";
      if (!sku) continue;
      counts.set(sku, (counts.get(sku) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Computes the studio-variant stock demand for one cart/order line.
 *
 * Quantity semantics:
 * - unitConfigurations present and length === quantity -> each unit's own
 *   selections count once per unit.
 * - unitConfigurations present but shorter than quantity (identical merged
 *   cart lines) -> the stored per-unit pattern is repeated across units.
 * - legacy flat `selections` -> applied to every unit (priceModifier is
 *   per-unit in order pricing, so stock must be too).
 */
export async function computeCustomizationDemand(
  productId: string,
  customization: ICustomizationLike | null | undefined,
  quantity: number,
  client?: IDbClient
): Promise<ICustomizationDemandResult> {
  const empty: ICustomizationDemandResult = { lines: [], unmapped: [] };
  if (!customization || !(quantity > 0)) return empty;

  const { product, fields } = await resolveProductCustomization(productId, client);
  if (!product.isCustomizable || !Array.isArray(fields) || fields.length === 0) return empty;

  const unitConfigs = Array.isArray(customization.unitConfigurations)
    ? customization.unitConfigurations.filter((u) => u && u.selections && Object.keys(u.selections).length > 0)
    : [];

  // sku -> total occurrences across the whole line
  const skuCounts = new Map<string, number>();
  const bump = (counts: Map<string, number>, factor: number) => {
    for (const [sku, c] of counts) skuCounts.set(sku, (skuCounts.get(sku) ?? 0) + c * factor);
  };

  if (unitConfigs.length > 0 && unitConfigs.length === quantity) {
    for (const unit of unitConfigs) bump(countSkuSelections(unit.selections!, fields), 1);
  } else if (unitConfigs.length > 0 && quantity % unitConfigs.length === 0) {
    // Identical merged units: stored configs are one repeating pattern.
    let perPattern = new Map<string, number>();
    for (const unit of unitConfigs) {
      const c = countSkuSelections(unit.selections!, fields);
      for (const [sku, n] of c) perPattern.set(sku, (perPattern.get(sku) ?? 0) + n);
    }
    bump(perPattern, quantity / unitConfigs.length);
  } else if (customization.selections && Object.keys(customization.selections).length > 0) {
    bump(countSkuSelections(customization.selections, fields), quantity);
  } else if (unitConfigs.length > 0) {
    // Non-divisible mismatch — treat stored configs as one unit's pattern.
    let perPattern = new Map<string, number>();
    for (const unit of unitConfigs) {
      const c = countSkuSelections(unit.selections!, fields);
      for (const [sku, n] of c) perPattern.set(sku, (perPattern.get(sku) ?? 0) + n);
    }
    bump(perPattern, quantity);
  }

  if (skuCounts.size === 0) return empty;

  const stockMap = await getVariantStockMap([...skuCounts.keys()], client);
  const lines: ICustomizationDemandLine[] = [];
  const unmapped: IUnmappedSelection[] = [];

  for (const [sku, count] of skuCounts) {
    const info = stockMap.get(sku);
    if (!info) {
      unmapped.push({ fieldKey: "", value: sku, reason: "variant_not_found" });
      continue;
    }
    lines.push({
      variantId: info.variantId,
      unitId: info.unitId,
      sku,
      quantity: count,
      label: info.variantName ? `${info.materialName} (${info.variantName})` : info.materialName,
      materialName: info.materialName,
      variantName: info.variantName,
      available: info.available,
      onHand: info.onHand,
      reserved: info.reserved,
      purchasable: info.isActive && info.linkToCustomization,
      materialTypeCode: info.materialTypeCode,
    });
  }

  // Merge duplicate variant+unit lines (same variant reachable via two SKUs
  // is impossible, but be safe).
  const merged = new Map<string, ICustomizationDemandLine>();
  for (const l of lines) {
    const key = `${l.variantId}:${l.unitId}`;
    const ex = merged.get(key);
    if (ex) ex.quantity += l.quantity;
    else merged.set(key, { ...l });
  }

  // Jump-ring auto-add: every charm-type selection consumes one finding
  // variant matching the product-level finish (default silver). Rings are
  // inventory-tracked even though the customer never picks them directly.
  const charmTotal = [...merged.values()]
    .filter((l) => l.materialTypeCode === "charm")
    .reduce((sum, l) => sum + l.quantity, 0);
  if (charmTotal > 0) {
    const finish = resolveCustomizationFinish(fields, customization);
    const ring = await resolveJumpRingVariant(finish, client);
    if (ring) {
      merged.set(`${ring.variantId}:${ring.unitId}`, {
        variantId: ring.variantId,
        unitId: ring.unitId,
        sku: ring.variantSku,
        quantity: charmTotal,
        label: `${ring.materialName}${ring.variantName ? ` (${ring.variantName})` : ""} jump ring`,
        materialName: ring.materialName,
        variantName: ring.variantName,
        available: ring.available,
        onHand: ring.onHand,
        reserved: ring.reserved,
        purchasable: ring.isActive,
        materialTypeCode: ring.materialTypeCode,
      });
    } else {
      unmapped.push({
        fieldKey: "",
        value: `jump_ring:${finish}`,
        reason: "jump_ring_variant_missing",
      });
    }
  }

  return { lines: [...merged.values()], unmapped };
}

/** Aggregates demands across multiple cart/order lines into per-variant totals. */
export function mergeDemandLines(
  perLine: ICustomizationDemandLine[][]
): ICustomizationDemandLine[] {
  const merged = new Map<string, ICustomizationDemandLine>();
  for (const lines of perLine) {
    for (const l of lines) {
      const key = `${l.variantId}:${l.unitId}`;
      const ex = merged.get(key);
      if (ex) ex.quantity += l.quantity;
      else merged.set(key, { ...l });
    }
  }
  return [...merged.values()];
}

/** Throws 409 listing every variant whose demand exceeds availability. */
export function assertDemandAvailable(lines: ICustomizationDemandLine[]): void {
  const shortages = lines.filter((l) => l.quantity > l.available);
  if (shortages.length === 0) return;
  const detail = shortages
    .map((l) => `${l.label} (requested ${l.quantity}, available ${l.available})`)
    .join("; ");
  throw new AppError(`Insufficient customization stock: ${detail}`, 409);
}

/**
 * Hard block for selections that cannot be fulfilled through tracked
 * inventory: SKUs that resolve to no studio variant at all (unmapped) and
 * variants that are inactive or delinked from customization. Non-inventory
 * options (colours, sizes, text) never appear here by design.
 */
export function assertDemandPurchasable(
  lines: ICustomizationDemandLine[],
  unmapped: IUnmappedSelection[]
): void {
  const blocked: string[] = [];
  for (const u of unmapped) {
    blocked.push(`${u.value} (variant no longer exists)`);
  }
  for (const l of lines) {
    if (l.purchasable === false) {
      blocked.push(`${l.label} (variant unavailable)`);
    }
  }
  if (blocked.length === 0) return;
  throw new AppError(
    `Customization option is not available for purchase: ${[...new Set(blocked)].join("; ")}`,
    409
  );
}

// ---------------------------------------------------------------------------
// Read-path enrichment (product page + cart warnings)
// ---------------------------------------------------------------------------

/**
 * Attaches live stock to customization field options. Options whose SKU does
 * not resolve to a studio variant are flagged `unmapped` (reported, never
 * silently treated as tracked stock).
 */
export async function enrichFieldsWithStock(
  fields: any[],
  client?: IDbClient
): Promise<{ unmappedOptions: Array<{ fieldKey: string; value: string; variantSku: string }> }> {
  const skus = new Set<string>();
  for (const f of fields ?? []) {
    for (const o of f?.options ?? []) {
      if (typeof o?.variantSku === "string" && o.variantSku.trim()) skus.add(o.variantSku.trim());
    }
  }
  if (skus.size === 0) return { unmappedOptions: [] };

  const stockMap = await getVariantStockMap([...skus], client);
  const unmappedOptions: Array<{ fieldKey: string; value: string; variantSku: string }> = [];

  for (const f of fields ?? []) {
    for (const o of f?.options ?? []) {
      const sku = typeof o?.variantSku === "string" ? o.variantSku.trim() : "";
      if (!sku) continue;
      const info = stockMap.get(sku);
      if (!info) {
        o.stockTracked = false;
        o.unmapped = true;
        // Unmapped physical options are not purchasable — cart/order
        // validation also hard-blocks them server-side.
        o.inStock = false;
        o.stock = 0;
        unmappedOptions.push({ fieldKey: f.key, value: o.value, variantSku: sku });
        continue;
      }
      o.stockTracked = true;
      o.unmapped = false;
      o.stock = info.available;
      o.stockOnHand = info.onHand;
      o.stockReserved = info.reserved;
      // Inactive or unlinked variants are not purchasable.
      o.inStock = info.isActive && info.linkToCustomization && info.available > 0;
    }
  }
  return { unmappedOptions };
}

export interface ICartStockWarning {
  itemId: string;
  itemName: string;
  variantSku: string;
  label: string;
  requested: number;
  available: number;
}

/** Non-throwing per-line availability check for cart display. */
export async function getCartStockWarnings(
  items: Array<{ id?: string; productId?: string | null; name?: string; quantity?: number; customization?: any }>,
  client?: IDbClient
): Promise<ICartStockWarning[]> {
  const warnings: ICartStockWarning[] = [];
  for (const item of items) {
    if (!item.productId || !item.customization) continue;
    try {
      const demand = await computeCustomizationDemand(
        String(item.productId),
        item.customization,
        item.quantity ?? 1,
        client
      );
      for (const line of demand.lines) {
        if (line.quantity > line.available || line.purchasable === false) {
          warnings.push({
            itemId: String(item.id ?? ""),
            itemName: item.name ?? "Item",
            variantSku: line.sku,
            label: line.label,
            requested: line.quantity,
            available: line.purchasable === false ? 0 : line.available,
          });
        }
      }
      for (const u of demand.unmapped) {
        warnings.push({
          itemId: String(item.id ?? ""),
          itemName: item.name ?? "Item",
          variantSku: u.value,
          label: `${u.value} (variant no longer exists)`,
          requested: 1,
          available: 0,
        });
      }
    } catch {
      // Stock warnings are advisory — never break cart reads.
    }
  }
  return warnings;
}

/** Throws 409 when a cart line's customization demand exceeds availability. */
export async function assertCartItemStock(
  productId: string,
  customization: ICustomizationLike | null | undefined,
  quantity: number,
  client?: IDbClient
): Promise<void> {
  const demand = await computeCustomizationDemand(productId, customization, quantity, client);
  assertDemandPurchasable(demand.lines, demand.unmapped);
  assertDemandAvailable(demand.lines);
}

// ---------------------------------------------------------------------------
// Reservation lifecycle
// ---------------------------------------------------------------------------

export interface IReservationLineInput {
  orderItemId?: string | null;
  variantId: string;
  unitId: string;
  sku: string;
  quantity: number;
  label?: string;
}

export interface IReserveForOrderInput {
  orderId: string;
  userId: string;
  expiresAt?: Date | null;
  lines: IReservationLineInput[];
}

/**
 * Atomically reserves customization variant stock for a new order:
 * locks every (variant, unit) row in deterministic order, verifies
 * availability under the lock, bumps reserved_quantity, writes 'reserve'
 * movements and persists reservation state — all in ONE transaction.
 */
export async function reserveForOrder(
  input: IReserveForOrderInput,
  client?: IDbClient
): Promise<{ reservation: IProductCustomizationReservationRecord; items: IProductCustomizationReservationItemRecord[] } | null> {
  const validLines = input.lines.filter(
    (l) => isValidEntityId(l.variantId) && isValidEntityId(l.unitId) && l.quantity > 0
  );
  if (validLines.length === 0) return null;

  // Deterministic lock ordering prevents deadlocks between concurrent orders.
  const sorted = [...validLines].sort((a, b) =>
    `${a.variantId}:${a.unitId}`.localeCompare(`${b.variantId}:${b.unitId}`)
  );

  const body = async (client: IDbClient) => {
    // 1. Lock + verify every line under row locks BEFORE mutating anything.
    for (const line of sorted) {
      await getInventoryRepo().ensureInventoryRowForUpdate(line.variantId, line.unitId, client);
      const locked = await getInventoryRepo().findInventoryForUpdate(line.variantId, line.unitId, client);
      const available = Math.max(0, (locked?.onHandQuantity ?? 0) - (locked?.reservedQuantity ?? 0));
      if (available < line.quantity) {
        const name = line.label ?? line.sku;
        throw new AppError(
          `Insufficient customization stock for ${name} (available ${available}, requested ${line.quantity})`,
          409
        );
      }
    }

    // 2. Reservation header + per-order-item rows.
    const reservation = await getReservationsRepo().createReservation(
      { orderId: input.orderId, userId: input.userId, expiresAt: input.expiresAt ?? null },
      client
    );
    const items: IProductCustomizationReservationItemRecord[] = [];
    for (const line of validLines) {
      items.push(
        await getReservationsRepo().createReservationItem(
          {
            reservationId: reservation.id,
            orderItemId: line.orderItemId ?? null,
            variantId: line.variantId,
            variantSku: line.sku,
            unitId: line.unitId,
            quantity: line.quantity,
          },
          client
        )
      );
    }

    // 3. Balance deltas + movements, one per reservation item (exact linkage).
    const operationId = crypto.randomUUID();
    let sequence = 0;
    for (const line of sorted) {
      const item = items.find(
        (i) =>
          i.variantId === line.variantId &&
          i.unitId === line.unitId &&
          i.variantSku === line.sku &&
          i.quantity === line.quantity &&
          (i.orderItemId ?? null) === (line.orderItemId ?? null)
      );
      const balances = await getInventoryRepo().applyDeltas(
        line.variantId,
        line.unitId,
        { reservedDelta: line.quantity },
        client
      );
      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: line.variantId,
          unitId: line.unitId,
          reservationItemId: null,
          movementType: "reserve",
          balanceType: "reserved",
          quantityChange: line.quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: "product_customization_item",
          referenceId: item?.id ?? reservation.id,
          notes: `Reserve customization variant ${line.sku} for order ${input.orderId}`,
        },
        client
      );
    }

    return { reservation, items };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

/** Payment captured: reserved -> allocated (quantities untouched). */
export async function allocateForOrder(
  orderId: string,
  client?: IDbClient
): Promise<{ allocated: boolean }> {
  const body = async (client: IDbClient) => {
    const reservation = await getReservationsRepo().findLatestReservationForOrderForUpdate(orderId, client);
    if (!reservation) return { allocated: true }; // nothing to allocate
    if (reservation.status === "allocated" || reservation.status === "consumed") return { allocated: true };
    if (reservation.status !== "reserved") return { allocated: false };

    await getReservationsRepo().updateReservationStatus(reservation.id, "allocated", client);
    await getReservationsRepo().updateItemStatuses(reservation.id, "reserved", "allocated", client);
    return { allocated: true };
  };
  return client ? body(client) : withTransaction(getPool(), body);
}

/**
 * Releases reservations for an order. `fromStatuses` controls which item
 * states may be released: payment failure -> ['reserved'] only (allocated
 * stock belongs to a paid order), cancellation -> ['reserved','allocated'].
 */
export async function releaseForOrder(
  orderId: string,
  opts: { fromStatuses?: string[]; reason?: string; finalStatus?: "released" | "expired" } = {},
  client?: IDbClient
): Promise<{ released: boolean }> {
  const fromStatuses = opts.fromStatuses ?? ["reserved", "allocated"];
  const finalStatus = opts.finalStatus ?? "released";
  const reason = opts.reason ?? "released";

  const body = async (client: IDbClient) => {
    const reservation = await getReservationsRepo().findLatestReservationForOrderForUpdate(orderId, client);
    if (!reservation) return { released: false };
    if (["released", "expired", "consumed"].includes(reservation.status)) return { released: false };

    const items = await getReservationsRepo().findReservationItemsForUpdate(reservation.id, client);
    const targets = items.filter((i) => fromStatuses.includes(i.status));
    if (targets.length === 0) return { released: false };

    const operationId = crypto.randomUUID();
    let sequence = 0;
    const sorted = [...targets].sort((a, b) =>
      `${a.variantId}:${a.unitId}`.localeCompare(`${b.variantId}:${b.unitId}`)
    );
    for (const item of sorted) {
      const balances = await getInventoryRepo().applyDeltas(
        item.variantId,
        item.unitId,
        { reservedDelta: -item.quantity },
        client
      );
      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: null,
          movementType: "release",
          balanceType: "reserved",
          quantityChange: -item.quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: "product_customization_item",
          referenceId: item.id,
          notes: `Customization reservation released: ${reason}`,
        },
        client
      );
      await getReservationsRepo().updateItemStatuses(reservation.id, item.status, "released", client);
    }

    // Reservation is terminal only when no live items remain.
    const remaining = await getReservationsRepo().findReservationItemsForUpdate(reservation.id, client);
    const live = remaining.filter((i) => i.status === "reserved" || i.status === "allocated");
    if (live.length === 0) {
      await getReservationsRepo().updateReservationStatus(reservation.id, finalStatus, client);
    }
    return { released: true };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

/**
 * Consumes reserved/allocated stock exactly once at fulfilment:
 * on_hand -= qty AND reserved -= qty per item, 'consume' + 'release'
 * movements, items -> consumed, reservation -> consumed.
 * Idempotent: already-consumed reservations are a no-op.
 */
export async function consumeForOrder(
  orderId: string,
  client?: IDbClient
): Promise<{ consumed: boolean }> {
  const body = async (client: IDbClient) => {
    const reservation = await getReservationsRepo().findLatestReservationForOrderForUpdate(orderId, client);
    if (!reservation) return { consumed: true };
    if (reservation.status === "consumed") return { consumed: true };
    if (["released", "expired"].includes(reservation.status)) return { consumed: false };

    const items = await getReservationsRepo().findReservationItemsForUpdate(reservation.id, client);
    const targets = items.filter((i) => i.status === "reserved" || i.status === "allocated");
    if (targets.length === 0) {
      await getReservationsRepo().updateReservationStatus(reservation.id, "consumed", client);
      return { consumed: true };
    }

    const operationId = crypto.randomUUID();
    let sequence = 0;
    const sorted = [...targets].sort((a, b) =>
      `${a.variantId}:${a.unitId}`.localeCompare(`${b.variantId}:${b.unitId}`)
    );
    for (const item of sorted) {
      const balances = await getInventoryRepo().applyDeltas(
        item.variantId,
        item.unitId,
        { onHandDelta: -item.quantity, reservedDelta: -item.quantity },
        client
      );

      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: null,
          movementType: "consume",
          balanceType: "on_hand",
          quantityChange: -item.quantity,
          balanceBefore: balances.onHandBefore,
          balanceAfter: balances.onHandAfter,
          referenceType: "product_customization_item",
          referenceId: item.id,
          notes: `Customization variant ${item.variantSku ?? item.variantId} consumed at fulfilment`,
        },
        client
      );

      sequence += 1;
      await writeMovement(
        operationId,
        sequence,
        {
          variantId: item.variantId,
          unitId: item.unitId,
          reservationItemId: null,
          movementType: "release",
          balanceType: "reserved",
          quantityChange: -item.quantity,
          balanceBefore: balances.reservedBefore,
          balanceAfter: balances.reservedAfter,
          referenceType: "product_customization_item",
          referenceId: item.id,
          notes: "Reserved balance released by consumption",
        },
        client
      );

      await getReservationsRepo().updateItemStatuses(reservation.id, item.status, "consumed", client);
    }

    await getReservationsRepo().updateReservationStatus(reservation.id, "consumed", client);
    return { consumed: true };
  };

  return client ? body(client) : withTransaction(getPool(), body);
}

const UNPAID_RESERVATION_TTL_HOURS = 24;

export function unpaidReservationExpiry(): Date {
  return new Date(Date.now() + UNPAID_RESERVATION_TTL_HOURS * 60 * 60 * 1000);
}

/**
 * Sweeps stale unpaid ('reserved' past expires_at) reservations. Orders that
 * already reached paymentStatus 'paid' are skipped — their allocation may
 * simply not have run yet.
 */
export async function expireStaleReservations(): Promise<number> {
  const repo = getReservationsRepo();
  const stale = await repo.findExpiredReservedReservations();
  let expired = 0;
  for (const reservation of stale) {
    try {
      // Skip orders already marked paid (allocation pending/raced).
      const orderCheck = await getPool().query<{ payment_status: string }>(
        `SELECT payment_status FROM orders WHERE id = $1 LIMIT 1;`,
        [reservation.orderId]
      );
      if (orderCheck.rows[0]?.payment_status === "paid") continue;
      const res = await releaseForOrder(reservation.orderId, {
        fromStatuses: ["reserved"],
        reason: "checkout reservation expired",
        finalStatus: "expired",
      });
      if (res.released) expired += 1;
    } catch (err) {
      console.warn(`[customization-inventory] failed to expire reservation for order ${reservation.orderId}:`, err);
    }
  }
  return expired;
}

// ---------------------------------------------------------------------------
// Admin reads
// ---------------------------------------------------------------------------

/** Reservation/order usage of a variant — "which customized products use it". */
export async function listVariantUsage(variantId: string) {
  return getReservationsRepo().findItemsByVariantId(variantId);
}

/**
 * Reports customization options whose variantSku cannot be resolved to an
 * active studio variant/inventory row — the "missing or invalid mapping"
 * list admins need. Also flags variants referenced but lacking stock rows.
 */
export async function getStockMappingReport(client?: IDbClient) {
  const executor = client ?? getPool();

  const optionRows = await executor.query<{
    field_key: string;
    field_label: string;
    category_name: string;
    option_label: string;
    option_value: string;
    variant_sku: string | null;
    material_id: string | null;
    variant_id: string | null;
  }>(
    `SELECT f.field_key, f.label AS field_label, c.name AS category_name,
            o.label AS option_label, o.value AS option_value,
            o.variant_sku, o.material_id, o.variant_id
     FROM customization_field_options o
     JOIN customization_fields f ON f.id = o.field_id
     JOIN categories c ON c.id = f.category_id
     WHERE o.variant_sku IS NOT NULL OR o.variant_id IS NOT NULL OR o.material_id IS NOT NULL
     ORDER BY c.name, f.sort_order, o.sort_order;`
  );

  const skus = [...new Set(optionRows.rows.map((r) => r.variant_sku).filter((s): s is string => !!s))];
  const stockMap = await getVariantStockMap(skus, client);

  const issues: Array<Record<string, unknown>> = [];
  for (const row of optionRows.rows) {
    const sku = row.variant_sku?.trim();
    if (!sku) {
      issues.push({
        category: row.category_name,
        field: row.field_label || row.field_key,
        option: row.option_label,
        variantSku: null,
        issue: "missing_variant_sku",
        detail: "Option is linked to a material but has no variant SKU — stock cannot be tracked.",
      });
      continue;
    }
    const info = stockMap.get(sku);
    if (!info) {
      issues.push({
        category: row.category_name,
        field: row.field_label || row.field_key,
        option: row.option_label,
        variantSku: sku,
        issue: "variant_not_found",
        detail: "variant_sku does not resolve to any studio_material_variants row.",
      });
      continue;
    }
    if (!info.isActive) {
      issues.push({
        category: row.category_name,
        field: row.field_label || row.field_key,
        option: row.option_label,
        variantSku: sku,
        issue: "variant_inactive",
        detail: "Linked variant is inactive — customers cannot select it.",
      });
    }
    if (!info.hasInventoryRow) {
      issues.push({
        category: row.category_name,
        field: row.field_label || row.field_key,
        option: row.option_label,
        variantSku: sku,
        issue: "no_inventory_row",
        detail: "Variant has no studio_variant_inventory row — treated as zero stock.",
      });
    } else if (info.available <= 0) {
      issues.push({
        category: row.category_name,
        field: row.field_label || row.field_key,
        option: row.option_label,
        variantSku: sku,
        issue: "out_of_stock",
        detail: `Variant has an inventory row but zero available stock (on hand ${info.onHand}, reserved ${info.reserved}) — customers cannot select it.`,
      });
    }
  }

  return { totalLinkedOptions: optionRows.rows.length, issues };
}
