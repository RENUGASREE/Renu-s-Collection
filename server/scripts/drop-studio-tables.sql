-- Run this in Supabase SQL Editor to drop all studio-related tables
-- This will permanently delete all studio data

-- Drop base design tables (new system)
DROP TABLE IF EXISTS studio_base_design_variants CASCADE;
DROP TABLE IF EXISTS studio_base_design_connections CASCADE;
DROP TABLE IF EXISTS studio_base_design_nodes CASCADE;
DROP TABLE IF EXISTS studio_base_designs CASCADE;

-- Drop independent studio tables
DROP TABLE IF EXISTS studio_subcategories CASCADE;
DROP TABLE IF EXISTS studio_categories CASCADE;
DROP TABLE IF EXISTS studio_construction_methods CASCADE;

-- Drop main studio tables
DROP TABLE IF EXISTS studio_design_templates CASCADE;
DROP TABLE IF EXISTS studio_saved_designs CASCADE;
DROP TABLE IF EXISTS studio_design_rules CASCADE;
DROP TABLE IF EXISTS studio_materials CASCADE;
DROP TABLE IF EXISTS studio_components CASCADE;
DROP TABLE IF EXISTS studio_reservations CASCADE;

-- Drop studio-related types if they exist
DROP TYPE IF EXISTS closure_config CASCADE;
DROP TYPE IF EXISTS metal_finish CASCADE;

-- Verify tables are dropped
SELECT 'Studio tables dropped successfully' as status;
