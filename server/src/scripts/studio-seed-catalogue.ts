import { config } from "dotenv";
import path from "path";
import { assertSupabaseEnvironmentTarget } from "../db/postgres.js";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });
assertSupabaseEnvironmentTarget();

const BASE = "http://localhost:8000/api/v1";
const results: { name: string; ok: boolean; detail?: string }[] = [];
const record = (name: string, ok: boolean, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

async function req(method: string, p: string, body?: unknown, token?: string, raw?: any, headers?: Record<string, string>) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      ...(raw ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
const data = (j: any) => j?.data ?? j;
const must = <T,>(r: { status: number; json: any }, name: string): T => {
  const d = data(r.json);
  if (![200, 201].includes(r.status) || d == null) {
    record(name, false, `status=${r.status} ${JSON.stringify(r.json)?.slice(0, 200)}`);
    throw new Error(`abort: ${name}`);
  }
  return d as T;
};

async function main() {
  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  const token = data(login.json)?.accessToken as string;
  record("admin login", !!token);

  const lk = data((await req("GET", "/admin/studio/config/lookups", undefined, token)).json);
  const byCode = (arr: any[] | undefined, key: string, code: string) =>
    (arr ?? []).find((x: any) => x[key] === code);
  const T = {
    bead: byCode(lk.materialTypes, "typeCode", "bead")!.id,
    charm: byCode(lk.materialTypes, "typeCode", "charm")!.id,
    finding: byCode(lk.materialTypes, "typeCode", "finding")!.id,
    cord: byCode(lk.materialTypes, "typeCode", "cord")!.id,
    wire: byCode(lk.materialTypes, "typeCode", "wire")!.id,
    spacer: byCode(lk.materialTypes, "typeCode", "spacer")!.id,
  };
  const U = {
    piece: byCode(lk.units, "unitCode", "piece")!.id,
    cm: byCode(lk.units, "unitCode", "centimetre")!.id,
  };
  const R = {
    bead: byCode(lk.componentRoles, "roleCode", "bead")!.id,
    memoryWire: byCode(lk.componentRoles, "roleCode", "memory_wire")!.id,
  };
  const B = {
    fixed: byCode(lk.chargeBehaviors, "behaviorCode", "fixed")!.id,
    addCharge: byCode(lk.ruleBehaviors, "behaviorCode", "add_charge")!.id,
    allow: byCode(lk.compatBehaviors, "behaviorCode", "allow")!.id,
    deny: byCode(lk.compatBehaviors, "behaviorCode", "deny")!.id,
    global: byCode(lk.scopeTypes, "scopeType", "global")!.id,
  };
  record("lookups resolved", true);

  // ---------- Materials ----------
  interface MatDef { code: string; name: string; type: string; unit: string; rate: number; cost: number; desc: string }
  const mats: MatDef[] = [
    { code: "GLASS-BEAD-6MM", name: "Glass Bead 6mm", type: T.bead, unit: U.piece, rate: 8, cost: 3, desc: "6mm glass beads for stringing" },
    { code: "CHARM-HEART", name: "Heart Charm", type: T.charm, unit: U.piece, rate: 45, cost: 18, desc: "Heart-shaped pendant charm" },
    { code: "FINDING-CLASP", name: "Lobster Clasp", type: T.finding, unit: U.piece, rate: 30, cost: 10, desc: "Lobster clasp finding" },
    { code: "FINDING-JR", name: "Jump Ring", type: T.finding, unit: U.piece, rate: 5, cost: 1, desc: "Small jump ring connector" },
    { code: "CORD-ELASTIC", name: "Elastic Cord", type: T.cord, unit: U.cm, rate: 2, cost: 0.5, desc: "Elastic threading cord, sold per cm" },
    { code: "WIRE-MEMORY", name: "Memory Wire", type: T.wire, unit: U.cm, rate: 4, cost: 1.5, desc: "Coil memory wire, sold per cm" },
    { code: "SPACER-BEAD", name: "Spacer Bead", type: T.spacer, unit: U.piece, rate: 6, cost: 2, desc: "Metal spacer bead" },
  ];
  const matIds: Record<string, string> = {};
  for (const m of mats) {
    const r = await req("POST", "/admin/studio/materials", {
      materialCode: m.code, materialName: m.name, materialTypeId: m.type,
      description: m.desc, baseUnitId: m.unit, baseSellingRate: m.rate,
      purchaseCost: m.cost, purchaseCostModifier: 0, internalLabourCost: 0, isActive: true,
    }, token);
    const d = must<any>(r, `material ${m.code}`);
    matIds[m.code] = d.id;
  }

  // ---------- Variants (assortmentWeight required on every permitted material) ----------
  interface VarDef { mat: string; sku: string; name: string; attrs: Record<string, any>; mod: number; weight: number }
  const vars: VarDef[] = [
    { mat: "GLASS-BEAD-6MM", sku: "GB6-RED", name: "Red Jasper", attrs: { color: "Red" }, mod: 0, weight: 50 },
    { mat: "GLASS-BEAD-6MM", sku: "GB6-TIGER", name: "Tiger Eye", attrs: { color: "Brown" }, mod: 1, weight: 30 },
    { mat: "GLASS-BEAD-6MM", sku: "GB6-AMETH", name: "Amethyst", attrs: { color: "Purple" }, mod: 2, weight: 20 },
    { mat: "CHARM-HEART", sku: "CH-SILVER", name: "Silver Heart", attrs: { finish: "Silver" }, mod: 0, weight: 60 },
    { mat: "CHARM-HEART", sku: "CH-GOLD", name: "Gold Heart", attrs: { finish: "Gold" }, mod: 15, weight: 40 },
    { mat: "FINDING-CLASP", sku: "CLASP-LOB", name: "Lobster Clasp", attrs: {}, mod: 0, weight: 100 },
    { mat: "FINDING-JR", sku: "JR-SM", name: "Jump Ring 4mm", attrs: { size: "4mm" }, mod: 0, weight: 100 },
    { mat: "CORD-ELASTIC", sku: "CORD-ELAS-1M", name: "Elastic Cord 1m", attrs: {}, mod: 0, weight: 100 },
    { mat: "WIRE-MEMORY", sku: "WIRE-MEM-16", name: "Memory Wire 16cm", attrs: { gauge: "0.5mm" }, mod: 0, weight: 100 },
    { mat: "SPACER-BEAD", sku: "SPC-METAL", name: "Metal Spacer", attrs: {}, mod: 0, weight: 100 },
  ];
  const varIds: Record<string, string> = {};
  for (const v of vars) {
    const r = await req("POST", "/admin/studio/variants", {
      materialId: matIds[v.mat], variantSku: v.sku, variantName: v.name,
      variantAttributes: { ...v.attrs, assortmentWeight: v.weight },
      sellingRateModifier: v.mod, isActive: true,
    }, token);
    const d = must<any>(r, `variant ${v.sku}`);
    varIds[v.sku] = d.id;
  }

  // ---------- Inventory restock (absolute on-hand) ----------
  const stock: [string, string, number][] = [
    ["GB6-RED", "piece", 200], ["GB6-TIGER", "piece", 200], ["GB6-AMETH", "piece", 200],
    ["CH-SILVER", "piece", 50], ["CH-GOLD", "piece", 50],
    ["CLASP-LOB", "piece", 100], ["JR-SM", "piece", 300],
    ["CORD-ELAS-1M", "cm", 1000], ["WIRE-MEM-16", "cm", 800], ["SPC-METAL", "piece", 200],
  ];
  for (const [sku, unitCode, qty] of stock) {
    const unitId = unitCode === "piece" ? U.piece : U.cm;
    const r = await req("POST", "/admin/studio/inventory/restock", { variantId: varIds[sku], unitId, quantity: qty, notes: "initial seed stock" }, token);
    record(`restock ${sku}`, [200, 201].includes(r.status), `status=${r.status}`);
  }

  // ---------- Construction methods ----------
  const m1 = must<any>(await req("POST", "/admin/studio/construction-methods", {
    methodCode: "ELASTIC-BRACELET", methodName: "Elastic Thread Bracelet", componentRoleId: R.bead,
    internalLabourCost: 40, description: "Beaded bracelet on elastic cord with clasp", isActive: true,
  }, token), "method elastic");
  const m2 = must<any>(await req("POST", "/admin/studio/construction-methods", {
    methodCode: "MEMORY-WIRE-BRACELET", methodName: "Memory Wire Bracelet", componentRoleId: R.memoryWire,
    internalLabourCost: 60, description: "Beaded bracelet on memory wire", isActive: true,
  }, token), "method memory wire");

  // ---------- Method material requirements ----------
  // [methodId, materialCode, qty, unitKey, optional]
  const reqs: [string, string, number, keyof typeof U, boolean][] = [
    [m1.id, "CORD-ELASTIC", 25, "cm", false],
    [m1.id, "FINDING-CLASP", 1, "piece", false],
    [m1.id, "GLASS-BEAD-6MM", 24, "piece", false],
    [m1.id, "CHARM-HEART", 1, "piece", true],
    [m1.id, "SPACER-BEAD", 4, "piece", true],
    [m1.id, "FINDING-JR", 2, "piece", true],
    [m2.id, "WIRE-MEMORY", 20, "cm", false],
    [m2.id, "FINDING-CLASP", 1, "piece", false],
    [m2.id, "GLASS-BEAD-6MM", 24, "piece", false],
    [m2.id, "SPACER-BEAD", 4, "piece", true],
    [m2.id, "CHARM-HEART", 1, "piece", true],
  ];
  for (const [mid, mc, qty, uk, opt] of reqs) {
    const r = await req("POST", `/admin/studio/construction-methods/${mid}/materials`, {
      materialId: matIds[mc], requiredQuantity: qty, unitId: U[uk], isOptional: opt, positionOrder: 0,
    }, token);
    record(`method req ${mc}→${mid === m1.id ? "elastic" : "memory"}`, [200, 201].includes(r.status), `status=${r.status}`);
  }

  // ---------- Base designs ----------
  const bd1 = must<any>(await req("POST", "/admin/studio/base-designs", {
    designCode: "ELASTIC-BRACELET-01", designName: "Elastic Thread Bracelet", description: "Classic beaded bracelet on elastic cord", additionalBaseCharge: 0, basePriceOverride: null, isActive: true,
  }, token), "design elastic");
  const bd2 = must<any>(await req("POST", "/admin/studio/base-designs", {
    designCode: "MEMORY-WIRE-BRACELET-01", designName: "Memory Wire Bracelet", description: "Beaded bracelet on memory wire", additionalBaseCharge: 0, basePriceOverride: null, isActive: true,
  }, token), "design memory wire");

  // Recipe components: fixed lines for required materials (representative variants)
  const comps: [string, string, string, string, number, keyof typeof U, boolean, number][] = [
    // [designId, methodId, variantSku, materialCode, qty, unitKey, primary, pos]
    [bd1.id, m1.id, "CORD-ELAS-1M", "CORD-ELASTIC", 25, "cm", true, 0],
    [bd1.id, m1.id, "CLASP-LOB", "FINDING-CLASP", 1, "piece", false, 1],
    [bd1.id, m1.id, "GB6-RED", "GLASS-BEAD-6MM", 24, "piece", false, 2],
    [bd2.id, m2.id, "WIRE-MEM-16", "WIRE-MEMORY", 20, "cm", true, 0],
    [bd2.id, m2.id, "CLASP-LOB", "FINDING-CLASP", 1, "piece", false, 1],
    [bd2.id, m2.id, "GB6-RED", "GLASS-BEAD-6MM", 24, "piece", false, 2],
  ];
  for (const [did, mid, sku, , qty, uk, prim, pos] of comps) {
    const r = await req("POST", "/admin/studio/base-design-components", {
      baseDesignId: did, constructionMethodId: mid, variantId: varIds[sku],
      requiredQuantity: qty, unitId: U[uk], isPrimaryMethod: prim, positionOrder: pos,
    }, token);
    record(`component ${sku}→${did === bd1.id ? "elastic" : "memory"}`, [200, 201].includes(r.status), `status=${r.status}`);
  }

  for (const did of [bd1.id, bd2.id]) {
    const v = await req("POST", `/admin/studio/base-designs/${did}/validate`, {}, token);
    const vd = data(v.json);
    record(`validate ${did === bd1.id ? "elastic" : "memory"} design`, v.status === 200 && vd?.valid === true,
      `valid=${vd?.valid} errors=${JSON.stringify(vd?.errors)?.slice(0, 200)}`);
  }

  // ---------- Pricing ----------
  const making = must<any>(await req("POST", "/admin/studio/pricing/charges", {
    chargeCode: "MAKING-BRACELET", chargeName: "Bracelet Making Charge", behaviorId: B.fixed,
    chargeValue: 50, isTaxable: false, isActive: true,
  }, token), "charge making");
  const rule = must<any>(await req("POST", "/admin/studio/pricing/rules", {
    ruleCode: "STD-BRACELET-MAKING", ruleName: "Standard Bracelet Making Charge", behaviorId: B.addCharge,
    scopeTypeId: B.global, priority: 1, isActive: true,
  }, token), "rule making");
  const link = await req("POST", "/admin/studio/pricing/rule-charges", { pricingRuleId: rule.id, chargeId: making.id }, token);
  record("rule-charge link", [200, 201].includes(link.status), `status=${link.status}`);
  await req("POST", "/admin/studio/pricing/rule-conditions", { pricingRuleId: rule.id, conditionType: "always", conditionValue: null }, token);

  // ---------- Compatibility ----------
  const compatAllow = must<any>(await req("POST", "/admin/studio/compatibility/rules", {
    ruleCode: "BEADS-CHARMS-OK", ruleName: "Beads and charms are compatible", behaviorId: B.allow, priority: 1, isActive: true,
  }, token), "compat allow");
  for (const mc of ["GLASS-BEAD-6MM", "CHARM-HEART", "SPACER-BEAD"]) {
    const r = await req("POST", "/admin/studio/compatibility/rule-materials", { compatibilityRuleId: compatAllow.id, materialId: matIds[mc] }, token);
    record(`compat allow link ${mc}`, [200, 201].includes(r.status), `status=${r.status}`);
  }
  const compatDeny = must<any>(await req("POST", "/admin/studio/compatibility/rules", {
    ruleCode: "NO-ELASTIC-WIRE", ruleName: "Elastic cord and memory wire cannot mix", behaviorId: B.deny, priority: 10, isActive: true,
  }, token), "compat deny");
  for (const mc of ["CORD-ELASTIC", "WIRE-MEMORY"]) {
    const r = await req("POST", "/admin/studio/compatibility/rule-materials", { compatibilityRuleId: compatDeny.id, materialId: matIds[mc] }, token);
    record(`compat deny link ${mc}`, [200, 201].includes(r.status), `status=${r.status}`);
  }

  console.log(`\n==== SEED COMPLETE: ${results.filter(r => r.ok).length}/${results.length} PASS ====`);
  console.log(`IDS: bd1=${bd1.id} bd2=${bd2.id} m1=${m1.id} m2=${m2.id}`);
}

main().catch(e => { console.error("FATAL:", e); process.exit(1); });
