export const FREE_SHIPPING_THRESHOLD = 1000;
export const STANDARD_SHIPPING_CHARGE = 100;

/**
 * Qualifying order value for shipping threshold, matching backend `order.service.ts`
 * (`Math.max(0, subtotal - discount)`).
 */
export function getQualifyingOrderValue(subtotal: number, discount = 0): number {
  return Math.max(0, subtotal - discount);
}

/**
 * Returns ₹0 when `itemCount === 0` or qualifying order value (`subtotal - discount`)
 * is ₹1,000 or more; otherwise returns ₹100.
 */
export function calculateShippingCharge(
  subtotal: number,
  discount = 0,
  itemCount = 1
): number {
  if (itemCount <= 0) return 0;
  return getQualifyingOrderValue(subtotal, discount) >= FREE_SHIPPING_THRESHOLD
    ? 0
    : STANDARD_SHIPPING_CHARGE;
}
