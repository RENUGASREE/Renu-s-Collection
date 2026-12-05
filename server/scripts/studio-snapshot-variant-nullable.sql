-- ============================================================================
-- Studio V2 fix: allow NULL variant_id on order snapshot materials
-- ============================================================================
-- Seller-assortment components have no single variant (variant chosen at
-- fulfillment). studio_order_snapshot_materials.variant_id was NOT NULL, so
-- any order containing an assortment line failed with 23502 during checkout.
--
-- APPLIED to staging (nazwamqrniywcnnhhhcf) on 2026-12-04 during Phase 5 e2e.
-- MUST be applied to production before assortment orders can complete there.
-- The assortment detail is preserved in variant_snapshot.eligibleVariants.
-- ============================================================================

ALTER TABLE studio_order_snapshot_materials
  ALTER COLUMN variant_id DROP NOT NULL;
