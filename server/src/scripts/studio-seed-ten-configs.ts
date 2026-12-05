import { config } from "dotenv";
import path from "path";

config({ path: path.resolve(process.cwd(), process.env.ENV_FILE ?? ".env") });

// Hard guard: this script seeds TEST catalogue data and must never run
// against production. It only proceeds when the loaded environment is
// explicitly staging (ENV_FILE=.env.staging sets APP_ENV=staging).
if (process.env.APP_ENV !== "staging") {
  console.error(
    "REFUSING TO RUN: studio-seed-ten-configs seeds TEST data and is staging-only. " +
    "Run with ENV_FILE=.env.staging."
  );
  process.exit(1);
}

/**
 * STAGING-ONLY seed: ten Studio V2 base configurations + test hardware
 * catalogue variants (Silver/Gold). All SKUs/prices/stock are clearly
 * marked TEST data. Idempotent: safe to re-run — finds existing records
 * by code/SKU/designCode and only creates what's missing.
 */

const BASE = "http://localhost:8000/api/v1";
const UNIT_PIECE = "84026a88-3eed-4e76-b068-e033ea272caa";
const UNIT_CM = "12c73f45-20ee-47f0-b7ec-84a08c100de5";
const TYPE_FINDING = "a842760a-4f11-4c95-97fc-3559040121d1";
const TYPE_CHAIN = "10e5a030-0df8-46d4-9191-63e27545e980";

const M_WIRE = "f7d6dad3-3572-4e60-9ee8-936d13c42f04"; // WIRE-MEMORY
const M_CLASP = "ca1855b2-e9d2-4f3b-9b75-5c0772973ed5"; // FINDING-CLASP
const M_JR = "bf1b6240-a330-4d75-9707-f6c750deb1f8"; // FINDING-JR
const M_ELASTIC = "3d8c053b-2eda-4d65-ae8a-ebf9cac7eb56"; // CORD-ELASTIC
const METHOD_MW = "3632e5e9-3668-4d05-82c5-7e15aa05e22d";
const METHOD_ELASTIC = "14b1b1ea-a662-4ed2-a320-120b1e0b06f0";

let token = "";
async function req(method: string, p: string, body?: unknown) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
const data = (j: any) => j?.data ?? j;
const log = (m: string) => console.log(m);

// ---------- catalogue ----------
interface VarDef { materialId: string; sku: string; name: string; finish: string; attrs?: any }
const VARIANTS: VarDef[] = [
  { materialId: M_WIRE, sku: "WIRE-MEM-16-SILVER-TST", name: "TEST Memory Wire 16cm Silver", finish: "silver", attrs: { gauge: "0.5mm" } },
  { materialId: M_WIRE, sku: "WIRE-MEM-16-GOLD-TST", name: "TEST Memory Wire 16cm Gold", finish: "gold", attrs: { gauge: "0.5mm" } },
  { materialId: M_CLASP, sku: "CLASP-LOB-SILVER-TST", name: "TEST Lobster Clasp Silver", finish: "silver" },
  { materialId: M_CLASP, sku: "CLASP-LOB-GOLD-TST", name: "TEST Lobster Clasp Gold", finish: "gold" },
  { materialId: M_JR, sku: "JR-SM-SILVER-TST", name: "TEST Jump Ring 4mm Silver", finish: "silver", attrs: { size: "4mm" } },
  { materialId: M_JR, sku: "JR-SM-GOLD-TST", name: "TEST Jump Ring 4mm Gold", finish: "gold", attrs: { size: "4mm" } },
];
// Materials that do not exist yet.
const NEW_MATERIALS = [
  { code: "FINDING-CONNECTOR", name: "TEST Connector", typeId: TYPE_FINDING, rate: 8, unitId: UNIT_PIECE },
  { code: "FINDING-CHAIN", name: "TEST Extension Chain", typeId: TYPE_CHAIN, rate: 25, unitId: UNIT_PIECE },
];

async function getMaterials() {
  const r = await req("GET", "/admin/studio/materials");
  const d = data(r.json);
  return (Array.isArray(d) ? d : d?.items ?? []) as any[];
}
async function getVariants(materialId: string) {
  const r = await req("GET", `/studio/materials/${materialId}/variants`);
  const d = data(r.json);
  return (Array.isArray(d) ? d : d?.items ?? d?.variants ?? []) as any[];
}

// ---------- assembly structure builder ----------
type Role = "end_loop" | "connector" | "jump_ring" | "extension_chain" | "lobster_clasp" | "charm_attachment" | "strand_loop";
interface GNode { id: string; role: Role; displayName: string; x: number; y: number; rotationDeg?: number; zIndex?: number; visible?: boolean; variantId?: string | null; variantSku?: string | null; materialId?: string | null; bomComponentId?: string | null; chainConfig?: any; isAnchor?: boolean }
interface GConn { id: string; fromNodeId: string; toNodeId: string; connectionType: string }

const SIDE = { left: { loop: [185, 395], conn1: [187, 407], chain: [191, 411], conn2: [205, 478], charm: [207, 488], clasp: [313, 429], rconn1: [313, 407], rchain: [309, 449], rconn2: [295, 513], rcharm: [293, 523] }, right: {} };

function mwStructure(prefix: string, kind: "single" | "double" | "no_hanging", v: Record<string, { variantId: string; sku: string; materialId: string; bomId: string }>) {
  const nodes: GNode[] = [];
  const conns: GConn[] = [];
  const node = (id: string, role: Role, name: string, x: number, y: number, extra: Partial<GNode> = {}) => {
    nodes.push({ id: `${prefix}-${id}`, role, displayName: name, x, y, rotationDeg: extra.rotationDeg ?? 0, zIndex: nodes.length, visible: true, ...extra });
    return `${prefix}-${id}`;
  };
  const link = (a: string, b: string, t: string) => conns.push({ id: `${prefix}-c${conns.length}`, fromNodeId: a, toNodeId: b, connectionType: t });
  const L = SIDE.left;
  const wireV = v.wire, connV = v.connector, claspV = v.clasp, chainV = v.chain;
  const inv = (vv?: any) => vv ? { variantId: vv.variantId, variantSku: vv.sku, materialId: vv.materialId, bomComponentId: vv.bomId } : {};

  // End 1 (left): loop -> connector -> [chain -> connector] -> charm
  const la = node("la-loop", "end_loop", "Loop A", L.loop[0], L.loop[1], { rotationDeg: -8, ...inv(wireV) });
  const la1 = node("la-c1", "connector", "Conn A1", L.conn1[0], L.conn1[1], { rotationDeg: 10, ...inv(connV) });
  link(la, la1, "connector");
  let prev = la1;
  if (kind !== "no_hanging") {
    const lc = node("la-chain", "extension_chain", "Chain A", L.chain[0], L.chain[1], { chainConfig: { lengthMm: 30, curvature: 0.4 }, ...inv(chainV) });
    link(prev, lc, "chain"); prev = lc;
    const lc2 = node("la-c2", "connector", "Conn A2", L.conn2[0], L.conn2[1], { ...inv(connV) });
    link(prev, lc2, "connector"); prev = lc2;
  }
  const la3 = node("la-charm", "charm_attachment", "Charm A", L.charm[0], L.charm[1], { isAnchor: true });
  link(prev, la3, "charm_anchor");

  // End 2 (right): loop -> connector -> [clasp -> chain -> connector (double) | clasp (single/no)]
  const lb = node("lb-loop", "end_loop", "Loop B", 315, 395, { rotationDeg: 8, ...inv(wireV) });
  const lb1 = node("lb-c1", "connector", "Conn B1", 313, 407, { rotationDeg: -10, ...inv(connV) });
  link(lb, lb1, "connector");
  prev = lb1;
  const lbClasp = node("lb-clasp", "lobster_clasp", "Clasp B", 312, 429, { rotationDeg: 18, ...inv(claspV) });
  link(prev, lbClasp, "clasp"); prev = lbClasp;
  if (kind === "double") {
    const lbc = node("lb-chain", "extension_chain", "Chain B", 309, 449, { chainConfig: { lengthMm: 30, curvature: 0.4 }, ...inv(chainV) });
    link(prev, lbc, "chain"); prev = lbc;
    const lbc2 = node("lb-c2", "connector", "Conn B2", 295, 513, { ...inv(connV) });
    link(prev, lbc2, "connector"); prev = lbc2;
    const lb3 = node("lb-charm", "charm_attachment", "Charm B", 293, 523, { isAnchor: true });
    link(prev, lb3, "charm_anchor");
  }
  return { nodes, connections: conns };
}

function elasticStructure(prefix: string, kind: "single" | "no_hanging", v: Record<string, { variantId: string; sku: string; materialId: string; bomId: string }>) {
  const nodes: GNode[] = [];
  const conns: GConn[] = [];
  const node = (id: string, role: Role, name: string, x: number, y: number, extra: Partial<GNode> = {}) => {
    nodes.push({ id: `${prefix}-${id}`, role, displayName: name, x, y, rotationDeg: extra.rotationDeg ?? 0, zIndex: nodes.length, visible: true, ...extra });
    return `${prefix}-${id}`;
  };
  const link = (a: string, b: string, t: string) => conns.push({ id: `${prefix}-c${conns.length}`, fromNodeId: a, toNodeId: b, connectionType: t });
  const inv = (vv?: any) => vv ? { variantId: vv.variantId, variantSku: vv.sku, materialId: vv.materialId, bomComponentId: vv.bomId } : {};
  let y = 378;
  const loop = node("loop", "strand_loop", "Elastic Thread Loop", 250, y, { ...inv(v.elastic) });
  let prev = loop; y += 12;
  const c1 = node("conn", "connector", "Bottom Connector", 250, y, { rotationDeg: 90, ...inv(v.connector) }); link(prev, c1, "connector"); prev = c1; y += 14;
  for (let i = 0; i < 2; i++) {
    const jr = node(`jr${i + 1}`, "jump_ring", `Bottom Jump Ring ${i + 1}`, 250 + (i - 0.5) * 9, y, { rotationDeg: 90, ...inv(v.jumpRing) });
    link(prev, jr, "finding"); prev = jr;
  }
  y += 12;
  if (kind !== "no_hanging") {
    const ch = node("chain", "extension_chain", "Bottom Extension Chain", 250, y, { chainConfig: { lengthMm: 25, curvature: 0.4 }, ...inv(v.chain) });
    link(prev, ch, "chain"); prev = ch; y += 70;
  }
  const charm = node("charm", "charm_attachment", "Bottom Charm Attachment", 250, y + 8, { isAnchor: true });
  link(prev, charm, "charm_anchor");
  return { nodes, connections: conns };
}

// BOM spec per construction: [materialKey, qty, unitId, positionOrder]
type BomKey = "wire" | "clasp" | "jumpRing" | "connector" | "chain" | "elastic";
function bomSpec(kind: "mw" | "elastic", construction: "single" | "double" | "no_hanging") {
  const out: Array<{ key: BomKey; qty: number; unitId: string; pos: number }> = [];
  if (kind === "mw") {
    out.push({ key: "wire", qty: 20, unitId: UNIT_CM, pos: 0 });
    const conns = construction === "double" ? 4 : construction === "single" ? 3 : 2;
    const jrs = construction === "double" ? 6 : 4;
    const chains = construction === "double" ? 2 : construction === "single" ? 1 : 0;
    out.push({ key: "connector", qty: conns, unitId: UNIT_PIECE, pos: 1 });
    out.push({ key: "jumpRing", qty: jrs, unitId: UNIT_PIECE, pos: 2 });
    out.push({ key: "clasp", qty: 1, unitId: UNIT_PIECE, pos: 3 });
    if (chains) out.push({ key: "chain", qty: chains, unitId: UNIT_PIECE, pos: 4 });
  } else {
    out.push({ key: "elastic", qty: 25, unitId: UNIT_CM, pos: 0 });
    out.push({ key: "connector", qty: construction === "single" ? 2 : 1, unitId: UNIT_PIECE, pos: 1 });
    out.push({ key: "jumpRing", qty: 2, unitId: UNIT_PIECE, pos: 2 });
    if (construction === "single") out.push({ key: "chain", qty: 1, unitId: UNIT_PIECE, pos: 3 });
  }
  return out;
}

const CONFIGS = [
  { code: "MW-SINGLE-SILVER", name: "Memory Wire — Single Hanging (Silver)", kind: "mw", construction: "single", finish: "silver" },
  { code: "MW-SINGLE-GOLD", name: "Memory Wire — Single Hanging (Gold)", kind: "mw", construction: "single", finish: "gold" },
  { code: "MW-DOUBLE-SILVER", name: "Memory Wire — Double Hanging (Silver)", kind: "mw", construction: "double", finish: "silver" },
  { code: "MW-DOUBLE-GOLD", name: "Memory Wire — Double Hanging (Gold)", kind: "mw", construction: "double", finish: "gold" },
  { code: "MW-NOHANG-SILVER", name: "Memory Wire — No Hanging (Silver)", kind: "mw", construction: "no_hanging", finish: "silver" },
  { code: "MW-NOHANG-GOLD", name: "Memory Wire — No Hanging (Gold)", kind: "mw", construction: "no_hanging", finish: "gold" },
  { code: "EL-SINGLE-SILVER", name: "Elastic Thread — Single Hanging (Silver)", kind: "elastic", construction: "single", finish: "silver" },
  { code: "EL-SINGLE-GOLD", name: "Elastic Thread — Single Hanging (Gold)", kind: "elastic", construction: "single", finish: "gold" },
  { code: "EL-NOHANG-SILVER", name: "Elastic Thread — No Hanging (Silver)", kind: "elastic", construction: "no_hanging", finish: "silver" },
  { code: "EL-NOHANG-GOLD", name: "Elastic Thread — No Hanging (Gold)", kind: "elastic", construction: "no_hanging", finish: "gold" },
] as const;

async function main() {
  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  token = data(login.json)?.accessToken;
  if (!token) throw new Error("admin login failed");
  log("login ok");

  // ---- materials ----
  let materials = await getMaterials();
  const matByCode = new Map(materials.map((m) => [m.materialCode, m]));
  for (const nm of NEW_MATERIALS) {
    if (matByCode.has(nm.code)) { log(`material exists: ${nm.code}`); continue; }
    const r = await req("POST", "/admin/studio/materials", {
      materialCode: nm.code, materialName: nm.name, materialTypeId: nm.typeId,
      description: "STAGING TEST DATA — dummy catalogue record for Studio V2 testing",
      baseUnitId: nm.unitId, baseSellingRate: nm.rate, isActive: true,
    });
    log(`create material ${nm.code}: ${r.status} ${r.status === 200 || r.status === 201 ? "" : JSON.stringify(r.json)?.slice(0, 200)}`);
  }
  materials = await getMaterials();
  for (const m of materials) matByCode.set(m.materialCode, m);
  const matId = (code: string) => matByCode.get(code)!.id;

  // ---- variants ----
  const variantIdBySku = new Map<string, any>();
  const ensureVariant = async (materialId: string, sku: string, name: string, finish: string, attrs: any = {}) => {
    const existing = await getVariants(materialId);
    const found = existing.find((v) => v.variantSku === sku);
    if (found) { variantIdBySku.set(sku, found); log(`variant exists: ${sku}`); return found; }
    const r = await req("POST", "/admin/studio/variants", {
      materialId, variantSku: sku, variantName: name,
      variantAttributes: { ...attrs, finish, assortmentWeight: 100 },
      sellingRateModifier: 0, isActive: true,
    });
    const v = data(r.json);
    if (r.status !== 200 && r.status !== 201) throw new Error(`variant ${sku} failed: ${JSON.stringify(r.json)?.slice(0, 300)}`);
    variantIdBySku.set(sku, v);
    log(`created variant ${sku} (${v.id?.slice(0, 8)})`);
    return v;
  };

  for (const vd of VARIANTS) await ensureVariant(vd.materialId, vd.sku, vd.name, vd.finish, vd.attrs);
  // connector + chain variants on (new) materials
  const connMat = matId("FINDING-CONNECTOR");
  const chainMat = matId("FINDING-CHAIN");
  await ensureVariant(connMat, "CONN-SILVER-TST", "TEST Connector Silver", "silver");
  await ensureVariant(connMat, "CONN-GOLD-TST", "TEST Connector Gold", "gold");
  await ensureVariant(chainMat, "CHAIN-SILVER-TST", "TEST Extension Chain Silver", "silver");
  await ensureVariant(chainMat, "CHAIN-GOLD-TST", "TEST Extension Chain Gold", "gold");

  // mark elastic shared variant transparent (idempotent PATCH)
  const elastVars = await getVariants(M_ELASTIC);
  const elast = elastVars.find((v) => v.variantSku === "CORD-ELAS-1M");
  if (elast && elast.variantAttributes?.finish !== "transparent") {
    const r = await req("PATCH", `/admin/studio/variants/${elast.id}`, {
      variantAttributes: { ...(elast.variantAttributes ?? {}), finish: "transparent" },
    });
    log(`elastic finish attr patch: ${r.status}`);
  }

  // ---- restock test variants (fresh variants start at 0) ----
  for (const [sku, v] of variantIdBySku) {
    const unitId = sku.startsWith("WIRE") || sku.startsWith("CORD") ? UNIT_CM : UNIT_PIECE;
    const r = await req("POST", "/admin/studio/inventory/restock", {
      variantId: v.id, unitId, quantity: 500, notes: "STAGING TEST SEED — disposable stock",
    });
    log(`restock ${sku}: ${r.status}`);
  }
  for (const sku of ["CONN-SILVER-TST", "CONN-GOLD-TST", "CHAIN-SILVER-TST", "CHAIN-GOLD-TST"]) {
    const v = variantIdBySku.get(sku);
    await req("POST", "/admin/studio/inventory/restock", { variantId: v.id, unitId: UNIT_PIECE, quantity: 500, notes: "STAGING TEST SEED — disposable stock" });
    log(`restock ${sku}: done`);
  }

  // variant lookup helpers per finish
  const V = (sku: string) => variantIdBySku.get(sku);
  const pick = (finish: "silver" | "gold") => ({
    wire: finish === "silver" ? V("WIRE-MEM-16-SILVER-TST") : V("WIRE-MEM-16-GOLD-TST"),
    clasp: finish === "silver" ? V("CLASP-LOB-SILVER-TST") : V("CLASP-LOB-GOLD-TST"),
    jumpRing: finish === "silver" ? V("JR-SM-SILVER-TST") : V("JR-SM-GOLD-TST"),
    connector: finish === "silver" ? V("CONN-SILVER-TST") : V("CONN-GOLD-TST"),
    chain: finish === "silver" ? V("CHAIN-SILVER-TST") : V("CHAIN-GOLD-TST"),
    elastic: elast,
  });
  const matOfSku = (sku: string) => {
    if (sku.startsWith("WIRE")) return M_WIRE;
    if (sku.startsWith("CLASP")) return M_CLASP;
    if (sku.startsWith("JR")) return M_JR;
    if (sku.startsWith("CONN")) return connMat;
    if (sku.startsWith("CHAIN")) return chainMat;
    return M_ELASTIC;
  };

  // ---- ten base designs ----
  const list = await req("GET", "/admin/studio/base-designs");
  const ld = data(list.json);
  const designs: any[] = Array.isArray(ld) ? ld : ld?.designs ?? ld?.items ?? [];
  const designByCode = new Map(designs.map((d) => [d.designCode, d]));

  for (const cfg of CONFIGS) {
    const construction = cfg.construction === "no_hanging" ? "no_hanging" : cfg.construction;
    const closureConfig = construction === "double" ? "double_chain" : construction === "single" ? "single_chain" : "no_hanging";
    const layoutType = cfg.kind === "mw" ? "memory_wire" : "closed_loop";
    const methodId = cfg.kind === "mw" ? METHOD_MW : METHOD_ELASTIC;
    const vars = pick(cfg.finish as "silver" | "gold");

    // 1. design
    let design = designByCode.get(cfg.code);
    if (!design) {
      const r = await req("POST", "/admin/studio/base-designs", {
        designCode: cfg.code, designName: cfg.name,
        description: `STAGING TEST CONFIG — ${cfg.name}. Dummy catalogue data.`,
        additionalBaseCharge: 0, isActive: true,
      });
      design = data(r.json);
      log(`created design ${cfg.code}: ${r.status}`);
    } else log(`design exists: ${cfg.code}`);
    const designId = design.id ?? design._id;

    // 2. components (find existing first)
    const det = await req("GET", `/admin/studio/base-designs/${designId}`);
    const dd = data(det.json);
    const existingComps: any[] = dd?.components ?? [];
    const compByVariant = new Map(existingComps.map((c) => [`${c.constructionMethodId}:${c.variantId}`, c]));

    const bomVarSku: Record<BomKey, string | undefined> = {
      wire: vars.wire?.variantSku, clasp: vars.clasp?.variantSku, jumpRing: vars.jumpRing?.variantSku,
      connector: vars.connector?.variantSku, chain: vars.chain?.variantSku, elastic: elast?.variantSku,
    };
    const bomIdByKey: Partial<Record<BomKey, string>> = {};

    for (const line of bomSpec(cfg.kind, construction)) {
      const v = vars[line.key];
      if (!v) throw new Error(`missing variant for ${line.key} in ${cfg.code}`);
      const key = `${methodId}:${v.id}`;
      let comp = compByVariant.get(key);
      if (!comp) {
        const r = await req("POST", "/admin/studio/base-design-components", {
          baseDesignId: designId, constructionMethodId: methodId, variantId: v.id,
          requiredQuantity: line.qty, unitId: line.unitId,
          isPrimaryMethod: line.key === "wire" || line.key === "elastic",
          positionOrder: line.pos,
        });
        comp = data(r.json);
        log(`  comp ${line.key} x${line.qty}: ${r.status}`);
      }
      bomIdByKey[line.key] = comp.id ?? comp._id;
    }

    // 3. assembly structure
    const gv = (key: BomKey) => {
      const sku = bomVarSku[key];
      if (!sku) return undefined;
      const vv = variantIdBySku.get(sku) ?? (key === "elastic" ? elast : undefined);
      if (!vv) return undefined;
      return { variantId: vv.id, sku: vv.variantSku ?? sku, materialId: matOfSku(sku), bomId: bomIdByKey[key] };
    };
    const vmap = { wire: gv("wire"), clasp: gv("clasp"), jumpRing: gv("jumpRing"), connector: gv("connector"), chain: gv("chain"), elastic: gv("elastic") };
    const struct = cfg.kind === "mw"
      ? mwStructure(cfg.code.toLowerCase(), construction as any, vmap as any)
      : elasticStructure(cfg.code.toLowerCase(), construction as any, vmap as any);

    const assemblyStructure = {
      id: `asm-${designId}`, name: `${cfg.name} Assembly`, constructionMethodId: methodId,
      canvasConfig: { width: 500, height: 500, viewBox: "0 0 500 500", closureConfig, layoutType, metalFinish: cfg.finish },
      nodes: struct.nodes, connections: struct.connections,
      attachmentPoints: struct.nodes.filter((n) => n.isAnchor).map((n) => ({ nodeId: n.id, charmSlot: "A" })),
      isPublished: true, isActive: true,
    };

    const pr = await req("PATCH", `/admin/studio/base-designs/${designId}`, {
      assemblyConfig: { layoutType, closureConfig, metalFinish: cfg.finish, assemblyStructure },
      isActive: true,
    });
    log(`  saved graph ${cfg.code}: ${pr.status} nodes=${struct.nodes.length} conns=${struct.connections.length}`);
  }

  log("\nDONE — ten configurations seeded (staging test data).");
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
