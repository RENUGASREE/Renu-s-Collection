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
  // Customer-facing calls are public (optionalAuth); use admin token for cart/order.
  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  const token = data(login.json)?.accessToken as string;
  record("login", !!token);

  // Test isolation: the admin seed account is shared across e2e scripts, so
  // its cart can contain leftover studio designs/products from prior runs.
  // Those become extra order lines -> extra reservations and break the
  // single-reservation assertions below. Clear it before adding our design.
  await req("DELETE", "/cart", undefined, token);

  // Resolve ids we need
  const mats = data((await req("GET", "/studio/materials")).json);
  const matArr = Array.isArray(mats) ? mats : mats?.items ?? [];
  const bead = matArr.find((m: any) => m.materialCode === "GLASS-BEAD-6MM");
  const charm = matArr.find((m: any) => m.materialCode === "CHARM-HEART");
  const spacer = matArr.find((m: any) => m.materialCode === "SPACER-BEAD");
  const getVars = async (mid: string) => {
    const r = await req("GET", `/studio/materials/${mid}/variants`);
    const d = data(r.json);
    return (Array.isArray(d) ? d : d?.items ?? d?.variants ?? []) as any[];
  };
  const beadVars = await getVars(bead?.id);
  const charmVars = await getVars(charm?.id);
  const spacerVars = await getVars(spacer?.id);
  const goldCharm = charmVars.find((v: any) => v.variantSku === "CH-GOLD");
  const spacerVar = spacerVars[0];
  record("resolve catalogue ids", !!(bead && charm && spacer && beadVars.length && goldCharm && spacerVar),
    `bead=${bead?.id} variants=${beadVars.length}`);

  // 1. Browse base designs (public)
  const designs = data((await req("GET", "/studio/base-designs")).json);
  const dArr = Array.isArray(designs) ? designs : designs?.items ?? [];
  record("customer base-designs list", dArr.length >= 2, `count=${dArr.length} names=${dArr.map((d: any) => d.designName).join(", ")}`);

  // 2. Customization options for elastic design
  const opts = data((await req("GET", `/studio/base-designs/${BD_ELASTIC}/customization-options`)).json);
  const slots = opts?.slots ?? opts ?? [];
  record("customization-options returns slots", Array.isArray(slots) && slots.length > 0, `slots=${slots.length}`);
  console.log("  slots:", slots.map((s: any) => `${s.methodCode}: ${s.materials?.map((m: any) => m.materialCode).join("+")}`).join(" | "));

  const pieceUnit = bead?.baseUnitId;

  // 3. Price quote — assortment beads + explicit gold charm + spacers
  const quote = await req("POST", "/studio/price-quote", {
    baseDesignId: BD_ELASTIC,
    choices: [
      { constructionMethodId: M_ELASTIC, materialId: bead.id, quantity: 24, unitId: pieceUnit }, // assortment (no variantId)
      { constructionMethodId: M_ELASTIC, materialId: charm.id, variantId: goldCharm.id, quantity: 1, unitId: pieceUnit },
      { constructionMethodId: M_ELASTIC, materialId: spacer.id, variantId: spacerVar.id, quantity: 4, unitId: pieceUnit },
    ],
  });
  const q = data(quote.json);
  record("price-quote", quote.status === 200 && typeof q?.unitPrice === "number" && q.unitPrice > 0,
    `status=${quote.status} unitPrice=${q?.unitPrice} total=${q?.totalPrice}`);
  console.log("  breakdown:", JSON.stringify(q?.priceBreakdown)?.slice(0, 400));

  // 4. Build V2 payload from quote components and validate-design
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
  const payload = {
    version: 2,
    baseDesignId: BD_ELASTIC,
    designName: "My Custom Elastic Bracelet",
    unitPrice: q.unitPrice,
    components,
    priceBreakdown: q.priceBreakdown,
  };
  const val = await req("POST", "/studio/validate-design", payload);
  const vd = data(val.json);
  // validate-design must reprice the actual submitted components — its
  // serverUnitPrice should match the price-quote unitPrice for the same
  // selections (previously it priced the base recipe only).
  const priceConsistent =
    typeof vd?.serverUnitPrice === "number" &&
    typeof q?.unitPrice === "number" &&
    Math.abs(vd.serverUnitPrice - q.unitPrice) < 0.005;
  record("validate-design", val.status === 200 && vd?.valid === true && priceConsistent,
    `status=${val.status} server=${vd?.serverUnitPrice} quote=${q?.unitPrice} supplied=${vd?.suppliedUnitPrice}`);

  // 5. Negative: tampered price should be caught at checkout reprice (cart accepts but order reprices)
  // 6. Add to cart (requires auth)
  const cart = await req("POST", "/cart/studio-design", { studioDesign: payload, quantity: 1 }, token);
  const cartItems = data(cart.json);
  record("add studio design to cart", cart.status === 200 && Array.isArray(cartItems) && cartItems.length > 0,
    `status=${cart.status} items=${Array.isArray(cartItems) ? cartItems.length : "?"}`);

  // 7. Create order (COD path — no payment gateway)
  const order = await req("POST", "/orders", {
    shippingAddress: { line1: "1 Test Street", city: "Chennai", state: "TN", pincode: "600001", country: "India" },
    email: process.env.ADMIN_SEED_EMAIL,
    phone: "+919000000000",
    paymentMethod: "cod",
    idempotencyKey: `stg-e2e-${Date.now()}`,
  }, token);
  const ord = data(order.json);
  record("create order (COD)", order.status === 200 || order.status === 201, `status=${order.status} orderId=${ord?.id ?? ord?.orderId} total=${ord?.totalAmount ?? ord?.total}`);
  console.log("  order:", JSON.stringify(ord)?.slice(0, 500));

  // 8. Check reservation + snapshot existence
  if (ord?.id || ord?.orderId) {
    const oid = ord.id ?? ord.orderId;
    const snaps = await req("GET", `/admin/studio/orders/${oid}/snapshots`, undefined, token);
    const sd = data(snaps.json);
    record("order snapshot exists", snaps.status === 200 && (Array.isArray(sd) ? sd.length > 0 : (sd?.items?.length ?? 0) > 0 || !!sd),
      `status=${snaps.status} ${JSON.stringify(sd)?.slice(0, 200)}`);
    // Reservation audit: exactly ONE reservation per studio order line
    // (checkout->order is a status transition on the same row — a second
    // reservation would mean double-reserved inventory).
    const expectedLines = components.reduce(
      (n: number, c: any) => n + (c.assortment && c.eligibleVariantIds?.length ? c.eligibleVariantIds.length : 1),
      0
    );
    const resList = await req("GET", `/admin/studio/reservations?orderId=${oid}`, undefined, token);
    const rd = data(resList.json);
    const rArr = Array.isArray(rd) ? rd : rd?.items ?? [];
    const single = rArr.length === 1;
    const rid = rArr[0]?.id;
    record("single reservation per order line (no double-reserve)", resList.status === 200 && single,
      `count=${rArr.length} status=${rArr[0]?.reservationStatus} type=${rArr[0]?.reservationType}`);
    if (rid) {
      const rdet = await req("GET", `/admin/studio/reservations/${rid}`, undefined, token);
      const rdd = data(rdet.json);
      const items = rdd?.items ?? [];
      record("reservation items match stock lines", items.length === expectedLines,
        `items=${items.length} expected=${expectedLines}`);
      record("COD reservation allocated to order", rArr[0]?.reservationStatus === "allocated" && rArr[0]?.orderId === oid);
    }
  }

  console.log(`\n==== E2E: ${results.filter(r => r.ok).length}/${results.length} PASS ====`);
}

main().catch(e => { console.error("FATAL:", e); process.exit(1); });
