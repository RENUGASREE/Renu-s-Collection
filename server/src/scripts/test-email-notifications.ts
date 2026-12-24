/**
 * Email notification service tests — fully offline.
 *
 * Uses an in-memory fake of PostgresEmailNotificationRepository (same claim /
 * markSent / markFailed / findRetryable / markStatus semantics as the SQL)
 * and a mocked sendEmail. NO real emails are sent and NO database is touched.
 *
 * Run: npx tsx src/scripts/test-email-notifications.ts
 */
import type { OrderEmailEvent } from "../services/order-notification.service.js";
import { IOrderRecord } from "../types/database.types.js";

// Notifications are suppressed in COMMERCE_MODE=test; the suite exercises the
// live path, so force live mode BEFORE the service module (and env) loads.
process.env.COMMERCE_MODE = "live";

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

type Row = {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  recipient: string;
  subject: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  payload: any;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

class FakeRepo {
  rows: Row[] = [];
  private seq = 0;
  private key(e: string, id: string, ev: string): string {
    return `${e}|${id}|${ev}`;
  }

  async claim(input: {
    entityType: "order" | "user";
    entityId: string;
    eventType: string;
    recipient: string;
    subject: string;
    payload: any;
  }) {
    const k = this.key(input.entityType, input.entityId, input.eventType);
    const existing = this.rows.find(
      (r) => this.key(r.entityType, r.entityId, r.eventType) === k
    );
    const staleSending =
      existing?.status === "sending" &&
      Date.now() - existing.updatedAt.getTime() > 10 * 60 * 1000;
    if (existing) {
      if (!["pending", "failed"].includes(existing.status) && !staleSending) {
        return null; // sent or fresh sending -> dedupe
      }
      existing.status = "sending";
      existing.attempts += 1;
      existing.recipient = input.recipient;
      existing.subject = input.subject;
      existing.payload = input.payload;
      existing.updatedAt = new Date();
      return { id: existing.id, attempts: existing.attempts };
    }
    const row: Row = {
      id: `n${++this.seq}`,
      entityType: input.entityType,
      entityId: input.entityId,
      eventType: input.eventType,
      recipient: input.recipient,
      subject: input.subject,
      status: "sending",
      attempts: 1,
      lastError: null,
      providerMessageId: null,
      payload: input.payload,
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.rows.push(row);
    return { id: row.id, attempts: 1 };
  }

  async markSent(id: string, providerMessageId?: string | null) {
    const r = this.rows.find((x) => x.id === id);
    if (r) {
      r.status = "sent";
      r.sentAt = new Date();
      r.providerMessageId = providerMessageId ?? r.providerMessageId;
      r.lastError = null;
      r.updatedAt = new Date();
    }
  }

  async markFailed(id: string, error: string) {
    const r = this.rows.find((x) => x.id === id);
    if (r) {
      r.status = "failed";
      r.lastError = error.slice(0, 2000);
      r.updatedAt = new Date();
    }
  }

  async markStatus(id: string, status: Row["status"], error?: string | null) {
    const r = this.rows.find((x) => x.id === id);
    if (r) {
      r.status = status;
      if (error !== undefined) r.lastError = error;
      r.updatedAt = new Date();
    }
  }

  async findRetryable(limit = 25) {
    return this.rows
      .filter(
        (r) =>
          r.status === "failed" ||
          (r.status === "sending" && Date.now() - r.updatedAt.getTime() > 10 * 60 * 1000)
      )
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }
}

type SendCall = { to: string; subject: string; text?: string; html?: string };

function makeSender(behavior: { failTimes?: number; throwTimes?: number } = {}) {
  const calls: SendCall[] = [];
  let failLeft = behavior.failTimes ?? 0;
  let throwLeft = behavior.throwTimes ?? 0;
  const send = async (opts: SendCall) => {
    calls.push(opts);
    if (throwLeft > 0) {
      throwLeft--;
      throw new Error("simulated provider crash");
    }
    if (failLeft > 0) {
      failLeft--;
      return { delivered: false, configured: true, error: "simulated provider rejection" };
    }
    return { delivered: true, configured: true, providerMessageId: `mid_${calls.length}` };
  };
  return { send: send as any, calls };
}

function makeOrder(overrides: Partial<IOrderRecord> = {}): IOrderRecord {
  return {
    id: "order-1",
    _id: "order-1",
    orderNumber: "RC-1001",
    userId: "user-1",
    status: "pending",
    paymentStatus: "pending",
    subtotal: 1000,
    discount: 0,
    tax: 0,
    shipping: 0,
    total: 1000,
    currency: "INR",
    couponCode: null,
    shippingAddress: { fullName: "Test Customer", line1: "12 MG Road", city: "Chennai", state: "TN", postalCode: "600001", country: "India" },
    billingAddress: null,
    email: "customer@example.com",
    phone: "9999999999",
    notes: null,
    paymentMethod: "razorpay",
    razorpayOrderId: null,
    razorpayPaymentId: null,
    razorpaySignature: null,
    trackingNumber: null,
    invoiceUrl: null,
    statusHistory: [],
    fulfillmentStatus: "pending",
    fulfillmentErrors: [],
    deductedItemIds: [],
    couponProcessed: false,
    cartCleared: false,
    idempotencyKey: null,
    checkoutFingerprint: null,
    studioReservationId: null,
    studioReservationStatus: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [
      { id: "i1", _id: "i1", orderId: "order-1", itemType: "product", productId: "p1", sku: "SKU1", name: "Beaded Bracelet", imageUrl: null, unitPrice: 500, quantity: 2, subtotal: 1000, customization: null, studioDesign: null, createdAt: new Date() },
    ],
    ...overrides,
  } as IOrderRecord;
}

// ---------------------------------------------------------------------------
// Tiny test harness
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;
function assert(cond: boolean, name: string, extra?: string) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function main() {
  const { dispatchOrderEmail, retryFailedEmailNotifications } = await import(
    "../services/order-notification.service.js"
  );
  console.log("\n== Order notification service tests ==\n");

  // 1. Order confirmation sends once
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder();
    const r1 = await dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send });
    assert(r1.sent === true && calls.length === 1, "order_confirmation sends email");
    assert(calls[0].to === "customer@example.com", "recipient is order email");
    assert(calls[0].subject.includes("RC-1001"), "subject contains order number");
    assert(repo.rows[0].status === "sent", "row marked sent");
    assert(repo.rows[0].providerMessageId === "mid_1", "provider message id recorded");
  }

  // 2. Dedupe: same event twice (webhook retry / double verification)
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder();
    await dispatchOrderEmail(order, "payment_received", { repo: repo as any, send });
    const r2 = await dispatchOrderEmail(order, "payment_received", { repo: repo as any, send });
    assert(r2.sent === false && r2.skipped === true, "duplicate payment_received skipped");
    assert(calls.length === 1, "send invoked exactly once across retries");
  }

  // 3. All four events on one order are independent
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder({ status: "shipped", paymentStatus: "paid", trackingNumber: "TRK123" });
    for (const ev of ["order_confirmation", "payment_received", "order_shipped", "refund_processed"] as OrderEmailEvent[]) {
      await dispatchOrderEmail(order, ev, { repo: repo as any, send });
    }
    assert(calls.length === 4, "four distinct events each send once");
    assert(repo.rows.every((r) => r.status === "sent"), "all rows sent");
    const ship = calls.find((c) => c.subject.includes("shipped"));
    assert(!!ship && ship.html!.includes("TRK123"), "shipped email includes tracking number");
    const refund = calls.find((c) => c.subject.includes("Refund"));
    assert(!!refund, "refund email sent");
  }

  // 4. Provider failure -> recorded, no throw, retry sweep resends
  {
    const repo = new FakeRepo();
    const failing = makeSender({ failTimes: 1 });
    const order = makeOrder();
    const r1 = await dispatchOrderEmail(order, "order_shipped", { repo: repo as any, send: failing.send });
    assert(r1.sent === false, "failed send reports not-sent");
    assert(repo.rows[0].status === "failed", "row marked failed");
    assert(!!repo.rows[0].lastError, "error recorded");

    const ok = makeSender();
    const sweep = await retryFailedEmailNotifications(10, { repo: repo as any, send: ok.send });
    assert(sweep.sent === 1, "retry sweep resent the failed email");
    assert(repo.rows[0].status === "sent", "row now sent after retry");
    assert(ok.calls.length === 1 && ok.calls[0].subject === repo.rows[0].subject, "retry used stored payload");
  }

  // 5. Provider throws -> still recorded, no propagation
  {
    const repo = new FakeRepo();
    const throwing = makeSender({ throwTimes: 1 });
    const order = makeOrder();
    const r = await dispatchOrderEmail(order, "refund_processed", { repo: repo as any, send: throwing.send });
    assert(r.sent === false, "thrown provider error reported");
    assert(repo.rows[0].status === "failed", "throw recorded as failed");
  }

  // 6. Not-configured provider -> failed, never throws
  {
    const repo = new FakeRepo();
    const unconfigured = async () => ({ delivered: false, configured: false });
    const order = makeOrder();
    const r = await dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send: unconfigured as any });
    assert(r.sent === false, "unconfigured provider not sent");
    assert(repo.rows[0].lastError === "email service not configured", "not-configured error recorded");
  }

  // 7. Claim failure -> skip send entirely (dedupe safety)
  {
    const repo = {
      claim: async () => { throw new Error("db down"); },
      markSent: async () => {},
      markFailed: async () => {},
    };
    const { send, calls } = makeSender();
    const order = makeOrder();
    const r = await dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send });
    assert(r.sent === false && calls.length === 0, "claim failure prevents send (no unlogged email)");
  }

  // 8. Max attempts -> terminal 'skipped', sweep stops retrying
  {
    const repo = new FakeRepo();
    const alwaysFail = makeSender({ failTimes: 99 });
    const order = makeOrder();
    for (let i = 0; i < 5; i++) {
      await dispatchOrderEmail(order, "payment_received", { repo: repo as any, send: alwaysFail.send });
      // force back to failed for next attempt (each dispatch already marks failed)
    }
    // After 5 failed attempts the sweep should mark skipped and stop.
    const ok = makeSender();
    for (let i = 0; i < 3; i++) await retryFailedEmailNotifications(10, { repo: repo as any, send: ok.send });
    assert(repo.rows[0].status === "skipped", "max attempts -> skipped terminal state");
    assert(ok.calls.length === 0, "no further sends after max attempts");
  }

  // 9. Concurrent double-dispatch -> exactly one send (claim race)
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder();
    const [a, b] = await Promise.all([
      dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send }),
      dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send }),
    ]);
    assert(calls.length === 1, "concurrent dispatches -> single send");
    assert((a.sent ? 1 : 0) + (b.sent ? 1 : 0) === 1, "exactly one caller reports sent");
  }

  // 10. Missing recipient -> skipped, no row
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder({ email: "" });
    const r = await dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send });
    assert(r.sent === false && r.skipped === true && calls.length === 0 && repo.rows.length === 0,
      "empty recipient skipped without recording");
  }

  // 11. Password reset email returns delivery result (unconfigured env path)
  {
    const { sendPasswordResetEmail } = await import("../utils/email.js");
    // Test env has no mail keys -> configured:false path, must not throw.
    const res = await sendPasswordResetEmail("someone@example.com", "https://example.com/reset?token=x");
    assert(res.delivered === false, "reset email reports not delivered when unconfigured");
    assert(typeof res.configured === "boolean", "reset email reports configured flag");
  }

  // 12. XSS escaping in templates
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const evil = '<script>alert("x")</script>';
    const order = makeOrder({
      shippingAddress: { fullName: evil, line1: "x", city: "y", state: "z", postalCode: "1", country: "India" },
    });
    await dispatchOrderEmail(order, "order_confirmation", { repo: repo as any, send });
    assert(!calls[0].html!.includes("<script>"), "customer name HTML-escaped");
    assert(calls[0].html!.includes("&lt;script&gt;"), "escaped content present");
  }

  // 13. Admin new order notification sends complete order details to admin email
  {
    const repo = new FakeRepo();
    const { send, calls } = makeSender();
    const order = makeOrder({
      orderNumber: "RC-ADMIN-101",
      email: "buyer@example.com",
      phone: "9876543210",
      couponCode: "WELCOME10",
      notes: "Gift wrap please",
    });
    const r = await dispatchOrderEmail(order, "admin_new_order", { repo: repo as any, send });
    assert(r.sent === true, "admin_new_order dispatched");
    assert(calls.length === 1, "admin_new_order sends 1 email");
    assert(calls[0].to === "renuscollection05@gmail.com", "admin_new_order targets admin email");
    assert(calls[0].subject.includes("RC-ADMIN-101"), "admin_new_order subject includes order number");
    assert(calls[0].html!.includes("buyer@example.com"), "admin_new_order includes customer email");
    assert(calls[0].html!.includes("9876543210"), "admin_new_order includes customer phone");
    assert(calls[0].html!.includes("WELCOME10"), "admin_new_order includes coupon code");
    assert(calls[0].html!.includes("Gift wrap please"), "admin_new_order includes customer notes");
    assert(calls[0].html!.includes("Open Admin Orders"), "admin_new_order includes admin link");
  }

  console.log(`\n== Results: ${passed} passed, ${failed} failed ==\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Test run crashed:", e);
  process.exit(1);
});
