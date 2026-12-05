/**
 * Customer-facing e2e: price-quote -> validate-design -> add to cart ->
 * verify cart payload preserves materials/variants for a customized
 * Memory Wire design (beads + customer charm + seller_random charm).
 */
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

const envPath = path.resolve(__dirname, "..", "..", ".env.staging");
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
const API = process.env.API_URL || "http://localhost:8000/api/v1";

let passed = 0, failed = 0;
function record(name: string, ok: boolean, extra = "") {
  if (ok) { passed++; console.log(`PASS ${name} ${extra}`); }
  else { failed++; console.log(`FAIL ${name} ${extra}`); }
}
async function req(method: string, p: string, body?: unknown, token?: string) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  const login = await req("POST", "/auth/login", { email: process.env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  const token = (login.json as any)?.data?.accessToken ?? (login.json as any)?.accessToken;
  record("login", !!token, `status=${login.status}`);
  if (!token) return;

  const designId = "0412830e-73f0-4ca6-90fc-cca6a49294e3"; // MW-NOHANG-GOLD
  const opts = await req("GET", `/studio/base-designs/${designId}/customization-options`);
  const slot = (opts.json as any).data.slots[0];
  const pick = (code: string) => slot.materials.find((m: any) => m.materialCode === code);
  const methodId = slot.constructionMethodId;
  const jelly = pick("MAT-JELLY-01"), crackle = pick("MAT-CRACKLE-01"),
    shell = pick("MAT-CHARM-SHELL-01"), uni = pick("MAT-CHARM-UNICORN-01");

  const choices = [
    { constructionMethodId: methodId, materialId: jelly.materialId, variantId: jelly.variants[0].id, quantity: 3, unitId: jelly.unitId || jelly.baseUnitId },
    { constructionMethodId: methodId, materialId: crackle.materialId, quantity: 2, unitId: crackle.unitId || crackle.baseUnitId },
    { constructionMethodId: methodId, materialId: shell.materialId, variantId: shell.variants[0].id, quantity: 1, unitId: shell.unitId || shell.baseUnitId },
    { constructionMethodId: methodId, materialId: uni.materialId, quantity: 1, unitId: uni.unitId || uni.baseUnitId },
  ];

  const quote = await req("POST", "/studio/price-quote", { baseDesignId: designId, choices });
  const q = (quote.json as any).data;
  record("price-quote", quote.status === 200 && q?.unitPrice > 0, `unitPrice=${q?.unitPrice}`);

  const uniComp = q.components.find((c: any) => c.materialName === "Unicorn Charms");
  record("seller_random assortment", !!uniComp?.assortment && uniComp?.selectionPolicy === "seller_random" && !uniComp?.variantId,
    `policy=${uniComp?.selectionPolicy} eligible=${uniComp?.eligibleVariantIds?.length}`);

  const payload = {
    version: 2,
    baseDesignId: designId,
    designCode: (opts.json as any).data.designCode,
    designName: (opts.json as any).data.designName,
    components: q.components,
    unitPrice: q.unitPrice,
    priceBreakdown: q.priceBreakdown,
    beadSequence: [
      { kind: "placement", materialId: jelly.materialId, variantId: jelly.variants[0].id },
      { kind: "placement", materialId: jelly.materialId, variantId: jelly.variants[1].id },
      { kind: "placement", materialId: jelly.materialId, variantId: jelly.variants[2].id },
    ],
  };

  const val = await req("POST", "/studio/validate-design", payload, token);
  record("validate-design", val.status === 200, `status=${val.status} ${JSON.stringify(val.json).slice(0, 200)}`);

  await req("DELETE", "/cart", undefined, token);
  const add = await req("POST", "/cart/studio-design", { studioDesign: payload, quantity: 1 }, token);
  record("add-to-cart", add.status === 200 || add.status === 201, `status=${add.status} ${JSON.stringify(add.json).slice(0, 200)}`);

  const cart = await req("GET", "/cart", undefined, token);
  const items = (cart.json as any)?.data?.items ?? (cart.json as any)?.data ?? [];
  const arr = Array.isArray(items) ? items : items.items ?? [];
  const studioItem = arr.find((i: any) => JSON.stringify(i).includes(designId));
  record("cart contains design", !!studioItem);
  if (studioItem) {
    const comps = studioItem.studioDesign?.components ?? studioItem.payload?.components ?? [];
    const names = comps.map((c: any) => `${c.materialName}:${c.variantSku ?? "ASSORT:" + (c.eligibleVariantIds?.length ?? 0)}`);
    console.log("  cart components:", names.join(" | "));
    const hasJelly = comps.some((c: any) => c.materialName === "Jelly Beads" && c.variantSku);
    const hasShell = comps.some((c: any) => c.materialName === "Shell Charms" && c.variantSku);
    const hasUni = comps.some((c: any) => c.materialName === "Unicorn Charms" && c.assortment && c.selectionPolicy === "seller_random");
    record("cart preserves jelly variant", hasJelly);
    record("cart preserves shell variant", hasShell);
    record("cart preserves unicorn seller_random", hasUni);
    const seq = studioItem.studioDesign?.beadSequence ?? studioItem.payload?.beadSequence;
    record("cart preserves beadSequence", Array.isArray(seq) && seq.length === 3, `len=${seq?.length}`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
