import { env } from "../config/env.js";
import { sendEmail } from "../utils/email.js";
import { IOrderRecord } from "../types/database.types.js";
import {
  getEmailNotificationRepository,
  PostgresEmailNotificationRepository,
} from "../repositories/postgres-email-notification.repository.js";

/**
 * Order lifecycle email notifications.
 *
 * Guarantees:
 *  - At-most-once logical delivery per (order, event) via the
 *    email_notifications unique key + atomic claim — webhook retries and
 *    browser-verification/webhook races cannot double-send.
 *  - Email failure NEVER propagates to order/payment/refund flows — every
 *    public function swallows errors after recording them.
 *  - Failed deliveries are retried by the scheduler sweep with the exact
 *    rendered payload stored at claim time.
 */

export type OrderEmailEvent =
  | "order_confirmation"
  | "payment_received"
  | "order_shipped"
  | "refund_processed"
  | "admin_new_order";

type SendEmailFn = typeof sendEmail;

interface DispatchResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------
// HTML escaping + shared layout
// ---------------------------------------------------------------------------

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const OFFICIAL_SITE_URL = "https://renuscollections.com";

function siteUrl(): string {
  const base = (env.FRONTEND_URL || "").replace(/\/+$/, "");
  if (!base || base.includes("renu-s-collection-6lui.onrender.com")) {
    return OFFICIAL_SITE_URL;
  }
  return base;
}

function baseLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#FBF7F4;font-family:Arial,Helvetica,sans-serif;color:#3E2F2A;">
  <div style="max-width:600px;margin:0 auto;padding:24px 16px;">
    <div style="background:#3E2F2A;border-radius:12px 12px 0 0;padding:20px 24px;text-align:center;">
      <span style="color:#F6EFEA;font-size:20px;font-weight:bold;letter-spacing:1px;">Renu's Collections</span>
    </div>
    <div style="background:#ffffff;border:1px solid #E6D8D0;border-top:none;border-radius:0 0 12px 12px;padding:24px;">
      ${bodyHtml}
    </div>
    <p style="text-align:center;font-size:12px;color:#756861;margin-top:16px;">
      Questions? Reply to this email or visit <a href="${esc(siteUrl())}" style="color:#B66F72;">${esc(siteUrl().replace(/^https?:\/\//, ""))}</a><br>
      &copy; ${new Date().getFullYear()} Renu's Collections. All rights reserved.
    </p>
  </div>
</body></html>`;
}

function orderItemsRows(order: IOrderRecord): string {
  const items = order.items ?? [];
  return items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #F1E6DF;font-size:14px;">${esc(i.name)}${i.quantity > 1 ? ` &times; ${i.quantity}` : ""}</td>
        <td style="padding:8px 0;border-bottom:1px solid #F1E6DF;font-size:14px;text-align:right;white-space:nowrap;">${inr(i.subtotal)}</td>
      </tr>`
    )
    .join("");
}

function orderTotalsRows(order: IOrderRecord): string {
  const rows: Array<[string, number]> = [
    ["Subtotal", order.subtotal],
    ["Discount", -(order.discount || 0)],
    ["Tax", order.tax || 0],
    ["Shipping", order.shipping || 0],
  ];
  return rows
    .map(
      ([label, val]) => `<tr>
        <td style="padding:4px 0;font-size:13px;color:#756861;">${label}</td>
        <td style="padding:4px 0;font-size:13px;text-align:right;color:#756861;">${inr(val)}</td>
      </tr>`
    )
    .join("") + `<tr>
        <td style="padding:8px 0 0;font-size:15px;font-weight:bold;border-top:2px solid #E6D8D0;">Total</td>
        <td style="padding:8px 0 0;font-size:15px;font-weight:bold;text-align:right;border-top:2px solid #E6D8D0;">${inr(order.total)}</td>
      </tr>`;
}

function customerName(order: IOrderRecord): string {
  const addr = order.shippingAddress as any;
  return addr?.fullName || addr?.name || "Customer";
}

function addressBlock(order: IOrderRecord): string {
  const a = order.shippingAddress as any;
  if (!a) return "";
  const lines = [a.line1, a.line2, a.city, a.state, a.postalCode || a.pincode, a.country]
    .filter(Boolean)
    .map(esc);
  return `<p style="font-size:13px;color:#756861;margin:16px 0 4px;">Deliver to:</p>
    <p style="font-size:14px;margin:0;line-height:1.6;">${lines.join("<br>")}</p>`;
}

// ---------------------------------------------------------------------------
// Templates per event
// ---------------------------------------------------------------------------

function adminRecipient(): string {
  return (env.CONTACT_NOTIFICATION_EMAIL || "renuscollection05@gmail.com").trim();
}

function formatItemDetailsText(item: IOrderRecord["items"][number]): string {
  const parts: string[] = [];
  if (item.sku) parts.push(`SKU: ${item.sku}`);
  if (item.itemType === "custom_design") parts.push("Studio Custom Design");
  if (item.customization && typeof item.customization === "object") {
    const entries = Object.entries(item.customization)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
    if (entries.length) parts.push(`Customization (${entries.join(", ")})`);
  }
  if (item.studioDesign && typeof item.studioDesign === "object") {
    const sd = item.studioDesign as any;
    const sdParts: string[] = [];
    if (sd.designName || sd.baseDesignName) sdParts.push(`Design: ${sd.designName || sd.baseDesignName}`);
    if (sd.wristSize) sdParts.push(`Wrist Size: ${sd.wristSize}`);
    if (sd.finish) sdParts.push(`Finish: ${sd.finish}`);
    if (sd.closureOption) sdParts.push(`Closure: ${sd.closureOption}`);
    if (Array.isArray(sd.slots) && sd.slots.length > 0) sdParts.push(`${sd.slots.length} placed components`);
    if (sdParts.length) parts.push(sdParts.join(", "));
  }
  return parts.join(" | ");
}

function adminOrderItemsRows(order: IOrderRecord): string {
  const items = order.items ?? [];
  return items
    .map((i) => {
      const details = formatItemDetailsText(i);
      return `<tr>
        <td style="padding:10px 6px 10px 0;border-bottom:1px solid #F1E6DF;font-size:14px;vertical-align:top;">
          <div style="font-weight:600;color:#342824;">${esc(i.name)}</div>
          ${details ? `<div style="font-size:12px;color:#756861;margin-top:2px;">${esc(details)}</div>` : ""}
        </td>
        <td style="padding:10px 6px;border-bottom:1px solid #F1E6DF;font-size:13px;text-align:center;vertical-align:top;white-space:nowrap;">${i.quantity} &times; ${inr(i.unitPrice)}</td>
        <td style="padding:10px 0 10px 6px;border-bottom:1px solid #F1E6DF;font-size:14px;font-weight:600;text-align:right;vertical-align:top;white-space:nowrap;">${inr(i.subtotal)}</td>
      </tr>`;
    })
    .join("");
}

function adminAddressBlock(order: IOrderRecord): string {
  const a = order.shippingAddress as any;
  if (!a) return `<p style="font-size:13px;color:#756861;margin:0;">No shipping address provided.</p>`;
  const lines = [
    a.fullName || a.name,
    a.line1,
    a.line2,
    [a.city, a.state, a.postalCode || a.pincode].filter(Boolean).join(", "),
    a.country,
    a.phone ? `Phone: ${a.phone}` : null,
  ]
    .filter(Boolean)
    .map(esc);
  return `<p style="font-size:14px;margin:0;line-height:1.6;">${lines.join("<br>")}</p>`;
}

function buildContent(order: IOrderRecord, eventType: OrderEmailEvent): { subject: string; text: string; html: string } {
  const name = customerName(order);
  const num = order.orderNumber;
  const itemsText = (order.items ?? [])
    .map((i) => `- ${i.name}${i.quantity > 1 ? ` x${i.quantity}` : ""} — ${inr(i.subtotal)}`)
    .join("\n");
  const totalsText = `Subtotal: ${inr(order.subtotal)}\nDiscount: ${inr(-(order.discount || 0))}\nTax: ${inr(order.tax || 0)}\nShipping: ${inr(order.shipping || 0)}\nTotal: ${inr(order.total)}`;

  switch (eventType) {
    case "order_confirmation": {
      const isCod = order.paymentMethod === "cod";
      const subject = `Order ${num} ${isCod ? "confirmed" : "received"} — Renu's Collections`;
      const intro = isCod
        ? `Dear ${esc(name)}, your order <strong>${esc(num)}</strong> is confirmed. Please keep the total of <strong>${inr(order.total)}</strong> ready — pay by cash or UPI on delivery.`
        : `Dear ${esc(name)}, we've received your order <strong>${esc(num)}</strong>. Complete your payment to confirm it — your items are reserved for a short time.`;
      const textIntro = isCod
        ? `Dear ${name},\n\nYour order ${num} is confirmed. Pay ${inr(order.total)} on delivery (cash or UPI).`
        : `Dear ${name},\n\nWe've received your order ${num}. Please complete payment to confirm it.`;
      const orderUrl = `${siteUrl()}/orders/${encodeURIComponent(order.id)}`;
      return {
        subject,
        text: `${textIntro}\n\nItems:\n${itemsText}\n\n${totalsText}\n\nView your order: ${orderUrl}`,
        html: baseLayout(subject, `
          <h2 style="margin:0 0 8px;font-size:20px;">Thank you, ${esc(name)}!</h2>
          <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">${intro}</p>
          <table style="width:100%;border-collapse:collapse;">${orderItemsRows(order)}${orderTotalsRows(order)}</table>
          ${addressBlock(order)}
          <p style="margin-top:20px;"><a href="${esc(orderUrl)}" style="display:inline-block;background:#B66F72;color:#fff;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:14px;">View your order</a></p>`),
      };
    }
    case "payment_received": {
      const subject = `Order ${num} confirmed & payment received — Renu's Collections`;
      const orderUrl = `${siteUrl()}/orders/${encodeURIComponent(order.id)}`;
      return {
        subject,
        text: `Dear ${name},\n\nPayment of ${inr(order.total)} for order ${num} was received successfully. Your order is confirmed and we'll start preparing it.\n\nItems:\n${itemsText}\n\nView your order: ${orderUrl}`,
        html: baseLayout(subject, `
          <h2 style="margin:0 0 8px;font-size:20px;">Payment successful — Order confirmed!</h2>
          <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">Dear ${esc(name)}, we received <strong>${inr(order.total)}</strong> for order <strong>${esc(num)}</strong>. Your order is now confirmed and being prepared.</p>
          <table style="width:100%;border-collapse:collapse;">${orderItemsRows(order)}${orderTotalsRows(order)}</table>
          ${addressBlock(order)}
          <p style="margin-top:20px;"><a href="${esc(orderUrl)}" style="display:inline-block;background:#B66F72;color:#fff;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:14px;">View your order</a></p>`),
      };
    }
    case "order_shipped": {
      const tracking = order.trackingNumber;
      const subject = `Order ${num} has shipped — Renu's Collections`;
      return {
        subject,
        text: `Dear ${name},\n\nGreat news — your order ${num} has been shipped.${tracking ? ` Tracking number: ${tracking}.` : ""}\n\nItems:\n${itemsText}\n\n${siteUrl()}`,
        html: baseLayout(subject, `
          <h2 style="margin:0 0 8px;font-size:20px;">Your order is on its way</h2>
          <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">Dear ${esc(name)}, order <strong>${esc(num)}</strong> has been shipped.${tracking ? ` Track it with <strong>${esc(tracking)}</strong>.` : ""}</p>
          <table style="width:100%;border-collapse:collapse;">${orderItemsRows(order)}</table>
          ${addressBlock(order)}`),
      };
    }
    case "refund_processed": {
      const subject = `Refund processed for order ${num} — Renu's Collections`;
      return {
        subject,
        text: `Dear ${name},\n\nA refund has been processed for order ${num}. The amount will be credited to your original payment method within 5-7 business days.\n\n${siteUrl()}`,
        html: baseLayout(subject, `
          <h2 style="margin:0 0 8px;font-size:20px;">Refund processed</h2>
          <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">Dear ${esc(name)}, a refund for order <strong>${esc(num)}</strong> has been processed. It will be credited to your original payment method within <strong>5-7 business days</strong>.</p>
          <table style="width:100%;border-collapse:collapse;">${orderTotalsRows(order)}</table>`),
      };
    }
    case "admin_new_order": {
      const subject = `New Order ${num} (${inr(order.total)}) — ${name}`;
      const placedAt = new Date(order.createdAt || Date.now()).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      });
      const phone = order.phone || (order.shippingAddress as any)?.phone || "—";
      const addr = order.shippingAddress as any;
      const addrText = addr
        ? [addr.fullName || addr.name, addr.line1, addr.line2, addr.city, addr.state, addr.postalCode || addr.pincode, addr.country]
            .filter(Boolean)
            .join(", ")
        : "—";
      const detailedItemsText = (order.items ?? [])
        .map((i) => {
          const d = formatItemDetailsText(i);
          return `- ${i.name} | Qty: ${i.quantity} x ${inr(i.unitPrice)} = ${inr(i.subtotal)}${d ? ` (${d})` : ""}`;
        })
        .join("\n");
      const adminOrdersUrl = `${siteUrl()}/admin/orders`;
      return {
        subject,
        text: `New Order Received: ${num}\nPlaced At: ${placedAt}\nStatus: ${order.status}\nPayment: ${(order.paymentMethod || "").toUpperCase()} (${order.paymentStatus})\n${order.couponCode ? `Coupon: ${order.couponCode}\n` : ""}\nCustomer:\nName: ${name}\nEmail: ${order.email || "—"}\nPhone: ${phone}\nShipping Address: ${addrText}\n${order.notes ? `Notes: ${order.notes}\n` : ""}\nItems:\n${detailedItemsText}\n\n${totalsText}\n\nManage order: ${adminOrdersUrl}`,
        html: baseLayout(subject, `
          <h2 style="margin:0 0 8px;font-size:20px;">New Order Placed: ${esc(num)}</h2>
          <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">A new order has been placed on Renu's Collections.</p>
          <table style="width:100%;border-collapse:collapse;margin-bottom:16px;background:#FBF7F3;border-radius:8px;">
            <tr><td style="padding:6px 12px;font-size:13px;color:#756861;">Order Number</td><td style="padding:6px 12px;font-size:13px;font-weight:600;text-align:right;">${esc(num)}</td></tr>
            <tr><td style="padding:6px 12px;font-size:13px;color:#756861;">Placed At</td><td style="padding:6px 12px;font-size:13px;text-align:right;">${esc(placedAt)}</td></tr>
            <tr><td style="padding:6px 12px;font-size:13px;color:#756861;">Order Status</td><td style="padding:6px 12px;font-size:13px;text-align:right;text-transform:capitalize;">${esc(order.status)}</td></tr>
            <tr><td style="padding:6px 12px;font-size:13px;color:#756861;">Payment</td><td style="padding:6px 12px;font-size:13px;text-align:right;">${esc((order.paymentMethod || "").toUpperCase())} (${esc(order.paymentStatus)})</td></tr>
            ${order.couponCode ? `<tr><td style="padding:6px 12px;font-size:13px;color:#756861;">Coupon</td><td style="padding:6px 12px;font-size:13px;text-align:right;">${esc(order.couponCode)}</td></tr>` : ""}
          </table>
          <h3 style="margin:0 0 8px;font-size:15px;color:#342824;">Customer &amp; Shipping</h3>
          <p style="font-size:14px;margin:0 0 6px;line-height:1.5;">
            <strong>${esc(name)}</strong><br>
            Email: ${esc(order.email || "—")}<br>
            Phone: ${esc(phone)}
          </p>
          ${adminAddressBlock(order)}
          ${order.notes ? `<p style="font-size:13px;color:#756861;margin:10px 0 0;"><strong>Customer Notes:</strong> ${esc(order.notes)}</p>` : ""}
          <h3 style="margin:18px 0 8px;font-size:15px;color:#342824;">Order Items</h3>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr>
                <th style="text-align:left;padding:6px 6px 6px 0;border-bottom:2px solid #E6D8D0;font-size:12px;color:#756861;">Item</th>
                <th style="text-align:center;padding:6px;border-bottom:2px solid #E6D8D0;font-size:12px;color:#756861;">Qty &times; Price</th>
                <th style="text-align:right;padding:6px 0 6px 6px;border-bottom:2px solid #E6D8D0;font-size:12px;color:#756861;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${adminOrderItemsRows(order)}
            </tbody>
          </table>
          <table style="width:100%;border-collapse:collapse;margin-top:8px;">
            ${orderTotalsRows(order)}
          </table>
          <p style="margin-top:20px;"><a href="${esc(adminOrdersUrl)}" style="display:inline-block;background:#B66F72;color:#fff;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:14px;">Open Admin Orders</a></p>`),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Core dispatch — claim -> send -> record. Never throws.
// ---------------------------------------------------------------------------

export async function dispatchOrderEmail(
  order: IOrderRecord,
  eventType: OrderEmailEvent,
  deps?: {
    repo?: Pick<PostgresEmailNotificationRepository, "claim" | "markSent" | "markFailed">;
    send?: SendEmailFn;
  }
): Promise<DispatchResult> {
  const repo = deps?.repo ?? getEmailNotificationRepository();
  const send = deps?.send ?? sendEmail;

  // Suppress live email sends only during automated Jest/unit test runs unless a mock sender is provided.
  if (process.env.NODE_ENV === "test" && !deps?.send) {
    return { sent: false, skipped: true };
  }

  const recipient =
    eventType === "admin_new_order"
      ? adminRecipient()
      : (order.email || "").trim();
  if (!recipient) {
    console.warn(`[email] ${eventType} for order ${order.orderNumber}: no recipient, skipped`);
    return { sent: false, skipped: true };
  }

  const { subject, text, html } = buildContent(order, eventType);

  let claim: { id: string; attempts: number } | null = null;
  try {
    claim = await repo.claim({
      entityType: "order",
      entityId: order.id,
      eventType,
      recipient,
      subject,
      payload: { subject, text, html },
    });
  } catch (err: any) {
    // Cannot record -> cannot guarantee dedupe. Skip sending rather than risk
    // duplicates; the caller flow is never affected.
    console.error(`[email] ${eventType} claim failed for order ${order.orderNumber}:`, err?.message);
    return { sent: false, error: err?.message };
  }

  if (!claim) {
    return { sent: false, skipped: true }; // already sent or in-flight
  }

  try {
    const result = await send({ to: recipient, subject, text, html });
    if (result.delivered) {
      await repo.markSent(claim.id, result.providerMessageId).catch((e) =>
        console.warn(`[email] markSent failed for ${eventType}/${order.orderNumber}:`, e?.message)
      );
      console.log(`[email] ${eventType} sent for order ${order.orderNumber} -> ${recipient}`);
      return { sent: true };
    }
    const errMsg = result.configured
      ? (result.error ?? "provider returned not-delivered")
      : "email service not configured";
    await repo.markFailed(claim.id, errMsg).catch(() => {});
    console.error(`[email] ${eventType} NOT delivered for order ${order.orderNumber}: ${errMsg}`);
    return { sent: false, error: errMsg };
  } catch (err: any) {
    const msg = err?.message || String(err);
    await repo.markFailed(claim.id, msg).catch(() => {});
    console.error(`[email] ${eventType} send threw for order ${order.orderNumber}:`, msg);
    return { sent: false, error: msg };
  }
}

// ---------------------------------------------------------------------------
// Public event helpers — safe to call fire-and-forget from any flow.
// ---------------------------------------------------------------------------

export function notifyOrderConfirmation(order: IOrderRecord): void {
  void dispatchOrderEmail(order, "order_confirmation").catch((e) =>
    console.error("[email] order_confirmation dispatch error:", e?.message)
  );
}

export function notifyPaymentReceived(order: IOrderRecord): void {
  void dispatchOrderEmail(order, "payment_received").catch((e) =>
    console.error("[email] payment_received dispatch error:", e?.message)
  );
}

export function notifyOrderShipped(order: IOrderRecord): void {
  void dispatchOrderEmail(order, "order_shipped").catch((e) =>
    console.error("[email] order_shipped dispatch error:", e?.message)
  );
}

export function notifyRefundProcessed(order: IOrderRecord): void {
  void dispatchOrderEmail(order, "refund_processed").catch((e) =>
    console.error("[email] refund_processed dispatch error:", e?.message)
  );
}

export function notifyAdminNewOrder(order: IOrderRecord): void {
  void dispatchOrderEmail(order, "admin_new_order").catch((e) =>
    console.error("[email] admin_new_order dispatch error:", e?.message)
  );
}

// ---------------------------------------------------------------------------
// Retry sweep — resend failed/stale notifications with stored payloads.
// ---------------------------------------------------------------------------

const MAX_NOTIFICATION_ATTEMPTS = 5;

export async function retryFailedEmailNotifications(
  limit = 25,
  deps?: {
    repo?: PostgresEmailNotificationRepository;
    send?: SendEmailFn;
  }
): Promise<{ processed: number; sent: number; failed: number }> {
  const repo = deps?.repo ?? getEmailNotificationRepository();
  const send = deps?.send ?? sendEmail;

  const rows = await repo.findRetryable(limit);
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    if (row.attempts >= MAX_NOTIFICATION_ATTEMPTS) {
      // Terminal state — stops the sweep from re-picking this row forever.
      await repo.markStatus(row.id, "skipped", `max attempts (${MAX_NOTIFICATION_ATTEMPTS}) exceeded`).catch(() => {});
      failed++;
      continue;
    }
    const payload = row.payload ?? {};
    if (!payload.subject || !payload.text) {
      await repo.markStatus(row.id, "skipped", "missing stored payload").catch(() => {});
      failed++;
      continue;
    }
    // Re-claim atomically so concurrent sweeps/instances can't double-send.
    const claim = await repo
      .claim({
        entityType: row.entityType as "order" | "user",
        entityId: row.entityId,
        eventType: row.eventType,
        recipient: row.recipient,
        subject: payload.subject,
        payload: { subject: payload.subject, text: payload.text, html: payload.html ?? payload.text },
      })
      .catch(() => null);
    if (!claim) continue; // someone else owns it now

    try {
      const result = await send({
        to: row.recipient,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });
      if (result.delivered) {
        await repo.markSent(claim.id, result.providerMessageId).catch(() => {});
        sent++;
      } else {
        await repo.markFailed(claim.id, result.error ?? "not delivered").catch(() => {});
        failed++;
      }
    } catch (err: any) {
      await repo.markFailed(claim.id, err?.message || String(err)).catch(() => {});
      failed++;
    }
  }

  return { processed: rows.length, sent, failed };
}

let retryTimer: NodeJS.Timeout | null = null;

export function startEmailNotificationScheduler(intervalMs = 10 * 60 * 1000): void {
  if (retryTimer) return;
  const run = async () => {
    try {
      const res = await retryFailedEmailNotifications();
      if (res.processed > 0) {
        console.log(`[email-sweep] retried ${res.processed}: ${res.sent} sent, ${res.failed} failed`);
      }
    } catch (err: any) {
      console.warn("[email-sweep] failed:", err?.message);
    }
  };
  retryTimer = setInterval(run, intervalMs);
  retryTimer.unref?.();
  void run();
}
