/**
 * ============================================================================
 * Studio Assortment Probability Helpers
 * ============================================================================
 *
 * Seller-assortment probabilities are stored per variant in
 * `variant_attributes.assortmentWeight` (or `assortment_weight`) as an
 * explicit percentage from 0.01 to 100.00 with at most two decimals.
 *
 * Rules (approved architecture):
 *  - Every eligible active variant must have an explicitly configured valid
 *    percentage — there is NO default weight.
 *  - Missing, zero, negative, non-numeric or >2-decimal values are rejected.
 *  - The sum across all eligible variants must equal exactly 100.00%
 *    (no tolerance, no silent normalization).
 */

import { AppError } from "../middleware/errorHandler.js";

export const ASSORTMENT_WEIGHT_KEYS = ["assortmentWeight", "assortment_weight"] as const;

const MIN_PERCENT = 0.01;
const MAX_PERCENT = 100;
const TOTAL_CENTS = 10000; // 100.00%

function badConfig(message: string): AppError {
  return new AppError(`Invalid assortment configuration: ${message}`, 400);
}

/**
 * Reads the raw assortment percentage from variant attributes.
 * Returns null when no weight key is present at all.
 */
export function getAssortmentWeight(attrs: Record<string, any> | null | undefined): unknown {
  if (!attrs) return undefined;
  for (const key of ASSORTMENT_WEIGHT_KEYS) {
    if (attrs[key] !== undefined && attrs[key] !== null) return attrs[key];
  }
  return undefined;
}

/**
 * Validates a single variant's assortment weight when present.
 * Used by variant create/update so admins get immediate feedback without
 * being blocked by an incomplete multi-variant total.
 * Throws AppError(400) when the value is present but invalid.
 */
export function validateSingleAssortmentWeight(
  attrs: Record<string, any> | null | undefined,
  variantLabel = "variant"
): void {
  const raw = getAssortmentWeight(attrs);
  if (raw === undefined) return; // absent is fine for sequential edits
  parsePercentage(raw, variantLabel);
}

function parsePercentage(raw: unknown, label: string): number {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(num)) {
    throw badConfig(`${label}: assortmentWeight must be a number`);
  }
  if (num < MIN_PERCENT || num > MAX_PERCENT) {
    throw badConfig(
      `${label}: assortmentWeight must be between ${MIN_PERCENT} and ${MAX_PERCENT} (got ${num})`
    );
  }
  const cents = num * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) {
    throw badConfig(`${label}: assortmentWeight allows at most two decimal places (got ${num})`);
  }
  return num;
}

/**
 * Validates the complete assortment configuration for a set of eligible
 * variants and returns each variant's percentage (same order as input).
 * Throws AppError(400) when any variant lacks a valid weight or the total
 * is not exactly 100.00%.
 */
export function resolveAssortmentPercentages(
  variants: Array<{ id?: string; variantSku?: string | null; variantAttributes?: any }>
): number[] {
  if (variants.length === 0) return [];

  const percentages: number[] = [];
  let totalCents = 0;

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const label = v.variantSku || v.id || `variant[${i}]`;
    const raw = getAssortmentWeight(v.variantAttributes);
    if (raw === undefined) {
      throw badConfig(`${label}: assortmentWeight is required for every eligible variant`);
    }
    const pct = parsePercentage(raw, label);
    percentages.push(pct);
    totalCents += Math.round(pct * 100);
  }

  if (totalCents !== TOTAL_CENTS) {
    throw badConfig(
      `assortmentWeight percentages must total exactly 100.00% (got ${(totalCents / 100).toFixed(2)}%)`
    );
  }

  return percentages;
}
