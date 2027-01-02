/**
 * ============================================================================
 * Order Service (Phase 3F: PostgreSQL Migration)
 * ============================================================================
 *
 * Backed by Supabase PostgreSQL `orders` and `order_items` tables using
 * `PostgresOrderRepository`.
 *
 * Guarantees:
 * 1. Authoritative recalculation of all subtotals, discounts, tax, shipping, and total.
 * 2. Concurrency-safe, idempotent checkout via `idempotencyKey` and `checkoutFingerprint`.
 * 3. Atomic stock deduction for regular products and stock reservation for custom designs.
 * 4. Automatic rollback of reservation and order record on checkout failure.
 * 5. Full backwards compatibility with existing order routes, legacy routes, and controllers.
 * 6. Clean dependency injection for test isolation without live database writes.
 */

import crypto from "crypto";
import { AppError } from "../middleware/errorHandler.js";
import { generateOrderNumber, isValidEntityId } from "../utils/helpers.js";
import { getCartItems, clearCart, toLegacyCartItem, getOrCreateCart } from "./cart.service.js";
import { deductStockForOrder, adjustStock } from "./inventory.service.js";
import { customizationService } from "./customization.service.js";
import { env } from "../config/env.js";
import * as couponService from "./coupon.service.js";
import {
  IDbPool,
  IOrderRecord,
} from "../types/database.types.js";
import { PostgresOrderRepository } from "../repositories/postgres-order.repository.js";
import { PostgresProductRepository } from "../repositories/postgres-product.repository.js";
import { PostgresUserRepository } from "../repositories/postgres-user.repository.js";
import { PostgresDatabase, withTransaction } from "../db/postgres.js";
import * as studioPricingService from "./studio-pricing.service.js";
import * as studioReservationService from "./studio-reservation.service.js";
import * as productCustomizationInventory from "./product-customization-inventory.service.js";
import * as studioSnapshotService from "./studio-order-snapshot.service.js";
import { notifyAdminNewOrder, notifyOrderConfirmation, notifyOrderShipped } from "./order-notification.service.js";
import { getReturnRequestsByOrderIds } from "./order-return.service.js";
import type { IStudioV2DesignPayload } from "../types/studio-v2.types.js";
import type { IAddress } from "../models/User.js";
import type { OrderStatus } from "../types/index.js";

const SHIPPING_FREE_THRESHOLD = 1000;
const SHIPPING_FLAT = 100;

// ---------------------------------------------------------------------------
// Singletons & Dependency Injection
// ---------------------------------------------------------------------------

let activeOrderRepo: PostgresOrderRepository | null = null;
let activeProductRepo: PostgresProductRepository | null = null;
let activeUserRepo: PostgresUserRepository | null = null;
let activePool: IDbPool | null = null;

export function setOrderRepository(repo: PostgresOrderRepository): void {
  activeOrderRepo = repo;
}

export function setOrderDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeOrderRepo = new PostgresOrderRepository(pool);
}

export function setOrderProductRepository(repo: PostgresProductRepository): void {
  activeProductRepo = repo;
}

export function setOrderUserRepository(repo: PostgresUserRepository): void {
  activeUserRepo = repo;
}

function getOrderPool(): IDbPool {
  if (!activePool) {
    activePool = PostgresDatabase.getPool();
  }
  return activePool;
}

function getOrderRepo(): PostgresOrderRepository {
  if (!activeOrderRepo) {
    activeOrderRepo = new PostgresOrderRepository(getOrderPool());
  }
  return activeOrderRepo;
}

function getProductRepo(): PostgresProductRepository {
  if (!activeProductRepo) {
    activeProductRepo = new PostgresProductRepository(getOrderPool());
  }
  return activeProductRepo;
}

function getUserRepo(): PostgresUserRepository {
  if (!activeUserRepo) {
    activeUserRepo = new PostgresUserRepository(getOrderPool());
  }
  return activeUserRepo;
}

// ---------------------------------------------------------------------------
// Commerce Tax Configuration
// ---------------------------------------------------------------------------

export function getCommerceTaxConfig() {
  if (env.COMMERCE_MODE === "test") {
    return {
      mode: "test",
      isGstRegistered: false,
      taxRate: 0,
    };
  }
  return {
    mode: env.COMMERCE_MODE,
    isGstRegistered: false,
    taxRate: 0,
  };
}

export function isTamilNaduState(state?: string): boolean {
  if (!state) return false;
  const normalized = state.trim().toLowerCase().replace(/[\s\-_.]/g, "");
  return normalized === "tamilnadu" || normalized === "tn";
}

export function validateDeliveryEligibility(address: IAddress | { state?: string }) {
  if (!address || !isTamilNaduState(address.state)) {
    throw new AppError(
      "Delivery is currently available only within Tamil Nadu. Please select or enter a Tamil Nadu delivery address.",
      400
    );
  }
}

export function parseLegacyAddress(raw: string | IAddress | any): IAddress {
  if (typeof raw === "object" && raw !== null) {
    return {
      fullName: raw.fullName ?? raw.name ?? "Customer",
      line1: raw.line1 ?? raw.addressLine1 ?? raw.address ?? "",
      line2: raw.line2 ?? raw.addressLine2 ?? "",
      city: raw.city ?? "",
      postalCode: raw.postalCode ?? raw.pincode ?? raw.zipCode ?? "",
      country: raw.country ?? "India",
      state: raw.state ?? "",
      phone: raw.phone ?? raw.phoneNumber ?? "",
      label: raw.label,
    };
  }

  const str = String(raw || "").trim();
  const parts = str.split(",").map((p) => p.trim());
  let state = "";
  if (parts.length >= 6) {
    state = parts[parts.length - 3] || "";
  } else if (parts.length >= 4) {
    state = parts[parts.length - 2] || "";
  } else {
    state = parts[2] ?? "";
  }

  return {
    fullName: parts[0] ?? "Customer",
    line1: parts[1] ?? str,
    city: parts.length > 4 ? parts[parts.length - 4] : (parts[2] ?? ""),
    postalCode: parts.length > 2 ? parts[parts.length - 2] : (parts[3] ?? ""),
    country: parts.length > 1 ? parts[parts.length - 1] : "India",
    state: state,
    phone: "",
  };
}

async function validateCoupon(code: string | undefined, subtotal: number) {
  return couponService.validateCoupon(code, subtotal);
}

async function assertTestCommerceAccess(userId: string): Promise<void> {
  if (env.COMMERCE_MODE === "disabled") {
    throw new AppError("Order placement is currently disabled on this server.", 503);
  }

  if (env.COMMERCE_MODE === "test") {
    const user = await getUserRepo().findById(userId);
    if (!user) throw new AppError("User not found", 401);

    const isExplicitlyAllowed =
      env.testCommerceAllowedEmails.length > 0 &&
      env.testCommerceAllowedEmails.includes(user.email.toLowerCase());

    const isAdmin = user.role === "admin";

    if (!isAdmin && !isExplicitlyAllowed) {
      throw new AppError(
        "Store is currently undergoing private testing prior to launch. Order placement is restricted to authorized testing accounts.",
        403
      );
    }
  }
}

function normalizeAddressForFingerprint(addr: IAddress): string {
  const norm = (s?: string) => (s || "").trim().toLowerCase();
  return [
    norm(addr.fullName),
    norm(addr.line1),
    norm(addr.line2),
    norm(addr.city),
    norm(addr.state),
    norm(addr.postalCode),
    norm(addr.country),
  ].join("|");
}

function isAddressMatching(a: IAddress, b: IAddress): boolean {
  const norm = (s?: string) => (s || "").trim().toLowerCase();
  return (
    norm(a.line1) === norm(b.line1) &&
    norm(a.city) === norm(b.city) &&
    norm(a.state) === norm(b.state) &&
    norm(a.postalCode) === norm(b.postalCode)
  );
}

function serializeCustomDesignForFingerprint(item: any, includePrice: boolean): string {
  const sd = item.studioDesign;
  const jType = sd?.jewelleryType || "bracelet";
  const cType = sd?.constructionType || "elastic_bead";
  const wrist = sd?.wristMm || 0;
  const beads =
    sd?.beadSequence && sd.beadSequence.length > 0
      ? sd.beadSequence
          .map((b: any, idx: number) => `${idx}:${b.variantSku || b.materialId || ""}`)
          .join(",")
      : (sd?.components || [])
          .map((c: any) => `${c.variantSku}:${c.quantity}`)
          .sort()
          .join(",");

  const charms = (sd?.charms || [])
    .map((c: any) => `${c.variantSku || c.materialId || ""}@${c.anchorInstanceId || ""}`)
    .sort()
    .join(",");

  const pricePart = includePrice ? `:${item.unitPrice}` : "";
  return `custom:${item.quantity}${pricePart}:${jType}:${cType}:${wrist}:[${beads}]:[${charms}]`;
}

function serializeProductForFingerprint(item: any, includePrice: boolean): string {
  const prodId = item.productId ? item.productId.toString() : item.sku;
  const selections = item.customization?.selections;
  const selSummary = selections
    ? Object.keys(selections)
        .sort()
        .map((k) => `${k}=${JSON.stringify((selections as any)[k])}`)
        .join(",")
    : "";
  const eng = item.customization?.engraving || "";
  const pricePart = includePrice ? `:${item.unitPrice}` : "";
  return `product:${prodId}:${item.sku}:${item.quantity}${pricePart}:${selSummary}:${eng}`;
}

export function isCustomDesignItem(item: any): boolean {
  if (item.itemType === "product") return false;
  if (item.itemType === "custom_design") return true;
  return Boolean(
    item.studioDesign &&
      ((Array.isArray(item.studioDesign.beadSequence) && item.studioDesign.beadSequence.length > 0) ||
        (Array.isArray(item.studioDesign.charms) && item.studioDesign.charms.length > 0) ||
        (Array.isArray(item.studioDesign.components) && item.studioDesign.components.length > 0))
  );
}

/** Studio V2 designs carry `version: 2` on their payload. */
export function isStudioV2DesignItem(item: any): boolean {
  return item?.studioDesign?.version === 2 || item?.studio_design?.version === 2;
}

export function generateCheckoutFingerprint(
  userId: string,
  items: Array<any>,
  authoritativeTotal: number,
  shippingAddress: IAddress,
  paymentMethod: string
): string {
  const sortedItems = [...items]
    .map((item) => {
      if (isCustomDesignItem(item)) {
        return serializeCustomDesignForFingerprint(item, true);
      }
      return serializeProductForFingerprint(item, true);
    })
    .sort()
    .join(";");

  const normalizedAddress = normalizeAddressForFingerprint(shippingAddress);
  const raw = `${userId}|${sortedItems}|${authoritativeTotal}|${normalizedAddress}|${paymentMethod}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function getCompositionFingerprint(items: Array<any>): string {
  const sortedItems = [...items]
    .map((item) => {
      if (isCustomDesignItem(item)) {
        return serializeCustomDesignForFingerprint(item, false);
      }
      return serializeProductForFingerprint(item, false);
    })
    .sort()
    .join(";");
  return crypto.createHash("sha256").update(sortedItems).digest("hex");
}

/**
 * Canonical signature of priced design components used to detect any change
 * (variant, quantity, rate, inclusion, assortment membership) between the
 * pre-transaction quote and the in-transaction authoritative reprice.
 * Display fields (names, SKUs) are intentionally excluded.
 */
function studioComponentSignature(components: any[] | undefined): string {
  return (components ?? [])
    .map((c) =>
      [
        c.source ?? "customization",
        c.categoryId ?? c.constructionMethodId ?? "",
        c.materialId ?? "",
        c.variantId ??
          `assort:${[...(c.eligibleVariantIds ?? [])].sort().join("+")}`,
        c.quantity ?? 0,
        c.unitId ?? "",
        c.unitRate ?? 0,
        c.lineTotal ?? 0,
        c.isIncluded ? 1 : 0,
      ].join("|")
    )
    .sort()
    .join(";");
}

// ---------------------------------------------------------------------------
// Create Order from Cart
// ---------------------------------------------------------------------------

export async function createOrderFromCart(
  userId: string,
  input: {
    shipping_address: string | IAddress | any;
    billing_address?: string | IAddress | any;
    phone_number: string;
    email: string;
    notes?: string;
    payment_method: string;
    couponCode?: string;
    confirmPriceChanges?: boolean;
    expectedTotal?: number;
    idempotencyKey?: string;
  }
): Promise<IOrderRecord> {
  const orderRepo = getOrderRepo();
  const productRepo = getProductRepo();

  // Enforce testing access safeguard, idempotency check, and cart fetch concurrently
  const idempotencyKey = input.idempotencyKey?.trim() || undefined;
  const [, existingOrder, cart] = await Promise.all([
    assertTestCommerceAccess(userId),
    idempotencyKey ? orderRepo.findByIdempotencyKey(userId, idempotencyKey) : Promise.resolve(null),
    getOrCreateCart(userId),
  ]);

  if (idempotencyKey && existingOrder) {
    if (input.payment_method && existingOrder.paymentMethod !== input.payment_method) {
      throw new AppError(
        "Idempotency key has already been used for a different payment method. Please start a new checkout attempt.",
        409
      );
    }
    if (input.shipping_address) {
      const incomingAddress = parseLegacyAddress(input.shipping_address);
      if (!isAddressMatching(incomingAddress, existingOrder.shippingAddress)) {
        throw new AppError(
          "Idempotency key has already been used for a different shipping destination. Please start a new checkout attempt.",
          409
        );
      }
    }

    const cartItemsSnapshot = cart.items.filter((i) => !i.savedForLater);
    if (cartItemsSnapshot.length > 0) {
      const currentCartComposition = getCompositionFingerprint(cartItemsSnapshot);
      const existingOrderComposition = getCompositionFingerprint(existingOrder.items);

      if (currentCartComposition !== existingOrderComposition) {
        throw new AppError(
          "Idempotency key has already been used for an order with different items. Please start a new checkout attempt.",
          409
        );
      }
    }

    return existingOrder;
  }

  const cartItems = cart.items.filter((i) => !i.savedForLater);
  if (cartItems.length === 0) throw new AppError("Cart is empty", 400);

  // Studio validation removed - studio system deleted

  const orderItems: Array<{
    itemType: "product" | "custom_design";
    productId?: string | null;
    sku: string;
    name: string;
    imageUrl?: string | null;
    unitPrice: number;
    quantity: number;
    subtotal: number;
    customization?: any;
    studioDesign?: any;
    /** Raw client payload retained for in-transaction authoritative reprice. */
    studioRawPayload?: any;
  }> = [];

  let subtotal = 0;

  const productDemandMap = new Map<string, number>();
  for (const ci of cartItems) {
    if (isCustomDesignItem(ci) || !ci.productId) continue;
    const pid = ci.productId.toString();
    productDemandMap.set(pid, (productDemandMap.get(pid) ?? 0) + ci.quantity);
  }

  for (const item of cartItems) {
    if (isCustomDesignItem(item)) {
      // Legacy studio payloads remain unsupported; Studio V2 designs
      // (version: 2) are repriced server-side and carried into the order.
      if (!isStudioV2DesignItem(item)) {
        continue;
      }

      const rawPayload = item.studioDesign || (item as any).studio_design;
      const priced = await studioPricingService.repriceDesignPayload(rawPayload);

      const authoritativePayload: IStudioV2DesignPayload = {
        version: 2,
        baseDesignId: rawPayload.baseDesignId,
        designCode: rawPayload.designCode,
        designName: rawPayload.designName || priced.baseDesign.designName,
        components: priced.components,
        unitPrice: priced.unitPrice,
        priceBreakdown: priced.priceBreakdown,
        previewImageUrl: rawPayload.previewImageUrl ?? null,
        beadSequence: rawPayload.beadSequence,
      };

      const unitPrice = priced.unitPrice;
      const lineSubtotal = Math.round(unitPrice * item.quantity);
      subtotal += lineSubtotal;

      orderItems.push({
        itemType: "custom_design",
        sku: `STUDIO-V2-${String(rawPayload.designCode || rawPayload.baseDesignId || "DESIGN").slice(0, 24)}`,
        name: authoritativePayload.designName,
        imageUrl: authoritativePayload.previewImageUrl ?? null,
        unitPrice,
        quantity: item.quantity,
        subtotal: lineSubtotal,
        studioDesign: authoritativePayload,
        studioRawPayload: rawPayload,
      });
      continue;
    }

    if (!item.productId) {
      throw new AppError(`Product unavailable: ${item.name}`, 400);
    }

    const product = await productRepo.findById(item.productId);
    if (!product || !product.isActive) {
      throw new AppError(`Product unavailable: ${item.name}`, 400);
    }
    const totalProductQty = productDemandMap.get(item.productId.toString()) ?? item.quantity;
    if (product.stock < totalProductQty) {
      throw new AppError(
        totalProductQty > item.quantity
          ? `Insufficient stock for ${item.name} (${totalProductQty} requested across cart items, ${product.stock} available)`
          : `Insufficient stock for ${item.name}`,
        400
      );
    }

    let priceModifier = 0;
    let breakdown: any[] = [];
    let unitConfigurations = item.customization?.unitConfigurations;

    if (Array.isArray(unitConfigurations) && unitConfigurations.length > 0) {
      if (unitConfigurations.length !== item.quantity) {
        throw new AppError(
          `Customization configuration count (${unitConfigurations.length}) does not match item quantity (${item.quantity}) for "${item.name}".`,
          400
        );
      }
      let totalUnitModifier = 0;
      const updatedUnitConfigs = [];
      for (let uIdx = 0; uIdx < unitConfigurations.length; uIdx++) {
        const unit = unitConfigurations[uIdx];
        const unitSelections = unit.selections || {};
        try {
          const pricing = await customizationService.calculatePrice(
            item.productId.toString(),
            unitSelections as Record<string, string | string[]>
          );
          totalUnitModifier += pricing.priceModifier;
          updatedUnitConfigs.push({
            unitIndex: unit.unitIndex || uIdx + 1,
            label: unit.label || `Bracelet ${uIdx + 1}`,
            selections: unitSelections,
            priceModifier: pricing.priceModifier,
            breakdown: pricing.breakdown,
          });
        } catch {
          totalUnitModifier += unit.priceModifier || 0;
          updatedUnitConfigs.push(unit);
        }
      }
      unitConfigurations = updatedUnitConfigs;
      priceModifier = totalUnitModifier / item.quantity;
      breakdown = unitConfigurations.flatMap((u: any) => u.breakdown || []);
    } else if (item.customization?.selections && Object.keys(item.customization.selections).length > 0) {
      try {
        const pricing = await customizationService.calculatePrice(
          item.productId.toString(),
          item.customization.selections as Record<string, string | string[]>
        );
        priceModifier = pricing.priceModifier;
        breakdown = pricing.breakdown;
      } catch (err) {
        priceModifier = item.customization.priceModifier ?? 0;
        breakdown = item.customization.breakdown ?? [];
      }
    } else {
      priceModifier = item.customization?.priceModifier ?? 0;
      breakdown = item.customization?.breakdown ?? [];
    }

    const unitPrice = item.unitPrice + priceModifier;
    const lineSubtotal = Math.round(unitPrice * item.quantity);
    subtotal += lineSubtotal;

    orderItems.push({
      itemType: "product",
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      imageUrl: item.imageUrl,
      unitPrice,
      quantity: item.quantity,
      subtotal: lineSubtotal,
      customization: item.customization
        ? {
            selections: item.customization.selections,
            unitConfigurations: unitConfigurations || item.customization.unitConfigurations,
            previewImageUrl: item.customization.previewImageUrl,
            engraving: item.customization.engraving,
            priceModifier: item.customization.priceModifier ?? priceModifier,
            breakdown,
            braceletStructureSnapshot: product.braceletStructure || (item.customization as any).braceletStructureSnapshot || null,
          }
        : product.braceletStructure
        ? {
            selections: {},
            priceModifier: 0,
            breakdown: [],
            braceletStructureSnapshot: product.braceletStructure,
          }
        : undefined,
    });
  }

  // --- Customization variant stock: aggregate demand across ALL order lines
  // and reject before any order row is created. Authoritative re-check under
  // row locks happens again inside reserveForOrder.
  const customizationDemands: Array<{
    orderItemIndex: number;
    lines: productCustomizationInventory.ICustomizationDemandLine[];
    unmapped: productCustomizationInventory.IUnmappedSelection[];
  }> = [];
  for (let idx = 0; idx < orderItems.length; idx++) {
    const oi = orderItems[idx];
    if (oi.itemType !== "product" || !oi.customization || !oi.productId) continue;
    const demand = await productCustomizationInventory.computeCustomizationDemand(
      oi.productId.toString(),
      oi.customization,
      oi.quantity
    );
    if (demand.lines.length > 0 || demand.unmapped.length > 0) {
      customizationDemands.push({
        orderItemIndex: idx,
        lines: demand.lines,
        unmapped: demand.unmapped,
      });
    }
  }
  if (customizationDemands.length > 0) {
    const mergedLines = productCustomizationInventory.mergeDemandLines(
      customizationDemands.map((d) => d.lines)
    );
    productCustomizationInventory.assertDemandPurchasable(
      mergedLines,
      customizationDemands.flatMap((d) => d.unmapped)
    );
    productCustomizationInventory.assertDemandAvailable(mergedLines);
  }

  const { discount, coupon } = await validateCoupon(input.couponCode, subtotal);
  const shipping = subtotal - discount >= SHIPPING_FREE_THRESHOLD ? 0 : SHIPPING_FLAT;
  const taxable = Math.max(0, subtotal - discount);
  const taxConfig = getCommerceTaxConfig();
  const tax = taxConfig.isGstRegistered
    ? Math.round(taxable * taxConfig.taxRate * 100) / 100
    : 0;
  const total = Math.round((taxable + tax + shipping) * 100) / 100;

  if (input.confirmPriceChanges && input.expectedTotal !== undefined) {
    if (Math.abs(total - input.expectedTotal) > 0.01) {
      throw new AppError(
        `Component rates have updated again. The order total has changed from ₹${input.expectedTotal.toLocaleString("en-IN")} to ₹${total.toLocaleString("en-IN")}. Please review and confirm the updated total before continuing.`,
        409
      );
    }
  }

  const shippingAddress = parseLegacyAddress(input.shipping_address);
  shippingAddress.phone = input.phone_number;
  const billingAddress = parseLegacyAddress(input.billing_address ?? input.shipping_address);
  billingAddress.phone = input.phone_number;

  // Enforce Tamil Nadu delivery restriction
  validateDeliveryEligibility(shippingAddress);

  const checkoutFingerprint = generateCheckoutFingerprint(
    userId,
    orderItems,
    total,
    shippingAddress,
    input.payment_method
  );

  if (!idempotencyKey) {
    const recentDuplicate = await orderRepo.findRecentByCheckoutFingerprint(
      userId,
      checkoutFingerprint,
      15000
    );
    if (recentDuplicate) {
      return recentDuplicate;
    }
  }

  const orderNumber = generateOrderNumber();
  const initialStatusHistory = [
    {
      status: "pending",
      note: env.COMMERCE_MODE === "test" ? "Test order placed (non-commercial mode)" : "Order placed",
      changedAt: new Date().toISOString(),
    },
  ];

  const hasStudioV2Items = orderItems.some(
    (i) => i.itemType === "custom_design" && (i.studioDesign as any)?.version === 2
  );

  // Expire due reservations concurrently ONLY for the reservation types this
  // order actually touches so normal orders skip unnecessary sweeps.
  if (hasStudioV2Items || customizationDemands.length > 0) {
    await Promise.all([
      hasStudioV2Items
        ? studioReservationService
            .expireDueReservations()
            .catch((err) => console.warn("Pre-checkout expiry sweep failed:", err))
        : Promise.resolve(),
      customizationDemands.length > 0
        ? productCustomizationInventory
            .expireStaleReservations()
            .catch((err) => console.warn("Customization reservation expiry sweep failed:", err))
        : Promise.resolve(),
    ]);
  }

  let order!: IOrderRecord;
  try {
    if (hasStudioV2Items) {
      // Studio orders: order + items + reservations + snapshots + COD
      // allocation all commit atomically in ONE transaction. Any failure
      // rolls everything back — no orphan orders or leaked reservations.
      //
      // SERIALIZABLE isolation: every authoritative pricing read (base
      // design, recipe, variants, construction permissions, pricing rules)
      // shares one consistent snapshot, and Postgres aborts the transaction
      // (40001) if a concurrent admin price/config write races it — the
      // order can never commit with a stale price. Retries up to 2 times on
      // transient 40001/40P01 serialization conflicts.
      const runSerializableStudioTx = () =>
        withTransaction(getOrderPool(), async (client) => {
          await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");

          // Authoritative re-validation + repricing inside the transaction.
          // The pre-transaction reprice produced the totals above; here we
          // recompute under the transaction snapshot and fail the whole order
          // if anything changed (price or component selection).
          const verifiedPayloads = new Map<number, IStudioV2DesignPayload>();
          for (let idx = 0; idx < orderItems.length; idx++) {
            const item = orderItems[idx];
            if (
              item.itemType !== "custom_design" ||
              (item.studioDesign as any)?.version !== 2 ||
              !item.studioRawPayload
            ) {
              continue;
            }
            const fresh = await studioPricingService.repriceDesignPayload(
              item.studioRawPayload,
              client
            );
            const stored = item.studioDesign as IStudioV2DesignPayload;
            if (
              Math.abs(fresh.unitPrice - stored.unitPrice) > 0.005 ||
              studioComponentSignature(fresh.components) !==
                studioComponentSignature(stored.components)
            ) {
              throw new AppError(
                "Studio design pricing was updated while your order was being placed. Please review your cart and try again.",
                409
              );
            }
            verifiedPayloads.set(idx, {
              ...stored,
              components: fresh.components,
              unitPrice: fresh.unitPrice,
              priceBreakdown: fresh.priceBreakdown,
            });
          }

          const newOrder = await orderRepo.create(
            {
              orderNumber,
              userId,
              idempotencyKey,
              checkoutFingerprint,
              status: "pending",
              paymentStatus: "pending",
              subtotal,
              discount,
              tax,
              shipping,
              total,
              couponCode: coupon?.code || null,
              shippingAddress,
              billingAddress,
              email: input.email,
              phone: input.phone_number,
              notes: env.COMMERCE_MODE === "test" ? `[TEST ORDER] ${input.notes || ""}`.trim() : input.notes,
              paymentMethod: input.payment_method || "razorpay",
              statusHistory: initialStatusHistory,
            },
            client
          );

          const createdItems = await orderRepo.addItems(
            newOrder.id,
            orderItems.map((item) => ({
              itemType: item.itemType,
              productId: item.productId,
              sku: item.sku,
              name: item.name,
              imageUrl: item.imageUrl,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              subtotal: item.subtotal,
              customization: item.customization,
              studioDesign: item.studioDesign,
            })),
            client
          );
          newOrder.items = createdItems;

          // Product customization variant reservations — same transaction as
          // the order so a stock failure rolls everything back atomically.
          if (customizationDemands.length > 0) {
            // Re-assert inside the transaction: unmapped/inactive selections
            // must never reach reservation lines untracked.
            productCustomizationInventory.assertDemandPurchasable(
              productCustomizationInventory.mergeDemandLines(
                customizationDemands.map((d) => d.lines)
              ),
              customizationDemands.flatMap((d) => d.unmapped)
            );
            const lines = customizationDemands.flatMap((d) => {
              const created = createdItems[d.orderItemIndex];
              return d.lines.map((l) => ({
                orderItemId: created?.id ?? null,
                variantId: l.variantId,
                unitId: l.unitId,
                sku: l.sku,
                quantity: l.quantity,
                label: l.label,
              }));
            });
            await productCustomizationInventory.reserveForOrder(
              {
                orderId: newOrder.id,
                userId,
                expiresAt:
                  input.payment_method === "cod"
                    ? null
                    : productCustomizationInventory.unpaidReservationExpiry(),
                lines,
              },
              client
            );
          }

          // Reservations + immutable snapshots per studio design line.
          const studioEntries = orderItems
            .map((oi, idx) => ({
              orderItem: oi,
              idx,
              created: createdItems[idx],
            }))
            .filter(
              (e) =>
                e.orderItem.itemType === "custom_design" &&
                (e.orderItem.studioDesign as any)?.version === 2 &&
                e.created
            );

          for (const { orderItem, idx, created } of studioEntries) {
            const payload =
              verifiedPayloads.get(idx) ??
              (orderItem.studioDesign as IStudioV2DesignPayload);
            const { reservation, customerDesignId } =
              await studioReservationService.createCheckoutReservation(
                {
                  userId,
                  payload,
                  quantity: orderItem.quantity,
                },
                client
              );

            // Immutable order snapshot for this design (same transaction).
            await studioSnapshotService.createOrderSnapshotForDesign(
              {
                orderId: newOrder.id,
                payload,
                quantity: orderItem.quantity,
                customerDesignId,
                lineUnitPrice: orderItem.unitPrice,
              },
              client
            );

            // Persist reservation linkage inside the stored design payload so
            // payment webhooks / fulfillment can locate it later.
            const enriched: IStudioV2DesignPayload & {
              reservationId: string;
              customerDesignId: string;
            } = {
              ...payload,
              reservationId: reservation.id,
              customerDesignId,
            };
            await orderRepo.updateOrderItemStudioDesign(created!.id, enriched, client);
            created!.studioDesign = enriched;

            // COD orders are confirmed at placement: allocate reservations
            // immediately so expiry cannot release stock for a confirmed order.
            if (input.payment_method === "cod") {
              await studioReservationService.allocateReservationOnPaymentSuccess(
                reservation.id,
                newOrder.id,
                client
              );
            }
          }

          return newOrder;
        });

      const MAX_SERIAL_RETRIES = 2;
      for (let attempt = 0; attempt <= MAX_SERIAL_RETRIES; attempt++) {
        try {
          order = await runSerializableStudioTx();
          break;
        } catch (txErr: any) {
          const isRetryable = txErr?.code === "40001" || txErr?.code === "40P01";
          if (!isRetryable || attempt === MAX_SERIAL_RETRIES) {
            throw txErr;
          }
          await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 35)));
        }
      }
    } else {
      order = await orderRepo.create({
        orderNumber,
        userId,
        idempotencyKey,
        checkoutFingerprint,
        status: "pending",
        paymentStatus: "pending",
        subtotal,
        discount,
        tax,
        shipping,
        total,
        couponCode: coupon?.code || null,
        shippingAddress,
        billingAddress,
        email: input.email,
        phone: input.phone_number,
        notes: env.COMMERCE_MODE === "test" ? `[TEST ORDER] ${input.notes || ""}`.trim() : input.notes,
        paymentMethod: input.payment_method || "razorpay",
        statusHistory: initialStatusHistory,
      });

      // Insert order items
      const createdItems = await orderRepo.addItems(
        order.id,
        orderItems.map((item) => ({
          itemType: item.itemType,
          productId: item.productId,
          sku: item.sku,
          name: item.name,
          imageUrl: item.imageUrl,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          subtotal: item.subtotal,
          customization: item.customization,
          studioDesign: item.studioDesign,
        }))
      );
      order.items = createdItems;

      // Product customization variant reservations. Runs in its own
      // transaction after order+items commit; on failure the order is
      // deleted (same rollback pattern as the COD stock path below).
      if (customizationDemands.length > 0) {
        try {
          productCustomizationInventory.assertDemandPurchasable(
            productCustomizationInventory.mergeDemandLines(
              customizationDemands.map((d) => d.lines)
            ),
            customizationDemands.flatMap((d) => d.unmapped)
          );
          const lines = customizationDemands.flatMap((d) => {
            const created = createdItems[d.orderItemIndex];
            return d.lines.map((l) => ({
              orderItemId: created?.id ?? null,
              variantId: l.variantId,
              unitId: l.unitId,
              sku: l.sku,
              quantity: l.quantity,
              label: l.label,
            }));
          });
          await productCustomizationInventory.reserveForOrder({
            orderId: order.id,
            userId,
            expiresAt:
              input.payment_method === "cod"
                ? null
                : productCustomizationInventory.unpaidReservationExpiry(),
            lines,
          });
        } catch (reserveErr) {
          await orderRepo.deleteById(order.id).catch(() => {});
          throw reserveErr;
        }
      }
    }
  } catch (err: any) {
    // Unique violation on (user_id, idempotency_key)
    if ((err?.code === "23505" || err?.code === 11000) && idempotencyKey) {
      const existing = await orderRepo.findByIdempotencyKey(userId, idempotencyKey);
      if (existing) {
        if (existing.checkoutFingerprint && existing.checkoutFingerprint !== checkoutFingerprint) {
          throw new AppError(
            "Idempotency key has already been used for a different checkout request. Please start a new checkout attempt.",
            409
          );
        }
        return existing;
      }
    }
    // SERIALIZABLE isolation abort: a concurrent admin price/config or
    // inventory write raced this order — safe to retry with fresh prices.
    if (hasStudioV2Items && (err?.code === "40001" || err?.code === "40P01")) {
      throw new AppError(
        "Your studio order conflicted with a concurrent update. Please try again.",
        409
      );
    }
    throw err;
  }

  if (input.payment_method === "cod") {
    try {
      const regularItems = order.items
        .filter((i) => i.productId && i.itemType !== "custom_design")
        .map((i) => ({ productId: i.productId!.toString(), quantity: i.quantity }));

      if (regularItems.length > 0) {
        await deductStockForOrder(regularItems, order.id, userId);
        const deductedIds = order.items
          .filter((i) => i.productId && i.itemType !== "custom_design")
          .map((i) => i.id);
        for (const dId of deductedIds) {
          await orderRepo.addDeductedItemId(order.id, dId);
        }
        order.deductedItemIds = deductedIds;
      }

      await orderRepo.updateById(order.id, {
        status: "processing",
      });
      await orderRepo.appendStatusHistory(order.id, {
        status: "processing",
        note: "COD order confirmed",
        changedAt: new Date(),
      });
      order.status = "processing";

      if (coupon) {
        const wonCoupon = await orderRepo.claimCouponProcessed(order.id);
        if (wonCoupon) {
          await couponService.redeemCoupon(coupon.code);
          order.couponProcessed = true;
        }
      }

      await clearCart(userId);
      await orderRepo.claimCartCleared(order.id);
      order.cartCleared = true;
    } catch (codErr) {
      // Release Studio V2 & customization variant reservations before deleting the order
      // (COD reservations have no expires_at, so they cannot expire on their own).
      if (hasStudioV2Items) {
        try {
          await studioReservationService.releaseStudioReservationsForOrder(order);
        } catch (studioRelErr) {
          console.error(`[createOrderFromCart] Studio reservation release failed during COD rollback for order ${order.id}:`, studioRelErr);
        }
      }
      try {
        await productCustomizationInventory.releaseForOrder(order.id, {
          fromStatuses: ["reserved", "allocated"],
          reason: "cod_placement_failed",
        });
      } catch (relErr) {
        console.error(`[createOrderFromCart] Customization reservation release failed during COD rollback for order ${order.id}:`, relErr);
      }
      if (order.deductedItemIds && order.deductedItemIds.length > 0) {
        const regularItems = order.items
          .filter((i) => i.productId && i.itemType !== "custom_design")
          .map((i) => ({ productId: i.productId!.toString(), quantity: i.quantity }));
        for (const item of regularItems) {
          try {
            await adjustStock({
              productId: item.productId,
              quantityChange: item.quantity,
              action: "release",
              reason: "COD placement failed rollback",
              orderId: order.id,
              performedBy: userId,
            });
          } catch (restockErr) {
            console.error(`[createOrderFromCart] Failed to restore stock during COD error rollback:`, restockErr);
          }
        }
      }
      await orderRepo.deleteById(order.id);
      throw codErr;
    }
  }

  // For COD orders, confirm & notify immediately on placement.
  // For prepaid (Razorpay) orders, payment confirmation + admin new-order
  // alerts are sent once payment is verified so customers never receive a
  // "complete your payment" notice after paying.
  if (order.paymentMethod === "cod") {
    notifyOrderConfirmation(order);
    notifyAdminNewOrder(order);
  }

  return order;
}

// ---------------------------------------------------------------------------
// Read Order Operations
// ---------------------------------------------------------------------------

export async function listUserOrders(userId: string): Promise<IOrderRecord[]> {
  const orders = await getOrderRepo().findByUserId(userId);
  const retMap = await getReturnRequestsByOrderIds(orders.map((o) => o.id));
  for (const o of orders) {
    o.returnRequest = retMap.get(o.id) ?? null;
  }
  return orders;
}

export async function getOrderById(userId: string, orderId: string, isAdmin = false): Promise<IOrderRecord> {
  if (!isValidEntityId(orderId)) throw new AppError("Invalid order id", 400);
  const order = await getOrderRepo().findById(orderId);
  if (!order || (!isAdmin && order.userId !== userId)) throw new AppError("Order not found", 404);
  const retMap = await getReturnRequestsByOrderIds([order.id]);
  order.returnRequest = retMap.get(order.id) ?? null;
  return order;
}

export async function getOrderByNumber(orderNumber: string): Promise<IOrderRecord | null> {
  return getOrderRepo().findByOrderNumber(orderNumber);
}

export async function listAllOrders(
  filter?: { status?: string; paymentStatus?: string; search?: string },
  options?: { limit?: number; offset?: number }
): Promise<{ orders: IOrderRecord[]; total: number }> {
  const result = await getOrderRepo().findAll(filter, options);
  const retMap = await getReturnRequestsByOrderIds(result.orders.map((o) => o.id));
  for (const o of result.orders) {
    o.returnRequest = retMap.get(o.id) ?? null;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Cancel Order
// ---------------------------------------------------------------------------

export async function cancelOrder(userId: string, orderId: string): Promise<IOrderRecord> {
  const orderRepo = getOrderRepo();
  const order = await orderRepo.findById(orderId);
  if (!order || order.userId !== userId) throw new AppError("Order not found", 404);
  if (!["pending", "processing"].includes(order.status)) {
    throw new AppError("Order cannot be cancelled", 400);
  }
  const createdAtMs = new Date(order.createdAt).getTime();
  if (Number.isFinite(createdAtMs) && Date.now() - createdAtMs > 24 * 60 * 60 * 1000) {
    throw new AppError("Orders can only be cancelled within 24 hours of placement.", 400);
  }

  // Release Studio V2 reservations (reserved or allocated) — best effort.
  try {
    await studioReservationService.releaseStudioReservationsForOrder(order);
  } catch (studioErr) {
    console.error(`[cancelOrder] Studio reservation release failed for order ${order.id}:`, studioErr);
  }

  // Release product customization variant reservations (reserved or allocated).
  try {
    await productCustomizationInventory.releaseForOrder(order.id, {
      fromStatuses: ["reserved", "allocated"],
      reason: "order_cancelled",
    });
  } catch (custErr) {
    console.error(`[cancelOrder] Customization reservation release failed for order ${order.id}:`, custErr);
  }

  // Idempotently rollback coupon usage if previously processed
  if (order.couponCode && order.couponProcessed) {
    try {
      await couponService.rollbackCouponUsage(order.couponCode);
    } catch (couponErr) {
      console.error(`[cancelOrder] Failed to rollback coupon usage for ${order.couponCode}:`, couponErr);
    }
  }

  // Restore regular product inventory if deducted
  if (order.deductedItemIds && order.deductedItemIds.length > 0) {
    const regularItems = order.items
      .filter((i) => i.productId && i.itemType !== "custom_design")
      .map((i) => ({ productId: i.productId!.toString(), quantity: i.quantity }));
    if (regularItems.length > 0) {
      for (const item of regularItems) {
        try {
          await adjustStock({
            productId: item.productId,
            quantityChange: item.quantity,
            action: "release",
            reason: "Order cancelled - stock returned",
            orderId: order.id,
            performedBy: userId,
          });
        } catch (restockErr) {
          console.error(`[cancelOrder] Product restock error:`, restockErr);
        }
      }
    }
  }

  const updated = await orderRepo.updateById(order.id, {
    status: "cancelled",
    deductedItemIds: [],
    couponProcessed: false,
  });

  await orderRepo.appendStatusHistory(order.id, {
    status: "cancelled",
    note: "Customer cancelled order",
    changedAt: new Date(),
  });

  return updated || order;
}

// ---------------------------------------------------------------------------
// Admin Update Order Status
// ---------------------------------------------------------------------------

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  trackingNumber?: string,
  adminId?: string
): Promise<IOrderRecord> {
  const orderRepo = getOrderRepo();
  const order = await orderRepo.findById(orderId);
  if (!order) throw new AppError("Order not found", 404);

  const oldStatus = order.status;

  if (status === "cancelled" && oldStatus !== "cancelled") {
    // Release Studio V2 reservations (reserved or allocated) — best effort.
    try {
      await studioReservationService.releaseStudioReservationsForOrder(order);
    } catch (studioErr) {
      console.error(`[updateOrderStatus] Studio reservation release failed for order ${order.id}:`, studioErr);
    }

    // Release product customization variant reservations (reserved or allocated).
    try {
      await productCustomizationInventory.releaseForOrder(order.id, {
        fromStatuses: ["reserved", "allocated"],
        reason: "order_cancelled_by_admin",
      });
    } catch (custErr) {
      console.error(`[updateOrderStatus] Customization reservation release failed for order ${order.id}:`, custErr);
    }

    if (order.couponCode && order.couponProcessed) {
      try {
        await couponService.rollbackCouponUsage(order.couponCode);
      } catch (couponErr) {
        console.error(`[updateOrderStatus] Failed to rollback coupon usage for ${order.couponCode}:`, couponErr);
      }
    }
    if (order.deductedItemIds && order.deductedItemIds.length > 0) {
      const regularItems = order.items
        .filter((i) => i.productId && i.itemType !== "custom_design")
        .map((i) => ({ productId: i.productId!.toString(), quantity: i.quantity }));
      if (regularItems.length > 0) {
        for (const item of regularItems) {
          try {
            await adjustStock({
              productId: item.productId,
              quantityChange: item.quantity,
              action: "release",
              reason: "Order cancelled by admin - stock returned",
              orderId: order.id,
              performedBy: adminId,
            });
          } catch (restockErr) {
            console.error(`[updateOrderStatus] Product restock error:`, restockErr);
          }
        }
      }
    }
  }

  const updateData: any = {
    status,
    deductedItemIds: status === "cancelled" ? [] : order.deductedItemIds,
    couponProcessed: status === "cancelled" ? false : order.couponProcessed,
  };
  if (trackingNumber) updateData.trackingNumber = trackingNumber;

  const updated = await orderRepo.updateById(order.id, updateData);

  await orderRepo.appendStatusHistory(order.id, {
    status,
    note: trackingNumber ? `Tracking: ${trackingNumber}` : undefined,
    changedAt: new Date(),
    changedBy: adminId,
  });

  // Fulfilment: consume product customization variant reservations exactly
  // once when the order ships (or is marked delivered directly). Idempotent —
  // repeat status updates find nothing left to consume.
  if (status === "shipped" || status === "out_for_delivery" || status === "delivered") {
    try {
      await productCustomizationInventory.consumeForOrder(order.id);
    } catch (custErr) {
      console.error(`[updateOrderStatus] Customization stock consumption failed for order ${order.id}:`, custErr);
    }
  }

  if (status === "shipped") {
    // findById-loaded order has items; overlay the new status/tracking.
    notifyOrderShipped({
      ...order,
      status,
      trackingNumber: trackingNumber ?? order.trackingNumber,
    });
  }

  return updated || order;
}

export async function allocateOrderVariant(
  _orderId: string,
  _itemIndex: number,
  _materialCode: string,
  _variantSku: string,
  _adminId?: string
): Promise<IOrderRecord> {
  throw new AppError("Studio variant allocation is no longer available - studio system deleted", 400);
}

// ---------------------------------------------------------------------------
// Legacy Serialization Compatibility
// ---------------------------------------------------------------------------

export function toLegacyOrder(order: Record<string, unknown> | IOrderRecord) {
  const ord = order as any;
  const idStr = (ord.id || ord._id)?.toString() || "";
  const orderNumber = ord.orderNumber || ord.order_number;
  const status = ord.status;
  const paymentStatus =
    ord.paymentStatus === "paid" || ord.payment_status === "paid"
      ? "completed"
      : (ord.paymentStatus || ord.payment_status);
  const total = ord.total ?? ord.total_amount;
  const shippingAddress = ord.shippingAddress ?? ord.shipping_address;
  const billingAddress = ord.billingAddress ?? ord.billing_address;
  const phone = ord.phone ?? ord.phone_number;
  const email = ord.email;
  const notes = ord.notes;
  const createdAt = ord.createdAt ?? ord.created_at;
  const updatedAt = ord.updatedAt ?? ord.updated_at;
  const paymentMethod = ord.paymentMethod ?? ord.payment_method;
  const transactionId = ord.razorpayPaymentId ?? ord.razorpay_payment_id;

  const items = Array.isArray(ord.items)
    ? ord.items.map((item: any) => {
        const itemId = (item.id || item._id)?.toString();
        const isCustomDesign =
          item.itemType === "custom_design" ||
          item.item_type === "custom_design" ||
          !!item.studioDesign ||
          !!item.studio_design;
        const studioDesign = item.studioDesign || item.studio_design;
        const productType = isCustomDesign
          ? (studioDesign?.jewelleryType ?? "bracelet")
          : (String(item.sku || "").startsWith("BRC") ? "bracelet" : "chain");
        const productId = item.productId || item.product_id;

        return {
          id: itemId,
          itemType: isCustomDesign ? "custom_design" : "product",
          product_type: productType,
          product_id: productId ? productId.toString() : undefined,
          productId: productId ? productId.toString() : undefined,
          product_name: item.name || item.product_name,
          price: item.unitPrice ?? item.unit_price ?? item.price,
          quantity: item.quantity,
          subtotal: item.subtotal,
          studioDesign,
        };
      })
    : [];

  return {
    id: idStr,
    order_number: orderNumber,
    status,
    payment_status: paymentStatus,
    total_amount: total,
    shipping_address: formatAddress(shippingAddress),
    billing_address: formatAddress(billingAddress),
    phone_number: phone,
    email,
    notes,
    created_at: createdAt,
    updated_at: updatedAt,
    payment_method: paymentMethod,
    transaction_id: transactionId,
    items,
  };
}

function formatAddress(addr: unknown): string {
  if (!addr || typeof addr !== "object") return "";
  const a = addr as IAddress;
  return [a.fullName, a.line1, a.city, a.postalCode, a.country].filter(Boolean).join(", ");
}

export async function getLegacyCartForCheckout(userId: string) {
  const items = await getCartItems(userId);
  return items.map((item, idx) => toLegacyCartItem(item as any, idx));
}
