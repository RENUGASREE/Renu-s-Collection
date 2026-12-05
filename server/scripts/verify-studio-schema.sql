-- ============================================================================
-- Studio Schema Verification Script
-- ============================================================================
-- Purpose: Verify the actual live Supabase schema for Studio tables
-- This script queries the live database to inspect actual table structures,
-- not the migration files.
-- ============================================================================

-- 1. List all Studio tables created by Migrations 010-020
SELECT 
    table_name,
    table_type
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_name LIKE 'studio_%'
ORDER BY table_name;

-- 2. Check studio_base_designs structure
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

-- 3. Check studio_base_design_components structure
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

-- 4. Check studio_customer_designs structure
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

-- 5. Check studio_customer_design_materials structure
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

-- 6. Check studio_reservations structure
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

-- 7. Check studio_reservation_items structure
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

-- 8. Check studio_inventory_movements structure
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

-- 9. Check studio_order_snapshots structure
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

-- 10. Check studio_order_snapshot_materials structure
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

-- 11. Check foreign key constraints for Studio tables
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

-- 12. Check check constraints for Studio tables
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

-- 13. Check unique constraints for Studio tables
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

-- 14. Check indexes for Studio tables
SELECT 
    schemaname,
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public'
AND tablename LIKE 'studio_%'
ORDER BY tablename, indexname;

-- 15. Check triggers for Studio tables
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

-- 16. Check customer-safe views
SELECT 
    table_name,
    view_definition
FROM information_schema.views
WHERE table_schema = 'public'
AND table_name LIKE 'v_studio_%'
ORDER BY table_name;

-- 17. Check grants for Studio tables to anon and authenticated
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

-- 18. Check grants for Studio views to anon and authenticated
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

-- 19. Check existing record counts in Studio tables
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

-- 20. Check users.id and orders.id column types for reference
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
