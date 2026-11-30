import { PostgresDatabase } from "../db/postgres.js";
import { readFileSync } from "fs";
import { join } from "path";

async function runMigration() {
  await PostgresDatabase.initialize();

  const migrationPath = join(__dirname, "../db/migrations/create_base_design_system.sql");
  const migrationSQL = readFileSync(migrationPath, "utf-8");

  console.log("Running base design system migration...");
  
  try {
    await PostgresDatabase.query(migrationSQL);
    console.log("✓ Migration completed successfully!");
  } catch (error) {
    console.error("✗ Migration failed:", error);
    throw error;
  }

  await PostgresDatabase.close();
}

runMigration().catch(console.error);
