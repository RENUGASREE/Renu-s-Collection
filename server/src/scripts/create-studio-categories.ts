import { PostgresDatabase } from "../db/postgres.js";

async function createStudioCategories() {
  await PostgresDatabase.initialize();

  console.log("Creating studio categories for Memory Wire and Elastic Thread...");

  // Create Memory Wire category
  const memoryWire = await PostgresDatabase.query(
    `INSERT INTO studio_categories (name, slug, description, display_order, is_published, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
     RETURNING id, name, slug`,
    [
      "Memory Wire",
      "memory-wire",
      "Memory wire bracelets with various closure configurations",
      1,
      true,
      true,
    ]
  );

  console.log("✓ Created/Updated Memory Wire category:", memoryWire.rows[0]);

  // Create Elastic Thread category
  const elasticThread = await PostgresDatabase.query(
    `INSERT INTO studio_categories (name, slug, description, display_order, is_published, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
     RETURNING id, name, slug`,
    [
      "Elastic Thread",
      "elastic-thread",
      "Elastic thread bracelets with various closure configurations",
      2,
      true,
      true,
    ]
  );

  console.log("✓ Created/Updated Elastic Thread category:", elasticThread.rows[0]);

  console.log("\n✅ Studio categories created successfully!");

  await PostgresDatabase.close();
}

createStudioCategories().catch(console.error);
