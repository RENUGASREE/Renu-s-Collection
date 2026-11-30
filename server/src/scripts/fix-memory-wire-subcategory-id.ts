import { PostgresDatabase } from "../db/postgres.js";

async function fixMemoryWireSubcategoryId() {
  await PostgresDatabase.initialize();

  // Get Memory Wire category ID
  const categoryRes = await PostgresDatabase.query(
    `SELECT id FROM studio_categories WHERE slug LIKE '%memory%' OR name ILIKE '%memory%'`
  );

  if (categoryRes.rows.length === 0) {
    console.log('No Memory Wire category found');
    await PostgresDatabase.close();
    return;
  }

  const MEMORY_CATEGORY_ID = categoryRes.rows[0].id;
  console.log('Memory Wire Category ID:', MEMORY_CATEGORY_ID);

  // Update Memory Wire assembly structures to have the correct subcategory_id
  const result = await PostgresDatabase.query(
    `UPDATE studio_assembly_structures 
     SET subcategory_id = $1 
     WHERE construction_method_id = '25adb787-1dad-4f84-8b05-706bc1b770b8'
     RETURNING id, name, subcategory_id`,
    [MEMORY_CATEGORY_ID]
  );

  console.log('Updated Memory Wire Assembly Structures:');
  console.table(result.rows);

  await PostgresDatabase.close();
}

fixMemoryWireSubcategoryId().catch(console.error);
