/**
 * Focused shipping consistency test verifying that frontend cart/checkout
 * shipping logic (`frontend/src/lib/shipping.ts`) matches backend
 * `order.service.ts` (`subtotal - discount >= 1000 ? 0 : 100`).
 */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const frontendShippingUrl = pathToFileURL(
    path.resolve(process.cwd(), "..", "frontend", "src", "lib", "shipping.ts")
  ).href;

  const {
    FREE_SHIPPING_THRESHOLD,
    STANDARD_SHIPPING_CHARGE,
    calculateShippingCharge,
    getQualifyingOrderValue,
  } = await import(frontendShippingUrl);

  assert.equal(FREE_SHIPPING_THRESHOLD, 1000, "Free shipping threshold must be ₹1,000");
  assert.equal(STANDARD_SHIPPING_CHARGE, 100, "Standard shipping charge must be ₹100");

  const cases = [
    { label: "₹999 (no discount)", subtotal: 999, discount: 0, expectedQualifying: 999, expectedShipping: 100, expectedTotal: 1099 },
    { label: "₹1,000 (no discount)", subtotal: 1000, discount: 0, expectedQualifying: 1000, expectedShipping: 0, expectedTotal: 1000 },
    { label: "₹1,050 - ₹100 discount = ₹950", subtotal: 1050, discount: 100, expectedQualifying: 950, expectedShipping: 100, expectedTotal: 1050 },
    { label: "₹1,100 - ₹100 discount = ₹1,000", subtotal: 1100, discount: 100, expectedQualifying: 1000, expectedShipping: 0, expectedTotal: 1000 },
    { label: "Empty cart", subtotal: 0, discount: 0, itemCount: 0, expectedQualifying: 0, expectedShipping: 0, expectedTotal: 0 },
  ];

  for (const c of cases) {
    const qualifying = getQualifyingOrderValue(c.subtotal, c.discount);
    const shipping = calculateShippingCharge(c.subtotal, c.discount, c.itemCount ?? 1);
    const total = qualifying + shipping;
    assert.equal(qualifying, c.expectedQualifying, `${c.label}: qualifying value`);
    assert.equal(shipping, c.expectedShipping, `${c.label}: shipping charge`);
    assert.equal(total, c.expectedTotal, `${c.label}: total`);
    console.log(`PASS  ${c.label} -> qualifying=₹${qualifying}, shipping=₹${shipping}, total=₹${total}`);
  }

  console.log(`\n== Shipping consistency: ${cases.length} passed, 0 failed ==`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
