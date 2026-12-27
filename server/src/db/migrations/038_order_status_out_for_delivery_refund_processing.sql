-- ============================================================================
-- Migration 038: Add out_for_delivery and refund_processing to orders.status
-- ============================================================================
-- Aligns backend & admin order statuses with the customer OrderProgressTracker
-- stages (Order Placed -> Processing -> Shipped -> Out for Delivery -> Delivered)
-- and adds intermediate Refund Processing state before Refunded.

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN (
    'pending',
    'processing',
    'shipped',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'refund_processing',
    'refunded'
  ));
