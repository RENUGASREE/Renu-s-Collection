/**
 * ============================================================================
 * Seed Studio Categories + link existing base designs (Migration 036)
 * ============================================================================
 *
 * Creates the customer-facing category tree mirroring the current
 * design_code convention:
 *
 *   Memory Wire Bracelet            (MW-*)
 *     ├─ No Hanging     (MW-NOHANG-*)
 *     ├─ Single Hanging (MW-SINGLE-*)
 *     └─ Double Hanging (MW-DOUBLE-*)
 *   Elastic Thread Bracelet         (EL-*)
 *     ├─ No Hanging     (EL-NOHANG-*)
 *     └─ Single Hanging (EL-SINGLE-*)
 *
 * Then links every studio_base_designs row by parsing its design_code.
 * Idempotent — safe to re-run (upserts by slug, re-links designs).
 *
 * Run:  npx tsx src/scripts/seed-studio-categories.ts
 */

import { config } from "dotenv";
config();

import { PostgresDatabase } from "../db/postgres.js";

interface CategorySeed {
  name: string;
  slug: string;
  description: string;
  parentSlug?: string;
  displayOrder: number;
}

const CATEGORIES: CategorySeed[] = [
  {
    name: "Memory Wire Bracelet",
    slug: "memory-wire-bracelet",
    description: "A gentle coiled wire bracelet that holds its shape beautifully — finished with a lobster clasp and ready for your choice of beads and charms.",
    displayOrder: 1,
  },
  {
    name: "No Hanging",
    slug: "memory-wire-bracelet-no-hanging",
    description: "Clean, streamlined memory wire bracelet without dangling elements.",
    parentSlug: "memory-wire-bracelet",
    displayOrder: 1,
  },
  {
    name: "Single Hanging",
    slug: "memory-wire-bracelet-single-hanging",
    description: "Memory wire bracelet with a single hanging charm or chain detail.",
    parentSlug: "memory-wire-bracelet",
    displayOrder: 2,
  },
  {
    name: "Double Hanging",
    slug: "memory-wire-bracelet-double-hanging",
    description: "Memory wire bracelet with double hanging charm details.",
    parentSlug: "memory-wire-bracelet",
    displayOrder: 3,
  },
  {
    name: "Elastic Thread Bracelet",
    slug: "elastic-thread-bracelet",
    description: "A soft, continuous elastic thread bracelet with delicate finishing hardware — light, flexible and endlessly personalizable.",
    displayOrder: 2,
  },
  {
    name: "No Hanging",
    slug: "elastic-thread-bracelet-no-hanging",
    description: "Clean, streamlined elastic bracelet without dangling elements.",
    parentSlug: "elastic-thread-bracelet",
    displayOrder: 1,
  },
  {
    name: "Single Hanging",
    slug: "elastic-thread-bracelet-single-hanging",
    description: "Elastic bracelet with a single hanging charm or chain detail.",
    parentSlug: "elastic-thread-bracelet",
    displayOrder: 2,
  },
];

/** design_code prefix -> root category slug */
const PREFIX_TO_ROOT: Record<string, string> = {
  MW: "memory-wire-bracelet",
  EL: "elastic-thread-bracelet",
};

/** design_code sub key -> subcategory slug suffix under the root */
const SUB_TO_SUFFIX: Record<string, string> = {
  NOHANG: "no-hanging",
  SINGLE: "single-hanging",
  DOUBLE: "double-hanging",
};

async function upsertCategory(
  pool: any,
  seed: CategorySeed,
  parentId: string | null
): Promise<string> {
  const res = await pool.query(
    `INSERT INTO studio_categories
       (name, slug, parent_id, description, display_order, is_active, is_published, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, TRUE, TRUE, 'published', NOW(), NOW())
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       parent_id = EXCLUDED.parent_id,
       description = EXCLUDED.description,
       display_order = EXCLUDED.display_order,
       updated_at = NOW()
     RETURNING id;`,
    [seed.name, seed.slug, parentId, seed.description, seed.displayOrder]
  );
  return res.rows[0].id as string;
}

async function main() {
  const pool = PostgresDatabase.getPool();

  // 1. Create categories (roots first, then subcategories)
  const idBySlug = new Map<string, string>();
  for (const seed of CATEGORIES.filter((c) => !c.parentSlug)) {
    idBySlug.set(seed.slug, await upsertCategory(pool, seed, null));
    console.log(`category: ${seed.name} (${seed.slug})`);
  }
  for (const seed of CATEGORIES.filter((c) => c.parentSlug)) {
    const parentId = idBySlug.get(seed.parentSlug!)!;
    idBySlug.set(seed.slug, await upsertCategory(pool, seed, parentId));
    console.log(`subcategory: ${seed.name} (${seed.slug})`);
  }

  // 2. Link every base design by parsing design_code: PREFIX-SUB-FINISH
  const designs = await pool.query(
    "SELECT id, design_code FROM studio_base_designs WHERE design_code IS NOT NULL;"
  );
  let linked = 0;
  let skipped = 0;
  for (const d of designs.rows) {
    const parts = String(d.design_code).split("-");
    if (parts.length < 2) {
      skipped++;
      continue;
    }
    const rootSlug = PREFIX_TO_ROOT[parts[0].toUpperCase()];
    if (!rootSlug) {
      skipped++;
      continue;
    }
    const rootId = idBySlug.get(rootSlug);
    const subSuffix = SUB_TO_SUFFIX[parts[1].toUpperCase()];
    const subId = subSuffix ? idBySlug.get(`${rootSlug}-${subSuffix}`) ?? null : null;
    await pool.query(
      "UPDATE studio_base_designs SET category_id = $1, subcategory_id = $2, updated_at = NOW() WHERE id = $3;",
      [rootId ?? null, subId, d.id]
    );
    linked++;
    console.log(`linked ${d.design_code} -> ${rootSlug}${subId ? ` / ${subSuffix}` : ""}`);
  }

  console.log(`\nDone. ${linked} designs linked, ${skipped} skipped (unrecognized code).`);
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAILED:", e);
  process.exit(1);
});
