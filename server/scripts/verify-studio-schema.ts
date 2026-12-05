/**
 * ============================================================================
 * Studio Schema Verification Script (Node.js)
 * ============================================================================
 * Purpose: Verify the actual live Supabase schema for Studio tables
 * This script connects to Supabase using the existing PostgresDatabase
 * infrastructure and queries the live database schema.
 * ============================================================================
 */

import { PostgresDatabase } from "../src/db/postgres.js";
import { env } from "../src/config/env.js";

async function verifyStudioSchema() {
  if (!env.DATABASE_URL) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }

  PostgresDatabase.initialize();
  console.log("Connected to PostgreSQL database\n");

  const queries = [
    {
      name: "1. Studio Tables List",
      sql: `
        SELECT 
          table_name,
          table_type
        FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name LIKE 'studio_%'
        ORDER BY table_name;
      `
    },
    {
      name: "2. studio_base_designs Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_base_designs'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "3. studio_base_design_components Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_base_design_components'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "4. studio_customer_designs Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_customer_designs'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "5. studio_customer_design_materials Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_customer_design_materials'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "6. studio_reservations Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_reservations'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "7. studio_reservation_items Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_reservation_items'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "8. studio_inventory_movements Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_inventory_movements'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "9. studio_order_snapshots Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_order_snapshots'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "10. studio_order_snapshot_materials Structure",
      sql: `
        SELECT 
          column_name,
          data_type,
          character_maximum_length,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'studio_order_snapshot_materials'
        ORDER BY ordinal_position;
      `
    },
    {
      name: "11. Foreign Key Constraints",
      sql: `
        SELECT 
          tc.table_name,
          tc.constraint_name,
          tc.constraint_type,
          kcu.column_name,
          ccu.table_name AS foreign_table_name,
          ccu.column_name AS foreign_column_name,
          rc.delete_rule
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
        LEFT JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name
          AND ccu.table_schema = tc.table_schema
        LEFT JOIN information_schema.referential_constraints rc
          ON rc.constraint_name = tc.constraint_name
        WHERE tc.table_schema = 'public'
        AND tc.table_name LIKE 'studio_%'
        AND tc.constraint_type = 'FOREIGN KEY'
        ORDER BY tc.table_name, tc.constraint_name;
      `
    },
    {
      name: "12. Check Constraints",
      sql: `
        SELECT 
          tc.table_name,
          tc.constraint_name,
          tc.constraint_type,
          cc.check_clause
        FROM information_schema.table_constraints tc
        JOIN information_schema.check_constraints cc
          ON cc.constraint_name = tc.constraint_name
        WHERE tc.table_schema = 'public'
        AND tc.table_name LIKE 'studio_%'
        AND tc.constraint_type = 'CHECK'
        ORDER BY tc.table_name, tc.constraint_name;
      `
    },
    {
      name: "13. Unique Constraints",
      sql: `
        SELECT 
          tc.table_name,
          tc.constraint_name,
          tc.constraint_type,
          kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
        WHERE tc.table_schema = 'public'
        AND tc.table_name LIKE 'studio_%'
        AND tc.constraint_type = 'UNIQUE'
        ORDER BY tc.table_name, tc.constraint_name;
      `
    },
    {
      name: "14. Indexes",
      sql: `
        SELECT 
          schemaname,
          tablename,
          indexname,
          indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
        AND tablename LIKE 'studio_%'
        ORDER BY tablename, indexname;
      `
    },
    {
      name: "15. Triggers",
      sql: `
        SELECT 
          trigger_name,
          event_manipulation,
          event_object_table,
          action_statement,
          action_timing
        FROM information_schema.triggers
        WHERE event_object_schema = 'public'
        AND event_object_table LIKE 'studio_%'
        ORDER BY event_object_table, trigger_name;
      `
    },
    {
      name: "16. Customer-Safe Views",
      sql: `
        SELECT 
          table_name,
          view_definition
        FROM information_schema.views
        WHERE table_schema = 'public'
        AND table_name LIKE 'v_studio_%'
        ORDER BY table_name;
      `
    },
    {
      name: "17. Table Grants (anon/authenticated)",
      sql: `
        SELECT 
          table_name,
          grantee,
          privilege_type,
          is_grantable
        FROM information_schema.role_table_grants
        WHERE table_schema = 'public'
        AND table_name LIKE 'studio_%'
        AND grantee IN ('anon', 'authenticated')
        ORDER BY table_name, grantee, privilege_type;
      `
    },
    {
      name: "18. View Grants (anon/authenticated)",
      sql: `
        SELECT 
          table_name,
          grantee,
          privilege_type,
          is_grantable
        FROM information_schema.role_table_grants
        WHERE table_schema = 'public'
        AND table_name LIKE 'v_studio_%'
        AND grantee IN ('anon', 'authenticated')
        ORDER BY table_name, grantee, privilege_type;
      `
    },
    {
      name: "19. Record Counts",
      sql: `
        SELECT 
          'studio_base_designs' as table_name,
          COUNT(*) as record_count
        FROM studio_base_designs
        UNION ALL
        SELECT 
          'studio_base_design_components' as table_name,
          COUNT(*) as record_count
        FROM studio_base_design_components
        UNION ALL
        SELECT 
          'studio_customer_designs' as table_name,
          COUNT(*) as record_count
        FROM studio_customer_designs
        UNION ALL
        SELECT 
          'studio_customer_design_materials' as table_name,
          COUNT(*) as record_count
        FROM studio_customer_design_materials
        UNION ALL
        SELECT 
          'studio_reservations' as table_name,
          COUNT(*) as record_count
        FROM studio_reservations
        UNION ALL
        SELECT 
          'studio_reservation_items' as table_name,
          COUNT(*) as record_count
        FROM studio_reservation_items
        UNION ALL
        SELECT 
          'studio_inventory_movements' as table_name,
          COUNT(*) as record_count
        FROM studio_inventory_movements
        UNION ALL
        SELECT 
          'studio_order_snapshots' as table_name,
          COUNT(*) as record_count
        FROM studio_order_snapshots
        UNION ALL
        SELECT 
          'studio_order_snapshot_materials' as table_name,
          COUNT(*) as record_count
        FROM studio_order_snapshot_materials
        ORDER BY table_name;
      `
    },
    {
      name: "20. users.id and orders.id Types",
      sql: `
        SELECT 
          table_name,
          column_name,
          data_type,
          character_maximum_length
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name IN ('users', 'orders')
        AND column_name = 'id'
        ORDER BY table_name;
      `
    },
    {
      name: "21. Verify Migration 010 Configuration Tables",
      sql: `
        SELECT 
          n.nspname as schema_name,
          c.relname as relation_name,
          CASE c.relkind
            WHEN 'r' THEN 'table'
            WHEN 'v' THEN 'view'
            WHEN 'm' THEN 'materialized view'
            WHEN 'p' THEN 'partitioned table'
            WHEN 'f' THEN 'foreign table'
            ELSE c.relkind::text
          END as relation_type,
          obj_description(c.oid) as comment
        FROM pg_catalog.pg_class c
        LEFT JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
        AND c.relname IN ('pricing_scope_types', 'compatibility_rule_behaviors', 'ui_behaviors', 'media_types')
        ORDER BY c.relname;
      `
    }
  ];

  const output: string[] = [];

  for (const query of queries) {
    output.push(`\n${"=".repeat(80)}`);
    output.push(query.name);
    output.push("=".repeat(80));
    try {
      const result = await PostgresDatabase.query(query.sql);
      output.push(JSON.stringify(result.rows, null, 2));
    } catch (error: any) {
      output.push(`Error: ${error.message}`);
    }
  }

  await PostgresDatabase.close();
  
  // Write output to file
  const fs = await import('fs');
  fs.writeFileSync('studio-schema-verification.json', output.join('\n'), 'utf-8');
  console.log("Verification complete. Output written to studio-schema-verification.json");
}

verifyStudioSchema().catch((error) => {
  console.error("Verification failed:", error);
  process.exit(1);
});
