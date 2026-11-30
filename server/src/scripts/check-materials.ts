import { PostgresDatabase } from "../db/postgres.js";

async function main() {
  console.log("Adding Elastic Thread variant to studio_material_variants...");
  PostgresDatabase.initialize();

  // Check if elastic thread material exists
  const materialRes = await PostgresDatabase.query(
    "SELECT id FROM studio_materials WHERE code = 'MAT-ELASTIC-THREAD-01' LIMIT 1;"
  );

  if (materialRes.rows.length === 0) {
    console.log("Elastic Thread material not found. Please create it first.");
    await PostgresDatabase.close();
    return;
  }

  const materialId = materialRes.rows[0].id;

  // Check if variant exists
  const existingVariant = await PostgresDatabase.query(
    "SELECT * FROM studio_material_variants WHERE sku = 'MAT-ELASTIC-THREAD-01' LIMIT 1;"
  );

  if (existingVariant.rows.length === 0) {
    console.log("Elastic Thread variant not found. Creating it...");
    const variantRes = await PostgresDatabase.query(
      `INSERT INTO studio_material_variants
       (id, material_id, sku, color, finish, size_label, stock, selling_rate, purchase_cost, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, 'MAT-ELASTIC-THREAD-01', 'clear', 'elastic', '0.8mm', 1000, 5.0, 2.0, true, NOW(), NOW())
       RETURNING *;`,
      [materialId]
    );
    console.log("Elastic Thread variant created:");
    console.table(variantRes.rows);
  } else {
    console.log("Elastic Thread variant already exists:");
    console.table(existingVariant.rows);
  }

  await PostgresDatabase.close();
}

main().catch(console.error);
