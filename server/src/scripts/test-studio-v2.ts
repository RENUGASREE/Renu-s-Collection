/**
 * ============================================================================
 * Studio V2 Pure-Function Test Script
 * ============================================================================
 *
 * No test framework exists in this repo — this script exercises the pure,
 * DB-free Studio V2 logic and exits non-zero on failure:
 *
 *   npx tsx src/scripts/test-studio-v2.ts
 *
 * Covers:
 * - Selling-rate computation (material base rate + variant modifier)
 * - Seller-assortment weighted-average pricing
 * - Stock-line expansion from a design payload (incl. assortment fan-out)
 * - Studio V2 cart-item detection
 * - Checkout fingerprint stability for studio items
 */

import assert from "node:assert/strict";

import {
  computeSellingRate,
  computeAssortmentRate,
} from "../services/studio-pricing.service.js";
import {
  computeStockLinesFromPayload,
  getReservationTimeoutMinutes,
  getPaymentProcessingProtectionMinutes,
} from "../services/studio-reservation.service.js";
import {
  isCustomDesignItem,
  isStudioV2DesignItem,
  generateCheckoutFingerprint,
} from "../services/order.service.js";
import type { IStudioV2DesignPayload } from "../types/studio-v2.types.js";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  PASS  ${name}`);
    })
    .catch((err) => {
      failed += 1;
      console.error(`  FAIL  ${name}: ${err?.message ?? err}`);
    });
}

const UNIT = "11111111-1111-4111-8111-111111111111";
const METHOD = "22222222-2222-4222-8222-222222222222";
const MAT = "33333333-3333-4333-8333-333333333333";
const VAR_A = "44444444-4444-4444-8444-444444444444";
const VAR_B = "55555555-5555-4555-8555-555555555555";
const DESIGN = "66666666-6666-4666-8666-666666666666";

function makePayload(overrides: Partial<IStudioV2DesignPayload> = {}): IStudioV2DesignPayload {
  return {
    version: 2,
    baseDesignId: DESIGN,
    designCode: "TEST-DESIGN",
    designName: "Test Design",
    unitPrice: 100,
    components: [
      {
        constructionMethodId: METHOD,
        componentRoleId: null,
        materialId: MAT,
        variantId: VAR_A,
        materialName: "Gold Bead",
        variantName: "4mm",
        variantSku: "GB-4MM",
        quantity: 10,
        unitId: UNIT,
        unitRate: 10,
        lineTotal: 100,
        source: "base_recipe",
        positionOrder: 0,
      },
    ],
    priceBreakdown: {
      recipeSubtotal: 100,
      customizationSubtotal: 0,
      makingCharges: 0,
      additionalBaseCharge: 0,
      pricingRuleCharges: 0,
      basePriceOverride: null,
      unitPrice: 100,
      lines: [],
    },
    ...overrides,
  };
}

async function main() {
  console.log("Studio V2 pure-function tests\n");

  // ---- Pricing helpers ----------------------------------------------------
  await test("computeSellingRate adds base rate + variant modifier", () => {
    assert.equal(computeSellingRate({ baseSellingRate: 50 }, { sellingRateModifier: 5 }), 55);
    assert.equal(computeSellingRate({ baseSellingRate: 50 }, null), 50);
    assert.equal(computeSellingRate({ baseSellingRate: 50 }, { sellingRateModifier: -5 }), 45);
  });

  await test("computeAssortmentRate weights variants by explicit percentages", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 75 } },
      { sellingRateModifier: 10, variantAttributes: { assortmentWeight: 25 } },
    ];
    // (50*0.75 + 60*0.25) = 52.5
    assert.equal(computeAssortmentRate(variants, 50), 52.5);
  });

  await test("computeAssortmentRate accepts snake_case assortment_weight", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: { assortment_weight: 60.5 } },
      { sellingRateModifier: 10, variantAttributes: { assortment_weight: 39.5 } },
    ];
    // (50*0.605 + 60*0.395) = 53.95
    assert.ok(Math.abs(computeAssortmentRate(variants, 50) - 53.95) < 1e-9);
  });

  await test("computeAssortmentRate rejects missing weights", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: {} },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 100 } },
    ];
    assert.throws(() => computeAssortmentRate(variants, 50), /assortmentWeight is required/);
  });

  await test("computeAssortmentRate rejects zero weight", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 0 } },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 100 } },
    ];
    assert.throws(() => computeAssortmentRate(variants, 50), /between 0.01 and 100/);
  });

  await test("computeAssortmentRate rejects negative and non-numeric weights", () => {
    for (const bad of [-5, "abc", NaN]) {
      const variants = [
        { sellingRateModifier: 0, variantAttributes: { assortmentWeight: bad } },
        { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 100 } },
      ];
      assert.throws(() => computeAssortmentRate(variants, 50), /assortment configuration/i);
    }
  });

  await test("computeAssortmentRate rejects weights with more than two decimals", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 33.333 } },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 66.667 } },
    ];
    assert.throws(() => computeAssortmentRate(variants, 50), /two decimal places/);
  });

  await test("computeAssortmentRate rejects totals other than exactly 100.00%", () => {
    const under = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 49.99 } },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 50 } },
    ];
    const over = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 50.01 } },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 50 } },
    ];
    assert.throws(() => computeAssortmentRate(under, 50), /exactly 100\.00%/);
    assert.throws(() => computeAssortmentRate(over, 50), /exactly 100\.00%/);
  });

  await test("computeAssortmentRate accepts exactly 100.00% total", () => {
    const variants = [
      { sellingRateModifier: 0, variantAttributes: { assortmentWeight: 33.33 } },
      { sellingRateModifier: 10, variantAttributes: { assortmentWeight: 33.33 } },
      { sellingRateModifier: 20, variantAttributes: { assortmentWeight: 33.34 } },
    ];
    // 50*0.3333 + 60*0.3333 + 70*0.3334 = 16.665 + 19.998 + 23.338 = 60.001
    assert.ok(Math.abs(computeAssortmentRate(variants, 50) - 60.001) < 1e-9);
  });

  await test("computeAssortmentRate empty variants returns base rate", () => {
    assert.equal(computeAssortmentRate([], 42), 42);
  });

  // ---- Stock line expansion ----------------------------------------------
  await test("computeStockLinesFromPayload expands recipe + explicit variants", () => {
    const payload = makePayload({
      components: [
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: VAR_A,
          quantity: 10,
          unitId: UNIT,
          unitRate: 10,
          lineTotal: 100,
          source: "base_recipe",
        },
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: VAR_B,
          quantity: 2,
          unitId: UNIT,
          unitRate: 5,
          lineTotal: 10,
          source: "customization",
        },
      ],
    });
    const lines = computeStockLinesFromPayload(payload, 3);
    assert.equal(lines.length, 2);
    assert.deepEqual(
      lines.find((l) => l.variantId === VAR_A),
      { variantId: VAR_A, unitId: UNIT, quantity: 30 }
    );
    assert.deepEqual(
      lines.find((l) => l.variantId === VAR_B),
      { variantId: VAR_B, unitId: UNIT, quantity: 6 }
    );
  });

  await test("computeStockLinesFromPayload fans out seller assortment to all variants", () => {
    const payload = makePayload({
      components: [
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: null,
          eligibleVariantIds: [VAR_A, VAR_B],
          assortment: true,
          quantity: 4,
          unitId: UNIT,
          unitRate: 10,
          lineTotal: 40,
          source: "customization",
        },
      ],
    });
    const lines = computeStockLinesFromPayload(payload, 2);
    assert.equal(lines.length, 2);
    assert.ok(lines.every((l) => l.quantity === 8));
    assert.deepEqual(lines.map((l) => l.variantId).sort(), [VAR_A, VAR_B].sort());
  });

  await test("computeStockLinesFromPayload skips components with no variant", () => {
    const payload = makePayload({
      components: [
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: null,
          quantity: 1,
          unitId: UNIT,
          unitRate: 0,
          lineTotal: 0,
          source: "customization",
        },
      ],
    });
    assert.equal(computeStockLinesFromPayload(payload, 1).length, 0);
  });

  await test("computeStockLinesFromPayload skips invalid variant ids and floors quantity", () => {
    const payload = makePayload({
      components: [
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: "not-a-uuid",
          quantity: 3,
          unitId: UNIT,
          unitRate: 1,
          lineTotal: 3,
          source: "customization",
        },
        {
          constructionMethodId: METHOD,
          materialId: MAT,
          variantId: VAR_A,
          quantity: 2.9,
          unitId: UNIT,
          unitRate: 1,
          lineTotal: 2.9,
          source: "customization",
        },
      ],
    });
    const lines = computeStockLinesFromPayload(payload, 2.7);
    assert.equal(lines.length, 1);
    // cart qty floors to 2, component qty 2.9 stays as-is per payload contract
    assert.equal(lines[0].variantId, VAR_A);
    assert.equal(lines[0].quantity, 2.9 * 2);
  });

  await test("reservation timeout env parsing falls back to safe defaults", () => {
    const prevT = process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES;
    const prevP = process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES;
    try {
      delete process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES;
      delete process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES;
      assert.equal(getReservationTimeoutMinutes(), 30);
      assert.equal(getPaymentProcessingProtectionMinutes(), 10);
      process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES = "45";
      process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES = "15";
      assert.equal(getReservationTimeoutMinutes(), 45);
      assert.equal(getPaymentProcessingProtectionMinutes(), 15);
      process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES = "-5";
      assert.equal(getReservationTimeoutMinutes(), 30);
    } finally {
      if (prevT === undefined) delete process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES;
      else process.env.STUDIO_RESERVATION_TIMEOUT_MINUTES = prevT;
      if (prevP === undefined) delete process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES;
      else process.env.STUDIO_PAYMENT_PROCESSING_PROTECTION_MINUTES = prevP;
    }
  });

  // ---- Cart item detection -----------------------------------------------
  await test("isStudioV2DesignItem detects version 2 payloads only", () => {
    assert.equal(isStudioV2DesignItem({ studioDesign: { version: 2 } }), true);
    assert.equal(isStudioV2DesignItem({ studioDesign: { version: 1 } }), false);
    assert.equal(isStudioV2DesignItem({ studioDesign: { beadSequence: [] } }), false);
    assert.equal(isStudioV2DesignItem({}), false);
  });

  await test("isCustomDesignItem still detects studio payloads", () => {
    assert.equal(isCustomDesignItem({ itemType: "custom_design", studioDesign: { version: 2 } }), true);
    assert.equal(
      isCustomDesignItem({ studioDesign: { components: [{ variantSku: "X", quantity: 1 }] } }),
      true
    );
    assert.equal(isCustomDesignItem({ itemType: "product", studioDesign: { version: 2 } }), false);
  });

  // ---- Checkout fingerprint ------------------------------------------------
  await test("generateCheckoutFingerprint is stable for identical studio carts", () => {
    const item = {
      itemType: "custom_design",
      quantity: 2,
      unitPrice: 250,
      studioDesign: makePayload({ unitPrice: 250 }),
    };
    const addr = { fullName: "A", line1: "1 St", city: "Chennai", state: "Tamil Nadu", postalCode: "600001", country: "India" };
    const fp1 = generateCheckoutFingerprint("user1", [item], 500, addr as any, "razorpay");
    const fp2 = generateCheckoutFingerprint("user1", [{ ...item }], 500, addr as any, "razorpay");
    assert.equal(fp1, fp2);
    assert.match(fp1, /^[a-f0-9]{64}$/);
  });

  await test("generateCheckoutFingerprint changes when studio price changes", () => {
    const addr = { fullName: "A", line1: "1 St", city: "Chennai", state: "Tamil Nadu", postalCode: "600001", country: "India" };
    const mk = (price: number) => [{
      itemType: "custom_design",
      quantity: 1,
      unitPrice: price,
      studioDesign: makePayload({ unitPrice: price }),
    }];
    const fp1 = generateCheckoutFingerprint("user1", mk(100), 100, addr as any, "razorpay");
    const fp2 = generateCheckoutFingerprint("user1", mk(200), 200, addr as any, "razorpay");
    assert.notEqual(fp1, fp2);
  });

  await test("checkout fingerprint ignores server-added reservation linkage", () => {
    // Order items store an enriched payload (reservationId/customerDesignId)
    // while cart items carry the raw payload — fingerprints must still match
    // so idempotent checkout retries return the existing order.
    const addr = { fullName: "A", line1: "1 St", city: "Chennai", state: "Tamil Nadu", postalCode: "600001", country: "India" };
    const cartItem = {
      itemType: "custom_design",
      quantity: 1,
      unitPrice: 100,
      studioDesign: makePayload({ unitPrice: 100 }),
    };
    const orderItem = {
      ...cartItem,
      studioDesign: {
        ...cartItem.studioDesign,
        reservationId: "77777777-7777-4777-8777-777777777777",
        customerDesignId: "88888888-8888-4888-8888-888888888888",
      },
    };
    const fpCart = generateCheckoutFingerprint("user1", [cartItem], 100, addr as any, "razorpay");
    const fpOrder = generateCheckoutFingerprint("user1", [orderItem], 100, addr as any, "razorpay");
    assert.equal(fpCart, fpOrder);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Test script crashed:", err);
  process.exit(1);
});
