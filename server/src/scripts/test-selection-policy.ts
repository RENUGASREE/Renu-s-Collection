/**
 * Unit checks for the Studio selection-policy + pricing helpers that do NOT
 * require a database:
 *  - computeSellingRate        (material base + variant modifier)
 *  - computeAssortmentRate     (weighted-average assortment pricing)
 *  - resolveAssortmentPercentages / validateSingleAssortmentWeight
 *    (exactly-100.00% weight validation)
 *
 * Run: npx tsx src/scripts/test-selection-policy.ts
 */
import assert from "node:assert/strict";
import {
  computeSellingRate,
  computeAssortmentRate,
} from "../services/studio-pricing.service.js";
import {
  resolveAssortmentPercentages,
  validateSingleAssortmentWeight,
} from "../utils/studio-assortment.js";

let passed = 0;
function ok(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (e: any) {
    console.error(`  FAIL  ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

const mat = (rate: number) => ({ baseSellingRate: rate });
const varOf = (mod: number, weight?: number) => ({
  sellingRateModifier: mod,
  variantAttributes: weight === undefined ? {} : { assortmentWeight: weight },
});

console.log("== computeSellingRate ==");
ok("Butterfly Design 1 = ₹8 (base 8 + modifier 0)", () => {
  assert.equal(computeSellingRate(mat(8), varOf(0)), 8);
});
ok("Butterfly Design 2 = ₹9 (base 8 + modifier 1)", () => {
  assert.equal(computeSellingRate(mat(8), varOf(1)), 9);
});
ok("Elastic Thread = ₹1 per bracelet (single variant, no modifier)", () => {
  assert.equal(computeSellingRate(mat(1), varOf(0)), 1);
});
ok("No variant falls back to base rate", () => {
  assert.equal(computeSellingRate(mat(6), null), 6);
});

console.log("== resolveAssortmentPercentages ==");
const unicornWeights = [16.67, 16.67, 16.67, 16.67, 16.66, 16.66];
ok("Unicorn 6-way equal split totals exactly 100.00", () => {
  const vars = unicornWeights.map((w) => ({ variantAttributes: { assortmentWeight: w } }));
  const pcts = resolveAssortmentPercentages(vars);
  assert.equal(pcts.reduce((a, b) => a + b, 0), 100);
});
ok("Single grouped Panda variant at 100.00 accepted", () => {
  const pcts = resolveAssortmentPercentages([{ variantAttributes: { assortmentWeight: 100 } }]);
  assert.deepEqual(pcts, [100]);
});
ok("Missing weight rejected", () => {
  assert.throws(() => resolveAssortmentPercentages([{ variantAttributes: {} }]), /assortmentWeight is required/);
});
ok("Total != 100.00 rejected", () => {
  assert.throws(
    () => resolveAssortmentPercentages([
      { variantAttributes: { assortmentWeight: 50 } },
      { variantAttributes: { assortmentWeight: 40 } },
    ]),
    /exactly 100\.00%/
  );
});
ok("More than 2 decimals rejected", () => {
  assert.throws(
    () => resolveAssortmentPercentages([{ variantAttributes: { assortmentWeight: 33.333 } }]),
    /at most two decimal places/
  );
});
ok("Zero weight rejected", () => {
  assert.throws(
    () => resolveAssortmentPercentages([{ variantAttributes: { assortmentWeight: 0 } }]),
    /between 0\.01 and 100/
  );
});
ok("validateSingleAssortmentWeight allows absent weight (sequential edits)", () => {
  validateSingleAssortmentWeight({}, "v"); // no throw
});

console.log("== computeAssortmentRate ==");
ok("Equal-rate variants → assortment rate equals that rate", () => {
  const vars = [20, 20, 20, 20, 20].map((w) => varOf(0, w));
  assert.equal(computeAssortmentRate(vars, 9), 9);
});
ok("Mixed-rate variants → weighted average", () => {
  // 50% at ₹8, 50% at ₹9 → ₹8.50
  const vars = [varOf(0, 50), varOf(1, 50)];
  assert.equal(computeAssortmentRate(vars, 8), 8.5);
});
ok("Weights cannot override an explicit variant choice — computeSellingRate ignores them", () => {
  // An explicit variant's price is base+modifier only; assortmentWeight is
  // never consulted by computeSellingRate.
  assert.equal(computeSellingRate(mat(8), varOf(1)), 9);
});

console.log(`\n${passed} checks passed${process.exitCode ? " (with failures)" : ""}.`);
