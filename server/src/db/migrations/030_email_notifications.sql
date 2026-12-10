-- ============================================================================
-- Migration 030: Email Notifications Delivery Log
-- ============================================================================
-- Durable per-event email delivery records for order lifecycle notifications
-- (order confirmation, payment received, shipped, refund). Provides:
--   * dedupe  — UNIQUE(entity_type, entity_id, event_type) guarantees at most
--               one logical notification per event per entity, so webhook
--               retries / double verification can never double-send.
--   * audit   — every attempt, provider error and delivery timestamp is kept.
--   * retry   — failed/stale rows are re-claimable by the retry sweep; the
--               rendered subject/text/html payload is stored so retries send
--               byte-identical content.
--
-- entity_type is 'order' for all order lifecycle emails. 'user' is reserved
-- for future non-order transactional mail (password reset is intentionally
-- NOT logged here — its payload contains a live reset token).

CREATE TABLE IF NOT EXISTS email_notifications (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    entity_type VARCHAR(20) NOT NULL CHECK (entity_type IN ('order', 'user')),
    entity_id VARCHAR(36) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    recipient VARCHAR(255) NOT NULL,
    subject VARCHAR(300) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT,
    provider_message_id VARCHAR(255),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (entity_type, entity_id, event_type)
);

-- Retry sweep scans non-terminal rows.
CREATE INDEX IF NOT EXISTS idx_email_notifications_retry
    ON email_notifications (status, updated_at)
    WHERE status IN ('pending', 'failed', 'sending');

-- Admin/support lookup by order.
CREATE INDEX IF NOT EXISTS idx_email_notifications_entity
    ON email_notifications (entity_type, entity_id, event_type);
