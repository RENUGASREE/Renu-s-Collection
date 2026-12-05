/**
 * ============================================================================
 * Studio V2 Payment Integration E2E (staging, Razorpay TEST mode)
 * ============================================================================
 *
 *   ENV_FILE=.env.staging npx tsx src/scripts/studio-payment-e2e.ts
 *
 * Covers, against the local staging backend + staging DB:
 *  - env/credential sanity (rzp_test_ prefix, COMMERCE_MODE=test — never prints secrets)
 *  - Razorpay order creation via the real Razorpay test API
 *  - reservation state while payment is pending (reserved, unallocated)
 *  - payment-processing protection window marking
 *  - webhook signature verification (missing/bad/valid)
 *  - payment.captured -> paid + reservation allocation (idempotent duplicate)
 *  - payment.failed -> failed + reservation release
 *  - late payment.captured after reservation expiry -> paid but allocation fails
 *    (refund/reconciliation path) + refund.processed webhook
 *  - expiry protection window (fresh payment_processing shields from expiry;
 *    aged marker does not)
 *  - browser verify endpoint signature checks (no real captured payment —
 *    the Razorpay payments.fetch leg is covered by the real-API create-order
 *    call and reported as partially covered)
 *
 * All Razorpay interactions use TEST credentials only. Webhook events are
 * locally signed with RAZORPAY_WEBHOOK_SECRET (staging value) — Razorpay
 * cannot deliver webhooks to localhost, so delivery itself is simulated.
 * Creates additional STG test orders; preserves all existing data.
 */

import { config } from "dotenv";
import path from "path";
import crypto from "crypto";
import pg from "pg";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";
import { expireDueReservations } from "../services/studio-reservation.service.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

const BASE = "http://localhost:8000/api/v1";
const BD_ELASTIC = "bdf4e940-bccd-4f50-b011-790e904ddde8";
const M_ELASTIC = "14b1b1ea-a662-4ed2-a320-120b1e0b06f0";

const results: { name: string; ok: boolean; detail?: string }[] = [];
const record = (name: string, ok: boolean, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

async function req(method: string, p: string, body?: unknown, token?: string, rawBody?: string, extraHeaders?: Record<string, string>) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      ...(rawBody !== undefined ? { "Content-Type": "application/json" } : body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {}),
    },
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
const data = (j: any) => j?.data ?? j;

function hmacHex(secret: string, payload: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}


const db = new pg.Client({ connectionString: process.env.DIRECT_URL });

async function q(sql: string, params: any[] = []) {
  return (await db.query(sql, params)).rows;
}

async function orderRow(id: string) {
  const r = await q(`SELECT id, order_number, status, payment_status, payment_method, total, razorpay_order_id, razorpay_payment_id, fulfillment_status FROM orders WHERE id=$1`, [id]);
  return r[0];
}
async function reservationsForOrder(orderId: string) {
  return q(`SELECT id, reservation_type, reservation_status, order_id, expires_at, payment_processing_started_at FROM studio_reservations WHERE order_id=$1 OR customer_design_id IN (SELECT customer_design_id FROM studio_reservations WHERE order_id=$1) OR id IN (SELECT (studio_design->>'reservationId')::uuid FROM order_items WHERE order_id=$1 AND studio_design ? 'reservationId')`, [orderId]);
}
async function reservationById(id: string) {
  const r = await q(`SELECT id, reservation_type, reservation_status, order_id, expires_at, payment_processing_started_at FROM studio_reservations WHERE id=$1`, [id]);
  return r[0];
}
async function reservationItems(resId: string) {
  return q(`SELECT variant_id, quantity, item_status FROM studio_reservation_items WHERE reservation_id=$1 ORDER BY created_at`, [resId]);
}
async function reservedQty(variantIds: string[]) {
  const r = await q(`SELECT COALESCE(SUM(reserved_quantity),0) s FROM studio_variant_inventory WHERE variant_id = ANY($1::uuid[])`, [variantIds]);
  return Number(r[0].s);
}

/** Full customer flow: quote -> payload -> cart -> razorpay order. Returns orderId + reservationId. */
async function placeStudioOrder(token: string, tag: string) {
  const mats = data((await req("GET", "/studio/materials")).json);
  const mArr = Array.isArray(mats) ? mats : mats?.items ?? [];
  const bead = mArr.find((m: any) => m.materialCode === "GLASS-BEAD-6MM");
  const charm = mArr.find((m: any) => m.materialCode === "CHARM-HEART");
  const spacer = mArr.find((m: any) => m.materialCode === "SPACER-BEAD");
  const getVars = async (mid: string) => {
    const r = await req("GET", `/studio/materials/${mid}/variants`);
    const d = data(r.json);
    return (Array.isArray(d) ? d : d?.items ?? d?.variants ?? []) as any[];
  };
  void getVars(bead.id); // ensure variants resolvable
  const goldCharm = (await getVars(charm.id)).find((v: any) => v.variantSku === "CH-GOLD");
  const spacerVar = (await getVars(spacer.id))[0];
  const pieceUnit = bead?.baseUnitId;

  const quote = await req("POST", "/studio/price-quote", {
    baseDesignId: BD_ELASTIC,
    choices: [
      { constructionMethodId: M_ELASTIC, materialId: bead.id, quantity: 24, unitId: pieceUnit },
      { constructionMethodId: M_ELASTIC, materialId: charm.id, variantId: goldCharm.id, quantity: 1, unitId: pieceUnit },
      { constructionMethodId: M_ELASTIC, materialId: spacer.id, variantId: spacerVar.id, quantity: 4, unitId: pieceUnit },
    ],
  });
  const qte = data(quote.json);
  const components = (qte?.components ?? []).map((c: any) => ({
    constructionMethodId: c.constructionMethodId ?? c.selection?.constructionMethodId,
    componentRoleId: c.componentRoleId ?? c.selection?.componentRoleId ?? null,
    materialId: c.materialId ?? c.selection?.materialId,
    variantId: c.variantId ?? c.selection?.variantId ?? null,
    eligibleVariantIds: c.eligibleVariantIds ?? c.selection?.eligibleVariantIds,
    assortment: c.assortment ?? c.selection?.assortment,
    quantity: c.quantity ?? c.selection?.quantity,
    unitId: c.unitId ?? c.selection?.unitId,
    unitRate: c.unitRate ?? c.selection?.unitRate,
    lineTotal: c.lineTotal ?? c.selection?.lineTotal,
    isIncluded: c.isIncluded ?? c.selection?.isIncluded,
    source: c.source ?? c.selection?.source,
    positionOrder: c.positionOrder ?? c.selection?.positionOrder,
  }));
  const payload = { version: 2, baseDesignId: BD_ELASTIC, designName: `PAY-TEST ${tag}`, unitPrice: qte.unitPrice, components, priceBreakdown: qte.priceBreakdown };

  const cart = await req("POST", "/cart/studio-design", { studioDesign: payload, quantity: 1 }, token);
  if (cart.status !== 200) throw new Error(`cart add failed ${cart.status}: ${JSON.stringify(cart.json)}`);

  const order = await req("POST", "/orders", {
    shippingAddress: { line1: "1 Test Street", city: "Chennai", state: "TN", pincode: "600001", country: "India" },
    email: process.env.ADMIN_SEED_EMAIL,
    phone: "+919000000000",
    paymentMethod: "razorpay",
    idempotencyKey: `stg-pay-${tag}-${Date.now()}`,
  }, token);
  const ord = data(order.json);
  if (order.status !== 200 && order.status !== 201) throw new Error(`order failed ${order.status}: ${JSON.stringify(order.json)}`);

  // reservationId lives in the stored order item payload
  const rres = await reservationsForOrder(ord.id);
  return { orderId: ord.id as string, reservationId: rres[0]?.id as string | undefined, total: ord.total };
}

async function main() {
  await db.connect();

  // ---------- 0. Env sanity ----------
  const keyId = process.env.RAZORPAY_KEY_ID ?? "";
  const mode = process.env.COMMERCE_MODE ?? "";
  record("env: COMMERCE_MODE=test + rzp_test_ key (secret never printed)",
    mode === "test" && keyId.startsWith("rzp_test_") && !!process.env.RAZORPAY_KEY_SECRET,
    `mode=${mode} keyPrefix=${keyId.slice(0, 9)}…`);
  record("env: webhook secret configured", !!process.env.RAZORPAY_WEBHOOK_SECRET);

  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  const token = data(login.json)?.accessToken as string;
  record("admin login", !!token);

  // ---------- O1: Razorpay order creation + payment.captured webhook ----------
  const o1 = await placeStudioOrder(token, "O1");
  console.log(`  O1 order=${o1.orderId} total=${o1.total}`);

  const r1pre = await reservationById(o1.reservationId!);
  record("O1 reservation pending state", r1pre?.reservation_status === "reserved" && r1pre?.reservation_type === "checkout" && r1pre?.order_id === null,
    `status=${r1pre?.reservation_status} type=${r1pre?.reservation_type}`);

  const rzp1 = await req("POST", "/payments/razorpay/create-order", { orderId: o1.orderId }, token);
  const rzp1d: any = rzp1.json;
  record("O1 razorpay create-order (real test API)", rzp1.status === 200 && typeof rzp1d?.razorpay_order_id === "string" && rzp1d.razorpay_order_id.startsWith("order_"),
    `status=${rzp1.status} rzpOrder=${String(rzp1d?.razorpay_order_id).slice(0, 14)}… key=${String(rzp1d?.key_id).slice(0, 9)}… devMode=${rzp1d?.devMode}`);
  const rzpOrderId1 = rzp1d?.razorpay_order_id as string;
  const expectedPaise = Math.round(Number(o1.total) * 100);

  const r1mid = await reservationById(o1.reservationId!);
  record("O1 payment-processing marked", !!r1mid?.payment_processing_started_at, `marked=${!!r1mid?.payment_processing_started_at}`);

  // Webhook signature negatives
  const capBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_test_O1_A", order_id: rzpOrderId1, amount: expectedPaise, currency: "INR", status: "captured" } } } });
  const noSig = await req("POST", "/webhooks/razorpay", undefined, undefined, capBody);
  record("webhook missing signature -> 400", noSig.status === 400, `status=${noSig.status}`);
  const badSig = await req("POST", "/webhooks/razorpay", undefined, undefined, capBody, { "x-razorpay-signature": "deadbeef" });
  record("webhook bad signature -> 401", badSig.status === 401, `status=${badSig.status}`);

  // payment.captured (valid signature)
  const capSig = hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET!, capBody);
  const cap1 = await req("POST", "/webhooks/razorpay", undefined, undefined, capBody, { "x-razorpay-signature": capSig });
  record("webhook payment.captured accepted", cap1.status === 200, `status=${cap1.status}`);

  const o1after = await orderRow(o1.orderId);
  const r1after = await reservationById(o1.reservationId!);
  record("O1 order paid via webhook", o1after?.payment_status === "paid" && o1after?.razorpay_payment_id === "pay_test_O1_A",
    `payStatus=${o1after?.payment_status} rzpPay=${o1after?.razorpay_payment_id}`);
  record("O1 reservation allocated to order", r1after?.reservation_status === "allocated" && r1after?.reservation_type === "order" && r1after?.order_id === o1.orderId,
    `status=${r1after?.reservation_status} type=${r1after?.reservation_type}`);

  // Duplicate callback idempotency
  const cap1dup = await req("POST", "/webhooks/razorpay", undefined, undefined, capBody, { "x-razorpay-signature": capSig });
  const o1dup = await orderRow(o1.orderId);
  record("webhook duplicate payment.captured idempotent", cap1dup.status === 200 && o1dup?.payment_status === "paid",
    `status=${cap1dup.status}`);

  // Unknown razorpay order -> no-op success
  const unknownBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_test_UNKNOWN", order_id: "order_DOESNOTEXIST", amount: 100, currency: "INR", status: "captured" } } } });
  const unknownSig = hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET!, unknownBody);
  const unknown = await req("POST", "/webhooks/razorpay", undefined, undefined, unknownBody, { "x-razorpay-signature": unknownSig });
  record("webhook unknown order no-op", unknown.status === 200, `status=${unknown.status}`);

  // ---------- O2: verify endpoint signature checks + payment.failed ----------
  const o2 = await placeStudioOrder(token, "O2");
  const rzp2 = await req("POST", "/payments/razorpay/create-order", { orderId: o2.orderId }, token);
  const rzpOrderId2 = (rzp2.json as any)?.razorpay_order_id as string;
  const items2pre = await reservationItems(o2.reservationId!);
  const reservedBefore = await reservedQty(items2pre.map((i: any) => i.variant_id));

  const verifyMissing = await req("POST", "/payments/razorpay/verify", {}, token);
  record("verify missing fields -> 400", verifyMissing.status === 400, `status=${verifyMissing.status}`);

  const verifyBad = await req("POST", "/payments/razorpay/verify", {
    order_id: o2.orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: "pay_fake", razorpay_signature: "bad",
  }, token);
  record("verify bad signature -> 400", verifyBad.status === 400, `status=${verifyBad.status}`);

  const fakePayId = "pay_test_FAKE_" + Date.now();
  const goodSigFake = hmacHex(process.env.RAZORPAY_KEY_SECRET!, `${rzpOrderId2}|${fakePayId}`);
  const verifyFake = await req("POST", "/payments/razorpay/verify", {
    order_id: o2.orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: fakePayId, razorpay_signature: goodSigFake,
  }, token);
  // Signature passes; Razorpay payments.fetch rejects unknown payment -> 503
  record("verify well-formed but uncaptured payment -> 503 (gateway check)", verifyFake.status === 503,
    `status=${verifyFake.status} ${JSON.stringify(verifyFake.json)?.slice(0, 120)}`);

  const verifyWrongRzp = await req("POST", "/payments/razorpay/verify", {
    order_id: o2.orderId, razorpay_order_id: "order_WRONG", razorpay_payment_id: fakePayId, razorpay_signature: goodSigFake,
  }, token);
  record("verify mismatched razorpay_order_id -> 400", verifyWrongRzp.status === 400, `status=${verifyWrongRzp.status}`);

  // payment.failed webhook -> order failed + reservation released
  const failBody = JSON.stringify({ event: "payment.failed", payload: { payment: { entity: { id: "pay_test_O2_FAIL", order_id: rzpOrderId2, amount: expectedPaise, currency: "INR", status: "failed", error_code: "BAD_REQUEST_ERROR", error_description: "TEST simulated failure" } } } });
  const failSig = hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET!, failBody);
  const failRes = await req("POST", "/webhooks/razorpay", undefined, undefined, failBody, { "x-razorpay-signature": failSig });
  const o2after = await orderRow(o2.orderId);
  const r2after = await reservationById(o2.reservationId!);
  const reservedAfter = await reservedQty(items2pre.map((i: any) => i.variant_id));
  record("webhook payment.failed accepted", failRes.status === 200 && o2after?.payment_status === "failed", `status=${failRes.status} payStatus=${o2after?.payment_status}`);
  record("O2 reservation released on payment failure", r2after?.reservation_status === "released",
    `status=${r2after?.reservation_status}`);
  record("O2 reserved stock restored", reservedAfter <= reservedBefore, `before=${reservedBefore} after=${reservedAfter}`);

  // ---------- O3: late payment.captured after reservation expiry ----------
  const o3 = await placeStudioOrder(token, "O3");
  const rzp3 = await req("POST", "/payments/razorpay/create-order", { orderId: o3.orderId }, token);
  const rzpOrderId3 = (rzp3.json as any)?.razorpay_order_id as string;

  // Age the reservation beyond expiry AND beyond payment-processing protection
  await q(`UPDATE studio_reservations SET expires_at = NOW() - INTERVAL '1 minute', payment_processing_started_at = NOW() - INTERVAL '11 minutes' WHERE id=$1`, [o3.reservationId]);
  const { expired } = await expireDueReservations();
  const r3exp = await reservationById(o3.reservationId!);
  record("O3 reservation expired by sweep", r3exp?.reservation_status === "expired", `status=${r3exp?.reservation_status} sweepExpired=${expired}`);

  const cap3Body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_test_O3_LATE", order_id: rzpOrderId3, amount: expectedPaise, currency: "INR", status: "captured" } } } });
  const cap3Sig = hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET!, cap3Body);
  const cap3 = await req("POST", "/webhooks/razorpay", undefined, undefined, cap3Body, { "x-razorpay-signature": cap3Sig });
  const o3after = await orderRow(o3.orderId);
  const r3after = await reservationById(o3.reservationId!);
  record("O3 late payment.captured -> order paid", cap3.status === 200 && o3after?.payment_status === "paid",
    `status=${cap3.status} payStatus=${o3after?.payment_status}`);
  record("O3 reservation stays expired (no re-allocation) -> refund/reconcile path", r3after?.reservation_status === "expired",
    `status=${r3after?.reservation_status}`);

  // refund.processed webhook for the late-paid order
  const refBody = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_test_O3", payment_id: "pay_test_O3_LATE", amount: expectedPaise, currency: "INR" } } } });
  // refund entity shape differs — handler reads payload.refund.entity; our switch reads payload.refund?.entity || event.payload?.refund?.entity
  const refSig = hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET!, refBody);
  const refRes = await req("POST", "/webhooks/razorpay", undefined, undefined, refBody, { "x-razorpay-signature": refSig });
  const o3ref = await orderRow(o3.orderId);
  record("O3 refund.processed webhook -> refunded", refRes.status === 200 && o3ref?.payment_status === "refunded" && o3ref?.status === "refunded",
    `status=${refRes.status} payStatus=${o3ref?.payment_status} orderStatus=${o3ref?.status}`);

  // ---------- O4: payment-processing protection window ----------
  const o4 = await placeStudioOrder(token, "O4");
  await req("POST", "/payments/razorpay/create-order", { orderId: o4.orderId }, token); // marks payment_processing_started_at=NOW
  // Age expires_at into the past but keep protection fresh -> must NOT expire
  await q(`UPDATE studio_reservations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id=$1`, [o4.reservationId]);
  await expireDueReservations();
  const r4protected = await reservationById(o4.reservationId!);
  record("O4 fresh payment-processing shields reservation from expiry", r4protected?.reservation_status === "reserved",
    `status=${r4protected?.reservation_status}`);

  // Age the protection marker beyond the window -> now it may expire
  await q(`UPDATE studio_reservations SET payment_processing_started_at = NOW() - INTERVAL '11 minutes' WHERE id=$1`, [o4.reservationId]);
  await expireDueReservations();
  const r4expired = await reservationById(o4.reservationId!);
  record("O4 aged payment-processing marker -> reservation expires", r4expired?.reservation_status === "expired",
    `status=${r4expired?.reservation_status}`);

  console.log(`\n==== PAYMENT E2E: ${results.filter(r => r.ok).length}/${results.length} PASS ====`);
  await db.end();
}

main().catch(async (e) => { console.error("FATAL:", e); try { await db.end(); } catch {} process.exit(1); });
