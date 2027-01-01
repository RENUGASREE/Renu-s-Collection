import crypto from "crypto";
import { Readable } from "stream";
import { PostgresDatabase } from "../db/postgres.js";
import { SupabaseStorageAdapter } from "../db/supabase-storage.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { detectImageFormat } from "../middleware/upload.js";
import { optimizeImageBuffer } from "./image-optimizer.service.js";
import { PostgresOrderRepository } from "../repositories/postgres-order.repository.js";
import { sendEmail } from "../utils/email.js";
import type { IOrderRecord, IOrderReturnRequestRecord } from "../types/database.types.js";

function mapRow(row: any): IOrderReturnRequestRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    userId: row.user_id,
    reason: row.reason,
    imageUrls: Array.isArray(row.image_urls) ? row.image_urls : [],
    status: row.status,
    adminNote: row.admin_note ?? null,
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Batch-fetches return requests for a list of order IDs.
 * Gracefully returns an empty map when PostgreSQL is uninitialized (e.g. offline tests).
 */
export async function getReturnRequestsByOrderIds(
  orderIds: string[]
): Promise<Map<string, IOrderReturnRequestRecord>> {
  const map = new Map<string, IOrderReturnRequestRecord>();
  if (!orderIds.length || !PostgresDatabase.isInitialized()) return map;
  try {
    const res = await PostgresDatabase.query(
      `SELECT * FROM order_return_requests WHERE order_id = ANY($1::varchar[])`,
      [orderIds]
    );
    for (const row of res.rows) {
      map.set(row.order_id, mapRow(row));
    }
  } catch (err: any) {
    console.warn("[return-requests] Failed to fetch return requests:", err?.message);
  }
  return map;
}

/**
 * Validates and uploads damaged-product proof photos to Supabase Storage.
 */
export async function uploadReturnDamageImages(
  orderId: string,
  files: Express.Multer.File[]
): Promise<string[]> {
  if (!files || files.length === 0) {
    throw new AppError("Please upload at least one image showing the damaged product.", 400);
  }
  if (files.length > 5) {
    throw new AppError("You can upload up to 5 images per return request.", 400);
  }

  const verifiedFiles: Array<{ file: Express.Multer.File; format: "image/jpeg" | "image/png" | "image/webp" }> = [];
  for (const file of files) {
    const format = detectImageFormat(file.buffer);
    if (!format) {
      throw new AppError(
        `File "${file.originalname}" is not a valid JPEG, PNG, or WebP image.`,
        400
      );
    }
    verifiedFiles.push({ file, format });
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError("Image storage is not configured on this server.", 503);
  }

  const adapter = new SupabaseStorageAdapter();
  const bucket = env.SUPABASE_STORAGE_BUCKET || "product-images";

  const urls: string[] = [];
  for (const { file, format } of verifiedFiles) {
    const optimized = await optimizeImageBuffer(file.buffer, format, "product");
    const destinationPath = `returns/${orderId}/${crypto.randomUUID()}.webp`;
    const stream = Readable.from(optimized.buffer);
    const result = await adapter.uploadStream(bucket, destinationPath, stream, optimized.contentType);
    urls.push(result.publicUrl);
  }

  return urls;
}

/**
 * Customer submits a damaged-product return request after order delivery.
 */
export async function submitReturnRequest(
  userId: string,
  orderId: string,
  input: { reason: string; imageUrls: string[] }
): Promise<IOrderReturnRequestRecord> {
  const orderRepo = new PostgresOrderRepository();
  const order = await orderRepo.findById(orderId);
  if (!order || order.userId !== userId) {
    throw new AppError("Order not found", 404);
  }
  if (order.status !== "delivered") {
    throw new AppError("Returns can only be requested after the order has been delivered.", 400);
  }

  const reason = (input.reason || "").trim();
  if (reason.length < 5) {
    throw new AppError("Please provide a clear reason describing the damage (at least 5 characters).", 400);
  }
  if (!Array.isArray(input.imageUrls) || input.imageUrls.length === 0) {
    throw new AppError("Please upload at least one image showing the damaged product.", 400);
  }

  const existing = await PostgresDatabase.query(
    `SELECT id FROM order_return_requests WHERE order_id = $1 LIMIT 1`,
    [orderId]
  );
  if (existing.rows.length > 0) {
    throw new AppError("A return request has already been submitted for this order.", 409);
  }

  const insertRes = await PostgresDatabase.query(
    `INSERT INTO order_return_requests (order_id, user_id, reason, image_urls, status)
     VALUES ($1, $2, $3, $4::jsonb, 'pending')
     RETURNING *`,
    [orderId, userId, reason, JSON.stringify(input.imageUrls)]
  );

  await orderRepo.appendStatusHistory(order.id, {
    status: "delivered",
    note: "Return requested (Damaged product)",
    changedAt: new Date(),
    changedBy: userId,
  });

  if (process.env.NODE_ENV !== "test") {
    const adminEmail = (env.CONTACT_NOTIFICATION_EMAIL || "renuscollection05@gmail.com").trim();
    const subject = `Return Request: Order ${order.orderNumber} (Damaged Item)`;
    const text = `A customer requested a return for delivered order ${order.orderNumber}.\n\nReason: ${reason}\nPhotos: ${input.imageUrls.join(", ")}\n\nReview in Admin Orders.`;
    void sendEmail({ to: adminEmail, subject, text }).catch((err) =>
      console.error("[return-requests] Failed to notify admin:", err?.message)
    );
  }

  return mapRow(insertRes.rows[0]);
}

/**
 * Admin approves or rejects a pending damaged-product return request.
 */
export async function reviewReturnRequest(
  orderId: string,
  adminId: string | undefined,
  input: { decision: "approved" | "rejected"; adminNote?: string }
): Promise<{ order: IOrderRecord; returnRequest: IOrderReturnRequestRecord }> {
  const orderRepo = new PostgresOrderRepository();
  const order = await orderRepo.findById(orderId);
  if (!order) {
    throw new AppError("Order not found", 404);
  }

  const existingRes = await PostgresDatabase.query(
    `SELECT * FROM order_return_requests WHERE order_id = $1 LIMIT 1`,
    [orderId]
  );
  if (existingRes.rows.length === 0) {
    throw new AppError("No return request found for this order.", 404);
  }

  const current = mapRow(existingRes.rows[0]);
  if (current.status !== "pending") {
    throw new AppError(`This return request has already been ${current.status}.`, 400);
  }

  const adminNote = (input.adminNote || "").trim() || null;

  const updatedReqRes = await PostgresDatabase.query(
    `UPDATE order_return_requests
     SET status = $1,
         admin_note = $2,
         reviewed_by = $3,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [input.decision, adminNote, adminId || null, current.id]
  );

  let updatedOrder = order;
  if (input.decision === "approved") {
    updatedOrder = (await orderRepo.updateById(order.id, { status: "returned" })) || order;
    await orderRepo.appendStatusHistory(order.id, {
      status: "returned",
      note: adminNote || "Return approved by admin (damaged product)",
      changedAt: new Date(),
      changedBy: adminId,
    });
  } else {
    await orderRepo.appendStatusHistory(order.id, {
      status: order.status,
      note: adminNote ? `Return request declined: ${adminNote}` : "Return request declined by admin",
      changedAt: new Date(),
      changedBy: adminId,
    });
  }

  const refreshed = (await orderRepo.findById(order.id)) || updatedOrder;
  const returnRequest = mapRow(updatedReqRes.rows[0]);
  refreshed.returnRequest = returnRequest;

  return { order: refreshed, returnRequest };
}
