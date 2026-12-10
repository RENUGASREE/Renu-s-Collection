import { IDbClient } from "../types/database.types.js";
import { PostgresDatabase } from "../db/postgres.js";

export type EmailNotificationStatus =
  | "pending"
  | "sending"
  | "sent"
  | "failed"
  | "skipped";

export interface IEmailNotificationRow {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  recipient: string;
  subject: string;
  status: EmailNotificationStatus;
  attempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  payload: { subject?: string; text?: string; html?: string };
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IClaimNotificationInput {
  entityType: "order" | "user";
  entityId: string;
  eventType: string;
  recipient: string;
  subject: string;
  payload: { subject: string; text: string; html: string };
}

/**
 * Atomic claim semantics:
 *  - First caller INSERTs the row and wins the right to send.
 *  - Concurrent/subsequent callers hit ON CONFLICT DO UPDATE, which locks the
 *    row; the WHERE clause only re-claims rows that are retryable
 *    ('pending'/'failed', or 'sending' stale > 10 min = crashed sender).
 *    'sent' and fresh 'sending' rows return nothing -> caller must skip,
 *    which is what makes webhook retries / double verification safe.
 */
const STALE_SENDING_MINUTES = 10;

export class PostgresEmailNotificationRepository {
  private client: IDbClient;

  constructor(client?: IDbClient) {
    this.client = client || PostgresDatabase.getPool();
  }

  /**
   * Attempts to claim the logical notification (entity, event). Returns the
   * row id when the caller owns the send, or null when it was already sent /
   * is being sent by someone else.
   */
  async claim(input: IClaimNotificationInput): Promise<{ id: string; attempts: number } | null> {
    const result = await this.client.query<{ id: string; attempts: number }>(
      `INSERT INTO email_notifications
         (entity_type, entity_id, event_type, recipient, subject, status, attempts, payload)
       VALUES ($1, $2, $3, $4, $5, 'sending', 1, $6::jsonb)
       ON CONFLICT (entity_type, entity_id, event_type) DO UPDATE
         SET status = 'sending',
             attempts = email_notifications.attempts + 1,
             recipient = EXCLUDED.recipient,
             subject = EXCLUDED.subject,
             payload = EXCLUDED.payload,
             updated_at = NOW()
         WHERE email_notifications.status IN ('pending', 'failed')
            OR (email_notifications.status = 'sending'
                AND email_notifications.updated_at < NOW() - ($7 || ' minutes')::interval)
       RETURNING id, attempts`,
      [
        input.entityType,
        input.entityId,
        input.eventType,
        input.recipient,
        input.subject,
        JSON.stringify(input.payload),
        String(STALE_SENDING_MINUTES),
      ]
    );
    const row = result.rows?.[0];
    return row ? { id: row.id, attempts: row.attempts } : null;
  }

  async markSent(id: string, providerMessageId?: string | null): Promise<void> {
    await this.client.query(
      `UPDATE email_notifications
         SET status = 'sent',
             sent_at = NOW(),
             provider_message_id = COALESCE($2, provider_message_id),
             last_error = NULL,
             updated_at = NOW()
       WHERE id = $1`,
      [id, providerMessageId ?? null]
    );
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.client.query(
      `UPDATE email_notifications
         SET status = 'failed',
             last_error = LEFT($2, 2000),
             updated_at = NOW()
       WHERE id = $1`,
      [id, error]
    );
  }

  /** Failed or stale-sending rows eligible for a retry sweep. */
  async findRetryable(limit = 25): Promise<IEmailNotificationRow[]> {
    const result = await this.client.query<any>(
      `SELECT * FROM email_notifications
       WHERE status = 'failed'
          OR (status = 'sending'
              AND updated_at < NOW() - ($2 || ' minutes')::interval)
       ORDER BY updated_at ASC
       LIMIT $1`,
      [limit, String(STALE_SENDING_MINUTES)]
    );
    return (result.rows ?? []).map(mapRow);
  }

  async markStatus(id: string, status: EmailNotificationStatus, error?: string | null): Promise<void> {
    await this.client.query(
      `UPDATE email_notifications
         SET status = $2,
             last_error = COALESCE($3, last_error),
             updated_at = NOW()
       WHERE id = $1`,
      [id, status, error ?? null]
    );
  }
}

function mapRow(r: any): IEmailNotificationRow {
  return {
    id: r.id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    eventType: r.event_type,
    recipient: r.recipient,
    subject: r.subject,
    status: r.status,
    attempts: r.attempts,
    lastError: r.last_error,
    providerMessageId: r.provider_message_id,
    payload: typeof r.payload === "string" ? JSON.parse(r.payload) : (r.payload ?? {}),
    sentAt: r.sent_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

let instance: PostgresEmailNotificationRepository | null = null;
export function getEmailNotificationRepository(): PostgresEmailNotificationRepository {
  if (!instance) instance = new PostgresEmailNotificationRepository();
  return instance;
}
