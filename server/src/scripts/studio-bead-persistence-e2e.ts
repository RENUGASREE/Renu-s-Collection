import { config } from "dotenv";
import path from "path";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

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

async function req(method: string, p: string, body?: unknown, token?: string) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
const data = (j: any) => j?.data ?? j;

async function main() {
  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  const token = data(login.json)?.accessToken as string;
  record("login", !!token);

  // Test isolation: shared admin account — clear leftover cart items from
  // prior e2e runs so this order contains only the studio design under test.
  await req("DELETE", "/cart", undefined, token);

  // Resolve bead/spacer materials + variants
  const mats = data((await req("GET", "/studio/materials")).json);
  const matArr = Array.isArray(mats) ? mats : mats?.items ?? [];
  const bead = matArr.find((m: any) => m.materialCode === "GLASS-BEAD-6MM");
  const spacer = matArr.find((m: any) => m.materialCode === "SPACER-BEAD");
  const getVars = async (mid: string) => {
    const r = await req("GET", `/studio/materials/${mid}/variants`);
    const d = data(r.json);
    return (Array.isArray(d) ? d : d?.items ?? d?.variants ?? []) as any[];
  };
  const beadVars = await getVars(bead?.id);
  const spacerVars = await getVars(spacer?.id);
  record("resolve ids", !!(bead && spacer && beadVars.length >= 2 && spacerVars.length),
    `beadVars=${beadVars.map((v: any) => v.variantSku).join(",")} spacerVars=${spacerVars.map((v: any) => v.variantSku).join(",")}`);

  const vAmethyst = beadVars.find((v: any) => /AMETH/i.test(v.variantSku ?? "")) ?? beadVars[0];
  const vTiger = beadVars.find((v: any) => /TIGER/i.test(v.variantSku ?? "")) ?? beadVars[1] ?? beadVars[0];
  const vSpacer = spacerVars[0];

  // Price quote with aggregated choices matching the bead sequence below:
  // 3× Amethyst beads, 2× Tiger Eye beads, 2× spacers = 7 bead lines qty-wise.
  const pieceUnit = bead?.baseUnitId;
  const quote = await req("POST", "/studio/price-quote", {
    baseDesignId: BD_ELASTIC,
    choices: [
      { constructionMethodId: M_ELASTIC, materialId: bead.id, variantId: vAmethyst.id, quantity: 3, unitId: pieceUnit },
      { constructionMethodId: M_ELASTIC, materialId: bead.id, variantId: vTiger.id, quantity: 2, unitId: pieceUnit },
      { constructionMethodId: M_ELASTIC, materialId: spacer.id, variantId: vSpacer.id, quantity: 2, unitId: pieceUnit },
    ],
  });
  const q = data(quote.json);
  record("price-quote", quote.status === 200 && typeof q?.unitPrice === "number" && q.unitPrice > 0,
    `status=${quote.status} unitPrice=${q?.unitPrice}`);

  const components = (q?.components ?? []).map((c: any) => ({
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

  // Individual bead sequence — mixed variants, stable placement IDs, exact order.
  const beadSequence = [
    { id: "bp-1", kind: "placement", materialId: bead.id, variantId: vAmethyst.id, assortment: false },
    { id: "bp-2", kind: "placement", materialId: spacer.id, variantId: vSpacer.id, assortment: false },
    { id: "bp-3", kind: "placement", materialId: bead.id, variantId: vTiger.id, assortment: false },
    { id: "bp-4", kind: "placement", materialId: bead.id, variantId: vAmethyst.id, assortment: false },
    { id: "bp-5", kind: "placement", materialId: bead.id, variantId: vTiger.id, assortment: false },
    { id: "bp-6", kind: "placement", materialId: spacer.id, variantId: vSpacer.id, assortment: false },
    { id: "bp-7", kind: "placement", materialId: bead.id, variantId: vAmethyst.id, assortment: false },
  ];

  const payload = {
    version: 2,
    baseDesignId: BD_ELASTIC,
    designName: "Bead Persistence E2E",
    unitPrice: q.unitPrice,
    components,
    priceBreakdown: q.priceBreakdown,
    beadSequence,
  };

  // 1. Cart persistence
  const cart = await req("POST", "/cart/studio-design", { studioDesign: payload, quantity: 1 }, token);
  const cartItems = data(cart.json);
  const cartDesign = Array.isArray(cartItems) ? cartItems.find((i: any) => i.itemType === "custom_design")?.studioDesign
    : cartItems?.studioDesign;
  const cartSeq = cartDesign?.beadSequence;
  record("cart stores beadSequence", cart.status === 200 && Array.isArray(cartSeq) && cartSeq.length === 7,
    `status=${cart.status} seqLen=${cartSeq?.length}`);
  if (Array.isArray(cartSeq)) {
    const same = cartSeq.every((b: any, i: number) =>
      b.id === beadSequence[i].id && b.variantId === beadSequence[i].variantId && b.materialId === beadSequence[i].materialId);
    record("cart beadSequence exact order+variants", same,
      cartSeq.map((b: any) => `${b.id}:${b.variantId?.slice(0, 8)}`).join(" "));
  }

  // 2. Order (COD)
  const order = await req("POST", "/orders", {
    shippingAddress: { line1: "1 Test Street", city: "Chennai", state: "TN", pincode: "600001", country: "India" },
    email: process.env.ADMIN_SEED_EMAIL,
    phone: "+919000000000",
    paymentMethod: "cod",
    idempotencyKey: `bead-persist-${Date.now()}`,
  }, token);
  const ord = data(order.json);
  record("create order (COD)", order.status === 200 || order.status === 201,
    `status=${order.status} orderId=${ord?.id ?? ord?.orderId}`);
  const oid = ord?.id ?? ord?.orderId;

  // 3. DB verification — order_items.studio_design + snapshot design_payload
  if (oid) {
    const { PostgresDatabase } = await import("../db/postgres.js");
    const pool = PostgresDatabase.getPool();
    const itemRes = await pool.query(
      `SELECT studio_design FROM order_items WHERE order_id = $1 AND item_type = 'custom_design' LIMIT 1`, [String(oid)]);
    const itemSeq = itemRes.rows[0]?.studio_design?.beadSequence;
    record("order_items.studio_design preserves beadSequence",
      Array.isArray(itemSeq) && itemSeq.length === 7 && itemSeq[2].id === "bp-3" && itemSeq[2].variantId === vTiger.id,
      `len=${itemSeq?.length} third=${itemSeq?.[2]?.id}`);

    const snapRes = await pool.query(
      `SELECT s.design_payload, s.design_name FROM studio_order_snapshots s WHERE s.order_id = $1`, [String(oid)]);
    const snapPayload = snapRes.rows[0]?.design_payload;
    const snapSeq = snapPayload?.beadSequence;
    record("snapshot design_payload preserves beadSequence",
      snapRes.rowCount > 0 && Array.isArray(snapSeq) && snapSeq.length === 7,
      `rows=${snapRes.rowCount} seqLen=${snapSeq?.length}`);
    if (Array.isArray(snapSeq)) {
      const exact = snapSeq.every((b: any, i: number) =>
        b.id === beadSequence[i].id && b.variantId === beadSequence[i].variantId);
      record("snapshot beadSequence exact IDs+variants+order", exact,
        snapSeq.map((b: any) => `${b.id}:${(b.variantId ?? "").slice(0, 8)}`).join(" "));
    }
    const snapComps = snapPayload?.components ?? [];
    record("snapshot design_payload has aggregated components",
      snapComps.length >= 3 && snapComps.some((c: any) => c.source === "base_recipe"),
      `components=${snapComps.length}`);

    // Inventory: snapshot material rows aggregate per variant
    const matRes = await pool.query(
      `SELECT m.variant_id, m.quantity, m.variant_snapshot->>'variantSku' AS sku
       FROM studio_order_snapshot_materials m
       JOIN studio_order_snapshots s ON s.id = m.order_snapshot_id
       WHERE s.order_id = $1 ORDER BY m.position_order`, [String(oid)]);
    const beadRows = matRes.rows.filter((r: any) => r.sku && /GB6|SPC/.test(r.sku));
    record("snapshot material rows aggregate bead variants",
      beadRows.length >= 2,
      beadRows.map((r: any) => `${r.sku}×${r.quantity}`).join(", "));
  }

  console.log(`\n==== BEAD PERSISTENCE E2E: ${results.filter(r => r.ok).length}/${results.length} PASS ====`);
  process.exit(results.every(r => r.ok) ? 0 : 1);
}

main().catch(e => { console.error("FATAL:", e); process.exit(1); });
