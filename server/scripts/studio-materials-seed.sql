-- ============================================================================
-- Studio V2 — Initial Material Catalogue Seed (PRODUCTION business data)
-- ============================================================================
-- Purpose: create the confirmed 19-material / 88-variant catalogue
-- (Jelly Beads MAT-JELLY-01 was already created via the Admin UI and is
-- intentionally EXCLUDED from this script).
--
-- Safety:
--  * Fully idempotent — safe to run multiple times.
--  * Materials: INSERT ... ON CONFLICT (material_code) DO NOTHING.
--  * Variants:  INSERT ... ON CONFLICT (variant_sku) DO NOTHING.
--  * Stock:     INSERT ... ON CONFLICT (variant_id, unit_id) DO NOTHING —
--               existing on-hand/reserved balances are NEVER overwritten.
--  * purchase_cost stays NULL; no images; all records is_active = true.
--  * Every variant carries variant_attributes.assortmentWeight so the
--    per-material weights total exactly 100.00 (required by publish
--    validation in studio-base-design.service.ts).
--  * Inventory rows are created together with a matching 'restock'
--    studio_inventory_movements audit row (balance 0 -> opening qty),
--    consistent with the application inventory mechanism.
--
-- DRY RUN: change the final COMMIT to ROLLBACK to preview all inserts.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Material definitions (temp staging table)
--    type_code -> studio_material_types.type_code
--    unit_code -> studio_measurement_units.unit_code
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _seed_materials (
  code         text PRIMARY KEY,
  name         text NOT NULL,
  type_code    text NOT NULL,
  unit_code    text NOT NULL,
  rate         numeric NOT NULL,
  description  text
) ON COMMIT DROP;

INSERT INTO _seed_materials (code, name, type_code, unit_code, rate, description) VALUES
  ('MAT-CRACKLE-01',          'Crackle Beads',              'bead',   'piece',       1,  'Glossy translucent crackle-finish beads, 8mm, for bracelet designs.'),
  ('MAT-CHARM-SHELL-01',      'Shell Charms',               'charm',  'piece',      11,  'Shell-style decorative charms in assorted colours.'),
  ('MAT-CHARM-ALPHABET-01',   'Alphabet Charms',            'charm',  'piece',       8,  'Letter charms for personalised bracelet designs.'),
  ('MAT-CHARM-PANDA-SILVER-01','Silver Panda Charms',       'charm',  'piece',       6,  'Silver panda charms; design randomly assorted by our artisans.'),
  ('MAT-CHARM-CLOUD-01',      'Cloud Charms',               'charm',  'piece',      13,  'Cloud-shaped decorative charms.'),
  ('MAT-CHARM-SWAN-01',       'Swan Charms',                'charm',  'piece',       9,  'Swan-shaped decorative charms.'),
  ('MAT-CHARM-MAPLE-01',      'Maple Leaf Charms',          'charm',  'piece',      11,  'Maple-leaf decorative charms.'),
  ('MAT-CHARM-STONE-01',      'Decorative Stone Charms',    'charm',  'piece',      28,  'Stone and framed-stone decorative charms.'),
  ('MAT-CHARM-UNICORN-01',    'Unicorn Charms',             'charm',  'piece',       8,  'Unicorn charms; colour randomly assorted by our artisans.'),
  ('MAT-CHARM-PANDA-GOLD-01', 'Gold Panda Charms',          'charm',  'piece',       6,  'Gold panda charms; design randomly assorted by our artisans.'),
  ('MAT-CHARM-BOW-01',        'Bow Charms',                 'charm',  'piece',       8,  'Bow charms in four designs and assorted colours.'),
  ('MAT-CHARM-BUTTERFLY-01',  'Butterfly Charms',           'charm',  'piece',       8,  'Butterfly charms in two designs; Design 2 priced higher.'),
  ('MAT-CHARM-SMALL-01',      'Other Small Charms',         'charm',  'piece',       5,  'Small decorative charms: crowns, alphabets, pumpkin and flowers.'),
  ('MAT-CHARM-SILVER-DECOR-01','Silver Decorative Charms',  'charm',  'piece',      14,  'Silver-tone decorative charms: hearts, snowflake, sparkles and moons.'),
  ('MAT-JUMP-RING-01',        'Jump Rings',                 'finding','piece',       1,  '4mm jump rings in silver and gold finishes.'),
  ('MAT-LOBSTER-CLASP-01',    'Lobster Clasps',             'finding','piece',       6,  '12mm lobster clasps in silver and gold finishes.'),
  ('MAT-EXTENSION-CHAIN-01',  'Extension Chains',           'chain',  'piece',       2,  '30mm extension chains in silver and gold finishes.'),
  ('MAT-MEMORY-WIRE-01',      'Memory Wire',                'wire',   'piece',       3,  'Memory wire, one bracelet-length piece per unit; silver and gold.'),
  ('MAT-ELASTIC-THREAD-01',   'Elastic Thread',             'cord',   'piece',       1,  'Transparent elastic thread; one stock unit = thread for one bracelet; single shared variant.');

-- ---------------------------------------------------------------------------
-- 2. Variant definitions (temp staging table)
--    sku       -> studio_material_variants.variant_sku (UNIQUE)
--    mat_code  -> _seed_materials.code
--    name      -> variant_name (customer-facing)
--    attrs     -> variant_attributes JSONB (colour/design/dimensions/finish/
--                 assortmentWeight/lowStockThreshold — informational fields the
--                 schema has no dedicated columns for)
--    rate_mod  -> selling_rate_modifier (₹ added to material base rate)
--    stock     -> opening on-hand quantity (piece or centimetre per material)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _seed_variants (
  sku      text PRIMARY KEY,
  mat_code text NOT NULL,
  name     text NOT NULL,
  attrs    jsonb NOT NULL,
  rate_mod numeric NOT NULL DEFAULT 0,
  stock    numeric NOT NULL,
  low_stock numeric
) ON COMMIT DROP;

-- ===== Crackle Beads — 8 variants (customer selects) ========================
-- Confirmed colour-to-stock mapping (source of truth — do not reorder).
-- Colour names recovered from .oldstudio/customerMaterials.ts fallbacks.
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock, low_stock) VALUES
  ('MAT-CRACKLE-01-8MM-TBL', 'MAT-CRACKLE-01', 'Turquoise Blue','{"color":"Turquoise Blue","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 154, 30),
  ('MAT-CRACKLE-01-8MM-HAM', 'MAT-CRACKLE-01', 'Honey Amber',   '{"color":"Honey Amber","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 154, 30),
  ('MAT-CRACKLE-01-8MM-IBL', 'MAT-CRACKLE-01', 'Icy Blue',      '{"color":"Icy Blue","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 132, 30),
  ('MAT-CRACKLE-01-8MM-LGN', 'MAT-CRACKLE-01', 'Light Green',   '{"color":"Light Green","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 198, 30),
  ('MAT-CRACKLE-01-8MM-LPK', 'MAT-CRACKLE-01', 'Light Pink',    '{"color":"Light Pink","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 176, 30),
  ('MAT-CRACKLE-01-8MM-HPK', 'MAT-CRACKLE-01', 'Hot Pink',      '{"color":"Hot Pink","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 154, 30),
  ('MAT-CRACKLE-01-8MM-SGY', 'MAT-CRACKLE-01', 'Smoky Grey',    '{"color":"Smoky Grey","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 198, 30),
  ('MAT-CRACKLE-01-8MM-PUR', 'MAT-CRACKLE-01', 'Purple',        '{"color":"Purple","sizeMm":8,"diameterMm":8,"drillHoleMm":1,"finishLabel":"Glossy crackle","assortmentWeight":12.5}', 0, 154, 30);

-- ===== Shell Charms — 3 variants ============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-SHELL-01-PURPLE',    'MAT-CHARM-SHELL-01', 'Purple',    '{"color":"Purple","design":"Shell","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 2),
  ('MAT-CHARM-SHELL-01-ORANGE',    'MAT-CHARM-SHELL-01', 'Orange',    '{"color":"Orange","design":"Shell","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 2),
  ('MAT-CHARM-SHELL-01-PALE-PINK','MAT-CHARM-SHELL-01', 'Pale Pink', '{"color":"Pale Pink","design":"Shell","assortmentWeight":33.34,"lowStockThreshold":3}', 0, 3);

-- ===== Alphabet Charms — 9 variants ========================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-ALPHABET-01-O', 'MAT-CHARM-ALPHABET-01', 'Letter O', '{"letter":"O","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-E', 'MAT-CHARM-ALPHABET-01', 'Letter E', '{"letter":"E","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-J', 'MAT-CHARM-ALPHABET-01', 'Letter J', '{"letter":"J","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-Q', 'MAT-CHARM-ALPHABET-01', 'Letter Q', '{"letter":"Q","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-C', 'MAT-CHARM-ALPHABET-01', 'Letter C', '{"letter":"C","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 2),
  ('MAT-CHARM-ALPHABET-01-R', 'MAT-CHARM-ALPHABET-01', 'Letter R', '{"letter":"R","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-I', 'MAT-CHARM-ALPHABET-01', 'Letter I', '{"letter":"I","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-N', 'MAT-CHARM-ALPHABET-01', 'Letter N', '{"letter":"N","design":"Alphabet","assortmentWeight":11.11,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-ALPHABET-01-U', 'MAT-CHARM-ALPHABET-01', 'Letter U', '{"letter":"U","design":"Alphabet","assortmentWeight":11.12,"lowStockThreshold":3}', 0, 1);

-- ===== Silver Panda Charms — 1 grouped random-design SKU ====================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-PANDA-SILVER-01-RANDOM', 'MAT-CHARM-PANDA-SILVER-01', 'Panda Charm (random design)', '{"design":"random-assortment","finishLabel":"Silver","assortmentWeight":100,"lowStockThreshold":3}', 0, 10);

-- ===== Cloud Charms — 3 variants ============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-CLOUD-01-BLACK', 'MAT-CHARM-CLOUD-01', 'Black', '{"color":"Black","design":"Cloud","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-CLOUD-01-RED',   'MAT-CHARM-CLOUD-01', 'Red',   '{"color":"Red","design":"Cloud","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-CLOUD-01-PINK',  'MAT-CHARM-CLOUD-01', 'Pink',  '{"color":"Pink","design":"Cloud","assortmentWeight":33.34,"lowStockThreshold":3}', 0, 1);

-- ===== Swan Charms — 5 variants =============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-SWAN-01-PURPLE', 'MAT-CHARM-SWAN-01', 'Purple', '{"color":"Purple","design":"Swan","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SWAN-01-PINK',   'MAT-CHARM-SWAN-01', 'Pink',   '{"color":"Pink","design":"Swan","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SWAN-01-RED',    'MAT-CHARM-SWAN-01', 'Red',    '{"color":"Red","design":"Swan","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SWAN-01-BLACK',  'MAT-CHARM-SWAN-01', 'Black',  '{"color":"Black","design":"Swan","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SWAN-01-BLUE',   'MAT-CHARM-SWAN-01', 'Blue',   '{"color":"Blue","design":"Swan","assortmentWeight":20,"lowStockThreshold":3}', 0, 1);

-- ===== Maple Leaf Charms — 5 variants =======================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-MAPLE-01-GREEN',      'MAT-CHARM-MAPLE-01', 'Green',        '{"color":"Green","design":"Maple Leaf","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-MAPLE-01-DARK-BLUE',  'MAT-CHARM-MAPLE-01', 'Dark Blue',    '{"color":"Dark Blue","design":"Maple Leaf","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-MAPLE-01-RED',        'MAT-CHARM-MAPLE-01', 'Red',          '{"color":"Red","design":"Maple Leaf","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-MAPLE-01-BLACK',      'MAT-CHARM-MAPLE-01', 'Black',        '{"color":"Black","design":"Maple Leaf","assortmentWeight":20,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-MAPLE-01-LIGHT-BROWN','MAT-CHARM-MAPLE-01', 'Light Brown (Tan)', '{"color":"Light Brown","design":"Maple Leaf","assortmentWeight":20,"lowStockThreshold":3}', 0, 1);

-- ===== Decorative Stone Charms — 3 variants =================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-STONE-01-BLUE-TEARDROP',   'MAT-CHARM-STONE-01', 'Blue Teardrop Stone Charm',        '{"design":"Blue Teardrop","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-STONE-01-IRIDESCENT-RECT', 'MAT-CHARM-STONE-01', 'Iridescent Rectangle Stone Charm', '{"design":"Iridescent Rectangle","assortmentWeight":33.33,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-STONE-01-BLUE-ROUND-FRAME','MAT-CHARM-STONE-01', 'Blue Round Stone Frame Charm',     '{"design":"Blue Round Stone Frame","assortmentWeight":33.34,"lowStockThreshold":3}', 0, 1);

-- ===== Unicorn Charms — 6 variants (seller-random assortment) ===============
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-UNICORN-01-PURPLE',    'MAT-CHARM-UNICORN-01', 'Purple',    '{"color":"Purple","design":"Unicorn","assortmentWeight":16.67,"lowStockThreshold":3}', 0, 4),
  ('MAT-CHARM-UNICORN-01-BLUE',      'MAT-CHARM-UNICORN-01', 'Blue',      '{"color":"Blue","design":"Unicorn","assortmentWeight":16.67,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-UNICORN-01-PINK',      'MAT-CHARM-UNICORN-01', 'Pink',      '{"color":"Pink","design":"Unicorn","assortmentWeight":16.67,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-UNICORN-01-YELLOW',    'MAT-CHARM-UNICORN-01', 'Yellow',    '{"color":"Yellow","design":"Unicorn","assortmentWeight":16.67,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-UNICORN-01-LIGHT-PINK','MAT-CHARM-UNICORN-01', 'Light Pink','{"color":"Light Pink","design":"Unicorn","assortmentWeight":16.66,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-UNICORN-01-RED',       'MAT-CHARM-UNICORN-01', 'Red',       '{"color":"Red","design":"Unicorn","assortmentWeight":16.66,"lowStockThreshold":3}', 0, 2);

-- ===== Gold Panda Charms — 1 grouped random-design SKU ======================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-PANDA-GOLD-01-RANDOM', 'MAT-CHARM-PANDA-GOLD-01', 'Panda Charm (random design)', '{"design":"random-assortment","finishLabel":"Gold","assortmentWeight":100,"lowStockThreshold":3}', 0, 10);

-- ===== Bow Charms — 13 variants =============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-BOW-01-D1-RED',          'MAT-CHARM-BOW-01', 'Design 1 — Red',          '{"design":"Bow D1","color":"Red","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D2-PALE-LIGHT-PINK','MAT-CHARM-BOW-01','Design 2 — Pale Light Pink','{"design":"Bow D2","color":"Pale Light Pink","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D3-PURPLE',       'MAT-CHARM-BOW-01', 'Design 3 — Purple',       '{"design":"Bow D3","color":"Purple","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D3-WHITE',        'MAT-CHARM-BOW-01', 'Design 3 — White',        '{"design":"Bow D3","color":"White","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D3-BLACK',        'MAT-CHARM-BOW-01', 'Design 3 — Black',        '{"design":"Bow D3","color":"Black","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D3-BLUE',         'MAT-CHARM-BOW-01', 'Design 3 — Blue',         '{"design":"Bow D3","color":"Blue","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D3-PINK',         'MAT-CHARM-BOW-01', 'Design 3 — Pink',         '{"design":"Bow D3","color":"Pink","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D4-WHITE',        'MAT-CHARM-BOW-01', 'Design 4 — White',        '{"design":"Bow D4","color":"White","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D4-BLUE',         'MAT-CHARM-BOW-01', 'Design 4 — Blue',         '{"design":"Bow D4","color":"Blue","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D4-GREEN',        'MAT-CHARM-BOW-01', 'Design 4 — Green',        '{"design":"Bow D4","color":"Green","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D4-LIGHT-PINK',   'MAT-CHARM-BOW-01', 'Design 4 — Light Pink',   '{"design":"Bow D4","color":"Light Pink","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 2),
  ('MAT-CHARM-BOW-01-D4-PURPLE',       'MAT-CHARM-BOW-01', 'Design 4 — Purple',       '{"design":"Bow D4","color":"Purple","assortmentWeight":7.69,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BOW-01-D4-RED',          'MAT-CHARM-BOW-01', 'Design 4 — Red',          '{"design":"Bow D4","color":"Red","assortmentWeight":7.72,"lowStockThreshold":3}', 0, 1);

-- ===== Butterfly Charms — 7 variants (D2 priced +₹1 via modifier) ===========
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-BUTTERFLY-01-D1-BLACK',      'MAT-CHARM-BUTTERFLY-01', 'Design 1 — Black',      '{"design":"Butterfly D1","color":"Black","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BUTTERFLY-01-D1-BLUE',       'MAT-CHARM-BUTTERFLY-01', 'Design 1 — Blue',       '{"design":"Butterfly D1","color":"Blue","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BUTTERFLY-01-D1-YELLOW',     'MAT-CHARM-BUTTERFLY-01', 'Design 1 — Yellow',     '{"design":"Butterfly D1","color":"Yellow","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BUTTERFLY-01-D1-PEACH',      'MAT-CHARM-BUTTERFLY-01', 'Design 1 — Peach',      '{"design":"Butterfly D1","color":"Peach","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BUTTERFLY-01-D1-PINK',       'MAT-CHARM-BUTTERFLY-01', 'Design 1 — Pink',       '{"design":"Butterfly D1","color":"Pink","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-BUTTERFLY-01-D2-BLUE',       'MAT-CHARM-BUTTERFLY-01', 'Design 2 — Blue Butterfly',       '{"design":"Butterfly D2","color":"Blue","assortmentWeight":14.29,"lowStockThreshold":3}', 1, 1),
  ('MAT-CHARM-BUTTERFLY-01-D2-MULTICOLOUR','MAT-CHARM-BUTTERFLY-01', 'Design 2 — Multicolour Butterfly','{"design":"Butterfly D2","color":"Multicolour","assortmentWeight":14.26,"lowStockThreshold":3}', 1, 1);

-- ===== Other Small Charms — 7 variants ======================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-SMALL-01-PURPLE-CROWN',   'MAT-CHARM-SMALL-01', 'Purple Crown Charm',        '{"design":"Purple Crown","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-PEACH-CROWN',    'MAT-CHARM-SMALL-01', 'Peach Crown Charm',         '{"design":"Peach Crown","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-RED-K',          'MAT-CHARM-SMALL-01', 'Red Alphabet K Charm',      '{"design":"Red Alphabet K","letter":"K","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-PINK-N',         'MAT-CHARM-SMALL-01', 'Pink Alphabet N Charm',     '{"design":"Pink Alphabet N","letter":"N","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-PEACH-PUMPKIN',  'MAT-CHARM-SMALL-01', 'Peach-coloured Pumpkin Charm','{"design":"Peach Pumpkin","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-GREEN-FLOWER',   'MAT-CHARM-SMALL-01', 'Green Flower Charm',        '{"design":"Green Flower","assortmentWeight":14.29,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SMALL-01-RED-FLOWER',     'MAT-CHARM-SMALL-01', 'Red Flower Charm',          '{"design":"Red Flower","assortmentWeight":14.26,"lowStockThreshold":3}', 0, 1);

-- ===== Silver Decorative Charms — 8 variants ================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-CHARM-SILVER-DECOR-01-BLACK-HEART',     'MAT-CHARM-SILVER-DECOR-01', 'Black Heart Charm',            '{"design":"Black Heart","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SILVER-DECOR-01-DOUBLE-HEART',    'MAT-CHARM-SILVER-DECOR-01', 'Double Heart Charm',           '{"design":"Double Heart","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SILVER-DECOR-01-SNOWFLAKE',       'MAT-CHARM-SILVER-DECOR-01', 'Snowflake Charm',              '{"design":"Snowflake","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SILVER-DECOR-01-SPARKLE',         'MAT-CHARM-SILVER-DECOR-01', 'Sparkle Charm',                '{"design":"Sparkle","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SILVER-DECOR-01-PLAIN-CRESCENT',  'MAT-CHARM-SILVER-DECOR-01', 'Plain Crescent Moon Charm',    '{"design":"Plain Crescent Moon","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 3),
  ('MAT-CHARM-SILVER-DECOR-01-CRESCENT-RABBIT', 'MAT-CHARM-SILVER-DECOR-01', 'Crescent Moon with Rabbit Charm','{"design":"Crescent Moon Rabbit","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 2),
  ('MAT-CHARM-SILVER-DECOR-01-CRESCENT-STONE',  'MAT-CHARM-SILVER-DECOR-01', 'Crescent Moon with Blue Stone','{"design":"Crescent Moon Blue Stone","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 1),
  ('MAT-CHARM-SILVER-DECOR-01-CRESCENT-CAT',    'MAT-CHARM-SILVER-DECOR-01', 'Crescent Moon with Cat Charm', '{"design":"Crescent Moon Cat","assortmentWeight":12.5,"lowStockThreshold":3}', 0, 3);

-- ===== Jump Rings — 2 variants ==============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-JUMP-RING-01-SILVER-4MM', 'MAT-JUMP-RING-01', 'Silver, 4mm', '{"finish":"silver","sizeMm":4,"assortmentWeight":50,"lowStockThreshold":30}', 0, 1000),
  ('MAT-JUMP-RING-01-GOLD-4MM',   'MAT-JUMP-RING-01', 'Gold, 4mm',   '{"finish":"gold","sizeMm":4,"assortmentWeight":50,"lowStockThreshold":30}', 0, 50);

-- ===== Lobster Clasps — 2 variants ==========================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-LOBSTER-CLASP-01-SILVER-12MM', 'MAT-LOBSTER-CLASP-01', 'Silver, 12mm', '{"finish":"silver","sizeMm":12,"assortmentWeight":50,"lowStockThreshold":10}', 0, 15),
  ('MAT-LOBSTER-CLASP-01-GOLD-12MM',   'MAT-LOBSTER-CLASP-01', 'Gold, 12mm',   '{"finish":"gold","sizeMm":12,"assortmentWeight":50,"lowStockThreshold":10}', 0, 14);

-- ===== Extension Chains — 2 variants ========================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-EXTENSION-CHAIN-01-SILVER-30MM', 'MAT-EXTENSION-CHAIN-01', 'Silver, 30mm', '{"finish":"silver","lengthMm":30,"assortmentWeight":50,"lowStockThreshold":10}', 0, 30),
  ('MAT-EXTENSION-CHAIN-01-GOLD-30MM',   'MAT-EXTENSION-CHAIN-01', 'Gold, 30mm',   '{"finish":"gold","lengthMm":30,"assortmentWeight":50,"lowStockThreshold":10}', 0, 30);

-- ===== Memory Wire — 2 variants =============================================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-MEMORY-WIRE-01-SILVER', 'MAT-MEMORY-WIRE-01', 'Silver', '{"finish":"silver","unitLabel":"one bracelet length","assortmentWeight":50,"lowStockThreshold":10}', 0, 25),
  ('MAT-MEMORY-WIRE-01-GOLD',   'MAT-MEMORY-WIRE-01', 'Gold',   '{"finish":"gold","unitLabel":"one bracelet length","assortmentWeight":50,"lowStockThreshold":10}', 0, 25);

-- ===== Elastic Thread — 1 shared transparent variant ========================
INSERT INTO _seed_variants (sku, mat_code, name, attrs, rate_mod, stock) VALUES
  ('MAT-ELASTIC-THREAD-01-TRANSPARENT', 'MAT-ELASTIC-THREAD-01', 'Transparent', '{"finish":"transparent","color":"Transparent","assortmentWeight":100,"lowStockThreshold":10}', 0, 100);

-- ---------------------------------------------------------------------------
-- 3. Insert materials (idempotent)
-- ---------------------------------------------------------------------------
INSERT INTO studio_materials
  (material_type_id, material_code, material_name, description,
   base_selling_rate, purchase_cost, base_unit_id, is_active)
SELECT
  (SELECT id FROM studio_material_types  WHERE type_code = s.type_code),
  s.code, s.name, s.description,
  s.rate, NULL,
  (SELECT id FROM studio_measurement_units WHERE unit_code = s.unit_code),
  true
FROM _seed_materials s
ON CONFLICT (material_code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Insert variants (idempotent)
-- ---------------------------------------------------------------------------
-- Backfill the authoritative low_stock_threshold column for rows that did not
-- specify it explicitly (threshold rules: charms 3, beads 30, jump rings 30,
-- clasps/chains/memory-wire/elastic 10 bracelet-use portions).
UPDATE _seed_variants v SET low_stock = CASE
  WHEN v.mat_code LIKE 'MAT-CHARM-%' THEN 3
  WHEN v.mat_code IN ('MAT-CRACKLE-01') THEN 30
  WHEN v.mat_code = 'MAT-JUMP-RING-01' THEN 30
  WHEN v.mat_code IN ('MAT-LOBSTER-CLASP-01','MAT-EXTENSION-CHAIN-01',
                      'MAT-MEMORY-WIRE-01','MAT-ELASTIC-THREAD-01') THEN 10
END
WHERE v.low_stock IS NULL;

INSERT INTO studio_material_variants
  (material_id, variant_sku, variant_name, variant_attributes,
   selling_rate_modifier, low_stock_threshold, is_active)
SELECT
  m.id, v.sku, v.name, v.attrs, v.rate_mod, v.low_stock, true
FROM _seed_variants v
JOIN _seed_materials s        ON s.code = v.mat_code
JOIN studio_materials m       ON m.material_code = s.code
ON CONFLICT (variant_sku) DO NOTHING;

-- Resolve each seeded variant's stock unit once (material -> unit_code).
CREATE TEMP TABLE _var_units (
  sku     text PRIMARY KEY,
  unit_id uuid NOT NULL
) ON COMMIT DROP;

INSERT INTO _var_units (sku, unit_id)
SELECT v.sku, u.id
FROM _seed_variants v
JOIN _seed_materials s            ON s.code = v.mat_code
JOIN studio_measurement_units u   ON u.unit_code = s.unit_code;

-- ---------------------------------------------------------------------------
-- 5. Opening stock — insert inventory rows + matching 'restock' movements.
--    ON CONFLICT DO NOTHING guarantees existing balances are never touched.
-- ---------------------------------------------------------------------------
WITH ins AS (
  INSERT INTO studio_variant_inventory
    (variant_id, unit_id, on_hand_quantity, last_restocked_at)
  SELECT mv.id, vu.unit_id, v.stock, NOW()
  FROM studio_material_variants mv
  JOIN _seed_variants v   ON v.sku = mv.variant_sku
  JOIN _var_units   vu    ON vu.sku = v.sku
  ON CONFLICT (variant_id, unit_id) DO NOTHING
  RETURNING id, variant_id, unit_id, on_hand_quantity
), numbered AS (
  SELECT ins.*, s.sku,
         ROW_NUMBER() OVER (ORDER BY s.sku) AS seq
  FROM ins
  JOIN studio_material_variants mv ON mv.id = ins.variant_id
  JOIN _seed_variants s           ON s.sku = mv.variant_sku
)
INSERT INTO studio_inventory_movements
  (operation_id, sequence_number, movement_key, variant_id, unit_id,
   movement_type, balance_type, quantity_change,
   balance_before, balance_after, reference_type, notes)
SELECT gen_random_uuid(), seq, 'seed-materials-' || sku, variant_id, unit_id,
       'restock', 'on_hand', on_hand_quantity,
       0, on_hand_quantity, 'seed', 'Opening stock — initial material catalogue seed'
FROM numbered
-- movement_key is UNIQUE in studio_inventory_movements; ignore conflicts so a
-- repeated run can never double-post opening stock even if an inventory row
-- was created by an earlier partial run.
ON CONFLICT (movement_key) DO NOTHING;

-- Jelly Beads was created via the Admin UI before the threshold column
-- existed; ensure its variants carry the confirmed threshold of 30.
-- Only fills NULLs — never overwrites an admin-set value, never touches stock.
UPDATE studio_material_variants v
SET low_stock_threshold = 30
FROM studio_materials m
WHERE v.material_id = m.id
  AND m.material_code = 'MAT-JELLY-01'
  AND v.low_stock_threshold IS NULL;

-- ---------------------------------------------------------------------------
-- 6. Verification queries (review output before COMMIT)
-- ---------------------------------------------------------------------------
SELECT 'materials' AS check, count(*) AS total
  FROM studio_materials m JOIN _seed_materials s ON s.code = m.material_code;

SELECT m.material_code, count(v.id) AS variants
  FROM studio_materials m
  JOIN studio_material_variants v ON v.material_id = m.id
 WHERE m.material_code LIKE 'MAT-%'
 GROUP BY m.material_code ORDER BY m.material_code;

SELECT count(*) AS total_variants
  FROM studio_material_variants v
  JOIN _seed_variants s ON s.sku = v.variant_sku;

SELECT COALESCE(sum(i.on_hand_quantity),0) AS total_opening_stock
  FROM studio_variant_inventory i
  JOIN studio_material_variants v ON v.id = i.variant_id
  JOIN _seed_variants s ON s.sku = v.variant_sku;

SELECT v.variant_sku, i.on_hand_quantity, i.reserved_quantity
  FROM studio_variant_inventory i
  JOIN studio_material_variants v ON v.id = i.variant_id
  JOIN _seed_variants s ON s.sku = v.variant_sku
 ORDER BY v.variant_sku;

-- ---------------------------------------------------------------------------
-- 7. Conflict guard — ABORT the transaction when an existing material code or
--    variant SKU already holds different data. ON CONFLICT DO NOTHING would
--    otherwise silently keep stale records; mismatches must be resolved by an
--    admin before re-running.
-- ---------------------------------------------------------------------------
DO $$
DECLARE conflicts int;
BEGIN
  SELECT count(*) INTO conflicts
    FROM studio_materials m
    JOIN _seed_materials s ON s.code = m.material_code
   WHERE m.material_name <> s.name
      OR m.base_selling_rate <> s.rate
      OR m.material_type_id <> (SELECT id FROM studio_material_types WHERE type_code = s.type_code)
      OR m.base_unit_id <> (SELECT id FROM studio_measurement_units WHERE unit_code = s.unit_code)
      OR m.is_active IS DISTINCT FROM true;
  IF conflicts > 0 THEN
    RAISE EXCEPTION 'Seed aborted: % existing material(s) conflict with seed data (same code, different name/rate/type/unit/active). Resolve manually, then re-run.', conflicts;
  END IF;
END $$;

DO $$
DECLARE conflicts int;
BEGIN
  SELECT count(*) INTO conflicts
    FROM studio_material_variants v
    JOIN _seed_variants s ON s.sku = v.variant_sku
   WHERE v.variant_name <> s.name
      OR v.selling_rate_modifier <> s.rate_mod
      OR v.variant_attributes <> s.attrs
      OR v.is_active IS DISTINCT FROM true;
  IF conflicts > 0 THEN
    RAISE EXCEPTION 'Seed aborted: % existing variant(s) conflict with seed data (same SKU, different name/rate/attributes/active). Resolve manually, then re-run.', conflicts;
  END IF;
END $$;

-- Stock mismatches: existing on-hand differs from seed opening stock.
-- Informational only — existing balances are intentionally preserved.
SELECT 'stock_mismatch' AS check, v.variant_sku, i.on_hand_quantity AS existing_on_hand, s.stock AS seed_opening_stock
  FROM studio_variant_inventory i
  JOIN studio_material_variants v ON v.id = i.variant_id
  JOIN _seed_variants s ON s.sku = v.variant_sku
 WHERE i.on_hand_quantity <> s.stock;

-- Duplicate-SKU sanity check (must return 0 rows).
SELECT 'duplicate_skus' AS check, variant_sku, count(*)
  FROM studio_material_variants GROUP BY variant_sku HAVING count(*) > 1;

-- Butterfly Design 2 must exist ONLY under Butterfly Charms (0 rows expected
-- for Other Small Charms).
SELECT 'butterfly_d2_leak' AS check, v.variant_sku
  FROM studio_material_variants v
  JOIN studio_materials m ON m.id = v.material_id
 WHERE v.variant_attributes->>'design' = 'Butterfly D2'
   AND m.material_code <> 'MAT-CHARM-BUTTERFLY-01';

COMMIT;
