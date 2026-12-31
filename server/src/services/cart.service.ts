/**
 * ============================================================================
 * Cart Service (Phase 3E: PostgreSQL Migration)
 * ============================================================================
 *
 * Implements customer shopping cart operations backed by `carts` and `cart_items`
 * tables on Supabase PostgreSQL.
 *
 * Guarantees:
 * 1. Strict user ownership checks on all cart and item operations.
 * 2. Product availability and real-time stock verification without inventory mutation.
 * 3. Atomic transactions for multi-step cart actions and guest cart merging.
 * 4. Dual ID compatibility (`id` and `_id`, ObjectId and UUID).
 * 5. Full preservation of legacy contracts, pricing rules, customization calculations,
 *    and studio design snapshots.
 */

import { PostgresCartRepository } from "../repositories/postgres-cart.repository.js";
import { PostgresProductRepository } from "../repositories/postgres-product.repository.js";
import { PostgresDatabase, withTransaction } from "../db/postgres.js";
import {
  IDbPool,
  IDbClient,
  ICartRecord,
  ICartItemRecord,
} from "../types/database.types.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidEntityId } from "../utils/helpers.js";
import { customizationService } from "./customization.service.js";
import * as studioPricingService from "./studio-pricing.service.js";
import * as productCustomizationInventory from "./product-customization-inventory.service.js";
import type { IStudioV2DesignPayload } from "../types/studio-v2.types.js";

export interface ICartWithCompatibility extends ICartRecord {
  save: () => Promise<ICartRecord>;
  markModified: (path: string) => void;
}

export interface UnitConfigurationData {
  unitIndex: number;
  unitId?: string;
  label?: string;
  selections: Record<string, any>;
  priceModifier?: number;
  breakdown?: Array<{
    field: string;
    option: string;
    modifier?: number;
    variantSku?: string;
    materialId?: string;
  }>;
}

export interface AddCartItemInput {
  product_id?: string;
  productId?: string;
  name?: string;
  price?: number;
  quantity?: number;
  image_url?: string;
  imageUrl?: string;
  customization?: {
    selections: Record<string, any>;
    previewImageUrl?: string;
    priceModifier?: number;
    totalPriceModifier?: number;
    engraving?: string;
    breakdown?: Array<{
      field: string;
      option: string;
      modifier?: number;
    }>;
    unitConfigurations?: UnitConfigurationData[];
  };
}

export interface AddStudioDesignInput {
  name?: string;
  unitPrice?: number;
  quantity?: number;
  imageUrl?: string;
  studioDesign: any;
}

export interface CartTotals {
  subtotal: number;
  itemCount: number;
  shipping: number;
  tax: number;
  discount: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Singletons & Dependency Injection
// ---------------------------------------------------------------------------

let activeCartRepo: PostgresCartRepository | null = null;
let activeProductRepo: PostgresProductRepository | null = null;
let activePool: IDbPool | null = null;

let activeCustomizationService: {
  validateCustomization: (productId: string, selections: Record<string, string | string[]>) => Promise<{ valid: boolean; errors: string[] }>;
  calculatePrice: (productId: string, selections: Record<string, string | string[]>) => Promise<{ priceModifier: number; breakdown: any[] }>;
} = customizationService;

export function setCartCustomizationService(service: typeof activeCustomizationService): void {
  activeCustomizationService = service;
}

function getCartPool(): IDbPool {
  if (!activePool) {
    activePool = PostgresDatabase.getPool();
  }
  return activePool;
}

function getCartRepo(): PostgresCartRepository {
  if (!activeCartRepo) {
    activeCartRepo = new PostgresCartRepository(getCartPool());
  }
  return activeCartRepo;
}

function getProductRepo(): PostgresProductRepository {
  if (!activeProductRepo) {
    activeProductRepo = new PostgresProductRepository(getCartPool());
  }
  return activeProductRepo;
}

export function setCartRepository(repo: PostgresCartRepository): void {
  activeCartRepo = repo;
}

export function setCartProductRepository(repo: PostgresProductRepository): void {
  activeProductRepo = repo;
}

export function setCartDatabasePool(pool: IDbPool): void {
  activePool = pool;
  activeCartRepo = new PostgresCartRepository(pool);
  activeProductRepo = new PostgresProductRepository(pool);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// pg PoolClients expose release() and inherit connect(), so release() is the
// reliable transaction-client marker (same fix as inventory.service.ts).
function isTransactionClient(target: any): target is IDbClient {
  if (!target || typeof target.query !== "function") return false;
  if (typeof (target as any).release === "function") return true;
  return typeof (target as any).connect !== "function";
}

function attachCompatibility(cart: ICartRecord, repo: PostgresCartRepository, client?: IDbClient): ICartWithCompatibility {
  const enhanced = { ...cart } as ICartWithCompatibility;

  enhanced.markModified = (_path: string) => {
    // No-op for Mongoose backward-compatibility
  };

  enhanced.save = async () => {
    // If any items were updated on the in-memory array, persist changes
    if (Array.isArray(enhanced.items)) {
      for (const item of enhanced.items) {
        if (item.id) {
          await repo.updateItem(
            item.id,
            {
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              customization: item.customization,
              studioDesign: item.studioDesign,
              savedForLater: item.savedForLater,
            },
            client
          );
        }
      }
    }
    const reloaded = await repo.findById(enhanced.id, client);
    return reloaded || enhanced;
  };

  // Attach deleteOne() helper to items for Mongoose array subdocument compatibility
  if (Array.isArray(enhanced.items)) {
    enhanced.items.forEach((item) => {
      (item as any).deleteOne = async () => {
        await repo.deleteItem(item.id, client);
      };
    });
  }

  return enhanced;
}

// ---------------------------------------------------------------------------
// Service Methods
// ---------------------------------------------------------------------------

/**
 * Retrieves an existing cart for a user or session, or creates a new one.
 */
export async function getOrCreateCart(
  userIdOrSessionId: string,
  isSession = false,
  client?: IDbClient
): Promise<ICartWithCompatibility> {
  const repo = getCartRepo();
  let cart: ICartRecord | null = null;

  if (isSession) {
    cart = await repo.findBySessionId(userIdOrSessionId, client);
    if (!cart) {
      cart = await repo.create({ sessionId: userIdOrSessionId }, client);
    }
  } else {
    if (!isValidEntityId(userIdOrSessionId)) {
      throw new AppError("Invalid user id", 400);
    }
    cart = await repo.findByUserId(userIdOrSessionId, client);
    if (!cart) {
      cart = await repo.create({ userId: userIdOrSessionId }, client);
    }
  }

  return attachCompatibility(cart, repo, client);
}

/**
 * Retrieves all active (non-saved-for-later) items in the customer's cart.
 */
export async function getCartItems(
  userId: string,
  client?: IDbClient
): Promise<ICartItemRecord[]> {
  const cart = await getOrCreateCart(userId, false, client);
  return cart.items.filter((item) => !item.savedForLater);
}

async function loadActiveCartItems(
  userId: string,
  cartId: string,
  client?: IDbClient
): Promise<ICartItemRecord[]> {
  const repo = getCartRepo() as any;
  if (typeof repo.getItemsByCartId === "function") {
    const items: ICartItemRecord[] = await repo.getItemsByCartId(cartId, client);
    return items.filter((item) => !item.savedForLater);
  }
  return getCartItems(userId, client);
}

/**
 * Adds an item to the user's cart.
 * Validates product availability and stock, computes authoritative pricing,
 * recalculates customizations, and merges duplicates with identical options.
 */
export async function addCartItem(
  userId: string,
  input: AddCartItemInput,
  clientOrPool?: IDbClient | IDbPool
): Promise<ICartItemRecord[]> {
  if (!isValidEntityId(userId)) {
    throw new AppError("Invalid user id", 400);
  }

  const executeAdd = async (client: IDbClient) => {
    const rawId = input.productId ?? input.product_id ?? "";
    const cleanId = rawId.includes("-") ? rawId.split("-").pop()! : rawId;

    const findProduct = async () => {
      let prod = null;
      if (isValidEntityId(rawId)) {
        prod = await getProductRepo().findById(rawId, client);
      } else if (isValidEntityId(cleanId)) {
        prod = await getProductRepo().findById(cleanId, client);
      }
      if (!prod && rawId) {
        prod = await getProductRepo().findBySlug(rawId, { activeOnly: false }, client);
      }
      return prod;
    };

    const [cart, product] = await Promise.all([
      getOrCreateCart(userId, false, client),
      findProduct(),
    ]);

    if (!product) {
      throw new AppError("Product not found", 404);
    }

    // Availability check
    if (product.isActive === false) {
      throw new AppError("Product is currently unavailable", 400);
    }

    // Stock check
    const requestedQty = input.quantity && input.quantity > 0 ? input.quantity : 1;
    if (product.stock <= 0) {
      throw new AppError("Product is out of stock", 400);
    }
    if (product.stock < requestedQty) {
      throw new AppError(`Only ${product.stock} items available in stock`, 400);
    }

    const resolvedName = input.name || product.name;
    const primary = product.media.find((m) => m.isPrimary) ?? product.media[0];
    const imageUrl = input.image_url || input.imageUrl || primary?.url;
    const unitPrice = product.salePrice && product.salePrice < product.price
      ? product.salePrice
      : product.price;

    const customizationData = input.customization ? { ...input.customization } : undefined;

    // Securely validate and recalculate customization price modifier from database
    if (
      customizationData &&
      Array.isArray(customizationData.unitConfigurations) &&
      customizationData.unitConfigurations.length > 0
    ) {
      if (!product.isCustomizable) {
        throw new AppError("This product is not customizable", 400);
      }
      if (customizationData.unitConfigurations.length !== requestedQty) {
        throw new AppError(
          `Number of individual bracelet configurations (${customizationData.unitConfigurations.length}) must match quantity (${requestedQty})`,
          400
        );
      }

      // Validate + price every unit concurrently — each unit chains several
      // DB lookups, so sequential awaits made multi-bracelet adds feel slow.
      const unitResults = await Promise.all(
        customizationData.unitConfigurations.map(async (unit: any, idx: number) => {
          unit.unitIndex = idx + 1;
          unit.label = unit.label || `Bracelet ${idx + 1}`;
          unit.unitId = unit.unitId || `unit-${idx + 1}`;

          if (!(unit.selections && Object.keys(unit.selections).length > 0)) {
            unit.priceModifier = 0;
            unit.breakdown = [];
            return { ok: true as const, modifier: 0, breakdown: [] as any[] };
          }

          const validation = await activeCustomizationService.validateCustomization(
            product.id,
            unit.selections as Record<string, string | string[]>
          );
          if (!validation.valid) {
            return { ok: false as const, label: unit.label, errors: validation.errors };
          }

          try {
            const priceResult = await activeCustomizationService.calculatePrice(
              product.id,
              unit.selections as Record<string, string | string[]>
            );
            unit.priceModifier = priceResult.priceModifier;
            unit.breakdown = priceResult.breakdown;
            return { ok: true as const, modifier: priceResult.priceModifier, breakdown: priceResult.breakdown };
          } catch (err: any) {
            if (err instanceof AppError) {
              return { ok: false as const, label: unit.label, errors: [err.message] };
            }
            unit.priceModifier = unit.priceModifier || 0;
            return { ok: true as const, modifier: unit.priceModifier, breakdown: unit.breakdown || [] };
          }
        })
      );

      const failedUnit = unitResults.find((r) => !r.ok);
      if (failedUnit && !failedUnit.ok) {
        throw new AppError(`For ${failedUnit.label}: ${failedUnit.errors.join(", ")}`, 400);
      }

      let totalModifier = 0;
      const combinedBreakdown: Array<{ field: string; option: string; modifier?: number }> = [];
      for (const r of unitResults) {
        if (r.ok) {
          totalModifier += r.modifier;
          combinedBreakdown.push(...r.breakdown);
        }
      }

      customizationData.totalPriceModifier = totalModifier;
      customizationData.priceModifier = Math.round((totalModifier / requestedQty) * 100) / 100;
      customizationData.breakdown = combinedBreakdown;
      if (!customizationData.selections || Object.keys(customizationData.selections).length === 0) {
        customizationData.selections = customizationData.unitConfigurations[0]?.selections || {};
      }
    } else if (
      customizationData &&
      customizationData.selections &&
      Object.keys(customizationData.selections).length > 0
    ) {
      if (!product.isCustomizable) {
        throw new AppError("This product is not customizable", 400);
      }

      const validation = await activeCustomizationService.validateCustomization(
        product.id,
        customizationData.selections as Record<string, string | string[]>
      );
      if (!validation.valid) {
        throw new AppError(validation.errors.join(", "), 400);
      }

      try {
        const priceResult = await activeCustomizationService.calculatePrice(
          product.id,
          customizationData.selections as Record<string, string | string[]>
        );
        customizationData.priceModifier = priceResult.priceModifier;
        customizationData.breakdown = priceResult.breakdown;
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        console.warn("Could not calculate customization price modifier:", err);
        customizationData.priceModifier = customizationData.priceModifier || 0;
      }
    }

    // Check for existing item with same product and matching customization selections/units
    const existing = cart.items.find((i) => {
      if (!i.productId || i.productId !== product!.id || i.savedForLater) return false;

      if (!i.customization && !customizationData) return true;
      if (!i.customization || !customizationData) return false;

      // If either has unitConfigurations, they must match identically to be merged
      if (i.customization.unitConfigurations || customizationData.unitConfigurations) {
        const existingUnits = JSON.stringify(i.customization.unitConfigurations || []);
        const newUnits = JSON.stringify(customizationData.unitConfigurations || []);
        return existingUnits === newUnits;
      }

      const existingSelections = JSON.stringify(i.customization.selections || {});
      const newSelections = JSON.stringify(customizationData.selections || {});
      return existingSelections === newSelections;
    });

    // Aggregate stock check across EVERY cart line for this product —
    // split or duplicate lines must not bypass inventory limits.
    const otherLinesQty = cart.items
      .filter(
        (i) =>
          i.productId === product.id &&
          !i.savedForLater &&
          (!existing || i.id !== existing.id)
      )
      .reduce((s, i) => s + i.quantity, 0);
    const projectedQty =
      otherLinesQty + (existing ? existing.quantity + requestedQty : requestedQty);
    if (product.stock < projectedQty) {
      throw new AppError(
        otherLinesQty > 0
          ? `Only ${product.stock} items available in stock (${otherLinesQty} already in your cart)`
          : `Only ${product.stock} items available in stock`,
        400
      );
    }

    // Aggregated customization-stock check: merges demand from this line
    // plus every other customized line for the same product, so split
    // lines cannot collectively exceed variant availability.
    const assertAggregatedCustomizationStock = async (
      primaryCustomization: any,
      primaryQty: number
    ) => {
      const inputs = [{ customization: primaryCustomization, quantity: primaryQty }];
      for (const i of cart.items) {
        if (!i.productId || i.productId !== product!.id || i.savedForLater) continue;
        if (existing && i.id === existing.id) continue;
        if (i.customization) inputs.push({ customization: i.customization, quantity: i.quantity });
      }
      const demands = await Promise.all(
        inputs.map((d) =>
          productCustomizationInventory.computeCustomizationDemand(
            product.id,
            d.customization,
            d.quantity,
            client
          )
        )
      );
      const mergedLines = productCustomizationInventory.mergeDemandLines(
        demands.map((d) => d.lines)
      );
      const unmapped = demands.flatMap((d) => d.unmapped);
      productCustomizationInventory.assertDemandPurchasable(mergedLines, unmapped);
      productCustomizationInventory.assertDemandAvailable(mergedLines);
    };

    if (existing) {
      const newTotalQty = existing.quantity + requestedQty;

      // Merging identical customized units: tile the per-unit configurations
      // so unitConfigurations.length always equals the merged quantity —
      // otherwise checkout rejects the line for a count mismatch.
      let mergedCustomization = existing.customization;
      const existingUnits = existing.customization?.unitConfigurations;
      if (Array.isArray(existingUnits) && existingUnits.length > 0 && existingUnits.length !== newTotalQty) {
        const tiled = Array.from({ length: newTotalQty }, (_, idx) => {
          const src = existingUnits[idx % existingUnits.length];
          return {
            ...JSON.parse(JSON.stringify(src)),
            unitIndex: idx + 1,
            label: `Bracelet ${idx + 1}`,
            unitId: `unit-${idx + 1}`,
          };
        });
        mergedCustomization = {
          ...existing.customization,
          unitConfigurations: tiled,
          selections: existing.customization?.selections ?? tiled[0]?.selections ?? {},
        };
      }

      // Stock-check the merged quantity aggregated across all cart lines
      // for this product (identical units repeat per unit).
      if (mergedCustomization) {
        await assertAggregatedCustomizationStock(mergedCustomization, newTotalQty);
      }

      await getCartRepo().updateItem(
        existing.id,
        {
          quantity: newTotalQty,
          unitPrice,
          customization: mergedCustomization,
        },
        client
      );
    } else {
      // Authoritative server-side stock check for inventory-backed variants
      // (charms etc.) — aggregated across every unit and every cart line
      // for this product.
      if (customizationData) {
        await assertAggregatedCustomizationStock(customizationData, requestedQty);
      }

      await getCartRepo().addItem(
        {
          cartId: cart.id,
          itemType: "product",
          productId: product.id,
          sku: product.sku,
          name: resolvedName,
          imageUrl,
          unitPrice,
          quantity: requestedQty,
          customization: customizationData,
          savedForLater: false,
        },
        client
      );
    }

    return loadActiveCartItems(userId, cart.id, client);
  };

  // If a client was directly provided, run within that client; otherwise run in transaction
  if (isTransactionClient(clientOrPool)) {
    return executeAdd(clientOrPool as IDbClient);
  }

  const pool = clientOrPool ? (clientOrPool as IDbPool) : getCartPool();
  return withTransaction(pool, executeAdd);
}

/**
 * Updates the quantity of an item in the cart.
 * If quantity < 1, the item is removed.
 * Validates available product stock without mutating inventory.
 */
export async function updateCartItemQuantity(
  userId: string,
  itemId: string,
  quantity: number,
  customizationOverride?: any,
  clientOrPool?: IDbClient | IDbPool
): Promise<ICartItemRecord[]> {
  if (!isValidEntityId(userId)) {
    throw new AppError("Invalid user id", 400);
  }
  if (!isValidEntityId(itemId)) {
    throw new AppError("Invalid item id", 400);
  }

  const executeUpdate = async (client: IDbClient) => {
    const cart = await getOrCreateCart(userId, false, client);
    const item = await getCartRepo().getItemById(itemId, client);

    if (!item || item.cartId !== cart.id) {
      throw new AppError("Cart item not found", 404);
    }

    if (quantity < 1) {
      await getCartRepo().deleteItem(itemId, client);
    } else {
      // Validate stock for Studio V2 custom design items
      if (item.itemType === "custom_design" && (item.studioDesign as any)?.version === 2) {
        const { assertStudioCartAvailability } = await import("./studio-reservation.service.js");
        await assertStudioCartAvailability(item.studioDesign as IStudioV2DesignPayload, quantity, client);
      }

      // Validate stock for product items
      if (item.productId) {
        const product = await getProductRepo().findById(item.productId, client);
        if (product) {
          if (product.isActive === false) {
            throw new AppError("Product is currently unavailable", 400);
          }
          // Aggregate across all cart lines for this product — split
          // lines must not bypass the product stock limit.
          const otherLinesQty = cart.items
            .filter(
              (i) =>
                i.id !== itemId &&
                i.productId === item.productId &&
                !i.savedForLater
            )
            .reduce((s, i) => s + i.quantity, 0);
          if (product.stock < otherLinesQty + quantity) {
            throw new AppError(`Only ${product.stock} items available in stock`, 400);
          }
        }
      }

      // If item has unit configurations, synchronize unit count with updated quantity
      let updatedCustomization = item.customization ? { ...item.customization } : undefined;

      // If an explicit customization override was provided (e.g. individual unit removed)
      if (
        customizationOverride &&
        Array.isArray(customizationOverride.unitConfigurations)
      ) {
        if (customizationOverride.unitConfigurations.length !== quantity) {
          throw new AppError(
            `Unit configurations count (${customizationOverride.unitConfigurations.length}) must match updated quantity (${quantity})`,
            400
          );
        }
        const totalMod = customizationOverride.unitConfigurations.reduce(
          (acc: number, u: any) => acc + (u.priceModifier || 0),
          0
        );
        updatedCustomization = {
          ...customizationOverride,
          totalPriceModifier: totalMod,
          priceModifier: Math.round((totalMod / quantity) * 100) / 100,
        };
      } else if (
        updatedCustomization &&
        Array.isArray(updatedCustomization.unitConfigurations) &&
        updatedCustomization.unitConfigurations.length > 0
      ) {
        const currentUnits = [...updatedCustomization.unitConfigurations];
        if (quantity > currentUnits.length) {
          // Append independent unit configuration slots
          for (let i = currentUnits.length + 1; i <= quantity; i++) {
            currentUnits.push({
              unitIndex: i,
              unitId: `unit-${i}`,
              label: `Bracelet ${i}`,
              selections: {},
              priceModifier: 0,
              breakdown: [],
            });
          }
        } else if (quantity < currentUnits.length) {
          // Remove trailing units
          currentUnits.splice(quantity);
        }
        updatedCustomization.unitConfigurations = currentUnits;

        // Recalculate total and average price modifier
        const totalMod = currentUnits.reduce((acc: number, u: any) => acc + (u.priceModifier || 0), 0);
        updatedCustomization.totalPriceModifier = totalMod;
        updatedCustomization.priceModifier = Math.round((totalMod / quantity) * 100) / 100;
      }

      // Revalidate customization variant stock when quantity grows or the
      // configuration itself changed (shrinking can never exceed stock).
      // Aggregated across every cart line for this product.
      if (item.productId && updatedCustomization && (quantity > item.quantity || customizationOverride)) {
        const inputs = [{ customization: updatedCustomization, quantity }];
        for (const i of cart.items) {
          if (i.id === itemId || !i.productId || i.productId !== item.productId || i.savedForLater) continue;
          if (i.customization) inputs.push({ customization: i.customization, quantity: i.quantity });
        }
        const demands = await Promise.all(
          inputs.map((d) =>
            productCustomizationInventory.computeCustomizationDemand(
              item.productId!,
              d.customization,
              d.quantity,
              client
            )
          )
        );
        const mergedLines = productCustomizationInventory.mergeDemandLines(
          demands.map((d) => d.lines)
        );
        productCustomizationInventory.assertDemandPurchasable(
          mergedLines,
          demands.flatMap((d) => d.unmapped)
        );
        productCustomizationInventory.assertDemandAvailable(mergedLines);
      }

      await getCartRepo().updateItem(itemId, { quantity, customization: updatedCustomization }, client);
    }

    return loadActiveCartItems(userId, cart.id, client);
  };

  if (isTransactionClient(clientOrPool)) {
    return executeUpdate(clientOrPool as IDbClient);
  }

  const pool = clientOrPool ? (clientOrPool as IDbPool) : getCartPool();
  return withTransaction(pool, executeUpdate);
}

/**
 * Removes an item from the customer's cart after verifying ownership.
 */
export async function removeCartItem(
  userId: string,
  itemId: string,
  client?: IDbClient
): Promise<ICartItemRecord[]> {
  if (!isValidEntityId(userId)) {
    throw new AppError("Invalid user id", 400);
  }
  if (!isValidEntityId(itemId)) {
    throw new AppError("Invalid item id", 400);
  }

  const cart = await getOrCreateCart(userId, false, client);
  const item = await getCartRepo().getItemById(itemId, client);

  if (!item || item.cartId !== cart.id) {
    throw new AppError("Cart item not found", 404);
  }

  await getCartRepo().deleteItem(itemId, client);
  return getCartItems(userId, client);
}

/**
 * Clears active items from the customer's cart (preserving saved-for-later items).
 */
export async function clearCart(userId: string, client?: IDbClient): Promise<void> {
  if (!isValidEntityId(userId)) {
    throw new AppError("Invalid user id", 400);
  }

  const cart = await getOrCreateCart(userId, false, client);
  await getCartRepo().clearCartItems(cart.id, true, client);
}

/**
 * Adds a custom studio design to the user's cart.
 *
 * The client-supplied payload is never trusted for pricing: the design is
 * re-validated and re-priced server-side via the Studio pricing engine, and
 * the stored `studio_design` JSONB contains the authoritative components,
 * unit price and price breakdown (matching IStudioV2DesignPayload).
 */
export async function addStudioDesignToCart(
  userId: string,
  input: AddStudioDesignInput,
  client?: IDbClient
): Promise<ICartItemRecord[]> {
  if (!isValidEntityId(userId)) {
    throw new AppError("Invalid user id", 400);
  }

  const payload = input.studioDesign as IStudioV2DesignPayload | undefined;
  if (!payload || payload.version !== 2 || !isValidEntityId(payload.baseDesignId)) {
    throw new AppError("A valid Studio V2 design payload is required", 400);
  }

  const [priced, cart] = await Promise.all([
    studioPricingService.repriceDesignPayload(payload, client),
    getOrCreateCart(userId, false, client),
  ]);

  const storedPayload: IStudioV2DesignPayload = {
    version: 2,
    baseDesignId: payload.baseDesignId,
    designCode: payload.designCode ?? priced.baseDesign.designCode,
    designName: payload.designName || priced.baseDesign.designName,
    components: priced.components,
    unitPrice: priced.unitPrice,
    priceBreakdown: priced.priceBreakdown,
    previewImageUrl: payload.previewImageUrl ?? null,
    beadSequence: payload.beadSequence,
  };

  const qty = input.quantity && input.quantity > 0 ? Math.floor(input.quantity) : 1;
  const { assertStudioCartAvailability } = await import("./studio-reservation.service.js");
  await assertStudioCartAvailability(storedPayload, qty, client);

  const sku = `STUDIO-${String(storedPayload.designCode || storedPayload.baseDesignId).slice(0, 24)}`;

  await getCartRepo().addItem(
    {
      cartId: cart.id,
      itemType: "custom_design",
      sku,
      name: storedPayload.designName || input.name || "Custom Studio Design",
      imageUrl: storedPayload.previewImageUrl ?? input.imageUrl ?? null,
      unitPrice: priced.unitPrice,
      quantity: qty,
      studioDesign: storedPayload,
      savedForLater: false,
    },
    client
  );

  return loadActiveCartItems(userId, cart.id, client);
}

/**
 * Calculates subtotal, discounts, shipping, tax, and grand totals for a cart.
 */
export function calculateCartTotals(
  items: ICartItemRecord[],
  _couponCode?: string
): CartTotals {
  let subtotal = 0;
  let itemCount = 0;

  for (const item of items) {
    if (item.savedForLater) continue;
    const modifier = item.customization?.priceModifier ?? 0;
    const effectiveUnitPrice = Number(item.unitPrice) + modifier;
    subtotal += effectiveUnitPrice * item.quantity;
    itemCount += item.quantity;
  }

  // Free shipping when qualifying order value (subtotal - discount) >= ₹1,000, otherwise ₹100
  const discount = 0;
  const qualifyingOrderValue = Math.max(0, subtotal - discount);
  const shipping = subtotal === 0 || qualifyingOrderValue >= 1000 ? 0 : 100;
  const tax = 0; // Tax included in item prices per COMMERCE_MODE
  const total = Math.max(0, qualifyingOrderValue + shipping + tax);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    itemCount,
    shipping,
    tax,
    discount,
    total: Math.round(total * 100) / 100,
  };
}

/**
 * Merges a guest cart into an authenticated customer's cart atomically.
 */
export async function mergeGuestCart(
  sessionId: string,
  userId: string,
  clientOrPool?: IDbClient | IDbPool
): Promise<ICartItemRecord[]> {
  if (!sessionId || !isValidEntityId(userId)) {
    return getCartItems(userId);
  }

  const executeMerge = async (client: IDbClient) => {
    const guestCart = await getCartRepo().findBySessionId(sessionId, client);
    if (!guestCart || guestCart.items.length === 0) {
      return getCartItems(userId, client);
    }

    const userCart = await getOrCreateCart(userId, false, client);

    for (const guestItem of guestCart.items) {
      // Find matching item in user cart
      const existing = userCart.items.find((i) => {
        if (i.itemType !== guestItem.itemType) return false;
        if (i.productId !== guestItem.productId) return false;

        const gUnits = guestItem.customization?.unitConfigurations;
        const uUnits = i.customization?.unitConfigurations;
        if (gUnits || uUnits) {
          if (!gUnits || !uUnits) return false;
          // Must match unit configurations identically to be eligible for merging
          return JSON.stringify(gUnits) === JSON.stringify(uUnits);
        }

        const gSelections = JSON.stringify(guestItem.customization?.selections || {});
        const uSelections = JSON.stringify(i.customization?.selections || {});
        return gSelections === uSelections;
      });

      if (existing) {
        const newQuantity = existing.quantity + guestItem.quantity;
        let updatedCustomization = existing.customization;

        if (existing.customization?.unitConfigurations && guestItem.customization?.unitConfigurations) {
          const combinedUnits: UnitConfigurationData[] = [
            ...existing.customization.unitConfigurations,
          ];
          for (let u = 0; u < guestItem.customization.unitConfigurations.length; u++) {
            const guestUnit = guestItem.customization.unitConfigurations[u];
            const nextIdx = combinedUnits.length + 1;
            combinedUnits.push({
              unitIndex: nextIdx,
              label: `Bracelet ${nextIdx}`,
              selections: JSON.parse(JSON.stringify(guestUnit.selections || {})),
              priceModifier: guestUnit.priceModifier,
              breakdown: guestUnit.breakdown,
            });
          }
          updatedCustomization = {
            ...existing.customization,
            unitConfigurations: combinedUnits,
          };
        }

        await getCartRepo().updateItem(
          existing.id,
          {
            quantity: newQuantity,
            customization: updatedCustomization,
          },
          client
        );
      } else {
        await getCartRepo().addItem(
          {
            cartId: userCart.id,
            itemType: guestItem.itemType,
            productId: guestItem.productId,
            sku: guestItem.sku,
            name: guestItem.name,
            imageUrl: guestItem.imageUrl,
            unitPrice: guestItem.unitPrice,
            quantity: guestItem.quantity,
            customization: guestItem.customization,
            studioDesign: guestItem.studioDesign,
            savedForLater: guestItem.savedForLater,
          },
          client
        );
      }
    }

    // Delete guest cart
    await getCartRepo().deleteById(guestCart.id, client);
    return loadActiveCartItems(userId, userCart.id, client);
  };

  if (isTransactionClient(clientOrPool)) {
    return executeMerge(clientOrPool as IDbClient);
  }

  const pool = clientOrPool ? (clientOrPool as IDbPool) : getCartPool();
  return withTransaction(pool, executeMerge);
}

/**
 * Maps a cart item to the legacy response structure expected by older routes.
 */
export function toLegacyCartItem(
  item: ICartItemRecord | (any & { _id?: string }),
  index: number
) {
  const id = item.id ?? item._id ?? String(index);
  const isCustomDesign = item.itemType === "custom_design" || !!item.studioDesign;
  const productType = isCustomDesign
    ? (item.studioDesign?.jewelleryType ?? "bracelet")
    : (String(item.sku || "").startsWith("BRC") ? "bracelet" : "chain");

  const priceModifier = item.customization?.priceModifier ?? 0;
  const price = Number(item.unitPrice) + priceModifier;

  return {
    id,
    itemType: isCustomDesign ? "custom_design" : "product",
    product_id: item.productId ? String(item.productId) : undefined,
    productId: item.productId ? String(item.productId) : undefined,
    product_type: productType,
    name: item.name,
    price,
    quantity: item.quantity,
    image_url: item.imageUrl,
    imageUrl: item.imageUrl,
    customization: item.customization,
    studioDesign: item.studioDesign,
    product: {
      name: item.name,
      image: item.imageUrl,
    },
  };
}
